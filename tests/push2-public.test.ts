import { describe, expect, it } from "vitest";
import {
  contentBody, formatClock, isSampleCopy, mapCareerRole, mapCareerRoles,
  mapContentBlocks, mapFaqs, mapLegalContent, mapPress,
  mapRestaurantProfile, mapSiteTheme, mapStory,
} from "@/features/public-content/mappers";
import { resumeFileError } from "@/features/careers/resume-upload";
import { RESTAURANT } from "@/lib/constants/restaurant";

describe("careers mapper", () => {
  it("maps backend roles to the card shape with honest pay fallback", () => {
    const roles = mapCareerRoles({
      items: [
        {
          id: "r1", slug: "line-cook", title: "Line Cook", department: "KITCHEN",
          type: "FULL_TIME", payRangeLabel: "$22–26/hr",
          locationLabel: "Downtown kitchen", description: "Work the hearth.",
          isOpen: true, postedAt: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "r2", slug: "host", title: "Host", department: "FRONT_OF_HOUSE",
          type: "PART_TIME", payRangeLabel: null, locationLabel: null,
          description: null, isOpen: true, postedAt: "2026-12-02T00:00:00.000Z",
        },
        { id: "", title: "Broken row" },
      ],
      meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
    });
    expect(roles).toEqual([
      {
        id: "r1", title: "Line Cook", type: "Full-time", pay: "$22–26/hr",
        location: "Downtown kitchen", blurb: "Work the hearth.",
      },
      {
        id: "r2", title: "Host", type: "Part-time", pay: "Pay not listed",
        location: "Front of house", blurb: "",
      },
    ]);
  });

  it("maps a single role detail and rejects junk", () => {
    expect(mapCareerRole({ id: "r9", title: "Server", type: "SEASONAL" })?.type)
      .toBe("Seasonal");
    expect(mapCareerRole(null)).toBeNull();
    expect(mapCareerRoles({ items: "nope" })).toEqual([]);
  });
});

describe("content blocks + legal mapper", () => {
  const blocks = [
    {
      blockKey: "policy", title: "Privacy Policy", body: null,
      isPlaceholder: true, updatedAt: "2026-12-01T00:00:00.000Z",
    },
  ];

  it("placeholder legal blocks yield an empty body (skeleton stays)", () => {
    expect(mapLegalContent({ pageKey: "PRIVACY", blocks }))
      .toEqual({ body: "", lastUpdated: "" });
  });

  it("seeded sample copy counts as placeholder even when unflagged", () => {
    expect(isSampleCopy("Sample hero copy — replace before launch.")).toBe(true);
    expect(isSampleCopy("Real owner copy.")).toBe(false);
    const legal = mapLegalContent({
      blocks: [{
        blockKey: "policy", title: "Privacy Policy",
        body: "Sample policy — replace before launch.",
        isPlaceholder: false, updatedAt: "2026-12-01T00:00:00.000Z",
      }],
    });
    expect(legal.body).toBe("");
  });

  it("real legal blocks become headed plain text with last-updated", () => {
    const legal = mapLegalContent({
      blocks: [
        {
          blockKey: "intro", title: "Who we are", body: "We are Ember & Oak.",
          isPlaceholder: false, updatedAt: "2026-12-10T00:00:00.000Z",
        },
        {
          blockKey: "rights", title: "Your rights", body: "## Access\nAsk us.",
          isPlaceholder: false, updatedAt: "2026-12-12T00:00:00.000Z",
        },
      ],
    });
    expect(legal.body).toBe("## Who we are\nWe are Ember & Oak.\n\n## Access\nAsk us.");
    expect(legal.lastUpdated).toBe("2026-12-12");
  });

  it("contentBody skips placeholder/sample blocks and prefers key matches", () => {
    const mapped = mapContentBlocks({
      blocks: [
        { blockKey: "hero", title: "Hero", body: "Sample hero — replace before launch.", isPlaceholder: false },
        { blockKey: "intro", title: "Intro", body: "Real intro.", isPlaceholder: false },
      ],
    });
    expect(contentBody(mapped, ["intro"])).toBe("Real intro.");
    expect(contentBody(mapped.slice(0, 1))).toBeNull();
  });
});

