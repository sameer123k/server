import mongoose from "mongoose";
import { env } from "./env";
import { SubscriptionPlan } from "../models/SubscriptionPlan";

const CORE_FEATURES = [
  "Vehicle Management",
  "Trip Management",
  "Calculation Management",
  "Driver Management",
  "Transporter Management",
  "Trip Calculator",
  "Profit & Loss Calculation",
  "Balance Management",
  "Profile Settings",
  "Support System"
];

let connectionPromise: Promise<void> | undefined;

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (mongoose.connection.readyState === 0) connectionPromise = undefined;

  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise();
    return;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
      connectTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS
    })
      .then(async () => {
        await seedSubscriptionPlans();
        console.log("MongoDB connected");
      })
      .catch((error: unknown) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  async function seedSubscriptionPlans() {
    const defaults = [
      { name: "Solo", code: "SOLO", truckMin: 1, truckMax: 1, monthlyPrice: 299, yearlyPrice: 2990, sortOrder: 1,
        features: CORE_FEATURES },
      { name: "Starter", code: "STARTER", truckMin: 2, truckMax: 5, monthlyPrice: 499, yearlyPrice: 4990, sortOrder: 2,
        features: CORE_FEATURES },
      { name: "Basic", code: "BASIC", truckMin: 6, truckMax: 10, monthlyPrice: 699, yearlyPrice: 6990, sortOrder: 3,
        features: CORE_FEATURES },
      { name: "Professional", code: "PROFESSIONAL", truckMin: 11, truckMax: 20, monthlyPrice: 999, yearlyPrice: 9990, sortOrder: 4,
        recommended: true, features: CORE_FEATURES },
      { name: "Business", code: "BUSINESS", truckMin: 21, truckMax: 30, monthlyPrice: 1299, yearlyPrice: 12990, sortOrder: 5,
        features: CORE_FEATURES },
      { name: "Premium", code: "PREMIUM", truckMin: 31, truckMax: 50, monthlyPrice: 1799, yearlyPrice: 17990, sortOrder: 6,
        features: CORE_FEATURES }
    ];
    for (const plan of defaults) {
      const legacy = await SubscriptionPlan.findOne({ code: plan.code });
      if (!legacy) {
        await SubscriptionPlan.create(plan);
        continue;
      }
      const isSeedPlan = legacy.monthlyPrice === legacy.yearlyPrice / 10 &&
        (legacy.truckMax === 5 || legacy.truckMax === 10 || legacy.truckMax === 20 ||
          legacy.truckMax === 30 || legacy.truckMax === 50);
      if (isSeedPlan) {
        await SubscriptionPlan.updateOne({ _id: legacy._id }, {
          $set: {
            name: plan.name,
            description: "",
            truckMin: plan.truckMin,
            truckMax: plan.truckMax,
            monthlyPrice: plan.monthlyPrice,
            yearlyPrice: plan.yearlyPrice,
            features: plan.features,
            recommended: plan.recommended || false,
            active: true,
            sortOrder: plan.sortOrder
          }
        });
      }
    }
    await SubscriptionPlan.deleteMany({ code: "ENTERPRISE" });
  }

  await connectionPromise;
}
