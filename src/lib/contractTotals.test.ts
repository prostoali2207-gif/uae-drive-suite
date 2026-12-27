import { describe, expect, it } from "vitest";
import { getContractTotals } from "./contractTotals";

describe("getContractTotals", () => {
  it("sums debt and held deposits separately", () => {
    const rows = [
      { balance_due: 100.1, deposit_amount: 1000, deposit_status: "pending", closed: false },
      { balance_due: 200.2, deposit_amount: 500, deposit_status: "Pending Return", closed: true },
      { balance_due: -50, deposit_amount: 1000, deposit_status: "returned", closed: true },
      { balance_due: 0, deposit_amount: 1000, deposit_status: "partial", closed: true },
    ];
    expect(getContractTotals(rows, (row) => row.closed)).toEqual({
      count: 4,
      debt: 300.3,
      closedDebt: 200.2,
      depositsHeld: 1500,
    });
  });
});
