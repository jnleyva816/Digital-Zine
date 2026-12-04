import { describe, expect, it } from "vitest";
import { sinceLabel } from "./relative-time";

const now = new Date("2026-11-30T15:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("sinceLabel (DIG-158)", () => {
  it("says just now under a minute, and for a time slightly in the future", () => {
    expect(sinceLabel(ago(30_000), now)).toBe("just now");
    expect(sinceLabel(ago(-5_000), now)).toBe("just now");
  });

  it("counts minutes, then hours", () => {
    expect(sinceLabel(ago(MIN), now)).toBe("1m ago");
    expect(sinceLabel(ago(59 * MIN), now)).toBe("59m ago");
    expect(sinceLabel(ago(HOUR), now)).toBe("1h ago");
    expect(sinceLabel(ago(23 * HOUR), now)).toBe("23h ago");
  });

  it("says yesterday for 24 to 48 hours, then the date", () => {
    expect(sinceLabel(ago(30 * HOUR), now)).toBe("yesterday");
    expect(sinceLabel("2026-11-12T09:00:00Z", now)).toBe("Nov 12");
  });

  it("adds the year for another year", () => {
    expect(sinceLabel("2025-11-12T09:00:00Z", now)).toBe("Nov 12, 2025");
  });

  it("gives an empty string for an unreadable time", () => {
    expect(sinceLabel("not a date", now)).toBe("");
  });
});
