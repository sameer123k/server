import { Router } from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Business } from "../models/Business";
import { Membership } from "../models/Membership";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import {
  createAccessToken,
  createRefreshToken,
  hashPassword,
  hashRefreshToken,
  verifyPassword,
  verifyRefreshToken
} from "../services/authService";
import { env } from "../config/env";
import { requireAuth } from "../middlewares/auth";
import { LoginActivity } from "../models/LoginActivity";
import { UserSession } from "../models/UserSession";
import { SoftwareSettings } from "../models/SoftwareSettings";
import { AdminNotification } from "../models/AdminNotification";
import { BlockedLoginEmail } from "../models/BlockedLoginEmail";
import { Subscription } from "../models/Subscription";

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, "Mobile number must be exactly 10 digits"),
  password: z.string().min(8),
  businessName: z.string().min(2),
  ownerName: z.string().min(2),
  address: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  pinCode: z.string().trim().refine((value) => value === "" || /^[0-9]{6}$/.test(value), "PIN code must be 6 digits").optional(),
  gstin: z.string().trim().refine((value) => value === "" || /^[A-Za-z0-9]{15}$/.test(value), "GSTIN must be 15 characters").optional(),
  businessType: z.string().optional()
});

router.post("/register", async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const settings = await SoftwareSettings.findOne().lean();
    if (settings && settings.allowRegistration === false) {
      throw new AppError(403, "New account registration is temporarily disabled", "REGISTRATION_DISABLED");
    }
    if (await User.findOne({ email: input.email.toLowerCase() })) {
      throw new AppError(409, "An account with this email already exists", "EMAIL_EXISTS");
    }

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const business = await Business.create([{
        name: input.businessName,
        ownerName: input.ownerName,
        mobile: input.mobile,
        email: input.email,
        address: input.address,
        state: input.state,
        city: input.city,
        pinCode: input.pinCode,
        gstin: input.gstin,
        businessType: input.businessType
      }], { session });

      const user = await User.create([{
        name: input.name,
        email: input.email,
        mobile: input.mobile,
        passwordHash: await hashPassword(input.password)
      }], { session });

      await Membership.create([{
        tenantId: business[0]._id,
        userId: user[0]._id,
        role: "owner"
      }], { session });

      const now = new Date();
      const trialDurationDays = settings?.trialDurationDays || 7;
      await Subscription.create([{
        tenantId: business[0]._id,
        status: "trial",
        startAt: now,
        expiresAt: new Date(now.getTime() + trialDurationDays * 24 * 60 * 60 * 1000),
        trialUsed: true,
        truckLimit: 5
      }], { session });

      await session.commitTransaction();
      const accessToken = createAccessToken(String(user[0]._id), String(business[0]._id));
      const refreshToken = createRefreshToken(String(user[0]._id), String(business[0]._id));
      await User.updateOne({ _id: user[0]._id }, { refreshTokenHash: hashRefreshToken(refreshToken) });
      setCookies(res, accessToken, refreshToken);

      return success(res, {
        user: { id: user[0]._id, name: user[0].name, email: user[0].email },
        business: { id: business[0]._id, name: business[0].name },
        role: "owner"
      }, 201);
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      await session.endSession();
    }
  } catch (error) {
    next(error);
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, "Mobile number must be exactly 10 digits"),
  profileImage: z.string().max(700000).refine(
    (value) => value === "" || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value),
    "Profile image must be a JPG, PNG or WebP data URL"
  ),
  businessName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  address: z.string().trim().max(200),
  city: z.string().trim().max(80),
  state: z.string().trim().max(80),
  pinCode: z.string().trim().refine((value) => value === "" || /^[0-9]{6}$/.test(value), "PIN code must be 6 digits"),
  gstin: z.string().trim().refine((value) => value === "" || /^[A-Za-z0-9]{15}$/.test(value), "GSTIN must be 15 characters")
});

