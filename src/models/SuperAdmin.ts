import { Schema, model, InferSchemaType } from "mongoose";

const superAdminSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    refreshTokenHash: { type: String, select: false },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export type SuperAdminDocument = InferSchemaType<typeof superAdminSchema>;
export const SuperAdmin = model("SuperAdmin", superAdminSchema);
