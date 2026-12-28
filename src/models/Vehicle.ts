import { Schema, model, InferSchemaType } from "mongoose";

const vehicleSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    registrationNumber: { type: String, required: true, uppercase: true, trim: true },
    vehicleType: { type: String, enum: ["Open", "Container", "Truck", "Tempo"], required: true },
    model: { type: String, default: "" },
    make: { type: String, default: "" },
    purchaseDate: Date,
    purchasePrice: { type: Schema.Types.Decimal128, default: null },
    ownershipType: { type: String, enum: ["Owned", "Attached", "Leased"], default: "Owned" },
    rcNumber: { type: String, default: "" },
    chassisNumber: { type: String, default: "" },
    insuranceDate: Date,
    insuranceExpiry: Date,
    fitnessExpiry: Date,
    permitExpiry: Date,
    taxRenewalDate: Date,
    pucExpiry: Date,
    weightPassing: { type: String, default: "" },
    status: { type: String, enum: ["active", "inactive", "maintenance", "archived"], default: "active" },
    notes: { type: String, default: "" },
    archivedAt: Date
  },
  { timestamps: true }
);

vehicleSchema.index({ tenantId: 1, registrationNumber: 1 }, { unique: true });
vehicleSchema.index({ tenantId: 1, status: 1 });

export type VehicleDocument = InferSchemaType<typeof vehicleSchema>;
export const Vehicle = model("Vehicle", vehicleSchema);
