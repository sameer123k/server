import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional()
});

const parsed = schema.parse(process.env);

export const env = {
  ...parsed,
  MONGODB_URI:
    parsed.MONGODB_URI ??
    (parsed.NODE_ENV === "production"
      ? (() => { throw new Error("MONGODB_URI is required in production"); })()
      : "mongodb://127.0.0.1:27017/transport-hisab"),
  JWT_ACCESS_SECRET:
    parsed.JWT_ACCESS_SECRET ??
    (parsed.NODE_ENV === "production"
      ? (() => { throw new Error("JWT_ACCESS_SECRET is required in production"); })()
      : "development-access-secret-change-before-production"),
  JWT_REFRESH_SECRET:
    parsed.JWT_REFRESH_SECRET ??
    (parsed.NODE_ENV === "production"
      ? (() => { throw new Error("JWT_REFRESH_SECRET is required in production"); })()
      : "development-refresh-secret-change-before-production")
};
