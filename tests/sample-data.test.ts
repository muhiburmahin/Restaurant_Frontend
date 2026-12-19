import { describe, expect, it } from "vitest";
import { RESTAURANT } from "@/lib/constants/restaurant";
import { CATEGORIES, DISHES } from "@/lib/sample/menu";
import { REVIEW_DISTRIBUTION } from "@/lib/sample/reviews";

describe("canonical sample dataset reconciles", () => {
  it("review distribution sums to 128 and averages 4.7", () => {
    const total = REVIEW_DISTRIBUTION.reduce((s, r) => s + r.count, 0);
    const weighted = REVIEW_DISTRIBUTION.reduce((s, r) => s + r.stars * r.count, 0);
    expect(total).toBe(RESTAURANT.reviewCount);
    expect(Math.round((weighted / total) * 10) / 10).toBe(RESTAURANT.averageRating);
  });
  it("category counts match dishes", () => {
    for (const c of CATEGORIES) {
      expect(DISHES.filter((d) => d.category === c.id).length).toBe(c.dishCount);
    }
  });
  it("deposit canon", () => {
    expect(RESTAURANT.depositPerGuest).toBe(25);
    expect(RESTAURANT.depositThreshold).toBe(6);
    expect(RESTAURANT.cancellationWindowHours).toBe(24);
    expect(RESTAURANT.walkInWaitMinutes).toBe(25);
    expect(RESTAURANT.loyaltyPoints).toBe(717);
  });
});
