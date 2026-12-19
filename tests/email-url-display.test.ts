import { describe, expect, it } from "vitest";
import {
  mapPress, mapRestaurantProfile, safeEmail, safeExternalUrl,
} from "@/features/public-content/mappers";
import { RESTAURANT } from "@/lib/constants/restaurant";

describe("email/URL display sweep (batch 62)", () => {
  it("keeps real http(s) press links, drops other schemes and credential URLs", () => {
    expect(safeExternalUrl("https://example.com/review")).toBe("https://example.com/review");
    expect(safeExternalUrl("http://example.com/review")).toBe("http://example.com/review");
    for (const bad of [
      "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=",
      "//example.com/review", "/press", "https://user:pass@example.com/x",
      "https://localhost/x", "https://exa mple.com/x", "", null, 42,
    ]) expect(safeExternalUrl(bad)).toBe("");
  });

  it("keeps plain emails, drops mailto header injection", () => {
    expect(safeEmail(" press@example.com ")).toBe("press@example.com");
    for (const bad of [
      "press@example.com?subject=Hi", "press@example.com&body=x",
      "press@example", "not an email", "", null,
    ]) expect(safeEmail(bad)).toBe("");
  });

  it("backend press payload cannot smuggle unsafe hrefs onto the public page", () => {
    const press = mapPress({
      items: [{
        id: "p1", outletName: "City Eats", quote: "Great.",
        url: "javascript:alert(1)", createdAt: "2026-11-20T00:00:00.000Z",
      }],
      blocks: [{
        blockKey: "intro", body: "Hi.", isPlaceholder: false,
        data: { mediaContactEmail: "press@example.com?subject=Hi" },
      }],
    });
    expect(press.items[0].url).toBe("");
    expect(press.mediaContact).toBeNull();
  });

  it("invalid backend restaurant email falls back instead of rendering raw", () => {
    const profile = mapRestaurantProfile({
      profile: { email: "hello@example.com?subject=Hi" },
      location: { email: "also bad" },
    });
    expect(profile.email).toBe(RESTAURANT.email);
    expect(mapRestaurantProfile({ profile: { email: "hello@emberandoak.example" } }).email)
      .toBe("hello@emberandoak.example");
  });
});
