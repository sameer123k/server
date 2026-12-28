import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid request data", details: error.flatten() }
    });
  }

  if (error instanceof AppError) {
    return res.status(error.statusCode).json({
      success: false,
      error: { code: error.code, message: error.message }
    });
  }

  if (
    (error instanceof Error && ["MongoServerSelectionError", "MongooseServerSelectionError"].includes(error.name)) ||
    (typeof error === "object" && error !== null && "code" in error && error.code === "ECONNREFUSED")
  ) {
    return res.status(503).json({
      success: false,
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Database service is unavailable. Please start or configure MongoDB and try again."
      }
    });
  }

  console.error(error);
  return res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: process.env.NODE_ENV === "production"
        ? "An unexpected server error occurred"
        : error instanceof Error ? error.message : "An unexpected server error occurred"
    }
  });
}
