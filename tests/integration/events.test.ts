import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  GET as listEvents,
  POST as createEvent,
} from "@/app/api/v1/weddings/[weddingId]/events/route";
import { PATCH as editEvent } from "@/app/api/v1/weddings/[weddingId]/events/[eventId]/route";
import { connect } from "@/lib/db";
import { Album, WeddingEvent } from "@/models/event";
import { Expense } from "@/models/expense";
import { Membership } from "@/models/membership";
import { Wedding } from "@/models/wedding";
import { User } from "@/modules/auth/db";
import { mutate, preview, schedule } from "@/modules/events/service";
import { weddingDates } from "@/modules/wedding/utils";
import { WeddingAccepted } from "@/modules/wedding/http";
import { changeTask, taskBoard } from "@/modules/tasks/service";
import { changeExpense, getExpense } from "@/modules/expenses/service";

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const actor = { id: "", version: 0 };
vi.mock("@/modules/auth/session", () => ({ currentUser: async () => actor }));

describe.skipIf(!INVITATION_TEST_DB)(
  "shared events on an isolated replica set",
  () => {
    let weddingId: string;
    const primaryDate = "2000-01-01";
    const input = {
      type: "HALDI" as const,
      name: "Haldi",
      localDate: "2099-02-12",
      startAt: "2099-02-12T19:00:00+05:30",
      endAt: "2099-02-13T01:30:00+05:30",
      venueName: "Garden",
      address: "Surat",
      expectedLifecycleVersion: 0,
    };
    beforeAll(async () => {
      if (
        !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
          MONGODB_URI ?? "",
        ) ||
        !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
        MONGODB_DB_NAME !== INVITATION_TEST_DB
      )
        throw Error("Use npm run test:invitations");
      // Keep the event fixture outside the partner suite’s wedding capacity limit.
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME + "_events";
      await connect();
    });
    beforeEach(async () => {
      actor.id = String(new mongoose.Types.ObjectId());
      const email = actor.id + "@example.test";
      await User.create({
        _id: actor.id,
        name: "Host",
        email,
        emailNormalized: email,
        verifiedAt: new Date(),
      });
      weddingId = String(new mongoose.Types.ObjectId());
      await Wedding.create({
        _id: weddingId,
        createdBy: actor.id,
        title: "Test",
        bride: { name: "A" },
        groom: { name: "B" },
        city: "Surat",
        primaryDate,
        creationKey: randomUUID(),
        creationDigest: randomUUID(),
        ...weddingDates(input.localDate),
      });
      await Membership.create({
        userId: actor.id,
        weddingId,
        role: "ADMIN",
        adminSlot: 1,
      });
    });
    afterAll(async () => {
      await mongoose.disconnect();
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME;
    });
    it("accepts full ceremony details on create and edit within the byte limit", async () => {
      function request(method: string, body: string) {
        return new Request(process.env.APP_BASE_URL + "/events", {
          method,
          headers: {
            origin: process.env.APP_BASE_URL!,
            "Content-Type": "application/json",
            "Idempotency-Key": randomUUID(),
            "X-Expected-Account-Id": actor.id,
          },
          body,
        });
      }
      const details = {
        ...input,
        name: "क".repeat(160),
        venueName: "म".repeat(160),
        dressCode: "र".repeat(160),
        address: "प".repeat(500),
        description: "व".repeat(2000),
        mapsUrl: "https://example.test/".padEnd(2048, "a"),
      };
      const body = JSON.stringify(details);
      expect(Buffer.byteLength(body)).toBeGreaterThan(8192);
      const context = { params: Promise.resolve({ weddingId }) };
      const created = await createEvent(request("POST", body), context);
      expect(created.status).toBe(201);
      const { data } = await created.json();
      const edit = { params: Promise.resolve({ weddingId, eventId: data.id }) };
      const updated = JSON.stringify({
        ...details,
        description: "न".repeat(2000),
        expectedRevision: 0,
        expectedLifecycleVersion: 1,
      }).replace(
        /[^\x00-\x7f]|[a-z]/g,
        (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
      );
      const result = await editEvent(request("PATCH", updated), edit);
      expect(result.status).toBe(200);
      expect((await result.json()).data.description).toBe("न".repeat(2000));
      const oversized = await createEvent(
        request("POST", body.padEnd(32 * 1024 + 1)),
        context,
      );
      expect(oversized.status).toBe(413);
      expect((await oversized.json()).error.code).toBe("TOO_LARGE");
    });
    it("paginates across 1970 and rejects a tampered negative timestamp", async () => {
      const earlier = {
        ...input,
        name: "Engagement",
        localDate: "1969-12-31",
        startAt: "1969-12-31T19:00:00+05:30",
        endAt: "1969-12-31T21:00:00+05:30",
      };
      await mutate(
        actor,
        weddingId,
        "",
        { action: "create", body: input },
        randomUUID(),
      );
      await mutate(
        actor,
        weddingId,
        "",
        { action: "create", body: { ...earlier, expectedLifecycleVersion: 1 } },
        randomUUID(),
      );
      const list = (cursor?: string) => {
        const url = new URL("https://example.test/events?limit=1");
        if (cursor) url.searchParams.set("cursor", cursor);
        return listEvents(new Request(url), {
          params: Promise.resolve({ weddingId }),
        });
      };
      const first = await (await list()).json();
      expect(first.data[0].name).toBe("Engagement");
      const cursor = first.meta.page.nextCursor;
      expect(cursor).toMatch(/^-\d+\./);
      const second = await (await list(cursor)).json();
      expect(second.data[0].name).toBe("Haldi");
      expect(second.meta.page.nextCursor).toBeNull();
      expect((await list(cursor.slice(1))).status).toBe(400);
    });
    it("replays a creation once, rejects stale writes and requires confirmation before immediate expiry", async () => {
      const key = randomUUID();
      const create = () =>
        mutate(actor, weddingId, "", { action: "create", body: input }, key);
      const [first, second] = await Promise.all([create(), create()]);
      expect(second).toEqual(first);
      const [event] = await schedule(weddingId);
      await changeExpense(
        actor,
        weddingId,
        "",
        {
          action: "create",
          body: {
            title: "Décor",
            category: "Venue",
            eventId: event.id,
            amountPaise: 80000,
            expenseDate: event.localDate,
          },
        },
        randomUUID(),
      );
      const linked = await Expense.findOne({
        weddingId,
        eventId: event.id,
      }).orFail();
      const expenseId = String(linked._id);
      await changeExpense(
        actor,
        weddingId,
        expenseId,
        {
          action: "addPayment",
          body: {
            expectedRevision: 0,
            amountPaise: 5000,
            payerName: "Host",
            method: "CASH",
            paymentDate: event.localDate,
          },
        },
        randomUUID(),
      );
      await changeTask(
        actor,
        weddingId,
        "",
        {
          action: "create",
          body: { title: "Confirm décor", eventId: event.id },
        },
        randomUUID(),
      );
      expect(await WeddingEvent.countDocuments({ weddingId })).toBe(1);
      expect(await Album.countDocuments({ weddingId })).toBe(1);
      expect((await Wedding.findById(weddingId))?.expiresAt.toISOString()).toBe(
        "2099-02-19T20:00:00.000Z",
      );
      await expect(
        mutate(
          { ...actor, version: 1 },
          weddingId,
          event.id,
          {
            action: "cancel",
            body: {
              expectedRevision: 0,
              expectedLifecycleVersion: 1,
              confirm: true,
            },
          },
          "",
        ),
      ).rejects.toMatchObject({ status: 401 });
      await expect(
        mutate(
          actor,
          weddingId,
          event.id,
          {
            action: "edit",
            body: {
              expectedRevision: 0,
              expectedLifecycleVersion: 0,
              name: "Old draft",
            },
          },
          "",
        ),
      ).rejects.toMatchObject({ message: "STALE_LIFECYCLE" });
      await expect(
        mutate(
          actor,
          weddingId,
          event.id,
          {
            action: "edit",
            body: {
              expectedRevision: 1,
              expectedLifecycleVersion: 1,
              name: "Old draft",
            },
          },
          "",
        ),
      ).rejects.toMatchObject({ message: "STALE_REVISION" });
      const body = {
        expectedRevision: 0,
        expectedLifecycleVersion: 1,
        confirm: true as const,
        albumAction: "KEEP_AS_CUSTOM" as const,
      };
      expect(await preview(actor, weddingId, event.id)).toMatchObject({
        affectedCounts: { tasks: 1, expenses: 1 },
        wouldExpireNow: true,
        newExpiresAt: weddingDates(primaryDate).expiresAt,
      });
      await expect(
        mutate(
          actor,
          weddingId,
          event.id,
          { action: "delete", body },
          randomUUID(),
        ),
      ).rejects.toMatchObject({ message: "CONFIRM_IMMEDIATE_EXPIRY" });
      expect(await schedule(weddingId)).toEqual([event]);
      expect(await taskBoard(weddingId)).toMatchObject([
        { eventId: event.id, revision: 0 },
      ]);
      expect((await Album.findById(event.albumId))?.kind).toBe("EVENT");
      expect((await getExpense(weddingId, expenseId)).eventId?.toString()).toBe(
        event.id,
      );
      expect(
        await mutate(
          actor,
          weddingId,
          event.id,
          { action: "delete", body: { ...body, confirmImmediateExpiry: true } },
          randomUUID(),
        ),
      ).toBeInstanceOf(WeddingAccepted);
      expect((await Wedding.findById(weddingId))?.status).toBe("DELETING");
      expect((await Album.findById(event.albumId))?.kind).toBe("CUSTOM");
      const kept = await getExpense(weddingId, expenseId);
      expect(kept.eventId).toBeUndefined();
      expect(kept.paidPaise).toBe(5000);
      expect(kept.revision).toBe(2);
      expect(await taskBoard(weddingId)).toMatchObject([
        { title: "Confirm décor", eventId: undefined, revision: 1 },
      ]);
    });
  },
);
