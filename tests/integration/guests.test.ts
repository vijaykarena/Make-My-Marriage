import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "@/lib/db";
import { User } from "@/modules/auth/db";
import { Wedding } from "@/models/wedding";
import { Membership } from "@/models/membership";
import { Guest, GuestInvitation } from "@/models/guest";
import { weddingDates } from "@/modules/wedding/utils";
import { mutate, schedule } from "@/modules/events/service";
import {
  GET as list,
  POST as create,
} from "@/app/api/v1/weddings/[weddingId]/guests/route";
import { PATCH as edit } from "@/app/api/v1/weddings/[weddingId]/guests/[guestId]/route";
import { GET as summary } from "@/app/api/v1/weddings/[weddingId]/guests/summary/route";
import { POST as validate } from "@/app/api/v1/weddings/[weddingId]/guests/import/validate/route";
import { POST as upload } from "@/app/api/v1/weddings/[weddingId]/guests/import/route";
import { POST as remove } from "@/app/api/v1/weddings/[weddingId]/guests/bulk-delete/route";
import { GET as exportList } from "@/app/api/v1/weddings/[weddingId]/exports/guests/route";

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const actor = { id: String(new mongoose.Types.ObjectId()), version: 0 };
const weddingId = String(new mongoose.Types.ObjectId());
const context = (guestId?: string) => ({
  params: Promise.resolve({ weddingId, guestId }),
});
vi.mock("@/modules/auth/session", () => ({ currentUser: async () => actor }));
const url = process.env.APP_BASE_URL + "/guests";
function request(data: object, key = randomUUID(), method = "POST") {
  const headers: Record<string, string> = {
    origin: process.env.APP_BASE_URL!,
    "Idempotency-Key": key,
    "X-Expected-Account-Id": actor.id,
  };
  if (!(data instanceof FormData)) headers["Content-Type"] = "application/json";
  return new Request(url, {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
}
describe.skipIf(!INVITATION_TEST_DB)(
  "guest management on a local replica set",
  () => {
    let eventIds: string[];
    beforeAll(async () => {
      if (
        !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
          MONGODB_URI ?? "",
        ) ||
        !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
        MONGODB_DB_NAME !== INVITATION_TEST_DB
      )
        throw Error("Use npm run test:invitations");
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME + "_guests";
      await connect();
      const primaryDate = "2099-02-12";
      const email = actor.id + "@example.test";
      await User.create({
        _id: actor.id,
        name: "Host",
        email,
        emailNormalized: email,
        verifiedAt: new Date(),
      });
      await Wedding.create({
        _id: weddingId,
        title: "Test",
        bride: { name: "A" },
        groom: { name: "B" },
        city: "Surat",
        primaryDate,
        createdBy: actor.id,
        creationKey: randomUUID(),
        creationDigest: randomUUID(),
        ...weddingDates(primaryDate),
      });
      await Membership.create({
        weddingId,
        userId: actor.id,
        role: "ADMIN",
        adminSlot: 1,
      });
      for (const [index, type] of (["HALDI", "WEDDING"] as const).entries()) {
        await mutate(
          actor,
          weddingId,
          "",
          {
            action: "create",
            body: {
              type,
              name: type,
              localDate: primaryDate,
              startAt:
                primaryDate + "T" + (index ? "19" : "09") + ":00:00+05:30",
              venueName: "Garden",
              address: "Surat",
              expectedLifecycleVersion: index,
            },
          },
          randomUUID(),
        );
      }
      eventIds = (await schedule(weddingId)).map((event) => event.id);
    }, 20000);
    afterAll(async () => {
      await mongoose.disconnect();
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME;
    });
    it("counts a family once overall and once per invited ceremony, with a private invitation", async () => {
      const body = {
        name: "Mehta family",
        kind: "FAMILY",
        side: "BRIDE",
        invitedCount: 4,
        eventIds,
      };
      const key = randomUUID();
      const response = await create(request(body, key), context());
      expect(response.status).toBe(201);
      const { guest } = (await response.json()).data;
      expect(guest).toMatchObject({
        invitedCount: 4,
        emailState: "NOT_SENT",
        rsvpState: "PENDING",
      });
      expect(
        (await (await create(request(body, key), context())).json()).data.guest
          .id,
      ).toBe(guest.id);
      expect(await GuestInvitation.countDocuments({ weddingId })).toBe(1);
      const totals = (await (await summary(new Request(url), context())).json())
        .data;
      expect(totals).toMatchObject({
        invitedMembers: 4,
        invitationUnits: 1,
        families: 1,
      });
      expect(totals.perEvent).toHaveLength(2);
      for (const row of totals.perEvent)
        expect(row).toMatchObject({
          invitedUnits: 1,
          invitedMembers: 4,
          pendingUnits: 1,
        });
      const patch = await edit(
        request({ name: "Mehta", expectedRevision: 0 }, randomUUID(), "PATCH"),
        context(guest.id),
      );
      expect((await patch.json()).data).toMatchObject({
        name: "Mehta",
        side: "BRIDE",
        revision: 1,
      });
      expect(
        (
          await edit(
            request(
              { expectedRevision: 0, invitedCount: 2 },
              randomUUID(),
              "PATCH",
            ),
            context(guest.id),
          )
        ).status,
      ).toBe(409);
      for (const invalid of [
        { kind: "INDIVIDUAL" },
        { eventIds: [] },
        { eventIds: [eventIds[0], eventIds[0]] },
        { eventIds: [String(new mongoose.Types.ObjectId())] },
      ]) {
        expect(
          (await create(request({ ...body, ...invalid }), context())).status,
        ).toBe(422);
      }
    });
    it("previews quoted rows, requires duplicate review and safely retries imports", async () => {
      const file = new FormData();
      const csv = [
        "kind,name,contactName,email,phone,side,category,invitedCount,eventIds,notes",
        'FAMILY,"Shah, family",,,+91 99999 11111,GROOM,Friends,3,' +
          eventIds.join(";") +
          ',\"Bring flowers,\ncall first\"',
        "INDIVIDUAL,Patel,,,9999911111,MUTUAL,,1," + eventIds[0] + ",",
        "INDIVIDUAL,Wrong,,,,BRIDE,,2," + eventIds[0] + ",",
      ].join("\r\n");
      file.append("file", new File(["\uFEFF" + csv], "guests.csv"));
      const result = await validate(request(file), context());
      expect(result.status).toBe(200);
      const preview = (await result.json()).data;
      expect(preview).toMatchObject({ validCount: 2, invalidCount: 1 });
      expect(preview.rows[0].input.notes).toBe("Bring flowers,\ncall first");
      expect(preview.rows[1].duplicateCandidates[0].matchedFields).toContain(
        "phone",
      );
      expect(await Guest.countDocuments({ weddingId })).toBe(1);
      const rows = preview.rows
        .slice(0, 2)
        .map((row: { input: object }) => row.input);
      const key = randomUUID();
      const first = await upload(request({ rows }, key), context());
      expect((await first.json()).data).toMatchObject({
        createdCount: 1,
        skippedCount: 1,
      });
      const accepted = { rows: [rows[1]], acceptDuplicateRowIndexes: [0] };
      const retry = randomUUID();
      for (let i = 0; i < 2; i++)
        expect(
          (await (await upload(request(accepted, retry), context())).json())
            .data.createdCount,
        ).toBe(1);
      expect(await Guest.countDocuments({ weddingId })).toBe(3);
      const exported = await exportList(
        new Request(url + "?side=GROOM"),
        context(),
      );
      const exportedCsv = await exported.text();
      expect(exportedCsv).toContain("'+91 99999 11111");
      const roundTrip = new FormData();
      roundTrip.append("file", new File([exportedCsv], "guests.csv"));
      const imported = await validate(request(roundTrip), context());
      const restored = (await imported.json()).data;
      expect(restored.invalidCount).toBe(0);
      expect(restored.rows[0].input.phone).toBe("+91 99999 11111");
      const search = new URL(url);
      search.searchParams.set("q", "+91 99999 11111");
      const matches = await list(new Request(search), context());
      expect(
        (await matches.json()).data.map(
          (guest: { name: string }) => guest.name,
        ),
      ).toEqual(["Patel", "Shah, family"]);
      const firstPage = await (
        await list(new Request(url + "?limit=1"), context())
      ).json();
      const next = await list(
        new Request(url + "?limit=1&cursor=" + firstPage.meta.page.nextCursor),
        context(),
      );
      expect((await next.json()).data[0].id).not.toBe(firstPage.data[0].id);
    });
    it("detaches cancelled ceremonies and removes guest and invitation together on bulk delete", async () => {
      await mutate(
        actor,
        weddingId,
        eventIds[0],
        {
          action: "cancel",
          body: {
            expectedRevision: 0,
            expectedLifecycleVersion: 2,
            confirm: true,
          },
        },
        "",
      );
      const guests = await Guest.find({ weddingId }).lean();
      expect(
        Object.fromEntries(
          guests.map((row) => [row.name, row.eventIds.map(String)]),
        ),
      ).toEqual({
        Mehta: [eventIds[1]],
        "Shah, family": [eventIds[1]],
        Patel: [],
      });
      const items = guests.map((row) => ({
        id: String(row._id),
        expectedRevision: row.revision,
      }));
      const deleted = await remove(
        request({ items, confirm: true }),
        context(),
      );
      expect(
        (await deleted.json()).data.items.every(
          (item: { status: string }) => item.status === "SUCCEEDED",
        ),
      ).toBe(true);
      expect(await GuestInvitation.countDocuments({ weddingId })).toBe(0);
      expect(await Guest.countDocuments({ weddingId })).toBe(0);
    });
  },
);
