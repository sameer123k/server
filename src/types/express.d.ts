import "express";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        tenantId: string;
        role: "owner" | "admin" | "accountant" | "manager" | "viewer";
      };
    }
  }
}
