import { Schema, model, InferSchemaType } from "mongoose";

const paymentSettingsSchema = new Schema(
  {
    merchantName: { type: String, required: true, default: "Transport Hisab" },
    paymentMethod: { type: String, enum: ["upi", "qr"], default: "upi" },
    upiId: { type: String, required: true, default: "" },
    qrCodeUrl: { type: String, default: "" },
    paymentInstructions: { type: String, default: "Scan the QR code and enter the UTR/reference number after payment." },
    updatedBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin" }
  },
  { timestamps: true }
);

export type PaymentSettingsDocument = InferSchemaType<typeof paymentSettingsSchema>;
export const PaymentSettings = model("PaymentSettings", paymentSettingsSchema);