router.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const input = profileSchema.parse(req.body);
    const emailInUse = await User.findOne({
      email: input.email.toLowerCase(),
      _id: { $ne: req.auth!.userId }
    }).lean();
    if (emailInUse) {
      throw new AppError(409, "An account with this email already exists", "EMAIL_EXISTS");
    }

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const [user, business] = await Promise.all([
          User.findById(req.auth!.userId).session(session),
          Business.findById(req.auth!.tenantId).session(session)
        ]);
        if (!user || !business) {
          throw new AppError(404, "Account profile could not be found", "PROFILE_NOT_FOUND");
        }

        user.name = input.name;
        user.email = input.email;
        user.mobile = input.mobile;
        user.profileImage = input.profileImage;
        business.name = input.businessName;
        business.ownerName = input.ownerName;
        business.email = input.email;
        business.mobile = input.mobile;
        business.address = input.address;
        business.city = input.city;
        business.state = input.state;
        business.pinCode = input.pinCode;
        business.gstin = input.gstin;
        await user.save({ session });
        await business.save({ session });
      });
    } finally {
      await session.endSession();
    }

    return success(res, { updated: true });
  } catch (error) {
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();
    const blockedEmail = await BlockedLoginEmail.findOne({ email: normalizedEmail }).lean();
    if (blockedEmail) {
      await LoginActivity.create({
        email: normalizedEmail,
        success: false,
        reason: "EMAIL_BLOCKED",
        ipAddress: req.ip || "",
        userAgent: req.get("user-agent") || ""
      });
      throw new AppError(403, "This email address is blocked", "EMAIL_BLOCKED");
    }
    const user = await User.findOne({ email: input.email.toLowerCase() }).select("+passwordHash +refreshTokenHash");
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      const ipAddress = req.ip || "";
      const userAgent = req.get("user-agent") || "";
      const normalizedEmail = input.email.toLowerCase();
      const failedWindowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const previousFailedAttempts = await LoginActivity.countDocuments({
        email: normalizedEmail,
        success: false,
        createdAt: { $gte: failedWindowStart }
      });
      const failedAttempts = previousFailedAttempts + 1;

      if (failedAttempts >= 3) {
        const existingAlert = await AdminNotification.findOne({
          type: "security_alert",
          email: normalizedEmail,
          createdAt: { $gte: failedWindowStart }
        }).sort({ createdAt: -1 });
        const alertMessage = `${normalizedEmail} has ${failedAttempts} failed login attempts in the last 24 hours.`;
        if (existingAlert) {
          existingAlert.attempts = failedAttempts;
          existingAlert.readAt = undefined;
          existingAlert.reviewedAt = undefined;
          existingAlert.ipAddress = ipAddress;
          existingAlert.userAgent = userAgent;
          existingAlert.message = alertMessage;
          await existingAlert.save();
        } else {
          await AdminNotification.create({
            type: "security_alert",
            title: "Repeated failed login attempts",
            message: alertMessage,
            email: normalizedEmail,
            ipAddress,
            userAgent,
            attempts: failedAttempts
          });
        }
      }
      await LoginActivity.create({
        email: input.email,
        success: false,
        reason: "INVALID_CREDENTIALS",
        ipAddress: req.ip || "",
        userAgent: req.get("user-agent") || ""
      });
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }
    if (!user.isActive || user.accountStatus === "blocked" || user.accountStatus === "inactive") {
      await LoginActivity.create({
        userId: user._id,
        email: user.email,
        success: false,
        reason: "ACCOUNT_INACTIVE",
        ipAddress: req.ip || "",
        userAgent: req.get("user-agent") || ""
      });
      throw new AppError(403, "This account is inactive or blocked", "ACCOUNT_INACTIVE");
    }

    const membership = await Membership.findOne({ userId: user._id, isActive: true }).sort({ createdAt: 1 });
    if (!membership) throw new AppError(403, "No active business membership", "NO_MEMBERSHIP");

    const tenantId = String(membership.tenantId);
    const accessToken = createAccessToken(String(user._id), tenantId);
    const refreshToken = createRefreshToken(String(user._id), tenantId);
    user.refreshTokenHash = hashRefreshToken(refreshToken);
    user.lastLoginAt = new Date();
    user.lastActivityAt = new Date();
    const [business] = await Promise.all([
      Business.findById(tenantId),
      user.save()
    ]);
    await UserSession.create({
      userId: user._id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      ipAddress: req.ip || "",
      userAgent: req.get("user-agent") || "",
      lastSeenAt: new Date()
    });
    setCookies(res, accessToken, refreshToken);
    await LoginActivity.create({
      userId: user._id,
      email: user.email,
      success: true,
      ipAddress: req.ip || "",
      userAgent: req.get("user-agent") || ""
    });

    return success(res, {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        profileImage: user.profileImage
      },
      business: business ? {
        id: business._id,
        name: business.name,
        ownerName: business.ownerName,
        email: business.email,
        mobile: business.mobile,
        address: business.address,
        city: business.city,
        state: business.state,
        pinCode: business.pinCode,
        gstin: business.gstin
      } : null,
      role: membership.role
    });
  } catch (error) {
    next(error);
  }
});

