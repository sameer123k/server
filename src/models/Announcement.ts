import { Schema, model, InferSchemaType } from "mongoose";

const announcementSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true },
    type: { type: String, enum: ["news", "update", "notice"], default: "notice" },
    published: { type: Boolean, default: false },
    startAt: Date,
    expiresAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "SuperAdmin", required: true }
  },
  { timestamps: true }
);

announcementSchema.index({ published: 1, startAt: 1, expiresAt: 1 });
export type AnnouncementDocument = InferSchemaType<typeof announcementSchema>;
export const Announcement = model("Announcement", announcementSchema);
