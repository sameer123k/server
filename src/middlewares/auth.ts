import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { Membership } from "../models/Membership";
import { User } from "../models/User";
import { UserSession } from "../models/UserSession";
import { AppError } from "../utils/AppError";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        tenantId: string;
        role: "owner" | "admin" | "accountant" | "manager" | "viewer";
      };
      subscription?: {
        id: string;
        status: "trial" | "active" | "expired" | "suspended" | "cancelled";
        planId: string | null;
        billingCycle: "monthly" | "yearly";
        startAt: Date;
        expiresAt: Date;
        truckLimit: number;
      };
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.accessToken;
    if (!token) throw new AppError(401, "Authentication required", "UNAUTHORIZED");

    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      sub: string;
      tenantId: string;
    };

    const membership = await Membership.findOne({
      userId: payload.sub,
      tenantId: payload.tenantId,
      isActive: true
    }).lean();

    if (!membership) throw new AppError(403, "Membership is not active", "FORBIDDEN");
    const user = await User.findById(payload.sub).select("isActive accountStatus").lean();
    if (!user || !user.isActive || user.accountStatus === "blocked" || user.accountStatus === "inactive") {
      throw new AppError(403, "Account is not active", "ACCOUNT_INACTIVE");
    }
    await User.updateOne(
      { _id: payload.sub },
      { lastActivityAt: new Date() }
    );
    await UserSession.updateMany(
      { userId: payload.sub, revokedAt: { $exists: false } },
      { lastSeenAt: new Date() }
    );

    req.auth = {
      userId: payload.sub,
      tenantId: payload.tenantId,
      role: membership.role
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(new AppError(403, "You do not have permission for this action", "FORBIDDEN"));
    }
    next();
  };
}
