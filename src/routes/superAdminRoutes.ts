import { Router } from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { env } from "../config/env";
import { requireSuperAdmin } from "../middlewares/superAdminAuth";
import { Announcement } from "../models/Announcement";
import { AuditLog } from "../models/AuditLog";
import { LoginActivity } from "../models/LoginActivity";
import { Maintenance } from "../models/Maintenance";
import { Membership } from "../models/Membership";
import { SuperAdmin } from "../models/SuperAdmin";
import { User } from "../models/User";
import { UserSession } from "../models/UserSession";
import { Business } from "../models/Business";
import { Driver } from "../models/Driver";
import { Transporter } from "../models/Transporter";
import { Trip } from "../models/Trip";
import { Vehicle } from "../models/Vehicle";
import { SoftwareSettings } from "../models/SoftwareSettings";
import { AdminNotification } from "../models/AdminNotification";
import { BlockedLoginEmail } from "../models/BlockedLoginEmail";
import { Subscription } from "../models/Subscription";
import { SubscriptionPlan } from "../models/SubscriptionPlan";
import { PaymentRequest } from "../models/PaymentRequest";
import { PaymentSettings } from "../models/PaymentSettings";
import { SubscriptionHistory } from "../models/SubscriptionHistory";
import { UserNotification } from "../models/UserNotification";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

