import { describe, expect, it } from "vitest";
import { formatDay, formatKickoff, LEAGUE_ZONES } from "./time";

describe("kickoff formatting", () => {
  it("Palace v Man United, 13 Dec 2026 19:00 UK = 11:00 PT", () => {
    const k = new Date("2026-12-13T19:00:00Z");
    expect(formatKickoff(k, LEAGUE_ZONES.UK)).toBe("7:00pm");
    expect(formatKickoff(k, LEAGUE_ZONES.PT)).toBe("11:00am");
  });
  it("Hull v Spurs, 14 Dec 2026 20:00 UK = 12:00 PT", () => {
    const k = new Date("2026-12-14T20:00:00Z");
    expect(formatKickoff(k, LEAGUE_ZONES.PT)).toBe("12:00pm");
    expect(formatDay(k, LEAGUE_ZONES.PT)).toBe("Monday 14 Dec");
  });
  it("handles the UK/US DST gap in March (7h instead of 8h)", () => {
    // 20 Mar 2027: US has sprung forward (14 Mar), UK hasn't (28 Mar) → 7h gap.
    const k = new Date("2027-03-20T15:00:00Z");
    expect(formatKickoff(k, LEAGUE_ZONES.UK)).toBe("3:00pm");
    expect(formatKickoff(k, LEAGUE_ZONES.PT)).toBe("8:00am");
  });
});
