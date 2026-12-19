import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatFileSize } from "@/lib/format";

// Batch 69: file-size/attachment copy sweep. Raw sizeKb interpolations
// showed "5120 KB" ungrouped, rounded a 200-byte file up to "1 KB",
// and a just-over-limit file read "5.0 MB — the limit is 5 MB".
// An empty (0-byte) image also passed operations validation.
describe("formatFileSize", () => {
  it("chooses the unit by magnitude with grouped digits", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(200 * 1024)).toBe("200 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.00 MB");
    expect(formatFileSize(12.34 * 1024 * 1024)).toBe("12.3 MB");
  });
  it("never reads as the limit itself when just over it", () => {
    expect(formatFileSize(5 * 1024 * 1024 + 1)).toBe("5.00 MB");
    expect(formatFileSize(5.04 * 1024 * 1024)).toBe("5.04 MB");
  });
  it("renders invalid sizes as a dash, never NaN", () => {
    expect(formatFileSize(Number.NaN)).toBe("—");
    expect(formatFileSize(-1)).toBe("—");
    expect(formatFileSize(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("upload sites use formatFileSize", () => {
  it("operations rejects empty files and formats sizes", () => {
    const src = readFileSync(
      "src/app/(dashboard)/dashboard/operations/page.tsx", "utf8");
    expect(src).toContain("looks empty — choose the image again");
    expect(src).toContain("formatFileSize(file.size)");
    expect(src).toContain("formatFileSize(upload.sizeBytes)");
    expect(src).not.toContain("sizeKb");
  });
  it("resume error names the actual size", () => {
    const src = readFileSync("src/features/careers/resume-upload.ts", "utf8");
    expect(src).toContain("formatFileSize(file.size)");
  });
});
