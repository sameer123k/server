import { Schema, model, InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    profileImage: { type: String, default: "" },
    passwordHash: { type: String, required: true, select: false },
    refreshTokenHash: { type: String, select: false },
    emailVerifiedAt: Date,
    isActive: { type: Boolean, default: true },
    accountStatus: {
      type: String,
      enum: ["active", "inactive", "blocked"],
      default: "active"
    },
    lastActivityAt: Date,
    lastLoginAt: Date
  },
  { timestamps: true }
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = model("User", userSchema);
