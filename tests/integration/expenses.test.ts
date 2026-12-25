import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "@/lib/db";
import { User } from "@/modules/auth/db";
import { Wedding } from "@/models/wedding";
import { Membership } from "@/models/membership";
import { weddingDates } from "@/modules/wedding/utils";
import {
  GET as list,
  POST as create,
} from "@/app/api/v1/weddings/[weddingId]/expenses/route";
import { GET as summary } from "@/app/api/v1/weddings/[weddingId]/expenses/summary/route";
import { POST as add } from "@/app/api/v1/weddings/[weddingId]/expenses/[expenseId]/payments/route";
import {
  PATCH as change,
  DELETE as remove,
} from "@/app/api/v1/weddings/[weddingId]/expenses/[expenseId]/payments/[paymentId]/route";
import {
  PATCH as edit,
  DELETE as destroy,
} from "@/app/api/v1/weddings/[weddingId]/expenses/[expenseId]/route";
import { GET as csv } from "@/app/api/v1/weddings/[weddingId]/exports/expenses/route";
import { saveVendor } from "@/modules/expenses/service";

const { INVITATION_TEST_DB, MONGODB_DB_NAME, MONGODB_URI } = process.env;
const actor = { id: String(new mongoose.Types.ObjectId()), version: 0 };
const weddingId = String(new mongoose.Types.ObjectId());
const context = (expenseId?: string, paymentId?: string) => ({
  params: Promise.resolve({ weddingId, expenseId, paymentId }),
});
vi.mock("@/modules/auth/session", () => ({ currentUser: async () => actor }));
const url = process.env.APP_BASE_URL + "/expenses";
function request(body: object, key = randomUUID(), method = "POST") {
  return new Request(url, {
    method,
    headers: {
      origin: process.env.APP_BASE_URL!,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      "X-Expected-Account-Id": actor.id,
    },
    body: JSON.stringify(body),
  });
}
const input = {
  title: "Venue",
  amountPaise: 8000000,
  category: "Venue",
  expenseDate: "2026-12-01",
};
const payment = {
  amountPaise: 2000000,
  method: "UPI",
  payerName: "Priya",
  paymentDate: "2026-12-02",
  expectedRevision: 0,
};
describe.skipIf(!INVITATION_TEST_DB)("expenses on a local replica set", () => {
  beforeAll(async () => {
    if (
      !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=test\w+$/.test(
        MONGODB_URI ?? "",
      ) ||
      !/^wedding_test_[a-f0-9]{32}$/.test(INVITATION_TEST_DB ?? "") ||
      MONGODB_DB_NAME !== INVITATION_TEST_DB
    )
      throw Error("Use npm run test:invitations");
    process.env.MONGODB_DB_NAME = MONGODB_DB_NAME + "_expenses";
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
  }, 20000);
  afterAll(async () => {
    await mongoose.disconnect();
    process.env.MONGODB_DB_NAME = MONGODB_DB_NAME;
  });
  it("recalculates after installments, corrections and removals and guards retries", async () => {
    const vendor = await saveVendor(actor, weddingId, "Lotus Hall", "Venue");
    const expense = (
      await (
        await create(request({ ...input, vendorId: vendor.id }), context())
      ).json()
    ).data;
    const id = expense.id;
    const key = randomUUID();
    const record = () => add(request(payment, key), context(id));
    const first = await (await record()).json();
    expect((await (await record()).json()).data).toEqual(first.data);
    expect(
      (await add(request({ ...payment, amountPaise: 1 }, key), context(id)))
        .status,
    ).toBe(409);
    const second = await (
      await add(
        request({ ...payment, amountPaise: 3000000, expectedRevision: 1 }),
        context(id),
      )
    ).json();
    expect(second.data.expense).toMatchObject({
      paidPaise: 5000000,
      outstandingPaise: 3000000,
      paymentStatus: "PARTIAL",
      revision: 2,
    });
    const totals = (
      await (
        await summary(new Request(url + "?vendorId=" + vendor.id), context())
      ).json()
    ).data;
    expect(totals.byVendor[0]).toMatchObject({
      label: "Lotus Hall",
      totals: { paidPaise: 5000000, outstandingPaise: 3000000 },
    });
    expect(
      (
        await edit(
          request(
            { amountPaise: 4999999, expectedRevision: 2 },
            randomUUID(),
            "PATCH",
          ),
          context(id),
        )
      ).status,
    ).toBe(422);
    const paymentContext = context(id, second.data.payment.id);
    const corrected = await change(
      request(
        { amountPaise: 2500000, expectedRevision: 2 },
        randomUUID(),
        "PATCH",
      ),
      paymentContext,
    );
    expect((await corrected.json()).data).toMatchObject({
      paidPaise: 4500000,
      outstandingPaise: 3500000,
    });
    const removed = await remove(
      request({ expectedRevision: 3, confirm: true }, randomUUID(), "DELETE"),
      paymentContext,
    );
    expect((await removed.json()).data).toMatchObject({
      paidPaise: 2000000,
      outstandingPaise: 6000000,
    });
    expect(
      (
        await destroy(
          request(
            { expectedRevision: 4, confirm: true },
            randomUUID(),
            "DELETE",
          ),
          context(id),
        )
      ).status,
    ).toBe(204);
  });
  it("rejects invalid amounts and foreign references and serializes competing payments", async () => {
    for (const body of [
      { amountPaise: -1 },
      { amountPaise: 0.5 },
      { paidPaise: 1 },
      { vendorId: String(new mongoose.Types.ObjectId()) },
    ]) {
      expect(
        (await create(request({ ...input, ...body }), context())).status,
      ).toBe(422);
    }
    const id = (await (await create(request(input), context())).json()).data.id;
    expect(
      (await add(request({ ...payment, amountPaise: 8000001 }), context(id)))
        .status,
    ).toBe(422);
    const results = await Promise.all(
      [1, 2].map(() =>
        add(request({ ...payment, amountPaise: 8000000 }), context(id)),
      ),
    );
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    const saved = await results.find((res) => res.ok)!.json();
    expect(saved.data.expense).toMatchObject({
      paidPaise: 8000000,
      outstandingPaise: 0,
      paymentStatus: "PAID",
    });
  });
  it("paginates matching expenses and exports one formula-safe row per payment", async () => {
    const name = "=Venue [East]";
    const id = (
      await (await create(request({ ...input, title: name }), context())).json()
    ).data.id;
    await add(request(payment), context(id));
    await add(request({ ...payment, expectedRevision: 1 }), context(id));
    const zero = await (
      await create(
        request({ ...input, title: "Free", amountPaise: 0 }),
        context(),
      )
    ).json();
    expect(zero.data.paymentStatus).toBe("PAID");
    const first = await (
      await list(new Request(url + "?limit=1"), context())
    ).json();
    const next = await (
      await list(
        new Request(url + "?limit=1&cursor=" + first.meta.page.nextCursor),
        context(),
      )
    ).json();
    expect(next.data[0].id).not.toEqual(first.data[0].id);
    const response = await csv(
      new Request(url + "?q=%5BEast%5D&paymentStatus=PARTIAL"),
      context(),
    );
    const rows = (await response.text()).split("\r\n");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain("'=Venue [East]");
    expect(rows[2]).toContain("Priya");
  });
});
