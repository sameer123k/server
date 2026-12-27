import { describe, expect, it } from "vitest";
import { calculateTransporterBalance } from "./tripFinance";

describe("calculateTransporterBalance", () => {
  it("subtracts commission and advance from freight without deducting trip expenses", () => {
    const balance = calculateTransporterBalance({
      totalFreight: "50000.00",
      dieselExpense: "10000.00",
      advance: "40000.00",
      fastagRecharge: "5000.00",
      extraExpense: "5000.00",
      driverExpense: "5000.00",
      transporterCommission: "3000.00"
    });

    expect(balance.toFixed(2)).toBe("7000.00");
  });
});
