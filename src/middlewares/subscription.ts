import { NextFunction, Request, Response } from "express";
import { Subscription } from "../models/Subscription";
import { AppError } from "../utils/AppError";

export async function requireActiveSubscription(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.auth?.tenantId) throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    const subscription = await Subscription.findOne({ tenantId: req.auth.tenantId });
    if (!subscription) throw new AppError(403, "Subscription not found", "SUBSCRIPTION_NOT_FOUND");
    if (subscription.expiresAt <= new Date()) {
      if (subscription.status !== "expired") {
        subscription.status = "expired";
        await subscription.save();
      }
      throw new AppError(402, "Your subscription has expired. Please select a plan and make payment to continue using our services.", "SUBSCRIPTION_EXPIRED");
    }
    if (!["trial", "active"].includes(subscription.status)) {
      throw new AppError(402, "Your subscription is not active. Please select a plan and make payment to continue.", "SUBSCRIPTION_INACTIVE");
    }
    req.subscription = {
      id: String(subscription._id),
      status: subscription.status as "trial" | "active",
      planId: subscription.planId ? String(subscription.planId) : null,
      billingCycle: subscription.billingCycle,
      startAt: subscription.startAt,
      expiresAt: subscription.expiresAt,
      truckLimit: subscription.truckLimit
    };
    next();
  } catch (error) {
    next(error);
  }
}
