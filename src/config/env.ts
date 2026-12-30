import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().trim().url().transform((value) => new URL(value).origin).optional(),
  SUPER_ADMIN_CLIENT_URL: z.string().trim().url().transform((value) => new URL(value).origin).optional(),
  MONGODB_URI: z.string().trim().min(1).refine(
    (value) => /^mongodb(?:\+srv)?:\/\//.test(value),
    "MONGODB_URI must be a MongoDB connection string"
  ).optional(),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  JWT_ACCESS_SECRET: z.string().trim().min(1).optional(),
  JWT_REFRESH_SECRET: z.string().trim().min(1).optional(),
  SUPER_ADMIN_EMAIL: z.string().trim().email().optional(),
  SUPER_ADMIN_PASSWORD_HASH: z.string().trim().optional(),
  SUPER_ADMIN_RECOVERY_CODE: z.string().trim().min(32).optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional()
});

export function parseEnvironment(source: Record<string, string | undefined>) {
  const parsed = schema.parse(source);
  const isProduction = parsed.NODE_ENV === "production";
  const accessSecret = getSecret(
    parsed.JWT_ACCESS_SECRET,
    "JWT_ACCESS_SECRET",
    "development-access-secret-change-before-production",
    isProduction
  );
  const refreshSecret = getSecret(
    parsed.JWT_REFRESH_SECRET,
    "JWT_REFRESH_SECRET",
    "development-refresh-secret-change-before-production",
    isProduction
  );

  if (isProduction && accessSecret === refreshSecret) {
    throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production");
  }

  const mongoUri = parsed.MONGODB_URI || (
    isProduction
      ? requiredProductionValue("MONGODB_URI")
      : "mongodb://127.0.0.1:27017/transport-hisab"
  );
  const clientUrl = parsed.CLIENT_URL || (
    isProduction
      ? requiredProductionValue("CLIENT_URL")
      : "http://localhost:5173"
  );
  const superAdminClientUrl = parsed.SUPER_ADMIN_CLIENT_URL || clientUrl;
  const clientHostname = new URL(clientUrl).hostname;
  if (isProduction && (clientHostname === "localhost" || clientHostname === "127.0.0.1")) {
    throw new Error("CLIENT_URL must use the deployed frontend origin in production");
  }

  return {
    ...parsed,
    CLIENT_URL: clientUrl,
    SUPER_ADMIN_CLIENT_URL: superAdminClientUrl,
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: accessSecret,
    JWT_REFRESH_SECRET: refreshSecret
  };
}

function getSecret(value: string | undefined, name: string, developmentValue: string, isProduction: boolean) {
  if (!isProduction) return value || developmentValue;
  if (!value || value.length < 32 || /^(replace-with|change-me|your-)/i.test(value)) {
    const problem = !value
      ? "is missing"
      : /^(replace-with|change-me|your-)/i.test(value)
        ? "is a placeholder"
        : "is shorter than 32 characters";
    throw new Error(
      `${name} ${problem}. Set ${name} in the Vercel project Environment Variables with a unique, non-placeholder secret of at least 32 characters, then redeploy`
    );
  }
  return value;
}

function requiredProductionValue(name: string): never {
  throw new Error(`${name} is required in production`);
}

export const env = parseEnvironment(process.env);
