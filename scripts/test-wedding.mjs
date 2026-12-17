// Isolated test server for the production build. No credentials from .env.local are needed.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";
import mongoose from "mongoose";
import argon2 from "argon2";

async function freePort() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

const folder = await mkdtemp(join(tmpdir(), "mmm-workspace-"));
const dbPort = await freePort();
const address = "127.0.0.1:" + dbPort;
const uri = "mongodb://" + address;
const name = "wedding_test_" + randomUUID().replaceAll("-", "");
const replica = "test" + randomUUID().replaceAll("-", "");
const dbProcess = spawn(
  "mongod",
  [
    "--dbpath",
    folder,
    "--replSet",
    replica,
    "--bind_ip",
    "127.0.0.1",
    "--port",
    String(dbPort),
    "--logpath",
    join(folder, "test.log"),
  ],
  { stdio: "inherit" },
);
dbProcess.on("error", () => console.error("Test setup needs mongod on PATH."));
const client = new mongoose.mongo.MongoClient(uri + "/?directConnection=true", {
  serverSelectionTimeoutMS: 15000,
});
let server;
async function stop(proc) {
  if (!proc || !proc.pid || proc.exitCode !== null || proc.signalCode !== null)
    return;
  const exit = once(proc, "exit");
  proc.kill();
  await exit;
}
try {
  await client.connect();
  const admin = client.db("admin");
  if ((await admin.command({ serverStatus: 1 })).pid !== dbProcess.pid)
    throw Error("Unexpected MongoDB process");
  await admin.command({
    replSetInitiate: { _id: replica, members: [{ _id: 0, host: address }] },
  });
  for (let i = 0; i < 60; i++) {
    if ((await admin.command({ hello: 1 })).isWritablePrimary) break;
    await delay(250);
  }
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const password = randomUUID();
  const db = client.db(name);
  const passwordHash = await argon2.hash(password);
  const people = ["riya", "aarav", "maya", "anil", "expired", "deleting"];
  const users = await db.collection("users").insertMany(
    people.map((person) => ({
      name: person === "riya" ? "Riya Patel" : "Aarav Shah",
      email: person + "@example.test",
      emailNormalized: person + "@example.test",
      passwordHash,
      verifiedAt: new Date(),
      status: "ACTIVE",
      sessionVersion: 0,
      writeFence: 0,
    })),
  );
  const fixtureIds = {};
  for (const person of ["expired", "deleting"]) {
    const userId = users.insertedIds[people.indexOf(person)];
    const { insertedId: weddingId } = await db
      .collection("weddings")
      .insertOne({
        status: person === "expired" ? "ACTIVE" : "DELETING",
        expiresAt: new Date(
          Date.now() + (person === "expired" ? -86400000 : 86400000),
        ),
      });
    await db
      .collection("memberships")
      .insertOne({ userId, weddingId, role: "MANAGER" });
    fixtureIds["TEST_" + person.toUpperCase() + "_ID"] = String(weddingId);
  }
  const env = {
    ...process.env,
    MONGODB_URI: uri + "/?replicaSet=" + replica,
    MONGODB_DB_NAME: name,
    AUTH_SECRET: randomUUID(),
    RATE_LIMIT_HMAC_SECRET: randomUUID(),
    APP_BASE_URL: origin,
    NEXTAUTH_URL: origin,
    NEXTAUTH_URL_INTERNAL: origin,
    EMAIL_ENABLED: "false",
    MAX_ACTIVE_WEDDINGS: "2",
    BREVO_API_KEY: "",
    BREVO_SENDER_EMAIL: "",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { env, stdio: "inherit" },
  );
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error("Test server unavailable");
    if (
      await fetch(origin)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(300);
  }
  const test = spawn(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "--reporter=line",
      "--workers=1",
    ],
    {
      env: {
        ...env,
        ...fixtureIds,
        WEDDING_TEST_URL: origin,
        WEDDING_TEST_PASSWORD: password,
      },
      stdio: "inherit",
    },
  );
  const [code] = await once(test, "exit");
  if (code !== 0) process.exitCode = 1;
} finally {
  await stop(server);
  await client.close();
  await stop(dbProcess);
  await rm(folder, { recursive: true, force: true, maxRetries: 4 });
}
