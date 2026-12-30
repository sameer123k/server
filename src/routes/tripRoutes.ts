import { randomBytes } from "crypto";
import { Router } from "express";
import mongoose from "mongoose";
import Decimal from "decimal.js";
import { z } from "zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import { Driver } from "../models/Driver";
import { Trip } from "../models/Trip";
import { Transporter } from "../models/Transporter";
import { Vehicle } from "../models/Vehicle";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import { calculateTransporterBalance } from "../utils/tripFinance";
import { requireModule } from "../middlewares/moduleAccess";
import { requireActiveSubscription } from "../middlewares/subscription";

const router = Router();
router.use(requireAuth);
router.use(requireModule("trips"));
router.use(requireActiveSubscription);

const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/, "Enter a valid non-negative amount");
const routeLegSchema = z.object({
  sourceLocation: z.string().trim().min(1).max(120),
  destinationLocation: z.string().trim().min(1).max(120),
  totalFreight: money,
  advance: money,
  dieselExpense: money,
  fastagRecharge: money,
  driverExpense: money,
  extraExpense: money,
  transporterCommission: money.default("0.00")
});
const tripSchema = z.object({
  vehicleId: z.string().refine((value) => mongoose.isValidObjectId(value), "Select a valid vehicle"),
  driverId: z.string().refine((value) => !value || mongoose.isValidObjectId(value), "Select a valid driver").optional(),
  transporterId: z.string().optional(),
  tripDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid trip date"),
  sourceLocation: z.string().trim().min(1).max(120),
  destinationLocation: z.string().trim().min(1).max(120),
  transporterName: z.string().trim().min(1).max(120),
  totalFreight: money,
  advance: money,
  dieselExpense: money,
  fastagRecharge: money,
  driverExpense: money,
  extraExpense: money,
  transporterCommission: money.default("0.00"),
  routeLegs: z.array(routeLegSchema).min(1).optional(),
  podStatus: z.enum(["pending", "delivered", "received", "not_required"]),
  tripStatus: z.enum(["planned", "in_progress", "completed", "cancelled"])
});

router.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const query: Record<string, unknown> = {
      tenantId: req.auth!.tenantId,
      deletedAt: { $exists: false }
    };
    if (req.query.search) {
      const search = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { tripNumber: { $regex: search, $options: "i" } },
        { transporterName: { $regex: search, $options: "i" } },
        { sourceLocation: { $regex: search, $options: "i" } },
        { destinationLocation: { $regex: search, $options: "i" } }
      ];
    }

    const [trips, total] = await Promise.all([
      Trip.find(query)
        .populate({ path: "vehicleId", select: "registrationNumber vehicleType" })
        .populate({ path: "driverId", select: "fullName mobile" })
        .populate({ path: "transporterId", select: "transportName transporterName mobile email" })
        .sort({ tripDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Trip.countDocuments(query)
    ]);

    return success(res, trips, 200, { page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = tripSchema.parse(req.body);
    const vehicle = await findTenantVehicle(input.vehicleId, req.auth!.tenantId);
    const driver = input.driverId ? await findTenantDriver(input.driverId, req.auth!.tenantId) : null;
    const transporter = input.transporterId
      ? await findTenantTransporter(input.transporterId, req.auth!.tenantId)
      : null;
    const amounts = calculateTripAmounts(input);
    const freight = new Decimal(amounts.totalFreight);
    const advance = new Decimal(amounts.advance);
    if (advance.greaterThan(freight)) {
      throw new AppError(400, "Advance cannot be greater than total freight", "INVALID_FREIGHT");
    }
    const transporterBalance = calculateTransporterBalance(amounts).toFixed(2);

    const { transporterId: _transporterId, driverId: _driverId, ...tripInput } = input;
    const trip = await Trip.create({
      ...tripInput,
      ...(driver ? { driverId: driver._id } : {}),
      ...(transporter ? {
        transporterId: transporter._id,
        transporterName: formatTransporterLabel(transporter)
      } : {}),
      tenantId: req.auth!.tenantId,
      tripNumber: createTripNumber(),
      tripDate: new Date(`${input.tripDate}T00:00:00.000Z`),
      sourceLocation: input.routeLegs?.[0].sourceLocation || input.sourceLocation,
      destinationLocation: input.routeLegs?.[input.routeLegs.length - 1].destinationLocation || input.destinationLocation,
      balanceFreight: transporterBalance,
      netBalance: transporterBalance,
      ...amounts,
      vehicleId: vehicle._id
    });

    await trip.populate({ path: "vehicleId", select: "registrationNumber vehicleType" });
    await trip.populate({ path: "driverId", select: "fullName mobile" });
    await trip.populate({ path: "transporterId", select: "transportName transporterName mobile email" });
    return success(res, trip, 201);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = tripSchema.parse(req.body);
    const trip = await Trip.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      deletedAt: { $exists: false }
    });
    if (!trip) throw new AppError(404, "Trip not found", "NOT_FOUND");
    if (trip.balanceStatus === "cleared") {
      throw new AppError(409, "A cleared balance cannot be edited", "BALANCE_CLEARED");
    }

    const vehicle = await findTenantVehicle(input.vehicleId, req.auth!.tenantId);
    const driver = input.driverId ? await findTenantDriver(input.driverId, req.auth!.tenantId) : null;
    const transporter = input.transporterId
      ? await findTenantTransporter(input.transporterId, req.auth!.tenantId)
      : null;
    const { transporterId: _transporterId, driverId: _driverId, ...tripInput } = input;
    const amounts = calculateTripAmounts(input);
    const freight = new Decimal(amounts.totalFreight);
    const advance = new Decimal(amounts.advance);
    if (advance.greaterThan(freight)) {
      throw new AppError(400, "Advance cannot be greater than total freight", "INVALID_FREIGHT");
    }
    const transporterBalance = calculateTransporterBalance(amounts).toFixed(2);

    Object.assign(trip, {
      ...tripInput,
      ...(driver ? { driverId: driver._id } : { driverId: undefined }),
      ...(transporter ? {
        transporterId: transporter._id,
        transporterName: formatTransporterLabel(transporter)
      } : { transporterId: undefined }),
      tripDate: new Date(`${input.tripDate}T00:00:00.000Z`),
      sourceLocation: input.routeLegs?.[0].sourceLocation || input.sourceLocation,
      destinationLocation: input.routeLegs?.[input.routeLegs.length - 1].destinationLocation || input.destinationLocation,
      balanceFreight: transporterBalance,
      netBalance: transporterBalance,
      ...amounts,
      vehicleId: vehicle._id
    });
    await trip.save();
    await trip.populate({ path: "vehicleId", select: "registrationNumber vehicleType" });
    await trip.populate({ path: "driverId", select: "fullName mobile" });
    await trip.populate({ path: "transporterId", select: "transportName transporterName mobile email" });
    return success(res, trip);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/clear", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const trip = await Trip.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      deletedAt: { $exists: false }
    });
    if (!trip) throw new AppError(404, "Trip not found", "NOT_FOUND");
    if (trip.balanceStatus === "cleared") {
      throw new AppError(409, "This balance is already cleared", "BALANCE_CLEARED");
    }
    trip.balanceStatus = "cleared";
    await trip.save();
    return success(res, { balanceStatus: trip.balanceStatus });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/pod", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const podStatus = z.enum(["pending", "delivered", "received", "not_required"]).parse(req.body.podStatus);
    const trip = await Trip.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      deletedAt: { $exists: false }
    });
    if (!trip) throw new AppError(404, "Trip not found", "NOT_FOUND");
    trip.podStatus = podStatus;
    await trip.save();
    return success(res, { podStatus: trip.podStatus });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", requireRole("owner", "admin"), async (req, res, next) => {
  try {
    const trip = await Trip.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId,
      deletedAt: { $exists: false }
    });
    if (!trip) throw new AppError(404, "Trip not found", "NOT_FOUND");
    if (trip.balanceStatus === "cleared") {
      throw new AppError(409, "A cleared balance cannot be deleted", "BALANCE_CLEARED");
    }
    trip.deletedAt = new Date();
    await trip.save();
    return success(res, { deleted: true });
  } catch (error) {
    next(error);
  }
});

