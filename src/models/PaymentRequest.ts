import { Schema, model, InferSchemaType } from "mongoose";

const paymentRequestSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    planId: { type: Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    billingCycle: { type: String, enum: ["monthly", "yearly"], required: true },
    amount: { type: Number, required: true, min: 0 },
    utr: { type: String, trim: true },
    screenshotUrl: { type: String },
    status: {
      type: String,
      enum: ["under_review", "processing", "approved", "rejected"],
      default: "under_review",
      index: true
    },
    rejectionReason: { type: String, default: "" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin" },
    reviewedAt: Date,
    receiptNumber: { type: String, default: "" },
    approvedStartAt: Date,
    approvedExpiresAt: Date
  },
  { timestamps: true }
);

paymentRequestSchema.index({ utr: 1 }, { unique: true, sparse: true });
paymentRequestSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
export type PaymentRequestDocument = InferSchemaType<typeof paymentRequestSchema>;
export const PaymentRequest = model("PaymentRequest", paymentRequestSchema);
