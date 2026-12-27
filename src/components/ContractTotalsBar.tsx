import type { ContractTotals } from "@/lib/contractTotals";

const formatAed = (value: number) => `AED ${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export function ContractTotalsBar({ totals, balancesFailed }: { totals: ContractTotals; balancesFailed: boolean }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3 border-b border-border px-4 py-3">
      <div>
        <dt className="text-[10px] font-semibold uppercase text-muted-foreground">Contracts</dt>
        <dd className="font-mono text-base text-foreground">{totals.count}</dd>
      </div>
      <div>
        <dt className="text-[10px] font-semibold uppercase text-muted-foreground">Total due</dt>
        <dd className="font-mono text-base font-semibold text-tint-rose-foreground">
          {balancesFailed ? "—" : formatAed(totals.debt)}
        </dd>
      </div>
      {!balancesFailed && totals.closedDebt > 0 && totals.closedDebt < totals.debt && (
        <div>
          <dt className="text-[10px] font-semibold uppercase text-muted-foreground">Of which closed</dt>
          <dd className="font-mono text-base text-tint-rose-foreground">{formatAed(totals.closedDebt)}</dd>
        </div>
      )}
      <div>
        <dt className="text-[10px] font-semibold uppercase text-muted-foreground">Deposits held</dt>
        <dd className="font-mono text-base text-foreground">{formatAed(totals.depositsHeld)}</dd>
      </div>
    </dl>
  );
}