describe("press mapper", () => {
  it("splits quote coverage from award-only items, never inventing headlines", () => {
    const press = mapPress({
      isPlaceholder: false,
      message: null,
      items: [
        {
          id: "p1", outletName: "City Eats", quote: "A masterclass in fire.",
          awardLabel: null, url: "https://example.com/review",
          isPlaceholder: false, isPublished: true,
          createdAt: "2026-11-20T00:00:00.000Z",
        },
        {
          id: "p2", outletName: "City Awards", quote: null,
          awardLabel: "Best New Restaurant", url: null,
          isPlaceholder: false, isPublished: true,
          createdAt: "2026-10-01T00:00:00.000Z",
        },
      ],
      blocks: [
        {
          blockKey: "intro", title: "Press", body: "Media enquiries welcome.",
          isPlaceholder: false,
          data: {
            mediaContactEmail: "press@example.com", factSeats: "64 seats",
          },
        },
      ],
    });
    expect(press.items).toEqual([{
      id: "p1", outlet: "City Eats", headline: "City Eats",
      quote: "A masterclass in fire.", date: "2026-11-20",
      url: "https://example.com/review",
    }]);
    expect(press.awards).toEqual([{
      id: "p2", name: "Best New Restaurant", body: "City Awards", year: "2026",
    }]);
    expect(press.intro).toBe("Media enquiries welcome.");
    expect(press.mediaContact?.email).toBe("press@example.com");
    expect(press.factSeats).toBe("64 seats");
    expect(press.hasAdminContent).toBe(true);
  });

  it("empty backend press is placeholder-honest", () => {
    const press = mapPress({ items: [], blocks: [], isPlaceholder: true });
    expect(press.hasAdminContent).toBe(false);
    expect(press.items).toEqual([]);
    expect(press.intro).toBeNull();
  });
});

describe("faq + story mappers", () => {
  it("maps faq items and drops incomplete rows", () => {
    expect(mapFaqs({
      items: [
        { id: "f1", category: "booking", question: "How far ahead?", answer: "30 days." },
        { id: "f2", category: "", question: "", answer: "orphan" },
      ],
    })).toEqual([{ q: "How far ahead?", a: "30 days.", category: "booking" }]);
  });

  it("maps story team/timeline/suppliers and skips sample blocks", () => {
    const story = mapStory({
      blocks: [
        { blockKey: "intro", body: "Sample story copy — replace before launch.", isPlaceholder: false },
        { blockKey: "sourcing", body: "Farms within 100 miles.", isPlaceholder: false },
      ],
      team: [{ name: "Alex Morgan", roleTitle: "Head Chef", bio: "Twenty years over fire.", photoUrl: null }],
      timeline: [{ yearLabel: "2019", title: "The oven arrives", body: "Brick by brick." }],
      suppliers: [{ name: "Green Acre Farm", kind: "farm", distanceLabel: "12 miles away" }],
    });
    expect(story.intro).toBeNull();
    expect(story.sourcing).toBe("Farms within 100 miles.");
    expect(story.team[0].role).toBe("Head Chef");
    expect(story.timeline[0]).toEqual({ year: "2019", title: "The oven arrives", line: "Brick by brick." });
    expect(story.suppliers[0].name).toBe("Green Acre Farm");
  });
});

