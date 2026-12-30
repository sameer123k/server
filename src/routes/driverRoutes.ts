import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth, requireRole } from "../middlewares/auth";
import { Driver } from "../models/Driver";
import { AppError } from "../utils/AppError";
import { success } from "../utils/api";
import { requireModule } from "../middlewares/moduleAccess";
import { requireActiveSubscription } from "../middlewares/subscription";

const router = Router();
router.use(requireAuth);
router.use(requireModule("drivers"));
router.use(requireActiveSubscription);

const documentImage = z.string().max(700000).refine(
  (value) => value === "" || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value),
  "Documents must be JPG, PNG or WebP data URLs"
);
const driverSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  mobile: z.string().trim().regex(/^[0-9]{10}$/, "Mobile number must be exactly 10 digits"),
  address: z.string().trim().min(2).max(250),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  salaryAmount: z.coerce.number().nonnegative().optional().default(0),
  salaryStatus: z.enum(["paid", "pending"]).optional().default("pending"),
  assignedVehicleId: z.string().refine((value) => !value || mongoose.isValidObjectId(value), "Select a valid vehicle").optional().or(z.literal("")),
  panCardImage: documentImage,
  aadhaarCardImage: documentImage,
  drivingLicenseImage: documentImage,
  status: z.enum(["active", "inactive"])
});

router.get("/", async (req, res, next) => {
  try {
    const query: Record<string, unknown> = { tenantId: req.auth!.tenantId };
    if (req.query.search) {
      const search = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } },
        { address: { $regex: search, $options: "i" } }
      ];
    }
    if (req.query.status) {
      query.status = z.enum(["active", "inactive"]).parse(String(req.query.status));
    }

    const drivers = await Driver.find(query).sort({ fullName: 1 }).lean();
    return success(res, drivers.map((driver) => ({
      ...driver,
      documentsUploaded: Number(driver.panCardUploaded) +
        Number(driver.aadhaarCardUploaded) +
        Number(driver.drivingLicenseUploaded)
    })));
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, "Driver not found", "NOT_FOUND");
    }
    const driver = await Driver.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId
    }).select("+panCardImage +aadhaarCardImage +drivingLicenseImage");
    if (!driver) throw new AppError(404, "Driver not found", "NOT_FOUND");
    return success(res, driver);
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    const input = driverSchema.parse(req.body);
    const inputData = {
      ...input,
      assignedVehicleId: input.assignedVehicleId || null,
      salaryAmount: String(input.salaryAmount),
    };
    const driver = await Driver.create({
      ...inputData,
      tenantId: req.auth!.tenantId,
      panCardUploaded: Boolean(input.panCardImage),
      aadhaarCardUploaded: Boolean(input.aadhaarCardImage),
      drivingLicenseUploaded: Boolean(input.drivingLicenseImage)
    });
    const {
      panCardImage: _panCardImage,
      aadhaarCardImage: _aadhaarCardImage,
      drivingLicenseImage: _drivingLicenseImage,
      ...result
    } = driver.toObject();
    const documentsUploaded = Number(result.panCardUploaded) +
      Number(result.aadhaarCardUploaded) +
      Number(result.drivingLicenseUploaded);
    return success(res, { ...result, documentsUploaded }, 201);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", requireRole("owner", "admin", "accountant", "manager"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError(404, "Driver not found", "NOT_FOUND");
    }
    const input = driverSchema.partial().parse(req.body);
    const driver = await Driver.findOne({
      _id: req.params.id,
      tenantId: req.auth!.tenantId
    }).select("+panCardImage +aadhaarCardImage +drivingLicenseImage");
    if (!driver) throw new AppError(404, "Driver not found", "NOT_FOUND");

    Object.assign(driver, {
      ...input,
      ...(input.assignedVehicleId !== undefined ? { assignedVehicleId: input.assignedVehicleId || null } : {}),
      ...(input.salaryAmount !== undefined ? { salaryAmount: String(input.salaryAmount) } : {})
    });
    if (input.panCardImage !== undefined) driver.panCardUploaded = Boolean(input.panCardImage);
    if (input.aadhaarCardImage !== undefined) driver.aadhaarCardUploaded = Boolean(input.aadhaarCardImage);
    if (input.drivingLicenseImage !== undefined) driver.drivingLicenseUploaded = Boolean(input.drivingLicenseImage);
    await driver.save();

    const {
      panCardImage: _panCardImage,
      aadhaarCardImage: _aadhaarCardImage,
      drivingLicenseImage: _drivingLicenseImage,
      ...result
    } = driver.toObject();
    const documentsUploaded = Number(result.panCardUploaded) +
      Number(result.aadhaarCardUploaded) +
      Number(result.drivingLicenseUploaded);
    return success(res, { ...result, documentsUploaded });
  } catch (error) {
    next(error);
  }
});

export default router;
