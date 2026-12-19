import { API_BASE_URL } from "@/lib/api/client";
import { ApiError, networkError, normalizeError } from "@/lib/api/errors";
import { unwrapEnvelope } from "@/lib/api/mappers";
import { accessToken } from "@/lib/auth/session";
import { formatFileSize } from "@/lib/format";

/**
 * POST /api/v1/public/careers/resume-upload (multipart, field "file").
 * The shared apiRequest client is JSON-only, so this local helper does
 * the FormData fetch: Bearer token attached when signed in (the route
 * is public, so guests upload without one), backend errors surfaced
 * verbatim as ApiError, and demo mode (no backend configured) returns
 * a labelled sample result without fetching — the file is never
 * uploaded or stored in demo mode.
 *
 * Backend rules: PDF only (sniffed server-side), 5 MB max, returns
 * { resumeUploadAssetId, expiresInHours } to pass when applying.
 */
export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
const RESUME_UPLOAD_PATH = "/api/v1/public/careers/resume-upload";

export interface ResumeUploadResult {
  resumeUploadAssetId: string | null;
  isSample: boolean;
}

/** Exact client-side file error, or null when the file is acceptable. */
export function resumeFileError(file: File): string | null {
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "Resume must be a PDF file.";
  if (file.size === 0) return "That PDF looks empty — choose the file again.";
  if (file.size > RESUME_MAX_BYTES) return `Resume PDF is ${formatFileSize(file.size)} — it must be 5 MB or smaller.`;
  return null;
}

export async function uploadResume(file: File): Promise<ResumeUploadResult> {
  if (!API_BASE_URL) return { resumeUploadAssetId: null, isSample: true };
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers({ Accept: "application/json" });
  const token = accessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${RESUME_UPLOAD_PATH}`, {
      method: "POST",
      headers, // no Content-Type: the browser sets the multipart boundary
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (cause) {
    throw networkError(cause);
  }
  if (!res.ok) throw await normalizeError(res);
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch {
    throw new ApiError(res.status, "The server returned an unreadable response.", "BAD_RESPONSE");
  }
  const data: unknown = unwrapEnvelope(parsed);
  const record: Record<string, unknown> =
    data && typeof data === "object" && !Array.isArray(data) ? { ...data } : {};
  const resumeUploadAssetId = record.resumeUploadAssetId;
  if (typeof resumeUploadAssetId !== "string" || !resumeUploadAssetId) {
    throw new ApiError(res.status, "The server did not return a resume upload id.", "BAD_RESPONSE");
  }
  return { resumeUploadAssetId, isSample: false };
}
