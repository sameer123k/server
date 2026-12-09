import { Schema, model, InferSchemaType } from "mongoose";

const businessSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    address: { type: String, default: "" },
    state: { type: String, default: "" },
    city: { type: String, default: "" },
    pinCode: { type: String, default: "" },
    gstin: { type: String, default: "" },
    businessType: { type: String, default: "Motor Malik" },
    logoUrl: { type: String, default: "" },
    status: { type: String, enum: ["active", "suspended"], default: "active" }
  },
  { timestamps: true }
);

export type BusinessDocument = InferSchemaType<typeof businessSchema>;
export const Business = model("Business", businessSchema);