router.post("/refresh", async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) throw new AppError(401, "Session expired", "UNAUTHORIZED");
    const payload = await verifyRefreshToken(token);
    const user = await User.findById(payload.sub).select("isActive accountStatus");
    if (!user || !user.isActive || user.accountStatus === "blocked" || user.accountStatus === "inactive") {
      throw new AppError(403, "Account is not active", "ACCOUNT_INACTIVE");
    }
    const accessToken = createAccessToken(payload.sub, payload.tenantId);
    const refreshToken = createRefreshToken(payload.sub, payload.tenantId);
    await User.updateOne({ _id: payload.sub }, { refreshTokenHash: hashRefreshToken(refreshToken) });
    await UserSession.updateOne(
      { userId: payload.sub, refreshTokenHash: hashRefreshToken(token), revokedAt: { $exists: false } },
      { refreshTokenHash: hashRefreshToken(refreshToken), lastSeenAt: new Date() }
    );
    setCookies(res, accessToken, refreshToken);
    return success(res, { refreshed: true });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    if (refreshToken) {
      try {
        const payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { sub: string };
        await User.updateOne(
          { _id: payload.sub, refreshTokenHash: hashRefreshToken(refreshToken) },
          { $unset: { refreshTokenHash: 1 } }
        );
        await UserSession.updateMany(
          { userId: payload.sub, refreshTokenHash: hashRefreshToken(refreshToken), revokedAt: { $exists: false } },
          { revokedAt: new Date() }
        );
      } catch (error) {
        if (!(error instanceof jwt.JsonWebTokenError)) throw error;
      }
    }
    const secure = env.NODE_ENV === "production";
    const sameSite = secure ? "strict" : "lax";
    res.clearCookie("accessToken", { path: "/", secure, sameSite });
    res.clearCookie("refreshToken", { path: "/api/auth", secure, sameSite });
    return success(res, { loggedOut: true });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.auth!.userId);
    const business = await Business.findById(req.auth!.tenantId);
    return success(res, {
      user: user ? {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        profileImage: user.profileImage
      } : null,
      business: business ? {
        id: business._id,
        name: business.name,
        ownerName: business.ownerName,
        email: business.email,
        mobile: business.mobile,
        address: business.address,
        city: business.city,
        state: business.state,
        pinCode: business.pinCode,
        gstin: business.gstin
      } : null,
      role: req.auth!.role
    });
  } catch (error) {
    next(error);
  }
});

function setCookies(res: any, accessToken: string, refreshToken: string) {
  const secure = env.NODE_ENV === "production";
  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? "strict" : "lax",
    maxAge: 15 * 60 * 1000,
    path: "/"
  });
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? "strict" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/api/auth"
  });
}

export default router;
