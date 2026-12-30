import { Schema, model, InferSchemaType } from "mongoose";

const softwareSettingsSchema = new Schema(
  {
    allowRegistration: { type: Boolean, default: true },
    vehiclesEnabled: { type: Boolean, default: true },
    tripsEnabled: { type: Boolean, default: true },
    driversEnabled: { type: Boolean, default: true },
    transportersEnabled: { type: Boolean, default: true },
    financialsEnabled: { type: Boolean, default: true },
    announcementsEnabled: { type: Boolean, default: true },
    supportEmail: { type: String, default: "", trim: true },
    supportPhone: { type: String, default: "", trim: true },
    systemName: { type: String, default: "Transport Hisab", trim: true },
    vehicleSubscriptionEnabled: { type: Boolean, default: false },
    monthlyVehicleRate: { type: Number, default: 0, min: 0 },
    subscriptionCurrency: { type: String, default: "INR", enum: ["INR"] },
    trialDurationDays: { type: Number, default: 7, min: 1, max: 365 },
    updatedBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin" }
  },
  { timestamps: true }
);

export type SoftwareSettingsDocument = InferSchemaType<typeof softwareSettingsSchema>;
export const SoftwareSettings = model("SoftwareSettings", softwareSettingsSchema);
