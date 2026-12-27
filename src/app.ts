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
import { errorHandler } from "./middlewares/errorHandler";

export const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin: env.CLIENT_URL,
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