router.post("/auth/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    let admin = await SuperAdmin.findOne({ email: input.email.toLowerCase() }).select("+passwordHash");
    if (!admin && env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD_HASH &&
      input.email.toLowerCase() === env.SUPER_ADMIN_EMAIL.toLowerCase()) {
      admin = await SuperAdmin.create({
        name: "Software Owner",
        email: env.SUPER_ADMIN_EMAIL,
        passwordHash: env.SUPER_ADMIN_PASSWORD_HASH
      });
      admin = await SuperAdmin.findById(admin._id).select("+passwordHash");
    }
    if (!admin || !admin.isActive || !(await bcrypt.compare(input.password, admin.passwordHash))) {
      throw new AppError(401, "Invalid owner credentials", "INVALID_CREDENTIALS");
    }
    const accessToken = jwt.sign(
      { sub: String(admin._id), kind: "super-admin" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m", issuer: "transport-hisab" }
    );
    const refreshToken = jwt.sign(
      { sub: String(admin._id), kind: "super-admin", nonce: crypto.randomUUID() },
      env.JWT_REFRESH_SECRET,
      { expiresIn: "7d", issuer: "transport-hisab" }
    );
    admin.refreshTokenHash = crypto.createHash("sha256").update(refreshToken).digest("hex");
    await admin.save();
    setCookies(res, accessToken, refreshToken);
    return success(res, { admin: { id: admin._id, name: admin.name, email: admin.email } });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/recover", async (req, res, next) => {
  try {
    const input = z.object({
      email: z.string().trim().email(),
      recoveryCode: z.string().trim().min(32),
      newPassword: z.string().min(8)
    }).parse(req.body);
    if (!env.SUPER_ADMIN_RECOVERY_CODE ||
      input.recoveryCode !== env.SUPER_ADMIN_RECOVERY_CODE) {
      throw new AppError(401, "Invalid recovery code", "INVALID_RECOVERY_CODE");
    }
    const admin = await SuperAdmin.findOne({ email: input.email.toLowerCase() })
      .select("+passwordHash +refreshTokenHash");
    if (!admin || !admin.isActive) {
      throw new AppError(401, "Invalid recovery request", "INVALID_RECOVERY_REQUEST");
    }
    admin.passwordHash = await bcrypt.hash(input.newPassword, 12);
    admin.refreshTokenHash = undefined;
    await admin.save();
    clearCookies(res);
    return success(res, { recovered: true });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/refresh", async (req, res, next) => {
  try {
    const token = req.cookies?.superRefreshToken;
    if (!token) throw new AppError(401, "Session expired", "UNAUTHORIZED");
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as { sub: string; kind?: string };
    if (payload.kind !== "super-admin") throw new AppError(401, "Session expired", "UNAUTHORIZED");
    const admin = await SuperAdmin.findById(payload.sub).select("+refreshTokenHash");
    if (!admin || !admin.refreshTokenHash ||
      admin.refreshTokenHash !== crypto.createHash("sha256").update(token).digest("hex")) {
      throw new AppError(401, "Session expired", "UNAUTHORIZED");
    }
    const accessToken = jwt.sign(
      { sub: String(admin._id), kind: "super-admin" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m", issuer: "transport-hisab" }
    );
    setCookies(res, accessToken, token);
    return success(res, { refreshed: true });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/logout", requireSuperAdmin, async (req, res, next) => {
  try {
    await SuperAdmin.updateOne({ _id: req.superAdmin!.id }, { $unset: { refreshTokenHash: 1 } });
    clearCookies(res);
    return success(res, { loggedOut: true });
  } catch (error) {
    next(error);
  }
});

router.get("/auth/me", requireSuperAdmin, (req, res) => {
  success(res, { admin: req.superAdmin });
});

router.put("/auth/account", requireSuperAdmin, async (req, res, next) => {
  try {
    const input = z.object({
      currentPassword: z.string().min(1),
      email: z.string().trim().email().optional(),
      newPassword: z.string().min(8).optional()
    }).refine((value) => value.email || value.newPassword, {
      message: "Email or new password is required"
    }).parse(req.body);
    const admin = await SuperAdmin.findById(req.superAdmin!.id).select("+passwordHash +refreshTokenHash");
    if (!admin || !admin.isActive ||
      !(await bcrypt.compare(input.currentPassword, admin.passwordHash))) {
      throw new AppError(401, "Current password is incorrect", "INVALID_CREDENTIALS");
    }
    if (input.email && input.email.toLowerCase() !== admin.email) {
      const existing = await SuperAdmin.findOne({ email: input.email.toLowerCase() });
      if (existing) throw new AppError(409, "Email is already in use", "EMAIL_IN_USE");
      admin.email = input.email.toLowerCase();
    }
    if (input.newPassword) admin.passwordHash = await bcrypt.hash(input.newPassword, 12);
    admin.refreshTokenHash = undefined;
    await admin.save();
    clearCookies(res);
    return success(res, {
      updated: true,
      admin: { id: admin._id, name: admin.name, email: admin.email }
    });
  } catch (error) {
    next(error);
  }
});

router.use(requireSuperAdmin);

router.get("/subscription-plans", async (_req, res, next) => {
  try {
    return success(res, await SubscriptionPlan.find().sort({ sortOrder: 1 }).lean());
  } catch (error) {
    next(error);
  }
});

router.post("/subscription-plans", async (req, res, next) => {
  try {
    const input = z.object({
      name: z.string().trim().min(2),
      code: z.string().trim().min(2).max(30),
      description: z.string().max(500).optional(),
      truckMin: z.coerce.number().int().nonnegative(),
      truckMax: z.coerce.number().int().positive(),
      monthlyPrice: z.coerce.number().nonnegative(),
      yearlyPrice: z.coerce.number().nonnegative(),
      features: z.array(z.string()).optional(),
      recommended: z.boolean().optional(),
      active: z.boolean().optional(),
      sortOrder: z.coerce.number().int().optional(),
      discounts: z.object({
        monthly: z.coerce.number().min(0).max(100).optional(),
        yearly: z.coerce.number().min(0).max(100).optional()
      }).optional()
    }).parse(req.body);
    if (input.truckMax > 50) throw new AppError(400, "Maximum vehicle capacity is 50", "VEHICLE_LIMIT_EXCEEDED");
    const plan = await SubscriptionPlan.create(input);
    await audit(req, "SUBSCRIPTION_PLAN_CREATE", "SubscriptionPlan", String(plan._id), input);
    return success(res, plan, 201);
  } catch (error) {
    next(error);
  }
});

router.put("/subscription-plans/:id", async (req, res, next) => {
  try {
    const input = z.object({
      name: z.string().trim().min(2),
      code: z.string().trim().min(2).max(30),
      description: z.string().max(500).optional(),
      truckMin: z.coerce.number().int().nonnegative(),
      truckMax: z.coerce.number().int().positive(),
      monthlyPrice: z.coerce.number().nonnegative(),
      yearlyPrice: z.coerce.number().nonnegative(),
      features: z.array(z.string()).optional(),
      recommended: z.boolean().optional(),
      active: z.boolean().optional(),
      sortOrder: z.coerce.number().int().optional(),
      discounts: z.object({
        monthly: z.coerce.number().min(0).max(100).optional(),
        yearly: z.coerce.number().min(0).max(100).optional()
      }).optional()
    }).parse(req.body);
    if (input.truckMax > 50) throw new AppError(400, "Maximum vehicle capacity is 50", "VEHICLE_LIMIT_EXCEEDED");
    const plan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, input, { new: true, runValidators: true });
    if (!plan) throw new AppError(404, "Subscription plan not found", "NOT_FOUND");
    await audit(req, "SUBSCRIPTION_PLAN_UPDATE", "SubscriptionPlan", String(plan._id), input);
    return success(res, plan);
  } catch (error) {
    next(error);
  }
});

router.patch("/subscription-plans/:id/toggle", async (req, res, next) => {
  try {
    const plan = await SubscriptionPlan.findById(req.params.id);
    if (!plan) throw new AppError(404, "Subscription plan not found", "NOT_FOUND");
    plan.active = !plan.active;
    await plan.save();
    await audit(req, "SUBSCRIPTION_PLAN_TOGGLE", "SubscriptionPlan", String(plan._id), { active: plan.active });
    return success(res, plan);
  } catch (error) {
    next(error);
  }
});

router.get("/subscription-plan-reports", async (_req, res, next) => {
  try {
    const [plans, activeSubscriptions, paymentHistory] = await Promise.all([
      SubscriptionPlan.find().sort({ sortOrder: 1 }).lean(),
      Subscription.aggregate([
        { $match: { status: { $in: ["trial", "active"] } } },
        { $group: { _id: "$planId", subscriptions: { $sum: 1 }, truckCapacity: { $sum: "$truckLimit" } } }
      ]),
      PaymentRequest.aggregate([
        { $group: { _id: "$status", requests: { $sum: 1 }, amount: { $sum: "$amount" } } }
      ])
    ]);
    return success(res, { plans, activeSubscriptions, paymentHistory });
  } catch (error) {
    next(error);
  }
});

router.get("/subscriptions", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      Subscription.find(filter).populate("tenantId", "name ownerName email status")
        .populate("planId", "name code truckMin truckMax")
        .sort({ expiresAt: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Subscription.countDocuments(filter)
    ]);
    return success(res, { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    next(error);
  }
});

router.get("/subscription-reports", async (_req, res, next) => {
  try {
    const now = new Date();
    const [statusCounts, planCounts, revenue, expiringSoon] = await Promise.all([
      Subscription.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } }
      ]),
      Subscription.aggregate([
        { $match: { planId: { $ne: null } } },
        { $group: { _id: "$planId", count: { $sum: 1 } } }
      ]),
      PaymentRequest.aggregate([
        { $match: { status: "approved" } },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }
      ]),
      Subscription.countDocuments({
        status: { $in: ["trial", "active"] },
        expiresAt: { $gte: now, $lte: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000) }
      })
    ]);
    return success(res, { statusCounts, planCounts, revenue: revenue[0] || { total: 0, count: 0 }, expiringSoon });
  } catch (error) {
    next(error);
  }
});

