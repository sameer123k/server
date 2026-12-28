import { describe, expect, it } from "vitest";
import { parseEnvironment } from "./env";

const productionConfig = {
  NODE_ENV: "production",
  CLIENT_URL: "https://client.example.com/",
  MONGODB_URI: "mongodb+srv://user:password@cluster.example.mongodb.net/app",
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40)
};

describe("production environment", () => {
  it("normalizes the client URL to its origin", () => {
    expect(parseEnvironment(productionConfig).CLIENT_URL).toBe("https://client.example.com");
  });

  it("rejects a local frontend origin in production", () => {
    expect(() => parseEnvironment({
      ...productionConfig,
      CLIENT_URL: "http://localhost:5173"
    })).toThrow("CLIENT_URL must use the deployed frontend origin");
  });

  it("rejects missing production database settings", () => {
    expect(() => parseEnvironment({
      NODE_ENV: "production",
      CLIENT_URL: productionConfig.CLIENT_URL,
      JWT_ACCESS_SECRET: productionConfig.JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: productionConfig.JWT_REFRESH_SECRET
    })).toThrow("MONGODB_URI is required in production");
  });

  it("rejects weak, placeholder, or reused production JWT secrets", () => {
    expect(() => parseEnvironment({
      ...productionConfig,
      JWT_ACCESS_SECRET: "short"
    })).toThrow("JWT_ACCESS_SECRET is shorter than 32 characters");
    expect(() => parseEnvironment({
      ...productionConfig,
      JWT_ACCESS_SECRET: "replace-with-a-real-access-secret-that-is-at-least-32-chars"
    })).toThrow("JWT_ACCESS_SECRET is a placeholder");
    expect(() => parseEnvironment({
      ...productionConfig,
      JWT_REFRESH_SECRET: productionConfig.JWT_ACCESS_SECRET
    })).toThrow("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");
  });
});
