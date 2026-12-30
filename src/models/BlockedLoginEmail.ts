import { Schema, model, InferSchemaType } from "mongoose";

const blockedLoginEmailSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    reason: { type: String, default: "Blocked from Super Admin security notification" },
    blockedBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin", required: true }
  },
  { timestamps: true }
);

export type BlockedLoginEmailDocument = InferSchemaType<typeof blockedLoginEmailSchema>;
export const BlockedLoginEmail = model("BlockedLoginEmail", blockedLoginEmailSchema);
