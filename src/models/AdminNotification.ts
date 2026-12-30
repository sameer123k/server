import { Schema, model, InferSchemaType } from "mongoose";

const adminNotificationSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["unknown_login", "blocked_login", "security_alert"],
      required: true,
      index: true
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    ipAddress: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    attempts: { type: Number, default: 1 },
    readAt: Date,
    reviewedAt: Date
  },
  { timestamps: true }
);

adminNotificationSchema.index({ type: 1, readAt: 1, createdAt: -1 });
adminNotificationSchema.index({ type: 1, email: 1, createdAt: -1 });

export type AdminNotificationDocument = InferSchemaType<typeof adminNotificationSchema>;
export const AdminNotification = model("AdminNotification", adminNotificationSchema);
