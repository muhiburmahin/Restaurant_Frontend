/** Reports, commission-saved, owner ROI — dashboard/reports + /owner-roi. */
export {
  SAMPLE_START,
  computeReportData,
  parseISODateUTC,
  reportRangeDays,
  type ReportData,
} from "./report-data";
export { buildReportPdf, escapePdfText, sanitizePdfText, type ReportPdfInput } from "./pdf";
export {
  calculateRoi, fetchReports, mapReportsToReportData, mapRoiResult,
  previousRange, reportRangeQuery, roiRequestBody,
} from "./api";
