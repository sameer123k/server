import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("API health", () => {
  it("returns an API status at the root URL", async () => {
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "ok",
        service: "transport-hisab-api",
        health: "/api/health"
      }
    });
  });

  it("returns a successful health response", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "ok",
        service: "transport-hisab-api"
      }
    });
  });
});
