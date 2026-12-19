import { describe, expect, it } from "vitest";
import { formatAddress } from "@/lib/format";
import { mapRestaurantProfile } from "@/features/public-content/mappers";
import { RESTAURANT } from "@/lib/constants/restaurant";

describe("address display sweep (batch 63)", () => {
  it("joins clean parts in design form, state + postal together", () => {
    expect(formatAddress(["128 Hearth Lane", "", "Downtown", "NY 10001"]))
      .toBe("128 Hearth Lane, Downtown, NY 10001");
  });

  it("drops duplicate segments, stray commas and extra whitespace", () => {
    expect(formatAddress(["128 Hearth Lane, Downtown,", null, "downtown", "  "]))
      .toBe("128 Hearth Lane, Downtown");
    expect(formatAddress(["128  Hearth\nLane", "Suite 4;", "Downtown"]))
      .toBe("128 Hearth Lane, Suite 4, Downtown");
    expect(formatAddress([undefined, "", null])).toBe("");
  });

  it("backend profile address never renders a doubled city or comma", () => {
    const profile = mapRestaurantProfile({
      location: {
        addressLine1: "128 Hearth Lane, Downtown,",
        city: "Downtown",
        state: "NY",
        postalCode: "10001",
      },
    });
    expect(profile.address).toBe("128 Hearth Lane, Downtown, NY 10001");
    expect(mapRestaurantProfile({ location: {} }).address).toBe(RESTAURANT.address);
  });
});
