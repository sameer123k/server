import { Schema, model, InferSchemaType } from "mongoose";

const loginActivitySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    success: { type: Boolean, required: true },
    reason: { type: String, default: "" },
    ipAddress: { type: String, default: "" },
    userAgent: { type: String, default: "" }
  },
  { timestamps: true }
);

loginActivitySchema.index({ createdAt: -1 });
export type LoginActivityDocument = InferSchemaType<typeof loginActivitySchema>;
export const LoginActivity = model("LoginActivity", loginActivitySchema);
