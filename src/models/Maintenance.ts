import { Schema, model, InferSchemaType } from "mongoose";

const maintenanceSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    message: { type: String, default: "We are performing scheduled maintenance. Please check back soon." },
    expectedCompletionAt: Date,
    updatedBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin" }
  },
  { timestamps: true }
);

export type MaintenanceDocument = InferSchemaType<typeof maintenanceSchema>;
export const Maintenance = model("Maintenance", maintenanceSchema);
