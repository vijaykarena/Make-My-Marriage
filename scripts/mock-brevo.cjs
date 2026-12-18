// Loaded only by the isolated email browser test.
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (url.hostname !== "api.brevo.com") return originalFetch(input, options);
  const message = JSON.parse(options.body);
  if (!message.to.every(({ email }) => email.endsWith("@example.test")))
    throw Error("The Brevo test accepts synthetic recipients only");
  const { appendFile, readFile, unlink } = await import("node:fs/promises");
  const mailbox = process.env.WEDDING_TEST_MAILBOX;
  const hold = await readFile(mailbox + ".hold-next", "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (hold) {
    await unlink(mailbox + ".hold-next");
    const { setTimeout: delay } = await import("node:timers/promises");
    for (let i = 0; i < 400; i++) {
      const released = await unlink(mailbox + ".release-" + hold)
        .then(() => true)
        .catch((error) => {
          if (error.code !== "ENOENT") throw error;
          return false;
        });
      if (released) break;
      if (i === 399)
        throw Error("Timed out waiting for the simulated delivery");
      await delay(250);
    }
    if (hold === "older") return new Response(null, { status: 400 });
  }
  const reject = await unlink(mailbox + ".reject-next")
    .then(() => true)
    .catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return false;
    });
  if (reject) return new Response(null, { status: 400 });
  await appendFile(mailbox, JSON.stringify(message) + "\n");
  return Response.json({ messageId: "isolated-test" }, { status: 201 });
};
