import { Schema, model, InferSchemaType, Types } from "mongoose";

const membershipSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: {
      type: String,
      enum: ["owner", "admin", "accountant", "manager", "viewer"],
      required: true
    },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

membershipSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, isActive: 1 });

export type MembershipDocument = InferSchemaType<typeof membershipSchema>;
export const Membership = model("Membership", membershipSchema);
