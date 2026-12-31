import { describe, expect, it } from "vitest";
import { endsBeforeStart } from "./contractPeriod";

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
