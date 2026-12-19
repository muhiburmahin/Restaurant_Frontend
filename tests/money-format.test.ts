import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { money, moneyExact } from "@/lib/format";

const read = (p: string) => readFileSync(p, "utf8");

describe("money format (batch 58)", () => {
  it("whole dollars render without cents, like the design board", () => {
    expect(money(58)).toBe("$58");
    expect(money(25)).toBe("$25");
    expect(money(100)).toBe("$100");
    expect(money(0)).toBe("$0");
    expect(money(12600)).toBe("$12,600");
    expect(money(-25)).toBe("-$25");
  });

  it("cents appear only when present; moneyExact always shows them", () => {
    expect(money(58.5)).toBe("$58.50");
    expect(money(612.4)).toBe("$612.40");
    expect(moneyExact(77)).toBe("$77.00");
    expect(moneyExact(612.4)).toBe("$612.40");
  });

  it("non-finite values never render $NaN", () => {
    expect(money(Number.NaN)).toBe("$—");
    expect(money(Number.POSITIVE_INFINITY)).toBe("$—");
    expect(moneyExact(Number.NaN)).toBe("$—");
  });

  it("no guest surface interpolates a raw dollar amount", () => {
    const faq = read("src/app/(public)/faq/page.tsx");
    expect(faq).toContain("money(restaurant.depositPerGuest)");
    expect(faq).not.toContain("$${restaurant.depositPerGuest}");
    for (const p of [
      "src/features/private-dining/private-dining.tsx",
      "src/features/catering/catering.tsx",
    ]) {
      expect(read(p)).toContain("moneyExact(estimate.total)");
      expect(read(p)).not.toContain("$${estimate.total}");
    }
  });
});
