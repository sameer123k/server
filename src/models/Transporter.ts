import { Schema, model, InferSchemaType } from "mongoose";

const transporterSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    transportName: { type: String, required: true, trim: true },
    transporterName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    address: { type: String, default: "", trim: true },
    businessCardImage: { type: String, default: "", select: false },
    archivedAt: Date
  },
  { timestamps: true }
);

transporterSchema.index({ tenantId: 1, transportName: 1, transporterName: 1 });

export type TransporterDocument = InferSchemaType<typeof transporterSchema>;
export const Transporter = model("Transporter", transporterSchema);
