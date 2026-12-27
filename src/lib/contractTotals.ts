export interface TotalsInput {
  balance_due?: number;
  deposit_amount: number;
  deposit_status?: string | null;
}

export interface ContractTotals {
  count: number;
  debt: number;
  closedDebt: number;
  depositsHeld: number;
}

// A deposit is no longer with the company once it is returned, split (partial) or forfeited.
const SETTLED_DEPOSIT_STATUSES = new Set(["returned", "partial", "forfeited"]);

export function getContractTotals<T extends TotalsInput>(rows: T[], isClosed: (row: T) => boolean): ContractTotals {
  // Sum in fils so long lists do not pick up floating point noise.
  let debt = 0;
  let closedDebt = 0;
  let depositsHeld = 0;

  for (const row of rows) {
    // An overpayment on one contract must not reduce another client's debt.
    const due = Math.max(0, Math.round(Number(row.balance_due || 0) * 100));
    debt += due;
    if (isClosed(row)) closedDebt += due;

    const status = String(row.deposit_status ?? "").trim().toLowerCase();
    if (!SETTLED_DEPOSIT_STATUSES.has(status)) {
      depositsHeld += Math.max(0, Math.round(Number(row.deposit_amount || 0) * 100));
    }
  }

  return { count: rows.length, debt: debt / 100, closedDebt: closedDebt / 100, depositsHeld: depositsHeld / 100 };
}