router.patch("/subscriptions/:id", async (req, res, next) => {
  try {
    const input = z.object({
      action: z.enum(["activate", "suspend", "reactivate", "extend"]),
      reason: z.string().optional(),
      days: z.coerce.number().int().positive().max(3650).optional()
    }).parse(req.body);
    const subscription = await Subscription.findById(req.params.id);
    if (!subscription) throw new AppError(404, "Subscription not found", "NOT_FOUND");
    const fromStatus = subscription.status;
    if (input.action === "activate" || input.action === "reactivate") {
      subscription.status = "active";
      subscription.suspendedReason = "";
    }
    if (input.action === "suspend") {
      subscription.status = "suspended";
      subscription.suspendedReason = input.reason || "Suspended by Super Admin";
    }
    if (input.action === "extend") {
      const base = subscription.expiresAt > new Date() ? subscription.expiresAt : new Date();
      subscription.expiresAt = new Date(base.getTime() + (input.days || 30) * 24 * 60 * 60 * 1000);
      subscription.status = "active";
    }
    await subscription.save();
    await SubscriptionHistory.create({
      tenantId: subscription.tenantId,
      subscriptionId: subscription._id,
      action: `SUBSCRIPTION_${input.action.toUpperCase()}`,
      fromStatus,
      toStatus: subscription.status,
      planId: subscription.planId,
      startAt: subscription.startAt,
      expiresAt: subscription.expiresAt,
      actorType: "super_admin",
      actorId: req.superAdmin!.id,
      details: input
    });
    await audit(req, "SUBSCRIPTION_UPDATE", "Subscription", String(subscription._id), input);
    return success(res, subscription);
  } catch (error) {
    next(error);
  }
});

router.get("/payments", async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : "";
    const filter: Record<string, unknown> = {};
    if (["under_review", "approved", "rejected"].includes(status)) filter.status = status;
    const items = await PaymentRequest.find(filter).populate("tenantId", "name ownerName email")
      .populate("planId", "name code truckMin truckMax").populate("userId", "name email")
      .sort({ createdAt: -1 }).lean();
    return success(res, items);
  } catch (error) {
    next(error);
  }
});

