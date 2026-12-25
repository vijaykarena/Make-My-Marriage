import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "@/lib/db";
import { User } from "@/modules/auth/db";
import { Wedding } from "@/models/wedding";
import { Membership } from "@/models/membership";
import { Task } from "@/models/task";
import { changeTask, taskSummary } from "@/modules/tasks/service";
import { weddingDates } from "@/modules/wedding/utils";
import {
  GET as list,
  POST as create,
} from "@/app/api/v1/weddings/[weddingId]/tasks/route";
import { GET as csv } from "@/app/api/v1/weddings/[weddingId]/exports/tasks/route";

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const admin = { id: String(new mongoose.Types.ObjectId()), version: 0 };
const manager = { id: String(new mongoose.Types.ObjectId()), version: 0 };
const other = { id: String(new mongoose.Types.ObjectId()), version: 0 };
const weddingId = String(new mongoose.Types.ObjectId());
const context = { params: Promise.resolve({ weddingId }) };
vi.mock("@/modules/auth/session", () => ({ currentUser: async () => admin }));

describe.skipIf(!INVITATION_TEST_DB)(
  "shared tasks on a local replica set",
  () => {
    beforeAll(async () => {
      if (
        !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
          MONGODB_URI ?? "",
        ) ||
        !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
        MONGODB_DB_NAME !== INVITATION_TEST_DB
      )
        throw Error("Use npm run test:invitations");
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME + "_tasks";
      await connect();
      const primaryDate = "2099-02-12";
      await Wedding.create({
        _id: weddingId,
        title: "Test",
        bride: { name: "A" },
        groom: { name: "B" },
        city: "Surat",
        primaryDate,
        createdBy: admin.id,
        creationKey: randomUUID(),
        creationDigest: randomUUID(),
        ...weddingDates(primaryDate),
      });
      for (const person of [admin, manager, other]) {
        const email = person.id + "@example.test";
        await User.create({
          _id: person.id,
          name: person.id,
          email,
          emailNormalized: email,
          verifiedAt: new Date(),
        });
        await Membership.create({
          weddingId,
          userId: person.id,
          ...(person === admin
            ? { role: "ADMIN", adminSlot: 1 }
            : { role: "MANAGER" }),
        });
      }
    }, 20000);
    afterAll(async () => {
      await mongoose.disconnect();
      process.env.MONGODB_DB_NAME = MONGODB_DB_NAME;
    });
    it("gives one claimant ownership and restricts transitions to that member or an administrator", async () => {
      const input = {
        title: "Arrange transport",
        dueAt: "2000-01-01T12:00:00Z",
      };
      const key = randomUUID();
      const add = () =>
        changeTask(
          admin,
          weddingId,
          "",
          { action: "create", body: input },
          key,
        );
      expect(await add()).toEqual(await add());
      const row = await Task.findOne({
        weddingId,
        title: input.title,
      }).orFail();
      const id = String(row._id);
      const claim = (actor: typeof admin) =>
        changeTask(actor, weddingId, id, { action: "claim", body: {} }, "");
      const attempts = await Promise.allSettled([claim(manager), claim(other)]);
      expect(
        attempts.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        attempts.find((result) => result.status === "rejected"),
      ).toMatchObject({ reason: { message: "TASK_ALREADY_CLAIMED" } });
      const owner = attempts[0].status === "fulfilled" ? manager : other;
      const loser = owner === manager ? other : manager;
      expect(await claim(owner)).toMatchObject({
        claimedBy: owner.id,
        revision: 1,
      });
      await expect(
        changeTask(
          loser,
          weddingId,
          id,
          { action: "complete", body: { expectedRevision: 1 } },
          "",
        ),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        changeTask(
          owner,
          weddingId,
          id,
          { action: "release", body: { expectedRevision: 0 } },
          "",
        ),
      ).rejects.toMatchObject({ message: "STALE_REVISION" });
      expect(
        await changeTask(
          admin,
          weddingId,
          id,
          { action: "complete", body: { expectedRevision: 1 } },
          "",
        ),
      ).toMatchObject({
        claimedBy: owner.id,
        completedBy: admin.id,
        overdue: false,
      });
      expect(
        await changeTask(
          owner,
          weddingId,
          id,
          { action: "reopen", body: { expectedRevision: 2 } },
          "",
        ),
      ).toMatchObject({
        status: "AVAILABLE",
        claimedBy: null,
        completedAt: null,
        overdue: true,
      });
      await claim(owner);
      expect(
        await changeTask(
          owner,
          weddingId,
          id,
          { action: "release", body: { expectedRevision: 4 } },
          "",
        ),
      ).toMatchObject({ status: "AVAILABLE", claimedBy: null });
    });
    it("imports only missing checklist items across concurrent requests", async () => {
      const request = {
        action: "import" as const,
        body: {
          templateId: "indian-wedding" as const,
          version: 1 as const,
          itemKeys: ["venue", "guests"] as ("venue" | "guests")[],
        },
      };
      const results = await Promise.all(
        [admin, manager].map((actor) =>
          changeTask(actor, weddingId, "", request, randomUUID()),
        ),
      );
      expect(results).toContainEqual(
        expect.objectContaining({ createdCount: 2, skippedCount: 0 }),
      );
      expect(results).toContainEqual(
        expect.objectContaining({ createdCount: 0, skippedCount: 2 }),
      );
      expect(
        await Task.countDocuments({
          weddingId,
          templateKey: { $exists: true },
        }),
      ).toBe(2);
    });
    const url = process.env.APP_BASE_URL + "/tasks";
    const post = (body: object) =>
      create(
        new Request(url, {
          method: "POST",
          headers: {
            origin: process.env.APP_BASE_URL!,
            "Content-Type": "application/json",
            "Idempotency-Key": randomUUID(),
            "X-Expected-Account-Id": admin.id,
          },
          body: JSON.stringify(body),
        }),
        context,
      );
    it("rejects manual assignment, checks event scope and protects CSV cells", async () => {
      expect(
        (await post({ title: "Assign", claimedBy: manager.id })).status,
      ).toBe(422);
      expect(
        (
          await post({
            title: "Wrong event",
            eventId: String(new mongoose.Types.ObjectId()),
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await post({
            title: "=1+2",
            subtasks: [{ title: "Call the driver" }],
          })
        ).status,
      ).toBe(201);
      const first = await (
        await list(new Request(url + "?limit=1"), context)
      ).json();
      const next = await (
        await list(
          new Request(url + "?limit=1&cursor=" + first.meta.page.nextCursor),
          context,
        )
      ).json();
      expect(next.data[0].id).not.toEqual(first.data[0].id);
      expect(await (await csv(new Request(url), context)).text()).toContain(
        '"\'=1+2"',
      );
      expect(await taskSummary(weddingId)).toMatchObject({
        total: 4,
        overdue: 1,
        completed: 0,
      });
    });
    it("accepts a full task with escaped titles and bounds oversized requests", async () => {
      const title = "A" + "\u0001".repeat(159);
      const body = {
        title,
        description: "B" + "\u0001".repeat(1999),
        subtasks: Array.from({ length: 50 }, () => ({ title })),
      };
      expect(Buffer.byteLength(JSON.stringify(body))).toBeGreaterThan(8192);
      const response = await post(body);
      expect(response.status).toBe(201);
      const { data } = await response.json();
      expect(data.subtasks).toHaveLength(50);
      expect(data.subtasks[49].title).toBe(title);
      const oversized = await post({ title: "A".repeat(64 * 1024) });
      expect(oversized.status).toBe(413);
      expect((await oversized.json()).error.code).toBe("TOO_LARGE");
    });
  },
);
