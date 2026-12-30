import { describe, expect, it } from "vitest";
import {
  findOccupyingContract,
  findOverlappingContract,
  formatContractOverlapMessage,
  parseContractDateTime,
  type ContractOverlapRow,
} from "./contractOverlap";

const baseContract: ContractOverlapRow = {
  id: "12345678-aaaa-bbbb-cccc-1234567890ab",
  start_date: "2026-06-10",
  start_time: "10:00:00",
  end_date: "2026-06-15",
  end_time: "10:00:00",
  status: "Active",
  clients: { full_name: "Ali Manager" },
};

function overlap(startDate: string, startTime: string, endDate: string, endTime: string) {
  return findOverlappingContract(
    [baseContract],
    parseContractDateTime(startDate, startTime),
    parseContractDateTime(endDate, endTime),
  );
}

describe("contract overlap protection", () => {
  it("blocks the same vehicle with the same dates and times", () => {
    expect(overlap("2026-06-10", "10:00", "2026-06-15", "10:00")).toBe(baseContract);
  });

  it("blocks the same vehicle with partially overlapping dates and times", () => {
    expect(overlap("2026-06-14", "09:00", "2026-06-18", "10:00")).toBe(baseContract);
  });

  it("blocks a draft contract because it already reserves the vehicle period", () => {
    const draft = { ...baseContract, status: "Draft" };
    const newStart = parseContractDateTime("2026-06-10", "10:00");
    const newEnd = parseContractDateTime("2026-06-15", "10:00");

    expect(findOverlappingContract([draft], newStart, newEnd)).toBe(draft);
  });

  it("allows back-to-back contracts when one ends before the other starts", () => {
    expect(overlap("2026-06-15", "10:00", "2026-06-18", "10:00")).toBeNull();
  });

  it("allows periods with no matching vehicle contracts", () => {
    const result = findOverlappingContract(
      [],
      parseContractDateTime("2026-06-10", "10:00"),
      parseContractDateTime("2026-06-15", "10:00"),
    );
    expect(result).toBeNull();
  });

  it("blocks closed contracts when their rental period overlaps", () => {
    const closed = { ...baseContract, status: "Closed" };
    const newStart = parseContractDateTime("2026-06-10", "10:00");
    const newEnd = parseContractDateTime("2026-06-15", "10:00");

    expect(findOverlappingContract([closed], newStart, newEnd)).toBe(closed);
  });

  it("blocks completed and returned contracts when their rental period overlaps", () => {
    const completed = { ...baseContract, status: "Completed" };
    const returned = { ...baseContract, status: "Returned" };
    const newStart = parseContractDateTime("2026-06-10", "10:00");
    const newEnd = parseContractDateTime("2026-06-15", "10:00");

    expect(findOverlappingContract([completed], newStart, newEnd)).toBe(completed);
    expect(findOverlappingContract([returned], newStart, newEnd)).toBe(returned);
  });

  it("ignores only cancelled, void, and deleted draft contracts", () => {
    const ignoredStatuses = ["Cancelled", "Canceled", "Void", "Deleted", "Deleted Draft"];
    const contracts = ignoredStatuses.map((status) => ({ ...baseContract, id: `${status}-id`, status }));
    const newStart = parseContractDateTime("2026-06-10", "10:00");
    const newEnd = parseContractDateTime("2026-06-15", "10:00");

    expect(findOverlappingContract(contracts, newStart, newEnd)).toBeNull();
  });

  it("includes manager-facing conflict details", () => {
    expect(formatContractOverlapMessage(baseContract)).toContain(
      "This vehicle is already booked/rented during this period.",
    );
    expect(formatContractOverlapMessage(baseContract)).toContain("Ali Manager");
    expect(formatContractOverlapMessage(baseContract)).toContain("12345678");
    expect(formatContractOverlapMessage(baseContract)).toContain("2026-06-10 10:00");
    expect(formatContractOverlapMessage(baseContract)).toContain("2026-06-15 10:00");
    expect(formatContractOverlapMessage(baseContract)).toContain("Active");
  });
});

describe("vehicle timeline occupancy", () => {
  const year: ContractOverlapRow = { ...baseContract, start_date: "2026-01-06", end_date: "2027-01-06" };
  const rows = [
    { contract_id: year.id, car_id: "venue", started_at: "2026-01-06T10:45:00Z", ended_at: "2026-12-24T17:50:00Z" },
    { contract_id: year.id, car_id: "asx", started_at: "2026-12-24T17:50:00Z", ended_at: "2026-12-24T19:00:00Z" },
    { contract_id: year.id, car_id: "venue", started_at: "2026-12-24T19:00:00Z", ended_at: null },
  ];
  const window = (from: string, to: string) =>
    [parseContractDateTime("2026-12-24", from), parseContractDateTime("2026-12-24", to)] as const;

  it("marks a replacement car busy only during its own segment", () => {
    expect(findOccupyingContract("asx", [], [year], rows, ...window("22:00", "22:30"))).toBe(year);
    expect(findOccupyingContract("asx", [], [year], rows, ...window("23:10", "23:50"))).toBeNull();
  });

  it("does not count the whole contract for a car that arrived mid-contract", () => {
    expect(findOccupyingContract("asx", [year], [], rows, ...window("10:00", "11:00"))).toBeNull();
  });

  it("keeps the whole period for contracts without a timeline", () => {
    expect(findOccupyingContract("venue", [year], [], [], ...window("10:00", "11:00"))).toBe(year);
  });
});
