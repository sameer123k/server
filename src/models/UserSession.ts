import { Schema, model, InferSchemaType } from "mongoose";

const userSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    refreshTokenHash: { type: String, required: true, select: false },
    ipAddress: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    lastSeenAt: { type: Date, default: Date.now },
    revokedAt: Date
  },
  { timestamps: true }
);

userSessionSchema.index({ userId: 1, revokedAt: 1 });
userSessionSchema.index({ lastSeenAt: -1 });
export type UserSessionDocument = InferSchemaType<typeof userSessionSchema>;
export const UserSession = model("UserSession", userSessionSchema);
