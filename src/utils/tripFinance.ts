import Decimal from "decimal.js";

export type TripAmounts = {
  totalFreight: string;
  advance: string;
  dieselExpense: string;
  fastagRecharge: string;
  extraExpense: string;
  driverExpense: string;
  transporterCommission: string;
};

export function calculateTransporterBalance(
  amounts: Pick<TripAmounts, "totalFreight" | "advance" | "transporterCommission">
) {
  return new Decimal(amounts.totalFreight)
    .minus(amounts.transporterCommission)
    .minus(amounts.advance);
}
