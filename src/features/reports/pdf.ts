import { formatDate, formatDateRange, formatPercent, moneyExact, round2 } from "@/lib/format";
import { RESTAURANT } from "@/lib/constants/restaurant";
import type { ReportData } from "./report-data";

/**
 * Hand-rolled, dependency-free PDF generator for dashboard reports.
 *
 * Why hand-rolled: no new heavy/paid dependency, negligible server cost,
 * and the report is structured text/tables — the standard PDF base-14
 * fonts (Helvetica / Helvetica-Bold, never embedded) are enough.
 *
 * Supports: multi-page flow with repeating header/footer, wrapped text,
 * zebra tables, PDF string escaping, WinAnsi-safe text (typographic
 * punctuation is transliterated; anything outside Latin-1 becomes "?").
 * Content streams are left uncompressed: files stay small for this
 * report and remain inspectable in tests.
 *
 * Sample data MUST be labelled: pass `isSample: true` (the only mode
 * until live backend aggregates exist) and the banner + footer say so.
 */

export interface ReportPdfInput {
  /** Inclusive range, YYYY-MM-DD. */
  start: string;
  end: string;
  days: number;
  /** ISO timestamp the PDF was generated (server clock). */
  generatedAt: string;
  isSample: boolean;
  data: ReportData;
}

/* ------------------------------------------------------------------ */
/* Text sanitising / escaping                                          */
/* ------------------------------------------------------------------ */

const TRANSLITERATE: Record<string, string> = {
  "–": "-", "—": "-", "−": "-",
  "‘": "'", "’": "'", "“": '"', "”": '"',
  "…": "...", "·": "-", "•": "-",
  "→": "to", "▲": "+", "▼": "-", "÷": "/", "×": "x",
  " ": " ",
};

/** Map text onto WinAnsi/Latin-1 so byte offsets stay exact. */
export function sanitizePdfText(text: string): string {
  let out = "";
  for (const ch of text) {
    const mapped = TRANSLITERATE[ch];
    if (mapped !== undefined) out += mapped;
    else if (ch === "\n" || ch === "\r" || ch === "\t") out += " ";
    else if (ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0xff) out += ch;
    else out += "?";
  }
  return out;
}

