import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function createAccessToken(userId: string, tenantId: string) {
  return jwt.sign({ sub: userId, tenantId }, env.JWT_ACCESS_SECRET, {
    expiresIn: "15m",
    issuer: "transport-hisab"
  } as SignOptions);
}

export function createRefreshToken(userId: string, tenantId: string) {
  return jwt.sign({ sub: userId, tenantId, nonce: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, {
    expiresIn: "7d",
    issuer: "transport-hisab"
  } as SignOptions);
}

export function hashRefreshToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function verifyRefreshToken(token: string) {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as {
    sub: string;
    tenantId: string;
  };
  const user = await User.findById(payload.sub).select("+refreshTokenHash");
  if (!user || !user.refreshTokenHash) throw new AppError(401, "Session expired", "UNAUTHORIZED");
  if (user.refreshTokenHash !== hashRefreshToken(token)) {
    throw new AppError(401, "Session expired", "UNAUTHORIZED");
  }
  return payload;
}
