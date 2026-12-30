import { Schema, model, InferSchemaType } from "mongoose";

const userNotificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    type: { type: String, enum: ["subscription", "payment"], required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    readAt: Date
  },
  { timestamps: true }
);

userNotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
export type UserNotificationDocument = InferSchemaType<typeof userNotificationSchema>;
export const UserNotification = model("UserNotification", userNotificationSchema);
