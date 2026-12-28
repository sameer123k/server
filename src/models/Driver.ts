import { InferSchemaType, model, Schema } from "mongoose";

const driverSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    fullName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    joiningDate: { type: Date, required: true },
    salaryAmount: { type: Schema.Types.Decimal128, default: "0" },
    salaryStatus: { type: String, enum: ["paid", "pending"], default: "pending" },
    assignedVehicleId: { type: Schema.Types.ObjectId, ref: "Vehicle", default: null },
    panCardImage: { type: String, default: "", select: false },
    aadhaarCardImage: { type: String, default: "", select: false },
    drivingLicenseImage: { type: String, default: "", select: false },
    panCardUploaded: { type: Boolean, default: false },
    aadhaarCardUploaded: { type: Boolean, default: false },
    drivingLicenseUploaded: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "inactive"], default: "active" }
  },
  { timestamps: true }
);

driverSchema.index({ tenantId: 1, fullName: 1 });
driverSchema.index({ tenantId: 1, mobile: 1 });

export type DriverDocument = InferSchemaType<typeof driverSchema>;
export const Driver = model("Driver", driverSchema);
