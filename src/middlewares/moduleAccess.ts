import { NextFunction, Request, Response } from "express";
import { SoftwareSettings } from "../models/SoftwareSettings";
import { AppError } from "../utils/AppError";

export function requireModule(moduleName: "vehicles" | "trips" | "drivers" | "transporters" | "financials") {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const settings = await SoftwareSettings.findOne().lean();
      const key = `${moduleName}Enabled` as const;
      if (settings && settings[key] === false) {
        throw new AppError(503, `The ${moduleName} module is temporarily unavailable`, "MODULE_DISABLED");
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
