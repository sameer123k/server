import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { connectDatabase } from "./config/database";
import authRoutes from "./routes/authRoutes";
import vehicleRoutes from "./routes/vehicleRoutes";
import tripRoutes from "./routes/tripRoutes";
import transporterRoutes from "./routes/transporterRoutes";
import driverRoutes from "./routes/driverRoutes";
import superAdminRoutes from "./routes/superAdminRoutes";
import subscriptionRoutes from "./routes/subscriptionRoutes";
import { Maintenance } from "./models/Maintenance";
import { Announcement } from "./models/Announcement";
import { SoftwareSettings } from "./models/SoftwareSettings";
import { errorHandler } from "./middlewares/errorHandler";

export const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || origin === env.CLIENT_URL || origin === env.SUPER_ADMIN_CLIENT_URL) {
      callback(null, true);
    } else {
      callback(new Error("Origin is not allowed"));
    }
  },
  credentials: true
}));
app.use(compression());
app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());
app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

app.get("/", (_req, res) => {
  res.json({
    success: true,
    data: {
      status: "ok",
      service: "transport-hisab-api",
      health: "/api/health"
    }
  });
});

app.get("/api/health", (_req, res) => {
  res.json({ success: true, data: { status: "ok", service: "transport-hisab-api" } });
});

app.use("/api", async (_req, _res, next) => {
  try {
    await connectDatabase();
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api/super-admin", superAdminRoutes);
app.use("/api/subscriptions", subscriptionRoutes);

app.get("/api/public/system-status", async (_req, res, next) => {
  try {
    const maintenance = await Maintenance.findOne().sort({ updatedAt: -1 }).lean();
    const settings = await SoftwareSettings.findOne().sort({ updatedAt: -1 }).lean();
    return res.json({
      success: true,
      data: {
        maintenance: maintenance || { enabled: false, message: "" },
        settings: settings || {},
        announcements: settings?.announcementsEnabled === false ? [] : await Announcement.find({
          published: true,
          $and: [
            { $or: [{ startAt: { $exists: false } }, { startAt: { $lte: new Date() } }] },
            { $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] }
          ]
        }).sort({ createdAt: -1 }).lean()
      }
    });
  } catch (error) {
    next(error);
  }
});

app.use("/api", async (req, res, next) => {
  if (req.path.startsWith("/super-admin") || req.path.startsWith("/public/")) return next();
  try {
    const maintenance = await Maintenance.findOne({ enabled: true }).lean();
    if (maintenance) {
      return res.status(503).json({
        success: false,
        error: {
          code: "MAINTENANCE_MODE",
          message: maintenance.message,
          expectedCompletionAt: maintenance.expectedCompletionAt || null
        }
      });
    }
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/transporters", transporterRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/trips", tripRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "API endpoint not found" }
  });
});

app.use(errorHandler);

export default app;
