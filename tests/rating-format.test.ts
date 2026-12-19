import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clampRating, formatRating, ratingSummary } from "@/lib/format";

const read = (p: string) => readFileSync(p, "utf8");

describe("rating format (batch 55)", () => {
  it("clamps to the 0-5 scale and absorbs non-finite values", () => {
    expect(clampRating(4.7)).toBe(4.7);
    expect(clampRating(7)).toBe(5);
    expect(clampRating(-2)).toBe(0);
    expect(clampRating(Number.NaN)).toBe(0);
    expect(clampRating(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("always renders one decimal, never a raw backend float", () => {
    expect(formatRating(4.666666)).toBe("4.7");
    expect(formatRating(5)).toBe("5.0");
    expect(formatRating(0)).toBe("0.0");
    expect(formatRating(9.25)).toBe("5.0");
  });

  it("groups and pluralises the review count", () => {
    expect(ratingSummary(4.7, 128)).toBe("4.7 from 128 reviews");
    expect(ratingSummary(5, 1)).toBe("5.0 from 1 review");
    expect(ratingSummary(4.6666, 1234)).toBe("4.7 from 1,234 reviews");
  });

  it("stars fill fractionally instead of rounding 4.7 up to five", () => {
    const misc = read("src/components/ui/misc.tsx");
    expect(misc).toContain("clamped - (i - 1)");
    expect(misc).not.toContain("Math.round(rating)");
    expect(misc).toContain("formatRating(clamped)");
  });

  it("no rating surface interpolates the raw average/count", () => {
    for (const p of [
      "src/app/(public)/page.tsx",
      "src/app/(public)/about/page.tsx",
      "src/features/press/press-page-content.tsx",
      "src/app/(dashboard)/dashboard/reviews/page.tsx",
    ]) {
      const src = read(p);
      expect(src, p).not.toMatch(/\$\{[^}]*averageRating\} from/);
      expect(src, p).not.toContain("reviewCount} reviews");
    }
    const reviews = read("src/app/(dashboard)/dashboard/reviews/page.tsx");
    expect(reviews).toContain('total ? formatRating(average) : "—"');
    expect(reviews).toContain('countLabel(d.stars, "star")');
  });
});
