import mongoose from "mongoose";
import { env } from "./env";

let connectionPromise: Promise<void> | undefined;

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (mongoose.connection.readyState === 0) connectionPromise = undefined;

  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise();
    return;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(env.MONGODB_URI)
      .then(() => {
        console.log("MongoDB connected");
      })
      .catch((error: unknown) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  await connectionPromise;
}
