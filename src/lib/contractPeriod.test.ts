import { describe, expect, it } from "vitest";
import { daysFromPlannedReturn, endsBeforeStart } from "./contractPeriod";

describe("endsBeforeStart", () => {
  it("rejects a return date earlier than pickup", () => {
    expect(endsBeforeStart("2026-10-30", "14:35:00", "2026-05-15", "18:50")).toBe(true);
  });
  it("rejects an earlier time on the same day", () => {
    expect(endsBeforeStart("2026-10-30", "14:35:00", "2026-10-30", "14:34")).toBe(true);
  });
  it("allows a same-moment or later return", () => {
    expect(endsBeforeStart("2026-10-30", "14:35:00", "2026-10-30", "14:35")).toBe(false);
    expect(endsBeforeStart("2026-10-30", "14:35:00", "2026-12-15", "09:00")).toBe(false);
    expect(endsBeforeStart("2026-10-30", null, "2026-10-30", null)).toBe(false);
  });
});

describe("daysFromPlannedReturn", () => {
  it("counts early and late days across months", () => {
    expect(daysFromPlannedReturn("2026-12-15", "2026-11-15")).toBe(-30);
    expect(daysFromPlannedReturn("2026-11-28", "2026-12-06")).toBe(8);
    expect(daysFromPlannedReturn("2026-12-15", "2026-12-15")).toBe(0);
  });
});