router.patch("/payments/:id", async (req, res, next) => {
  try {
    const input = z.object({
      action: z.enum(["approve", "reject"]),
      rejectionReason: z.string().trim().max(1000).optional()
    }).parse(req.body);
    if (input.action === "reject" && !input.rejectionReason) {
      throw new AppError(400, "Rejection reason is required", "REJECTION_REASON_REQUIRED");
    }
    const payment = await PaymentRequest.findOneAndUpdate(
      { _id: req.params.id, status: "under_review" },
      { $set: { status: "processing" } },
      { new: true }
    );
    if (!payment) throw new AppError(409, "This payment is missing or already being reviewed", "PAYMENT_ALREADY_REVIEWED");
    const plan = await SubscriptionPlan.findById(payment.planId);
    if (!plan) throw new AppError(404, "Subscription plan not found", "PLAN_NOT_FOUND");
    const subscription = await Subscription.findOne({ tenantId: payment.tenantId });
    if (!subscription) throw new AppError(404, "Subscription not found", "SUBSCRIPTION_NOT_FOUND");
    if (input.action === "reject") {
      payment.status = "rejected";
      payment.rejectionReason = input.rejectionReason!;
    } else {
      const now = new Date();
      const duration = payment.billingCycle === "yearly"
        ? 365 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;
      const startAt = subscription.expiresAt > now ? subscription.expiresAt : now;
      const expiresAt = new Date(startAt.getTime() + duration);
      payment.status = "approved";
      payment.reviewedAt = now;
      payment.reviewedBy = req.superAdmin!.id as any;
      payment.approvedStartAt = startAt;
      payment.approvedExpiresAt = expiresAt;
      payment.receiptNumber = `TH-${Date.now()}-${String(payment._id).slice(-6).toUpperCase()}`;
      subscription.planId = plan._id;
      subscription.billingCycle = payment.billingCycle;
      subscription.status = "active";
      subscription.startAt = subscription.expiresAt > now ? subscription.startAt : now;
      subscription.expiresAt = expiresAt;
      subscription.truckLimit = plan.truckMax;
      subscription.lastPaymentId = payment._id;
      await subscription.save();
      await SubscriptionHistory.create({
        tenantId: subscription.tenantId,
        subscriptionId: subscription._id,
        action: "PAYMENT_APPROVED",
        fromStatus: "under_review",
        toStatus: "active",
        planId: plan._id,
        startAt: subscription.startAt,
        expiresAt: subscription.expiresAt,
        actorType: "super_admin",
        actorId: req.superAdmin!.id,
        details: { paymentRequestId: payment._id, receiptNumber: payment.receiptNumber }
      });
    }
    payment.reviewedAt = new Date();
    payment.reviewedBy = req.superAdmin!.id as any;
    await payment.save();
    await UserNotification.create({
      userId: payment.userId,
      tenantId: payment.tenantId,
      type: "payment",
      title: input.action === "approve" ? "Payment approved" : "Payment rejected",
      message: input.action === "approve"
        ? `Your payment was approved. Subscription is active until ${payment.approvedExpiresAt?.toLocaleDateString()}. Receipt: ${payment.receiptNumber}.`
        : `Your payment was rejected. Reason: ${input.rejectionReason}`
    });
    await audit(req, `PAYMENT_${input.action.toUpperCase()}`, "PaymentRequest", String(payment._id), input);
    return success(res, payment);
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

router.put("/payment-settings", async (req, res, next) => {
  try {
    const input = z.object({
      merchantName: z.string().trim().min(2),
      paymentMethod: z.enum(["upi", "qr"]),
      upiId: z.string().trim().max(100),
      qrCodeUrl: z.string().trim().max(700000),
      paymentInstructions: z.string().trim().max(1000)
    }).superRefine((value, context) => {
      if (value.paymentMethod === "upi" && value.upiId.trim().length < 3) {
        context.addIssue({ code: "custom", path: ["upiId"], message: "UPI ID is required" });
      }
      if (value.paymentMethod === "qr" && !value.qrCodeUrl.trim()) {
        context.addIssue({ code: "custom", path: ["qrCodeUrl"], message: "QR code is required" });
      }
    }).parse(req.body);
    let settings = await PaymentSettings.findOne();
    if (!settings) settings = new PaymentSettings();
    Object.assign(settings, input, { updatedBy: req.superAdmin!.id });
    await settings.save();
    await audit(req, "PAYMENT_SETTINGS_UPDATE", "PaymentSettings", String(settings._id), input);
    return success(res, settings);
  } catch (error) {
    next(error);
  }
});

router.get("/notifications", async (req, res, next) => {
  try {
    const unreadOnly = req.query.unread === "true";
    const filter: Record<string, unknown> = {};
    if (unreadOnly) filter.readAt = { $exists: false };
    const [items, unreadCount] = await Promise.all([
      AdminNotification.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
      AdminNotification.countDocuments({ readAt: { $exists: false } })
    ]);
    return success(res, { items, unreadCount });
  } catch (error) {
    next(error);
  }
});

router.get("/blocked-emails", async (_req, res, next) => {
  try {
    const items = await BlockedLoginEmail.find().sort({ createdAt: -1 }).lean();
    return success(res, { items });
  } catch (error) {
    next(error);
  }
});

router.delete("/blocked-emails/:id", async (req, res, next) => {
  try {
    const item = await BlockedLoginEmail.findByIdAndDelete(req.params.id);
    if (!item) throw new AppError(404, "Blocked email not found", "NOT_FOUND");
    await audit(req, "BLOCKED_EMAIL_REMOVE", "BlockedLoginEmail", String(item._id), { email: item.email });
    return success(res, { deleted: true });
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/:id", async (req, res, next) => {
  try {
    const action = z.enum(["read", "review", "unread", "block_email"]).parse(req.body.action);
    const notification = await AdminNotification.findById(req.params.id);
    if (!notification) throw new AppError(404, "Notification not found", "NOT_FOUND");
    if (action === "read") notification.readAt = new Date();
    if (action === "review") {
      notification.readAt = new Date();
      notification.reviewedAt = new Date();
    }
    if (action === "unread") {
      notification.readAt = undefined;
      notification.reviewedAt = undefined;
    }
    if (action === "block_email") {
      if (!notification.email) throw new AppError(400, "Notification has no email address", "INVALID_NOTIFICATION");
      await BlockedLoginEmail.updateOne(
        { email: notification.email.toLowerCase() },
        {
          email: notification.email.toLowerCase(),
          blockedBy: req.superAdmin!.id,
          reason: "Blocked from login security notification"
        },
        { upsert: true }
      );
      notification.readAt = new Date();
      notification.reviewedAt = new Date();
      notification.title = "Unregistered login email blocked";
      notification.message = `Email ${notification.email.toLowerCase()} was blocked from future login attempts.`;
    }
    await notification.save();
    await audit(req, "NOTIFICATION_UPDATE", "AdminNotification", String(notification._id), { action });
    return success(res, notification);
  } catch (error) {
    next(error);
  }
});

router.delete("/notifications/:id", async (req, res, next) => {
  try {
    const notification = await AdminNotification.findByIdAndDelete(req.params.id);
    if (!notification) throw new AppError(404, "Notification not found", "NOT_FOUND");
    await audit(req, "NOTIFICATION_DELETE", "AdminNotification", String(notification._id), {
      type: notification.type,
      email: notification.email
    });
    return success(res, { deleted: true });
  } catch (error) {
    next(error);
  }
});

router.get("/businesses", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "");
    const filter: Record<string, unknown> = {};
    if (search) filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { ownerName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { mobile: { $regex: search, $options: "i" } }
    ];
    if (["active", "suspended"].includes(status)) filter.status = status;
    const [businesses, total] = await Promise.all([
      Business.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Business.countDocuments(filter)
    ]);
    const ids = businesses.map((business) => business._id);
    const [memberships, vehicleCounts, tripCounts, driverCounts, transporterCounts] = await Promise.all([
      Membership.aggregate([
        { $match: { tenantId: { $in: ids } } },
        { $group: { _id: "$tenantId", users: { $sum: 1 }, activeUsers: { $sum: { $cond: ["$isActive", 1, 0] } } } }
      ]),
      Vehicle.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: "$tenantId", count: { $sum: 1 } } }]),
      Trip.aggregate([{ $match: { tenantId: { $in: ids }, deletedAt: { $exists: false } } }, { $group: { _id: "$tenantId", count: { $sum: 1 } } }]),
      Driver.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: "$tenantId", count: { $sum: 1 } } }]),
      Transporter.aggregate([{ $match: { tenantId: { $in: ids }, archivedAt: { $exists: false } } }, { $group: { _id: "$tenantId", count: { $sum: 1 } } }])
    ]);
    const mapCount = (rows: Array<{ _id: unknown; count?: number; users?: number; activeUsers?: number }>) =>
      new Map(rows.map((row) => [String(row._id), row]));
    const memberMap = mapCount(memberships);
    const vehicleMap = mapCount(vehicleCounts);
    const tripMap = mapCount(tripCounts);
    const driverMap = mapCount(driverCounts);
    const transporterMap = mapCount(transporterCounts);
    return success(res, {
      businesses: businesses.map((business) => ({
        ...business,
        usage: {
          users: memberMap.get(String(business._id))?.users || 0,
          activeUsers: memberMap.get(String(business._id))?.activeUsers || 0,
          vehicles: vehicleMap.get(String(business._id))?.count || 0,
          trips: tripMap.get(String(business._id))?.count || 0,
          drivers: driverMap.get(String(business._id))?.count || 0,
          transporters: transporterMap.get(String(business._id))?.count || 0
        }
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/businesses/:id/status", async (req, res, next) => {
  try {
    const status = z.enum(["active", "suspended"]).parse(req.body.status);
    const business = await Business.findByIdAndUpdate(req.params.id, { status }, { new: true, runValidators: true });
    if (!business) throw new AppError(404, "Business not found", "NOT_FOUND");
    if (status === "suspended") {
      await Membership.updateMany({ tenantId: business._id }, { isActive: false });
    } else {
      await Membership.updateMany({ tenantId: business._id }, { isActive: true });
    }
    await audit(req, "BUSINESS_STATUS_UPDATE", "Business", String(business._id), { status });
    return success(res, business);
  } catch (error) {
    next(error);
  }
});

router.get("/operations", async (req, res, next) => {
  try {
    const moduleName = String(req.query.module || "trips");
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || "").trim();
    const skip = (page - 1) * limit;
    let Model: any;
    let filter: Record<string, unknown> = {};
    let populate: any = undefined;
    if (moduleName === "vehicles") {
      Model = Vehicle;
      populate = [{ path: "tenantId", select: "name ownerName status" }];
      if (search) filter.registrationNumber = { $regex: search, $options: "i" };
      filter.archivedAt = { $exists: false };
    } else if (moduleName === "drivers") {
      Model = Driver;
      populate = [{ path: "tenantId", select: "name ownerName status" }];
      if (search) filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } }
      ];
    } else if (moduleName === "transporters") {
      Model = Transporter;
      populate = [{ path: "tenantId", select: "name ownerName status" }];
      if (search) filter.$or = [
        { transportName: { $regex: search, $options: "i" } },
        { transporterName: { $regex: search, $options: "i" } }
      ];
      filter.archivedAt = { $exists: false };
    } else if (moduleName === "trips") {
      Model = Trip;
      filter.deletedAt = { $exists: false };
      if (search) filter.$or = [
        { tripNumber: { $regex: search, $options: "i" } },
        { transporterName: { $regex: search, $options: "i" } },
        { sourceLocation: { $regex: search, $options: "i" } }
      ];
      populate = [
        { path: "tenantId", select: "name ownerName status" },
        { path: "vehicleId", select: "registrationNumber" }
      ];
    } else {
      throw new AppError(400, "Unsupported module", "INVALID_MODULE");
    }
    const [items, total] = await Promise.all([
      Model.find(filter).populate(populate || []).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Model.countDocuments(filter)
    ]);
    return success(res, { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    next(error);
  }
});

router.get("/settings", async (_req, res, next) => {
  try {
    const settings = await SoftwareSettings.findOne().sort({ updatedAt: -1 }).lean();
    return success(res, settings || {
      allowRegistration: true,
      vehiclesEnabled: true,
      tripsEnabled: true,
      driversEnabled: true,
      transportersEnabled: true,
      financialsEnabled: true,
      announcementsEnabled: true,
      systemName: "Transport Hisab",
      supportEmail: "",
      supportPhone: "",
      vehicleSubscriptionEnabled: false,
      monthlyVehicleRate: 0,
      subscriptionCurrency: "INR",
      trialDurationDays: 7
    });
  } catch (error) {
    next(error);
  }
});

router.put("/settings", async (req, res, next) => {
  try {
    const input = z.object({
      allowRegistration: z.boolean(),
      vehiclesEnabled: z.boolean(),
      tripsEnabled: z.boolean(),
      driversEnabled: z.boolean(),
      transportersEnabled: z.boolean(),
      financialsEnabled: z.boolean(),
      announcementsEnabled: z.boolean(),
      systemName: z.string().trim().min(2).max(120),
      supportEmail: z.string().trim().email().or(z.literal("")),
      supportPhone: z.string().trim().max(30),
      vehicleSubscriptionEnabled: z.boolean().optional(),
      monthlyVehicleRate: z.coerce.number().nonnegative().optional(),
      subscriptionCurrency: z.enum(["INR"]).optional(),
      trialDurationDays: z.coerce.number().int().min(1).max(365).optional()
    }).parse(req.body);
    let settings = await SoftwareSettings.findOne();
    if (!settings) settings = new SoftwareSettings();
    Object.assign(settings, input, { updatedBy: req.superAdmin!.id });
    await settings.save();
    await audit(req, "SOFTWARE_SETTINGS_UPDATE", "SoftwareSettings", String(settings._id), input);
    return success(res, settings);
  } catch (error) {
    next(error);
  }
});

router.get("/subscription-usage", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || "").trim();
    const filter: Record<string, unknown> = {};
    if (search) filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { ownerName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } }
    ];
    const [businesses, total, settings] = await Promise.all([
      Business.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Business.countDocuments(filter),
      SoftwareSettings.findOne().sort({ updatedAt: -1 }).lean()
    ]);
    const rate = settings?.monthlyVehicleRate || 0;
    const usage = await Vehicle.aggregate([
      { $match: { tenantId: { $in: businesses.map((business) => business._id) }, archivedAt: { $exists: false } } },
      { $group: { _id: "$tenantId", vehicles: { $sum: 1 } } }
    ]);
    const usageMap = new Map(usage.map((item) => [String(item._id), item.vehicles]));
    const rows = businesses.map((business) => {
      const vehicles = usageMap.get(String(business._id)) || 0;
      return {
        businessId: business._id,
        businessName: business.name,
        ownerName: business.ownerName,
        email: business.email,
        status: business.status,
        vehicles,
        monthlyVehicleRate: rate,
        estimatedMonthlyCharge: vehicles * rate,
        currency: settings?.subscriptionCurrency || "INR"
      };
    });
    const totals = rows.reduce((result, row) => {
      result.vehicles += row.vehicles;
      result.estimatedMonthlyCharge += row.estimatedMonthlyCharge;
      return result;
    }, { vehicles: 0, estimatedMonthlyCharge: 0 });
    return success(res, {
      enabled: settings?.vehicleSubscriptionEnabled || false,
      monthlyVehicleRate: rate,
      currency: settings?.subscriptionCurrency || "INR",
      rows,
      totals,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/dashboard", async (req, res, next) => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const [totalUsers, activeUsers, inactiveUsers, blockedUsers, recentlyRegistered,
      onlineUsers, loggedInUsers, totalBusinesses, suspendedBusinesses, unreadNotifications,
      growth, recentActivity, receivedPayments] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({
        isActive: true,
        $or: [{ accountStatus: "active" }, { accountStatus: { $exists: false } }]
      }),
      User.countDocuments({ accountStatus: "inactive" }),
      User.countDocuments({ accountStatus: "blocked" }),
      User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      User.countDocuments({ lastActivityAt: { $gte: new Date(now.getTime() - 5 * 60 * 1000) } }),
      UserSession.countDocuments({
        revokedAt: { $exists: false },
        lastSeenAt: { $gte: new Date(now.getTime() - 15 * 60 * 1000) }
      }),
      Business.countDocuments(),
      Business.countDocuments({ status: "suspended" }),
      AdminNotification.countDocuments({ readAt: { $exists: false } }),
      User.aggregate([
        { $match: { createdAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, users: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      AuditLog.find().sort({ createdAt: -1 }).limit(12).lean(),
      PaymentRequest.aggregate([
        { $match: { status: "approved" } },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ])
    ]);
    const failedLogins = await LoginActivity.countDocuments({ success: false, createdAt: { $gte: sevenDaysAgo } });
    return success(res, {
      cards: {
        totalUsers, activeUsers, inactiveUsers, blockedUsers, onlineUsers,
        loggedInUsers, totalBusinesses, suspendedBusinesses,
        unreadNotifications,
        offlineUsers: Math.max(0, totalUsers - onlineUsers),
        newRegistrations: recentlyRegistered, failedLogins,
        totalReceivedAmount: receivedPayments[0]?.total || 0
      },
      growth,
      recentActivity
    });
  } catch (error) {
    next(error);
  }
});

