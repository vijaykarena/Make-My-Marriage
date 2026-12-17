import mongoose from "mongoose";
let ready: Promise<unknown> | undefined;
export async function connect() {
  const { MONGODB_URI, MONGODB_DB_NAME, AUTH_SECRET, RATE_LIMIT_HMAC_SECRET } =
    process.env;
  if (
    !MONGODB_URI ||
    !/^mongodb(\+srv)?:\/\//.test(MONGODB_URI) ||
    !MONGODB_DB_NAME ||
    !AUTH_SECRET ||
    !RATE_LIMIT_HMAC_SECRET
  )
    throw Error(
      "Configure MongoDB Atlas and the account secrets in .env.local",
    );
  ready ??= mongoose
    .connect(MONGODB_URI, {
      dbName: MONGODB_DB_NAME,
      serverSelectionTimeoutMS: 4000,
    })
    .catch((error) => {
      ready = undefined;
      throw error;
    });
  await ready;
}
