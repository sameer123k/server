import { Router } from "express";
import { z } from "zod";
import { Vehicle } from "../models/Vehicle";
import { requireAuth, requireRole } from "../middlewares/auth";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import { requireModule } from "../middlewares/moduleAccess";
import { requireActiveSubscription } from "../middlewares/subscription";

const router = Router();
router.use(requireAuth);
router.use(requireModule("vehicles"));
router.use(requireActiveSubscription);

const vehicleSchema = z.object({
  registrationNumber: z.string().trim().min(3).max(20),
  vehicleType: z.enum(["Open", "Container", "Truck", "Tempo"]),
  model: z.string().optional(),
  make: z.string().optional(),
  purchaseDate: z.string().datetime().optional(),
  purchasePrice: z.number().nonnegative().optional(),
  ownershipType: z.enum(["Owned", "Attached", "Leased"]).optional(),
  rcNumber: z.string().optional(),
  chassisNumber: z.string().optional(),
  insuranceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  insuranceExpiry: z.string().datetime().optional(),
  fitnessExpiry: z.string().datetime().optional(),
  permitExpiry: z.string().datetime().optional(),
  taxRenewalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  pucExpiry: z.string().datetime().optional(),
  weightPassing: z.string().trim().optional(),
  status: z.enum(["active", "inactive", "maintenance", "archived"]).optional(),
  notes: z.string().optional()
});

router.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const query: Record<string, unknown> = { tenantId: req.auth!.tenantId, archivedAt: { $exists: false } };
    if (req.query.search) {
      query.registrationNumber = { $regex: String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    }
    if (req.query.status) query.status = req.query.status;
    if (req.query.vehicleType) query.vehicleType = req.query.vehicleType;

    const [items, total] = await Promise.all([
      Vehicle.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Vehicle.countDocuments(query)
    ]);
    return success(res, items, 200, { page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = vehicleSchema.parse(req.body);
    const activeVehicleCount = await Vehicle.countDocuments({
      tenantId: req.auth!.tenantId,
      archivedAt: { $exists: false }
    });
    if (activeVehicleCount >= req.subscription!.truckLimit) {
      throw new AppError(409, `Your plan allows ${req.subscription!.truckLimit} trucks. Upgrade your plan to add more.`, "TRUCK_LIMIT_REACHED");
    }
    const exists = await Vehicle.findOne({
      tenantId: req.auth!.tenantId,
      registrationNumber: input.registrationNumber.toUpperCase()
    });
    if (exists) throw new AppError(409, "A vehicle with this registration number already exists", "DUPLICATE_VEHICLE");

    const insuranceExpiry = input.insuranceDate
      ? new Date(new Date(`${input.insuranceDate}T00:00:00Z`).getTime() + 365 * 24 * 60 * 60 * 1000)
      : undefined;
    const vehicle = await Vehicle.create({
      ...input,
      insuranceExpiry,
      tenantId: req.auth!.tenantId,
      registrationNumber: input.registrationNumber.toUpperCase(),
      purchasePrice: input.purchasePrice === undefined ? undefined : String(input.purchasePrice)
    });
    return success(res, vehicle, 201);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findOne({ _id: req.params.id, tenantId: req.auth!.tenantId });
    if (!vehicle) throw new AppError(404, "Vehicle not found", "NOT_FOUND");
    return success(res, vehicle);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = vehicleSchema.partial().parse(req.body);
    const vehicle = await Vehicle.findOne({ _id: req.params.id, tenantId: req.auth!.tenantId });
    if (!vehicle) throw new AppError(404, "Vehicle not found", "NOT_FOUND");

    if (input.registrationNumber) input.registrationNumber = input.registrationNumber.toUpperCase();
    const updates = {
      ...input,
      ...(input.purchasePrice !== undefined ? { purchasePrice: String(input.purchasePrice) } : {})
    };
    Object.assign(vehicle, updates);
    if (input.insuranceDate) {
      vehicle.insuranceExpiry = new Date(new Date(`${input.insuranceDate}T00:00:00Z`).getTime() + 365 * 24 * 60 * 60 * 1000);
    }
    await vehicle.save();
    return success(res, vehicle);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", requireRole("owner", "admin"), async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findOne({ _id: req.params.id, tenantId: req.auth!.tenantId });
    if (!vehicle) throw new AppError(404, "Vehicle not found", "NOT_FOUND");
    vehicle.status = "archived";
    vehicle.archivedAt = new Date();
    await vehicle.save();
    return success(res, { archived: true });
  } catch (error) {
    next(error);
  }
});

export default router;
