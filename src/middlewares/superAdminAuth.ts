import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { SuperAdmin } from "../models/SuperAdmin";
import { AppError } from "../utils/AppError";

declare global {
  namespace Express {
    interface Request {
      superAdmin?: { id: string; email: string };
    }
  }
}

export async function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.superAccessToken;
    if (!token) throw new AppError(401, "Super admin authentication required", "UNAUTHORIZED");
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as { sub: string; kind?: string };
    if (payload.kind !== "super-admin") throw new AppError(403, "Forbidden", "FORBIDDEN");
    const admin = await SuperAdmin.findById(payload.sub).lean();
    if (!admin || !admin.isActive) throw new AppError(403, "Super admin account is inactive", "FORBIDDEN");
    req.superAdmin = { id: String(admin._id), email: admin.email };
    next();
  } catch (error) {
    next(error);
  }
}
