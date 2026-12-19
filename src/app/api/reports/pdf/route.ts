import { NextResponse } from "next/server";
import { z } from "zod";
import { formatDate, todayISO } from "@/lib/format";
import {
  SAMPLE_START,
  computeReportData,
  parseISODateUTC,
  reportRangeDays,
} from "@/features/reports/report-data";
import { buildReportPdf } from "@/features/reports/pdf";
import { mapReportsToReportData, previousRange } from "@/features/reports/api";
import { rec, str, type Rec } from "@/features/operations/api";

/**
 * GET /api/reports/pdf?start=YYYY-MM-DD&end=YYYY-MM-DD
 *
 * Server-generated PDF download for the dashboard Reports page.
 * Only the date range is accepted from the client — figures are
 * recomputed here, never taken from query parameters.
 *
 * Demo mode (no backend configured): deterministic sample figures,
 * labelled "SAMPLE DATA" inside the PDF; `sample=0` is refused.
 * Configured mode: the caller's Bearer token (forwarded by the
 * dashboard, never stored) is passed to the NestJS admin reports
 * endpoints, which enforce reports.read permission; their errors are
 * returned as JSON with the backend status. No token => 401.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sanity cap so a typo cannot request an absurd range (~5 years). */
const MAX_RANGE_DAYS = 1826;

const querySchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "start must be YYYY-MM-DD").optional(),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "end must be YYYY-MM-DD").optional(),
  sample: z.enum(["1", "true", "0", "false"]).optional(),
});

function badRequest(message: string, status = 400): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Invalid report parameters.");
  }
  const apiBase = (process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "")
    .trim().replace(/\/+$/, "");
  const configured = apiBase.length > 0;
  if (!configured && (parsed.data.sample === "0" || parsed.data.sample === "false")) {
    return badRequest(
      "Live report data is not connected yet; only labelled sample reports can be generated.",
      501,
    );
  }

  const today = todayISO();
  const start = parsed.data.start ?? todayISO(-29);
  const requestedEnd = parsed.data.end ?? today;

  if (parseISODateUTC(start) === null) return badRequest("start is not a real calendar date.");
  if (parseISODateUTC(requestedEnd) === null) return badRequest("end is not a real calendar date.");
  if (requestedEnd < start) {
    return badRequest("End date is before the start date — pick an end date on or after the start date.");
  }
  // Mirror the dashboard: a future end date clamps to today.
  const end = requestedEnd > today ? today : requestedEnd;
  if (end < start) return badRequest("Report range is entirely in the future.");

  const days = reportRangeDays(start, end);
  if (days === null || days < 1) return badRequest("Invalid report date range.");
  if (days > MAX_RANGE_DAYS) {
    return badRequest(`Report range is too large — pick at most ${MAX_RANGE_DAYS} days.`);
  }
  if (!configured && end < SAMPLE_START) {
    return badRequest(
      `Nothing to export — sample data starts ${formatDate(SAMPLE_START)}; this period has no orders.`,
      422,
    );
  }

  let data = computeReportData(days);
  let isSample = true;
  if (configured) {
    const auth = request.headers.get("authorization") ?? "";
    if (!/^Bearer\s+.+/i.test(auth)) {
      return badRequest("Sign in with a reports-permitted account to export live report data.", 401);
    }
    const prev = previousRange(start, end);
    const fetchReport = async (
      name: string, from: string, to: string,
    ): Promise<Rec | null> => {
      const qs = new URLSearchParams({ range: "custom", from, to });
      const res = await fetch(`${apiBase}/api/v1/admin/reports/${name}?${qs}`, {
        headers: { Accept: "application/json", Authorization: auth },
        cache: "no-store",
      });
      const body: unknown = await res.json().catch(() => null);
      const envelope = rec(body);
      if (!res.ok) {
        throw Object.assign(
          new Error(str(envelope.message)
            || `Report request failed (HTTP ${res.status}).`),
          { status: res.status },
        );
      }
      return envelope.data === undefined ? null : rec(envelope.data);
    };
    try {
      const [revenue, reservations, customers, giftCards, payments, previousRevenue] =
        await Promise.all([
          fetchReport("revenue", start, end),
          fetchReport("reservations", start, end),
          fetchReport("customers", start, end),
          fetchReport("gift-cards", start, end),
          fetchReport("payments", start, end),
          fetchReport("revenue", prev.start, prev.end),
        ]);
      data = mapReportsToReportData(
        { revenue, reservations, customers, giftCards, payments, previousRevenue }, days);
      isSample = false;
    } catch (e) {
      const status = e instanceof Error && "status" in e
        && typeof e.status === "number" ? e.status : 502;
      return badRequest(e instanceof Error ? e.message : "Live report export failed.", status);
    }
  }

  const pdf = buildReportPdf({
    start,
    end,
    days,
    generatedAt: new Date().toISOString(),
    isSample,
    data,
  });

  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="ember-oak-reports_${today}.pdf"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