async function findTenantDriver(driverId: string, tenantId: string) {
  const driver = await Driver.findOne({
    _id: driverId,
    tenantId
  });
  if (!driver) throw new AppError(400, "Selected driver is not available in this business", "INVALID_DRIVER");
  return driver;
}

async function findTenantVehicle(vehicleId: string, tenantId: string) {
  const vehicle = await Vehicle.findOne({
    _id: vehicleId,
    tenantId,
    status: { $ne: "archived" },
    archivedAt: { $exists: false }
  });
  if (!vehicle) throw new AppError(400, "Selected vehicle is not available in this business", "INVALID_VEHICLE");
  return vehicle;
}

async function findTenantTransporter(transporterId: string, tenantId: string) {
  if (!mongoose.isValidObjectId(transporterId)) {
    throw new AppError(400, "Select a valid transporter", "INVALID_TRANSPORTER");
  }
  const transporter = await Transporter.findOne({
    _id: transporterId,
    tenantId,
    archivedAt: { $exists: false }
  });
  if (!transporter) throw new AppError(400, "Selected transporter is not available in this business", "INVALID_TRANSPORTER");
  return transporter;
}

function calculateTripAmounts(input: z.infer<typeof tripSchema>) {
  const fields = [
    "totalFreight",
    "advance",
    "dieselExpense",
    "fastagRecharge",
    "driverExpense",
    "extraExpense",
    "transporterCommission"
  ] as const;
  const routeLegs = input.routeLegs?.map((leg) => ({
    ...leg,
    totalFreight: new Decimal(leg.totalFreight).toFixed(2),
    advance: new Decimal(leg.advance).toFixed(2),
    dieselExpense: new Decimal(leg.dieselExpense).toFixed(2),
    fastagRecharge: new Decimal(leg.fastagRecharge).toFixed(2),
    driverExpense: new Decimal(leg.driverExpense).toFixed(2),
    extraExpense: new Decimal(leg.extraExpense).toFixed(2),
    transporterCommission: new Decimal(leg.transporterCommission).toFixed(2)
  }));
  const amounts = Object.fromEntries(fields.map((field) => [
    field,
    routeLegs
      ? routeLegs.reduce((total, leg) => total.plus(leg[field]), new Decimal(0)).toFixed(2)
      : new Decimal(input[field]).toFixed(2)
  ])) as Record<typeof fields[number], string>;

  return { ...amounts, ...(routeLegs ? { routeLegs } : {}) };
}

function formatTransporterLabel(transporter: { transportName: string; transporterName: string }) {
  return `${transporter.transportName} — ${transporter.transporterName}`;
}

function createTripNumber() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `TH-${date}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export default router;
