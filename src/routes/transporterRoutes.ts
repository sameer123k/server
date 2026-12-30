import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import { Transporter } from "../models/Transporter";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import { requireModule } from "../middlewares/moduleAccess";
import { requireActiveSubscription } from "../middlewares/subscription";

const router = Router();
router.use(requireAuth);
router.use(requireModule("transporters"));
router.use(requireActiveSubscription);

const transporterSchema = z.object({
  transportName: z.string().trim().min(2).max(120),
  transporterName: z.string().trim().min(2).max(100),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, "Mobile number must be exactly 10 digits"),
  businessCardImage: z.string().max(700000).refine(
    (value) => value === "" || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value),
    "Business card must be a JPG, PNG or WebP data URL"
  )
});

router.get("/", async (req, res, next) => {
  try {
    const query: Record<string, unknown> = {
      tenantId: req.auth!.tenantId,
      archivedAt: { $exists: false }
    };
    if (req.query.search) {
      const search = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { transportName: { $regex: search, $options: "i" } },
        { transporterName: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } }
      ];
    }

    const transporters = await Transporter.find(query)
      .sort({ transportName: 1, transporterName: 1 })
      .lean();
    return success(res, transporters);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, "Transporter not found", "NOT_FOUND");
    }
    const transporter = await Transporter.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      archivedAt: { $exists: false }
    }).select("+businessCardImage");
    if (!transporter) throw new AppError(404, "Transporter not found", "NOT_FOUND");
    return success(res, transporter);
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = transporterSchema.parse(req.body);
    const transporter = await Transporter.create({
      ...input,
      tenantId: req.auth!.tenantId
    });
    const { businessCardImage: _businessCardImage, ...result } = transporter.toObject();
    return success(res, result, 201);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = transporterSchema.parse(req.body);
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, "Transporter not found", "NOT_FOUND");
    }
    const transporter = await Transporter.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      archivedAt: { $exists: false }
    }).select("+businessCardImage");
    if (!transporter) throw new AppError(404, "Transporter not found", "NOT_FOUND");

    Object.assign(transporter, input);
    await transporter.save();
    const { businessCardImage: _businessCardImage, ...result } = transporter.toObject();
    return success(res, result);
  } catch (error) {
    next(error);
  }
});

export default router;