describe("restaurant profile mapper", () => {
  it("merges profile/location/hours/wait/policies over constants", () => {
    const profile = mapRestaurantProfile({
      profile: {
        name: "Ember & Oak", tagline: "Wood-fired, seasonal",
        phone: "+12125550123", email: "hello@example.com",
      },
      location: {
        addressLine1: "123 Oak Street", addressLine2: "Suite 2",
        city: "New York", state: "NY", postalCode: "10001",
        phone: "+12125550123", email: null, walkInWaitMinutes: 40,
      },
      walkInWait: { minutes: 35, visible: true },
      hours: [
        { dayOfWeek: 1, isClosed: true, venueOpen: null, venueClose: null, kitchenOpen: null, kitchenClose: null },
        { dayOfWeek: 2, isClosed: false, venueOpen: "17:00", venueClose: "23:00", kitchenOpen: "17:00", kitchenClose: "22:30" },
        { dayOfWeek: 0, isClosed: false, venueOpen: "11:00", venueClose: "22:00", kitchenOpen: "11:00", kitchenClose: "21:30" },
      ],
      diningAreas: [{ name: "Dining Room" }, { name: "Terrace" }],
      policies: {
        reservation: {
          bookingWindowDays: 45, maxOnlinePartySize: 10,
          depositPerGuestCents: 3000, depositPartyThreshold: 8,
        },
        cancellation: { freeCancelHours: 48 },
      },
    });
    expect(profile.phoneHref).toBe("tel:+12125550123");
    expect(profile.address).toBe("123 Oak Street, Suite 2, New York, NY 10001");
    expect(profile.walkInWaitMinutes).toBe(35);
    expect(profile.hours[0]).toMatchObject({ day: "Monday", venue: "Closed" });
    expect(profile.hours[1]).toMatchObject({
      day: "Tuesday", venue: "5:00 PM – 11:00 PM", kitchen: "5:00 PM – 10:30 PM",
    });
    expect(profile.hours[6]).toMatchObject({ day: "Sunday", venue: "11:00 AM – 10:00 PM" });
    // Days the backend did not send are closed, not sample-invented.
    expect(profile.hours[2].venue).toBe("Closed");
    expect(profile.areas).toEqual(["Dining Room", "Terrace"]);
    expect(profile.depositPerGuest).toBe(30);
    expect(profile.depositThreshold).toBe(8);
    expect(profile.cancellationWindowHours).toBe(48);
    // Not served by the backend: constants remain (sample-labelled in UI).
    expect(profile.averageRating).toBe(RESTAURANT.averageRating);
  });

  it("empty payload keeps the demo constants untouched", () => {
    expect(mapRestaurantProfile(null)).toEqual(RESTAURANT);
    expect(formatClock("00:00")).toBe("12:00 AM");
    expect(formatClock("12:30")).toBe("12:30 PM");
  });
});

describe("site theme mapper", () => {
  it("maps backend presets to frontend preset ids", () => {
    const theme = mapSiteTheme({
      active: {
        primary: "#14100B", secondary: "#C9A24B", accent: "#B45A32",
        background: "#F5EEDD", surface: "#FFF9EC", text: "#211A12",
        mutedText: "#6F6152", headingFont: "Playfair Display",
        bodyFont: "Inter", presetKey: "charcoal-gold", version: 3,
      },
      presets: [],
    });
    expect(theme?.presetId).toBe("ember-oak");
    expect(theme?.lightOverrides).toEqual({});
    expect(theme?.version).toBe(3);
  });

  it("custom colours become light token overrides with swapped semantics", () => {
    const theme = mapSiteTheme({
      active: {
        primary: "#101010", secondary: "#AA8833", accent: "#995522",
        background: "#FAF6EE", surface: "#FFFFFF", text: "#1A1A1A",
        mutedText: "#666666", headingFont: "Fraunces", bodyFont: "Karla",
        presetKey: null, version: 7,
      },
    });
    expect(theme?.presetId).toBeNull();
    // Backend primary = dark surface -> frontend --color-secondary;
    // backend secondary = metallic accent -> frontend --color-primary.
    expect(theme?.lightOverrides["--color-secondary"]).toBe("#101010");
    expect(theme?.lightOverrides["--color-primary"]).toBe("#AA8833");
    expect(theme?.lightOverrides["--color-background"]).toBe("#FAF6EE");
    expect(theme?.headingFont).toBe("Fraunces");
  });

  it("rejects junk payloads and invalid hex", () => {
    expect(mapSiteTheme(null)).toBeNull();
    expect(mapSiteTheme({ active: {} })).toBeNull();
    const theme = mapSiteTheme({
      active: { primary: "red", presetKey: "unknown-preset" },
    });
    expect(theme?.lightOverrides).toEqual({});
  });
});

describe("resume file validation", () => {
  it("accepts a small PDF and rejects non-PDF / oversize with exact errors", () => {
    const pdf = new File(["%PDF-1.4"], "resume.pdf", { type: "application/pdf" });
    expect(resumeFileError(pdf)).toBeNull();
    const doc = new File(["hello"], "resume.docx", { type: "application/msword" });
    expect(resumeFileError(doc)).toBe("Resume must be a PDF file.");
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.pdf", {
      type: "application/pdf",
    });
    expect(resumeFileError(big)).toBe("Resume PDF is 5.00 MB — it must be 5 MB or smaller.");
  });
});
