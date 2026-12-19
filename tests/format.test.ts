import { describe, expect, it } from "vitest";
import { confirmationCode, money, moneyExact, round2 } from "@/lib/format";

describe("format helpers", () => {
  it("formats money", () => {
    expect(money(46)).toContain("46");
    expect(moneyExact(612.4)).toBe("$612.40");
    expect(moneyExact(12600)).toBe("$12,600.00");
  });
  it("rounds to cents", () => {
    expect(round2(1.005 * 100 / 100)).toBe(1);
    expect(round2(70.064)).toBe(70.06);
    expect(round2(70.066)).toBe(70.07);
  });
  it("confirmation codes carry prefix + 4 digits", () => {
    expect(confirmationCode("EO-RES")).toMatch(/^EO-RES-\d{4}$/);
  });
});
