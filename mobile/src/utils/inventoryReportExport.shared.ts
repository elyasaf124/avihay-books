import { Alert, Platform } from "react-native";
import {
  inventoryReportDocumentTitles,
  inventoryReportSummaryLine,
  inventoryReportTableHeaders,
  inventoryReportTableRow,
  type InventoryReport,
  type InventoryReportRequest,
} from "@avihay-books/shared";
import { he } from "../i18n/he";

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function showUserMessage(title: string, body?: string): void {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.alert(body ? `${title}\n\n${body}` : title);
    return;
  }
  if (body) Alert.alert(title, body);
  else Alert.alert(title);
}

export function buildHtml(report: InventoryReport, request: InventoryReportRequest): string {
  const title = escapeHtml(inventoryReportDocumentTitles[request.documentTitle]);
  const headers = inventoryReportTableHeaders(request.splitWarehouseStore, request.hiddenColumns);
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = report.rows
    .map((row) => {
      const cells = inventoryReportTableRow(row, request)
        .map((value) => `<td>${escapeHtml(value)}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  return `<!doctype html>
<html dir="rtl" lang="he">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: Heebo, Arial, sans-serif; color: #0b1c30; padding: 28px; }
    h1 { color: #00236f; font-size: 22px; margin: 0 0 8px; }
    .meta { color: #444651; font-size: 12px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 8px 6px; border-bottom: 1px solid #c5c5d3; font-size: 12px; text-align: right; vertical-align: top; }
    th { background: #eff4ff; color: #00236f; }
    .summary { margin-top: 16px; font-size: 13px; color: #213145; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="meta">${escapeHtml(report.generated_on)} · ${escapeHtml(report.filter_summary)}</div>
  <table>
    <thead><tr>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table>
  <p class="summary">${escapeHtml(inventoryReportSummaryLine(report.title_count, report.copy_count))}</p>
</body>
</html>`;
}

export function filenameFromDisposition(header: unknown, fallback: string): string {
  if (typeof header !== "string") return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1]);
    } catch {
      return fallback;
    }
  }
  return fallback;
}