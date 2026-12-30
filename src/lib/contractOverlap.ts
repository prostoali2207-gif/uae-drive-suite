import { parseDateTimeInput } from "@/lib/dateUtils";

export interface ContractOverlapRow {
  id: string;
  start_date: string;
  start_time: string | null;
  end_date: string;
  end_time: string | null;
  status: string | null;
  clients?: { full_name: string | null } | { full_name: string | null }[] | null;
}

interface VehicleOverlapInput {
  carId?: string;
  vehicleId?: string;
  startDate: string;
  startTime?: string | null;
  endDate: string;
  endTime?: string | null;
  excludeContractId?: string;
  operation?: string;
}

export const VEHICLE_OVERLAP_MESSAGE = "This vehicle is already booked/rented during this period.";

const IGNORED_CONTRACT_STATUSES = new Set(["cancelled", "canceled", "void", "deleted", "deleted draft"]);

const CONTRACT_FIELD_SETS = [
  {
    vehicleField: "car_id",
    startDateField: "start_date",
    startTimeField: "start_time",
    endDateField: "end_date",
    endTimeField: "end_time",
  },
  {
    vehicleField: "vehicle_id",
    startDateField: "start_date",
    startTimeField: "start_time",
    endDateField: "end_date",
    endTimeField: "end_time",
  },
] as const;

export function formatTimeForOverlap(time: string | null | undefined): string {
  if (!time || time.trim() === "") return "12:00:00";
  const trimmed = time.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return "12:00:00";
}

export function parseContractDateTime(date: string, time?: string | null): Date {
  return parseDateTimeInput(date, formatTimeForOverlap(time)) ?? new Date(Number.NaN);
}

export function isIgnoredOverlapStatus(status: string | null | undefined): boolean {
  return IGNORED_CONTRACT_STATUSES.has((status ?? "").trim().toLowerCase());
}

export function findOverlappingContract(
  contracts: ContractOverlapRow[],
  newStart: Date,
  newEnd: Date,
): ContractOverlapRow | null {
  return (
    contracts.find((contract) => {
      if (isIgnoredOverlapStatus(contract.status)) return false;
      const existingStart = parseContractDateTime(contract.start_date, contract.start_time);
      const existingEnd = parseContractDateTime(contract.end_date, contract.end_time);
      if (Number.isNaN(existingStart.getTime()) || Number.isNaN(existingEnd.getTime())) return false;
      return existingStart < newEnd && existingEnd > newStart;
    }) ?? null
  );
}

export interface VehiclePeriodRow {
  contract_id: string;
  car_id: string;
  started_at: string;
  ended_at: string | null;
}

// contract_vehicles stores UTC instants; contracts store Dubai wall-clock date + time.
function parseDubaiTimestamp(value: string): Date {
  const dubai = new Date(new Date(value).getTime() + 4 * 3_600_000).toISOString();
  return parseContractDateTime(dubai.slice(0, 10), dubai.slice(11, 19));
}

/**
 * When a contract has a vehicle timeline, the car is busy only during its own segments.
 * Without a timeline (or without a segment for the contract's main car) the whole contract counts.
 */
export function findOccupyingContract(
  vehicleId: string,
  mainCarContracts: ContractOverlapRow[],
  segmentContracts: ContractOverlapRow[],
  rows: VehiclePeriodRow[],
  newStart: Date,
  newEnd: Date,
): ContractOverlapRow | null {
  const withOwnSegment = new Set(rows.filter((row) => row.car_id === vehicleId).map((row) => row.contract_id));

  const wholePeriod = findOverlappingContract(
    mainCarContracts.filter((contract) => !withOwnSegment.has(contract.id)),
    newStart,
    newEnd,
  );
  if (wholePeriod) return wholePeriod;

  for (const contract of [...mainCarContracts, ...segmentContracts]) {
    if (isIgnoredOverlapStatus(contract.status)) continue;
    const busy = rows.some((row) => {
      if (row.contract_id !== contract.id || row.car_id !== vehicleId) return false;
      const start = parseDubaiTimestamp(row.started_at);
      const end = row.ended_at
        ? parseDubaiTimestamp(row.ended_at)
        : parseContractDateTime(contract.end_date, contract.end_time);
      return start < newEnd && end > newStart;
    });
    if (busy) return contract;
  }

  return null;
}

function formatDateTimeLabel(date: string, time?: string | null): string {
  return `${date.slice(0, 10)} ${formatTimeForOverlap(time).slice(0, 5)}`;
}

