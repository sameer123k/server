import { Schema, model, InferSchemaType } from "mongoose";

const subscriptionPlanSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: "" },
    truckMin: { type: Number, required: true, min: 0 },
    truckMax: { type: Number, required: true, min: 1 },
    monthlyPrice: { type: Number, required: true, min: 0 },
    yearlyPrice: { type: Number, required: true, min: 0 },
    features: { type: [String], default: [] },
    discounts: {
      monthly: { type: Number, default: 0, min: 0, max: 100 },
      yearly: { type: Number, default: 0, min: 0, max: 100 }
    },
    recommended: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 }
  },
  { timestamps: true }
);

subscriptionPlanSchema.index({ active: 1, sortOrder: 1 });
export type SubscriptionPlanDocument = InferSchemaType<typeof subscriptionPlanSchema>;
export const SubscriptionPlan = model("SubscriptionPlan", subscriptionPlanSchema);
