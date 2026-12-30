import { Schema, model, InferSchemaType } from "mongoose";

const subscriptionSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, unique: true, index: true },
    planId: { type: Schema.Types.ObjectId, ref: "SubscriptionPlan" },
    status: {
      type: String,
      enum: ["trial", "active", "expired", "suspended", "cancelled"],
      default: "trial",
      index: true
    },
    billingCycle: { type: String, enum: ["monthly", "yearly"], default: "monthly" },
    startAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    trialUsed: { type: Boolean, default: false },
    truckLimit: { type: Number, required: true, default: 5, min: 1 },
    lastPaymentId: { type: Schema.Types.ObjectId, ref: "PaymentRequest" },
    suspendedReason: { type: String, default: "" }
  },
  { timestamps: true }
);

subscriptionSchema.index({ status: 1, expiresAt: 1 });
export type SubscriptionDocument = InferSchemaType<typeof subscriptionSchema>;
export const Subscription = model("Subscription", subscriptionSchema);
