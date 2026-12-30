import { Schema, model, InferSchemaType } from "mongoose";

const subscriptionHistorySchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription", required: true },
    action: { type: String, required: true },
    fromStatus: { type: String, default: "" },
    toStatus: { type: String, required: true },
    planId: { type: Schema.Types.ObjectId, ref: "SubscriptionPlan" },
    startAt: Date,
    expiresAt: Date,
    actorType: { type: String, enum: ["system", "user", "super_admin"], required: true },
    actorId: { type: String, default: "" },
    details: { type: Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

subscriptionHistorySchema.index({ tenantId: 1, createdAt: -1 });
export type SubscriptionHistoryDocument = InferSchemaType<typeof subscriptionHistorySchema>;
export const SubscriptionHistory = model("SubscriptionHistory", subscriptionHistorySchema);