function getClientName(contract: ContractOverlapRow): string {
  const clients = Array.isArray(contract.clients) ? contract.clients[0] : contract.clients;
  return clients?.full_name?.trim() || "Unknown client";
}

export function formatContractOverlapMessage(contract: ContractOverlapRow): string {
  return `${VEHICLE_OVERLAP_MESSAGE} Conflict: ${getClientName(contract)}, contract ${contract.id
    .slice(0, 8)
    .toUpperCase()}, ${formatDateTimeLabel(contract.start_date, contract.start_time)} to ${formatDateTimeLabel(
    contract.end_date,
    contract.end_time,
  )}, status ${contract.status || "unknown"}.`;
}

async function loadVehiclePeriods(
  db: any,
  vehicleId: string,
  mainCarContracts: ContractOverlapRow[],
  excludeContractId?: string,
) {
  const columns = "contract_id, car_id, started_at, ended_at";
  const own = await db.from("contract_vehicles").select(columns).eq("car_id", vehicleId);
  if (own.error) throw new Error(`Could not check vehicle availability: ${own.error.message}`);

  const rows = ((own.data ?? []) as VehiclePeriodRow[]).filter((row) => row.contract_id !== excludeContractId);
  const mainIds = new Set(mainCarContracts.map((contract) => contract.id));
  const otherIds = [...new Set(rows.map((row) => row.contract_id))].filter((id) => !mainIds.has(id));
  if (otherIds.length === 0) return { rows, segmentContracts: [] as ContractOverlapRow[] };

  const others = await db
    .from("contracts")
    .select("id, status, start_date, start_time, end_date, end_time, clients(full_name)")
    .in("id", otherIds);
  if (others.error) throw new Error(`Could not check vehicle availability: ${others.error.message}`);

  return { rows, segmentContracts: (others.data ?? []) as ContractOverlapRow[] };
}

export async function findVehicleContractOverlap(db: any, input: VehicleOverlapInput): Promise<ContractOverlapRow | null> {
  const vehicleId = input.carId ?? input.vehicleId;
  if (!vehicleId) throw new Error("Vehicle is required before checking availability.");

  const newStart = parseContractDateTime(input.startDate, input.startTime);
  const newEnd = parseContractDateTime(input.endDate, input.endTime);
  if (Number.isNaN(newStart.getTime()) || Number.isNaN(newEnd.getTime()) || newEnd <= newStart) {
    throw new Error("End date and time must be after start date and time.");
  }

  const attemptedErrors: string[] = [];

  for (const fields of CONTRACT_FIELD_SETS) {
    let query = db
      .from("contracts")
      .select(
        [
          "id",
          "status",
          `start_date:${fields.startDateField}`,
          `start_time:${fields.startTimeField}`,
          `end_date:${fields.endDateField}`,
          `end_time:${fields.endTimeField}`,
          "clients(full_name)",
        ].join(", "),
      )
      .eq(fields.vehicleField, vehicleId)
      .lte(fields.startDateField, input.endDate)
      .gte(fields.endDateField, input.startDate);

    if (input.excludeContractId) {
      query = query.neq("id", input.excludeContractId);
    }

    const { data, error } = await query;
    if (error) {
      attemptedErrors.push(`${fields.vehicleField}: ${error.message}`);
      console.info("[FleetDesk overlap check]", {
        operation: input.operation ?? "unknown",
        ok: false,
        vehicleField: fields.vehicleField,
        startDateField: fields.startDateField,
        startTimeField: fields.startTimeField,
        endDateField: fields.endDateField,
        endTimeField: fields.endTimeField,
        error: error.message,
      });
      continue;
    }

    const mainCarContracts = (data ?? []) as ContractOverlapRow[];
    const { rows, segmentContracts } = await loadVehiclePeriods(db, vehicleId, mainCarContracts, input.excludeContractId);
    const conflict = findOccupyingContract(vehicleId, mainCarContracts, segmentContracts, rows, newStart, newEnd);
    console.info("[FleetDesk overlap check]", {
      operation: input.operation ?? "unknown",
      ok: true,
      vehicleField: fields.vehicleField,
      candidateCount: mainCarContracts.length + segmentContracts.length,
      hasConflict: !!conflict,
    });

    return conflict;
  }

  throw new Error(`Could not check vehicle availability. Tried fields: ${attemptedErrors.join("; ")}`);
}
