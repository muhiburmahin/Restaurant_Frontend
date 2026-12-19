import { describe, expect, it } from "vitest";
import { emailSchema, fieldErrors, guestDetailsSchema, phoneSchema } from "@/lib/validation/schemas";

describe("exact field validation", () => {
  it("email missing domain gives exact fix", () => {
    const r = emailSchema.safeParse("maya@example");
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).form ?? r.error.issues[0].message).toContain("missing domain");
  });
  it("phone digit count enforced", () => {
    expect(phoneSchema.safeParse("123").success).toBe(false);
    expect(phoneSchema.safeParse("+1 555 010 2211").success).toBe(true);
  });
  it("guest details: name+phone required, email optional", () => {
    expect(guestDetailsSchema.safeParse({ guestName: "Maya Rahman", guestPhone: "+15550102211", guestEmail: "" }).success).toBe(true);
    expect(guestDetailsSchema.safeParse({ guestName: "M", guestPhone: "123" }).success).toBe(false);
  });
});