router.get("/users", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "");
    const filter: Record<string, unknown> = {};
    if (search) filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { mobile: { $regex: search, $options: "i" } }
    ];
    if (["active", "inactive", "blocked"].includes(status)) filter.accountStatus = status;
    const [users, total] = await Promise.all([
      User.find(filter).select("name email mobile profileImage accountStatus isActive lastLoginAt lastActivityAt createdAt")
        .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    const membershipData = await Membership.find({ userId: { $in: users.map((u) => u._id) } })
      .populate("tenantId", "name").lean();
    const memberships = new Map(membershipData.map((m) => [String(m.userId), m]));
    return success(res, {
      users: users.map((u) => ({
        ...u,
        accountStatus: u.accountStatus || "active",
        business: memberships.get(String(u._id))?.tenantId || null
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/users/:id", async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select("name email mobile profileImage accountStatus isActive lastLoginAt lastActivityAt createdAt")
      .lean();
    if (!user) throw new AppError(404, "User not found", "NOT_FOUND");
    const memberships = await Membership.find({ userId: user._id }).populate("tenantId", "name").lean();
    const [logins, sessions, usage] = await Promise.all([
      LoginActivity.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
      UserSession.find({ userId: user._id }).sort({ lastSeenAt: -1 }).limit(20).lean(),
      Promise.all(memberships.map(async (membership) => {
        const tenantId = membership.tenantId;
        const [vehicles, trips, drivers, transporters] = await Promise.all([
          Vehicle.countDocuments({ tenantId }),
          Trip.countDocuments({ tenantId, deletedAt: { $exists: false } }),
          Driver.countDocuments({ tenantId }),
          Transporter.countDocuments({ tenantId, archivedAt: { $exists: false } })
        ]);
        return { tenantId, vehicles, trips, drivers, transporters };
      }))
    ]);
    return success(res, { user, memberships, logins, sessions, usage });
  } catch (error) {
    next(error);
  }
});

const userActionSchema = z.object({
  action: z.enum(["activate", "deactivate", "block", "unblock", "force_logout"])
});

router.post("/users/:id/action", async (req, res, next) => {
  try {
    const input = userActionSchema.parse(req.body);
    const user = await User.findById(req.params.id).select("+refreshTokenHash");
    if (!user) throw new AppError(404, "User not found", "NOT_FOUND");
    if (input.action === "activate") {
      user.accountStatus = "active";
      user.isActive = true;
    } else if (input.action === "deactivate") {
      user.accountStatus = "inactive";
      user.isActive = false;
    } else if (input.action === "block") {
      user.accountStatus = "blocked";
      user.isActive = false;
    } else if (input.action === "unblock") {
      user.accountStatus = "active";
      user.isActive = true;
    } else {
      user.refreshTokenHash = undefined;
      user.lastActivityAt = undefined;
      await UserSession.updateMany({ userId: user._id, revokedAt: { $exists: false } }, { revokedAt: new Date() });
    }
    await user.save();
    await audit(req, "USER_ACTION", "User", String(user._id), { action: input.action });
    return success(res, { updated: true, action: input.action });
  } catch (error) {
    next(error);
  }
});

router.get("/activity", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter: Record<string, unknown> = {};
    if (req.query.success === "true") filter.success = true;
    if (req.query.success === "false") filter.success = false;
    const [items, total] = await Promise.all([
      LoginActivity.find(filter).populate("userId", "name email").sort({ createdAt: -1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      LoginActivity.countDocuments(filter)
    ]);
    return success(res, { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    next(error);
  }
});

router.get("/users/:id/sessions", async (req, res, next) => {
  try {
    const sessions = await UserSession.find({
      userId: req.params.id,
      revokedAt: { $exists: false }
    }).sort({ lastSeenAt: -1 }).select("ipAddress userAgent lastSeenAt createdAt").lean();
    return success(res, { sessions });
  } catch (error) {
    next(error);
  }
});

router.get("/maintenance", async (_req, res, next) => {
  try {
    const value = await Maintenance.findOne().sort({ updatedAt: -1 }).lean();
    return success(res, value || { enabled: false, message: "Maintenance is not active." });
  } catch (error) {
    next(error);
  }
});

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().min(1).max(1000),
  expectedCompletionAt: z.string().datetime().nullable().optional()
});

router.put("/maintenance", async (req, res, next) => {
  try {
    const input = maintenanceSchema.parse(req.body);
    let value = await Maintenance.findOne();
    if (!value) value = new Maintenance();
    value.enabled = input.enabled;
    value.message = input.message;
    value.expectedCompletionAt = input.expectedCompletionAt ? new Date(input.expectedCompletionAt) : undefined;
    value.updatedBy = req.superAdmin!.id as any;
    await value.save();
    await audit(req, "MAINTENANCE_UPDATE", "Maintenance", String(value._id), input);
    return success(res, value);
  } catch (error) {
    next(error);
  }
});

router.get("/announcements", async (_req, res, next) => {
  try {
    return success(res, await Announcement.find().sort({ createdAt: -1 }).lean());
  } catch (error) {
    next(error);
  }
});

const announcementSchema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(1).max(5000),
  type: z.enum(["news", "update", "notice"]).default("notice"),
  published: z.boolean().default(false),
  startAt: z.string().datetime().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional()
});

router.post("/announcements", async (req, res, next) => {
  try {
    const input = announcementSchema.parse(req.body);
    const item = await Announcement.create({
      ...input,
      startAt: input.startAt ? new Date(input.startAt) : undefined,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
      createdBy: req.superAdmin!.id
    });
    await audit(req, "ANNOUNCEMENT_CREATE", "Announcement", String(item._id), input);
    return success(res, item, 201);
  } catch (error) {
    next(error);
  }
});

router.put("/announcements/:id", async (req, res, next) => {
  try {
    const input = announcementSchema.parse(req.body);
    const item = await Announcement.findByIdAndUpdate(req.params.id, {
      ...input,
      startAt: input.startAt ? new Date(input.startAt) : undefined,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined
    }, { new: true, runValidators: true });
    if (!item) throw new AppError(404, "Announcement not found", "NOT_FOUND");
    await audit(req, "ANNOUNCEMENT_UPDATE", "Announcement", String(item._id), input);
    return success(res, item);
  } catch (error) {
    next(error);
  }
});

router.delete("/announcements/:id", async (req, res, next) => {
  try {
    const item = await Announcement.findByIdAndDelete(req.params.id);
    if (!item) throw new AppError(404, "Announcement not found", "NOT_FOUND");
    await audit(req, "ANNOUNCEMENT_DELETE", "Announcement", String(item._id));
    return success(res, { deleted: true });
  } catch (error) {
    next(error);
  }
});

router.get("/audit", async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    return success(res, await AuditLog.find().sort({ createdAt: -1 }).limit(limit).lean());
  } catch (error) {
    next(error);
  }
});

async function audit(req: any, action: string, targetType: string, targetId: string, details: unknown = {}) {
  await AuditLog.create({
    actorId: req.superAdmin.id,
    actorEmail: req.superAdmin.email,
    action,
    targetType,
    targetId,
    details,
    ipAddress: req.ip || ""
  });
}

function setCookies(res: any, accessToken: string, refreshToken: string) {
  const secure = env.NODE_ENV === "production";
  const sameSite = secure ? "strict" : "lax";
  res.cookie("superAccessToken", accessToken, {
    httpOnly: true, secure, sameSite, maxAge: 15 * 60 * 1000, path: "/"
  });
  res.cookie("superRefreshToken", refreshToken, {
    httpOnly: true, secure, sameSite, maxAge: 7 * 24 * 60 * 60 * 1000, path: "/api/super-admin/auth"
  });
}

function clearCookies(res: any) {
  const secure = env.NODE_ENV === "production";
  const sameSite = secure ? "strict" : "lax";
  res.clearCookie("superAccessToken", { path: "/", secure, sameSite });
  res.clearCookie("superRefreshToken", { path: "/api/super-admin/auth", secure, sameSite });
}

export default router;
