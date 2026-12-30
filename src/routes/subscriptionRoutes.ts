import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../middlewares/auth";
import { Subscription } from "../models/Subscription";
import { SubscriptionPlan } from "../models/SubscriptionPlan";
import { SubscriptionHistory } from "../models/SubscriptionHistory";
import { PaymentRequest } from "../models/PaymentRequest";
import { PaymentSettings } from "../models/PaymentSettings";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import { UserNotification } from "../models/UserNotification";

const router = Router();
router.use(requireAuth);

router.get("/plans", async (_req, res, next) => {
  try {
    const plans = await SubscriptionPlan.find({ active: true, truckMax: { $lte: 50 } }).sort({ sortOrder: 1 }).lean();
    return success(res, plans.map((plan) => ({
      ...plan,
      features: plan.features?.length ? plan.features : [
        "Vehicle Management",
        "Trip Management",
        "Calculation Management",
        "Driver Management",
        "Transporter Management",
        "Trip Calculator",
        "Profit & Loss Calculation",
        "Balance Management",
        "Profile Settings",
        "Support System"
      ]
    })));
  } catch (error) {
    next(error);
  }
});

router.get("/payment-settings", async (_req, res, next) => {
  try {
    const settings = await PaymentSettings.findOne().sort({ updatedAt: -1 }).lean();
    return success(res, settings || {
      merchantName: "Transport Hisab",
      paymentMethod: "upi",
      upiId: "",
      qrCodeUrl: "",
      paymentInstructions: ""
    });
  } catch (error) {
    next(error);
  }
});

router.get("/state", async (req, res, next) => {
  try {
    let subscription = await Subscription.findOne({ tenantId: req.auth!.tenantId });
    if (!subscription) {
      const now = new Date();
      subscription = await Subscription.create({
        tenantId: req.auth!.tenantId,
        status: "trial",
        startAt: now,
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        trialUsed: true,
        truckLimit: 5
      });
    }
    if (subscription.expiresAt <= new Date() && subscription.status !== "expired") {
      subscription.status = "expired";
      await subscription.save();
    }
    const [plan, paymentSettings, history] = await Promise.all([
      subscription.planId ? SubscriptionPlan.findById(subscription.planId).lean() : null,
      PaymentSettings.findOne().sort({ updatedAt: -1 }).lean(),
      SubscriptionHistory.find({ tenantId: req.auth!.tenantId }).sort({ createdAt: -1 }).limit(20).lean()
    ]);
    const now = Date.now();
    return success(res, {
      subscription,
      plan,
      paymentSettings,
      history,
      remainingMilliseconds: Math.max(0, subscription.expiresAt.getTime() - now),
      serverNow: new Date(now)
    });
  } catch (error) {
    next(error);
  }
});

router.post("/payments", async (req, res, next) => {
  try {
    const input = z.object({
      planId: z.string().refine((value) => mongoose.isValidObjectId(value), "Invalid plan"),
      billingCycle: z.enum(["monthly", "yearly"]),
      utr: z.string().trim().max(80).default(""),
      screenshotUrl: z.string().trim().max(700000).default("")
    }).parse(req.body);
    const paymentSettings = await PaymentSettings.findOne().sort({ updatedAt: -1 }).lean();
    const paymentMethod = paymentSettings?.paymentMethod || "upi";
    if (paymentMethod === "upi" && input.utr.length < 6) {
      throw new AppError(400, "A valid UTR is required for UPI payments", "UTR_REQUIRED");
    }
    if (paymentMethod === "qr" && !input.screenshotUrl) {
      throw new AppError(400, "A payment screenshot is required for QR payments", "SCREENSHOT_REQUIRED");
    }
    const plan = await SubscriptionPlan.findOne({ _id: input.planId, active: true });
    if (!plan) throw new AppError(404, "Subscription plan not found", "PLAN_NOT_FOUND");
    const existing = input.utr ? await PaymentRequest.findOne({ utr: input.utr }) : null;
    if (existing) throw new AppError(409, "This transaction reference has already been submitted", "DUPLICATE_TRANSACTION");
    const baseAmount = input.billingCycle === "monthly" ? plan.monthlyPrice : plan.yearlyPrice;
    const discount = input.billingCycle === "monthly" ? plan.discounts?.monthly : plan.discounts?.yearly;
    const amount = Math.round(baseAmount * (1 - (discount || 0) / 100));
    const request = await PaymentRequest.create({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      planId: plan._id,
      billingCycle: input.billingCycle,
      amount,
      ...(paymentMethod === "upi"
        ? { utr: input.utr }
        : { screenshotUrl: input.screenshotUrl }),
      status: "under_review"
    });
    await SubscriptionHistory.create({
      tenantId: req.auth!.tenantId,
      subscriptionId: (await Subscription.findOne({ tenantId: req.auth!.tenantId }))!._id,
      action: "PAYMENT_SUBMITTED",
      toStatus: "under_review",
      planId: plan._id,
      actorType: "user",
      actorId: req.auth!.userId,
      details: { paymentRequestId: request._id, amount, billingCycle: input.billingCycle, utr: input.utr }
    });
    return success(res, request, 201);
  } catch (error) {
    next(error);
  }
});

router.get("/payments", async (req, res, next) => {
  try {
    const items = await PaymentRequest.find({ tenantId: req.auth!.tenantId })
      .populate("planId", "name truckMin truckMax")
      .sort({ createdAt: -1 })
      .lean();
    return success(res, items);
  } catch (error) {
    next(error);
  }
});

router.get("/notifications", async (req, res, next) => {
  try {
    const items = await UserNotification.find({ tenantId: req.auth!.tenantId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return success(res, items);
  } catch (error) {
    next(error);
  }
});

export default router;
