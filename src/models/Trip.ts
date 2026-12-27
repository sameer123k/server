import { Schema, model } from "mongoose";

const routeLegSchema = new Schema(
  {
    sourceLocation: { type: String, required: true, trim: true },
    destinationLocation: { type: String, required: true, trim: true },
    totalFreight: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    advance: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    dieselExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    fastagRecharge: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    driverExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    extraExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    transporterCommission: { type: Schema.Types.Decimal128, required: true, default: "0.00" }
  },
  { _id: false }
);

const tripSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    tripNumber: { type: String, required: true, trim: true },
    vehicleId: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true },
    driverId: { type: Schema.Types.ObjectId, ref: "Driver" },
    transporterId: { type: Schema.Types.ObjectId, ref: "Transporter" },
    tripDate: { type: Date, required: true },
    sourceLocation: { type: String, required: true, trim: true },
    destinationLocation: { type: String, required: true, trim: true },
    routeLegs: { type: [routeLegSchema], default: undefined },
    transporterName: { type: String, required: true, trim: true },
    totalFreight: { type: Schema.Types.Decimal128, required: true },
    advance: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    balanceFreight: { type: Schema.Types.Decimal128, required: true },
    netBalance: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    balanceStatus: { type: String, enum: ["pending", "cleared"], default: "pending" },
    dieselExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    fastagRecharge: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    driverExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    extraExpense: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    transporterCommission: { type: Schema.Types.Decimal128, required: true, default: "0.00" },
    podStatus: {
      type: String,
      enum: ["pending", "delivered", "received", "not_required"],
      default: "pending"
    },
    tripStatus: {
      type: String,
      enum: ["planned", "in_progress", "completed", "cancelled"],
      default: "completed"
    },
    deletedAt: Date
  },
  { timestamps: true }
);

tripSchema.index({ tenantId: 1, tripNumber: 1 }, { unique: true });
tripSchema.index({ tenantId: 1, tripDate: -1 });
tripSchema.index({ tenantId: 1, vehicleId: 1, tripDate: -1 });

export const Trip = model("Trip", tripSchema);
