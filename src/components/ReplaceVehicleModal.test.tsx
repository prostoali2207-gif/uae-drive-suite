import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReplaceVehicleModal } from "./ReplaceVehicleModal";

// A temporary swap entered after the replacement car was already rented to someone else.
const { supabase, rpc, toast } = vi.hoisted(() => {
  const cars = [
    { id: "car-a", plate: "X 10001", make: "Make", model: "Alpha", year: 2021, status: "Rented" },
    { id: "car-b", plate: "X 20002", make: "Make", model: "Beta", year: 2020, status: "Available" },
  ];
  const contracts = [
    { id: "aaaaaaaa-own", car_id: "car-a", status: "Active", start_date: "2026-01-06", start_time: "14:45:00", end_date: "2027-01-06", end_time: "14:45:00", rate_type: "Monthly", rate_amount: 3000, initial_mileage: 1000, clients: { full_name: "Test Client One" } },
    { id: "bbbbbbbb-other", car_id: "car-b", status: "Closed", start_date: "2026-12-26", start_time: "12:30:00", end_date: "2026-12-28", end_time: "13:30:00", clients: { full_name: "Test Client Two" } },
  ];
  const tables: Record<string, any[]> = {
    cars,
    contracts,
    contract_fees: [],
    car_maintenance: [],
    contract_vehicles: [{ contract_id: "aaaaaaaa-own", car_id: "car-a", started_at: "2026-10-21T10:00:00Z", ended_at: null, daily_rate: 3000 / 30 }],
  };
  const from = vi.fn((table: string) => {
    let rows = [...(tables[table] ?? [])];
    let single = false;
    const query: any = {
      eq: (key: string, value: unknown) => ((rows = rows.filter((r) => !(key in r) || r[key] === value)), query),
      neq: (key: string, value: unknown) => ((rows = rows.filter((r) => r[key] !== value)), query),
      in: (key: string, values: unknown[]) => ((rows = rows.filter((r) => values.includes(r[key]))), query),
      single: () => ((single = true), query),
      maybeSingle: () => ((single = true), query),
      then: (resolve: any, reject: any) =>
        Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null }).then(resolve, reject),
    };
    for (const name of ["select", "lte", "gte", "is", "not", "order", "limit"]) query[name] = () => query;
    return query;
  });
  const rpc = vi.fn(async () => ({ data: "new-row", error: null }));
  return {
    rpc,
    toast: vi.fn(),
    supabase: { from, rpc, auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) } },
  };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase }));
vi.mock("@/lib/supabase", () => ({ supabase }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }), toast }));

Object.defineProperty(globalThis, "ResizeObserver", {
  writable: true,
  value: class { observe() {} unobserve() {} disconnect() {} },
});
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { writable: true, value: () => {} });

describe("backdated temporary replacement", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T17:00:00+04:00") }));
  afterEach(() => vi.useRealTimers());

  it("asks for the return time instead of dead-ending, then saves", async () => {
    const onClose = vi.fn();
    render(
      <ReplaceVehicleModal contractId="aaaaaaaa-own" currentCarId="car-a" contractStartDate="2026-01-06" isOpen presentation="page" onClose={onClose} onSuccess={() => undefined} />,
    );

    fireEvent.click(await screen.findByRole("combobox", { name: /select new vehicle/i }).catch(async () => (await screen.findByText("Select new vehicle")).closest("button")!));
    fireEvent.click(await screen.findByText("X 20002"));
    fireEvent.change(document.getElementById("replacement-time-page")!, { target: { value: "2026-12-24T21:50" } });
    fireEvent.change(document.getElementById("monthly-price-page") ?? screen.getAllByRole("spinbutton").at(-1)!, { target: { value: "3000" } });

    // Reason is a Radix select: open it with the keyboard and pick an option.
    const reason = screen.getByText("Select reason").closest("button")!;
    fireEvent.keyDown(reason, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Customer Request" }));

    const confirm = screen.getByRole("button", { name: "Confirm Replacement" });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);

    expect(await screen.findByRole("alert")).toHaveTextContent("Test Client Two");
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.change(document.getElementById("return-time")!, { target: { value: "2026-12-24T23:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Replacement" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith("record_returned_replacement", expect.objectContaining({ p_old_car_id: "car-a", p_new_car_id: "car-b" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