/** Escape a string for a PDF literal string `( ... )`. */
export function escapePdfText(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/* ------------------------------------------------------------------ */
/* Layout engine                                                       */
/* ------------------------------------------------------------------ */

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = 58;

// Default Charcoal / Gold / Cream identity (print-friendly tints).
type Rgb = readonly [number, number, number];
const CHARCOAL: Rgb = [0.13, 0.12, 0.11];
const GOLD: Rgb = [0.72, 0.57, 0.33];
const CREAM: Rgb = [0.98, 0.96, 0.92];
const INK: Rgb = [0.16, 0.15, 0.14];
const MUTED: Rgb = [0.42, 0.4, 0.38];
const LINE: Rgb = [0.86, 0.82, 0.76];
const ZEBRA: Rgb = [0.97, 0.95, 0.91];

const rgb = (c: Rgb) => c.map((n) => n.toFixed(3)).join(" ");
const num = (n: number) => Number(n.toFixed(2)).toString();

/** Rough Helvetica advance widths (em fractions) — enough for alignment/wrap. */
function textWidth(text: string, size: number, bold = false): number {
  let em = 0;
  for (const ch of sanitizePdfText(text)) {
    if (ch === " ") em += 0.278;
    else if ("ilj.,:;'|!".includes(ch)) em += 0.278;
    else if ("mwMW".includes(ch)) em += 0.889;
    else if (ch >= "0" && ch <= "9") em += 0.556;
    else if (ch >= "A" && ch <= "Z") em += 0.667;
    else if ("$%".includes(ch)) em += 0.611;
    else if ("()[]-".includes(ch)) em += 0.333;
    else em += 0.5;
  }
  return em * size * (bold ? 1.03 : 1);
}

function wrapText(text: string, maxWidth: number, size: number, bold = false): string[] {
  const words = sanitizePdfText(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let line = "";
  const pushLongWord = (word: string) => {
    let rest = word;
    while (textWidth(rest, size, bold) > maxWidth && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && textWidth(rest.slice(0, cut), size, bold) > maxWidth) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return rest;
  };
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, size, bold) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = textWidth(word, size, bold) > maxWidth ? pushLongWord(word) : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface TextOpts { size?: number; bold?: boolean; color?: Rgb; align?: "left" | "right" }

class PdfLayout {
  pages: string[][] = [];
  private ops: string[] = [];
  private y = 0;

  constructor(private readonly isSample: boolean) {
    this.startPage(true);
  }

  private startPage(first: boolean) {
    this.ops = [];
    this.pages.push(this.ops);
    // Cream page wash.
    this.rect(0, 0, PAGE_W, PAGE_H, CREAM);
    if (first) {
      this.rect(0, PAGE_H - 104, PAGE_W, 104, CHARCOAL);
      this.rect(0, PAGE_H - 108, PAGE_W, 4, GOLD);
      this.y = PAGE_H - 140;
    } else {
      this.text(MARGIN, PAGE_H - 44, `${RESTAURANT.name} - Reports`, { size: 11, bold: true, color: CHARCOAL });
      if (this.isSample) {
        this.text(PAGE_W - MARGIN, PAGE_H - 44, "SAMPLE DATA", { size: 9, bold: true, color: GOLD, align: "right" });
      }
      this.rect(MARGIN, PAGE_H - 54, CONTENT_W, 1.5, GOLD);
      this.y = PAGE_H - 82;
    }
  }

  private newPage() {
    this.startPage(false);
  }

  ensureSpace(height: number) {
    if (this.y - height < BOTTOM) this.newPage();
  }

  rect(x: number, y: number, w: number, h: number, color: Rgb) {
    this.ops.push(`${rgb(color)} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
  }

  strokeRect(x: number, y: number, w: number, h: number, color: Rgb, width = 1) {
    this.ops.push(
      `${rgb(color)} RG ${num(width)} w ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`,
    );
  }

  text(x: number, y: number, value: string, opts: TextOpts = {}) {
    const size = opts.size ?? 10.5;
    const drawX = opts.align === "right" ? x - textWidth(value, size, opts.bold) : x;
    this.ops.push(
      `BT /${opts.bold ? "F2" : "F1"} ${num(size)} Tf ${rgb(opts.color ?? INK)} rg ` +
        `${num(drawX)} ${num(y)} Td (${escapePdfText(value)}) Tj ET`,
    );
  }

  /** Draw wrapped paragraph at cursor; advances cursor. Returns height used. */
  paragraph(value: string, opts: TextOpts & { width?: number; leading?: number; gapAfter?: number } = {}) {
    const size = opts.size ?? 10.5;
    const leading = opts.leading ?? size * 1.45;
    const lines = wrapText(value, opts.width ?? CONTENT_W, size, opts.bold);
    for (const line of lines) {
      this.ensureSpace(leading);
      this.text(MARGIN, this.y, line, opts);
      this.y -= leading;
    }
    this.y -= opts.gapAfter ?? 0;
  }

  heading(value: string) {
    this.ensureSpace(34);
    this.y -= 10;
    this.text(MARGIN, this.y, value, { size: 14, bold: true, color: CHARCOAL });
    this.y -= 8;
    this.rect(MARGIN, this.y, 42, 2.5, GOLD);
    this.y -= 18;
  }

  /** Two-column label/value table with header row and zebra striping. */
  keyValueTable(header: [string, string], rows: [string, string][]) {
    const valueW = 150;
    const labelW = CONTENT_W - valueW - 16;
    const drawHeader = () => {
      this.ensureSpace(24);
      this.rect(MARGIN, this.y - 6, CONTENT_W, 22, CHARCOAL);
      this.text(MARGIN + 8, this.y, header[0], { size: 9.5, bold: true, color: CREAM });
      this.text(PAGE_W - MARGIN - 8, this.y, header[1], { size: 9.5, bold: true, color: CREAM, align: "right" });
      this.y -= 28;
    };
    drawHeader();
    rows.forEach(([label, value], i) => {
      const lines = wrapText(label, labelW, 10.5);
      const height = Math.max(20, lines.length * 14 + 6);
      if (this.y - height < BOTTOM) {
        this.newPage();
        drawHeader();
      }
      if (i % 2 === 1) this.rect(MARGIN, this.y - height + 14, CONTENT_W, height, ZEBRA);
      lines.forEach((line, li) => this.text(MARGIN + 8, this.y - li * 14, line, { size: 10.5 }));
      this.text(PAGE_W - MARGIN - 8, this.y, value, { size: 10.5, bold: true, align: "right" });
      this.y -= height;
      this.rect(MARGIN, this.y + 12, CONTENT_W, 0.6, LINE);
    });
    this.y -= 6;
  }

  /** Top-dishes table: Dish | Orders | Revenue | Margin. */
  dishTable(rows: ReportData["topDishes"]) {
    const cols = [
      { title: "Dish", x: MARGIN + 8, w: 250, align: "left" as const },
      { title: "Orders", x: MARGIN + 330, w: 60, align: "right" as const },
      { title: "Revenue", x: MARGIN + 430, w: 80, align: "right" as const },
      { title: "Margin", x: PAGE_W - MARGIN - 8, w: 55, align: "right" as const },
    ];
    const drawHeader = () => {
      this.ensureSpace(24);
      this.rect(MARGIN, this.y - 6, CONTENT_W, 22, CHARCOAL);
      for (const col of cols) {
        this.text(col.x, this.y, col.title, { size: 9.5, bold: true, color: CREAM, align: col.align });
      }
      this.y -= 28;
    };
    drawHeader();
    rows.forEach((dish, i) => {
      const lines = wrapText(dish.name, cols[0].w, 10.5);
      const height = Math.max(20, lines.length * 14 + 6);
      if (this.y - height < BOTTOM) {
        this.newPage();
        drawHeader();
      }
      if (i % 2 === 1) this.rect(MARGIN, this.y - height + 14, CONTENT_W, height, ZEBRA);
      lines.forEach((line, li) =>
        this.text(cols[0].x, this.y - li * 14, line, { size: 10.5, bold: li === 0 }),
      );
      this.text(cols[1].x, this.y, String(dish.orders), { size: 10.5, align: "right" });
      this.text(cols[2].x, this.y, moneyExact(dish.revenue), { size: 10.5, align: "right" });
      this.text(cols[3].x, this.y, formatPercent(dish.margin, 0), { size: 10.5, align: "right" });
      this.y -= height;
      this.rect(MARGIN, this.y + 12, CONTENT_W, 0.6, LINE);
    });
    this.y -= 6;
  }

  /** Title block drawn into the first-page charcoal band. */
  titleBlock(rangeLabel: string, generatedOn: string) {
    const ops = this.pages[0];
    const saved = this.ops;
    this.ops = ops;
    this.text(MARGIN, PAGE_H - 46, RESTAURANT.name, { size: 24, bold: true, color: CREAM });
    this.text(MARGIN, PAGE_H - 68, "Reports - what direct ordering saves you", { size: 12, color: GOLD });
    this.text(MARGIN, PAGE_H - 88, rangeLabel, { size: 10.5, color: CREAM });
    this.text(PAGE_W - MARGIN, PAGE_H - 88, `Generated ${generatedOn}`, {
      size: 10.5, color: CREAM, align: "right",
    });
    if (this.isSample) {
      this.text(PAGE_W - MARGIN, PAGE_H - 46, "SAMPLE DATA", { size: 11, bold: true, color: GOLD, align: "right" });
    }
    this.ops = saved;
  }

  sampleBanner() {
    const message =
      "SAMPLE DATA - deterministic demo figures for portfolio review. " +
      "These are not real trading results; connect the backend aggregates before using this report for business decisions.";
    const lines = wrapText(message, CONTENT_W - 24, 10, true);
    const height = lines.length * 14 + 16;
    this.ensureSpace(height + 8);
    this.rect(MARGIN, this.y - height + 14, CONTENT_W, height, [1, 1, 1]);
    this.strokeRect(MARGIN, this.y - height + 14, CONTENT_W, height, GOLD, 1.2);
    lines.forEach((line, i) =>
      this.text(MARGIN + 12, this.y - i * 14, line, { size: 10, bold: true, color: CHARCOAL }),
    );
    this.y -= height + 6;
  }

  hero(saved: number, formula: string, deltaLine: string) {
    this.ensureSpace(96);
    this.text(MARGIN, this.y, "COMMISSION SAVED (0% MARKETPLACE COMMISSION)", {
      size: 9.5, bold: true, color: GOLD,
    });
    this.y -= 34;
    this.text(MARGIN, this.y, moneyExact(saved), { size: 32, bold: true, color: CHARCOAL });
    this.y -= 22;
    this.paragraph(formula, { size: 10.5, color: MUTED, gapAfter: 2 });
    this.paragraph(deltaLine, { size: 10.5, bold: true, color: CHARCOAL, gapAfter: 4 });
  }

  /** Append footers once total page count is known. */
  finish(): string[] {
    const total = this.pages.length;
    this.pages.forEach((ops, i) => {
      const saved = this.ops;
      this.ops = ops;
      this.rect(MARGIN, 40, CONTENT_W, 0.8, LINE);
      this.text(
        MARGIN, 28,
        this.isSample
          ? `${RESTAURANT.name} reports - sample data, not real trading results`
          : `${RESTAURANT.name} reports`,
        { size: 8.5, color: MUTED },
      );
      this.text(PAGE_W - MARGIN, 28, `Page ${i + 1} of ${total}`, {
        size: 8.5, color: MUTED, align: "right",
      });
      this.ops = saved;
    });
    return this.pages.map((ops) => ops.join("\n"));
  }
}

/* ------------------------------------------------------------------ */
/* Report assembly                                                     */
/* ------------------------------------------------------------------ */

export function buildReportPdf(input: ReportPdfInput): Uint8Array {
  const { data, start, end, days, isSample } = input;
  const generatedOn = formatDate(input.generatedAt);
  const rangeLabel = `${formatDateRange(start, end, " to ")} (${days} ${days === 1 ? "day" : "days"})`;
  const ratePct = formatPercent(RESTAURANT.commissionRate * 100);
  const cardPct = formatPercent(RESTAURANT.cardFeeRate * 100);

  const layout = new PdfLayout(isSample);
  layout.titleBlock(rangeLabel, generatedOn);
  if (isSample) layout.sampleBanner();

  layout.hero(
    data.saved,
    `Because guests order direct with 0% marketplace commission. Formula: saved = ` +
      `(commissionable base x ${ratePct}) - card fees = (${moneyExact(data.base)} x ${ratePct}) - ` +
      `${moneyExact(data.cardFees)}. The base excludes tax, tip, delivery fees and gift-card payments.`,
    `${data.deltaPct > 0 ? "+" : ""}${formatPercent(data.deltaPct, 0)} vs previous period (${moneyExact(data.prevSaved)}) - ` +
      `${data.orders} direct orders, ${moneyExact(data.gmv)} GMV`,
  );

  layout.heading("Summary");
  layout.keyValueTable(["Metric", "Value"], [
    ["Commission saved (0% marketplace commission)", moneyExact(data.saved)],
    ["Commissionable base (excl. tax/tip/delivery/gift)", moneyExact(data.base)],
    ["Assumed marketplace rate", ratePct],
    ["Card fees", moneyExact(data.cardFees)],
    ["Direct order GMV", moneyExact(data.gmv)],
    ["Direct orders", String(data.orders)],
    ["Average direct order", moneyExact(data.orders ? round2(data.gmv / data.orders) : 0)],
    ["Total revenue", moneyExact(data.revenue)],
    ["Covers", String(data.covers)],
    ["No-show rate", data.noShowRate],
    ["Repeat guests", data.repeatGuests],
    ["Gift cards sold", moneyExact(data.giftSold)],
    ["Gift cards redeemed", moneyExact(data.giftRedeemed)],
    ["Gift cards outstanding", moneyExact(round2(data.giftSold - data.giftRedeemed))],
  ]);

  layout.heading("Revenue by channel");
  layout.keyValueTable(
    ["Channel", "Revenue"],
    data.channels.map((c) => [
      `${c.label} (${formatPercent(data.revenue ? (c.value / data.revenue) * 100 : 0, 0)})`,
      moneyExact(c.value),
    ]),
  );

  layout.heading("Covers by daypart");
  layout.keyValueTable(
    ["Daypart", "Covers"],
    data.dayparts.map((d) => [`${d.label} (${d.note})`, String(d.value)]),
  );

  layout.heading("Top dishes");
  layout.dishTable(data.topDishes);

  layout.heading("Notes");
  layout.paragraph(
    `Card fees are ${cardPct} of the commissionable base. The ${ratePct} marketplace ` +
      `assumption is editable in Settings. Figures cover ${rangeLabel}.`,
    { size: 10.5, color: MUTED, gapAfter: 4 },
  );
  if (isSample) {
    layout.paragraph(
      "Sample data: every figure in this PDF is deterministic demo maths scaled from one " +
        "sample day. No prices, testimonials, awards or press claims are stated or implied.",
      { size: 10.5, color: MUTED },
    );
  }

  const pageStreams = layout.finish();
  return assemblePdf(pageStreams, {
    title: `${RESTAURANT.name} reports ${formatDateRange(start, end, " to ")}${isSample ? " (sample data)" : ""}`,
    generatedAt: input.generatedAt,
  });
}

/* ------------------------------------------------------------------ */
/* PDF file assembly (objects, xref, trailer)                          */
/* ------------------------------------------------------------------ */

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

function assemblePdf(pageStreams: string[], meta: { title: string; generatedAt: string }): Uint8Array {
  // Object numbering: 1 Catalog, 2 Pages, 3 Helvetica, 4 Helvetica-Bold,
  // then (Page, Contents) pairs, then the Info dictionary last.
  const pageObjectId = (i: number) => 5 + i * 2;
  const infoId = 5 + pageStreams.length * 2;
  const objects = new Map<number, string>();

  objects.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objects.set(
    2,
    `<< /Type /Pages /Kids [${pageStreams.map((_, i) => `${pageObjectId(i)} 0 R`).join(" ")}] ` +
      `/Count ${pageStreams.length} >>`,
  );
  objects.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.set(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  pageStreams.forEach((stream, i) => {
    objects.set(
      pageObjectId(i),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageObjectId(i) + 1} 0 R >>`,
    );
    objects.set(
      pageObjectId(i) + 1,
      `<< /Length ${latin1Bytes(stream).length} >>\nstream\n${stream}\nendstream`,
    );
  });

  const creation = meta.generatedAt.replace(/[-:T]/g, "").slice(0, 14);
  objects.set(
    infoId,
    `<< /Title (${escapePdfText(meta.title)}) /Author (${escapePdfText(RESTAURANT.name)}) ` +
      `/Creator (${escapePdfText(`${RESTAURANT.name} dashboard`)}) /CreationDate (D:${creation}Z) >>`,
  );

  const chunks: Uint8Array[] = [];
  const offsets = new Map<number, number>();
  let length = 0;
  const push = (text: string) => {
    const bytes = latin1Bytes(text);
    chunks.push(bytes);
    length += bytes.length;
  };

  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const ids = [...objects.keys()].sort((a, b) => a - b);
  for (const id of ids) {
    offsets.set(id, length);
    push(`${id} 0 obj\n${objects.get(id)}\nendobj\n`);
  }

  const xrefStart = length;
  const size = infoId + 1;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let id = 1; id < size; id += 1) {
    xref += `${String(offsets.get(id) ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}
