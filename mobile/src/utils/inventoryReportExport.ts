import { Alert, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import {
  inventoryReportDocumentTitles,
  inventoryReportSummaryLine,
  inventoryReportTableHeaders,
  inventoryReportTableRow,
  type InventoryReport,
  type InventoryReportRequest,
} from "@avihay-books/shared";
import { he } from "../i18n/he";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showUserMessage(title: string, body?: string): void {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.alert(body ? `${title}\n\n${body}` : title);
    return;
  }
  if (body) Alert.alert(title, body);
  else Alert.alert(title);
}

function buildHtml(report: InventoryReport, request: InventoryReportRequest): string {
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

function printHtmlInBrowserWindow(html: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const printWindow = window.open(objectUrl, "_blank");
  if (!printWindow) {
    URL.revokeObjectURL(objectUrl);
    showUserMessage(he.inventoryReport.pdfPopupBlockedTitle, he.inventoryReport.pdfPopupBlockedMessage);
    return;
  }
  let didPrint = false;
  const invokePrint = () => {
    if (didPrint) return;
    didPrint = true;
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      showUserMessage(he.inventoryReport.failedTitle, he.inventoryReport.failedMessage);
    }
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  };
  printWindow.addEventListener("load", invokePrint);
  window.setTimeout(() => {
    try {
      if (printWindow.document.readyState === "complete") invokePrint();
    } catch {
      invokePrint();
    }
  }, 400);
  window.setTimeout(invokePrint, 2_000);
}

export function notifyInventoryReportEmpty(): void {
  showUserMessage(he.inventoryReport.emptyTitle, he.inventoryReport.emptyMessage);
}

export async function exportInventoryReportPdf(
  report: InventoryReport,
  request: InventoryReportRequest,
): Promise<void> {
  if (report.rows.length === 0) {
    notifyInventoryReportEmpty();
    return;
  }
  const html = buildHtml(report, request);
  if (Platform.OS === "web") {
    printHtmlInBrowserWindow(html);
    return;
  }
  const result = await Print.printToFileAsync({ html, base64: false });
  const uri = result?.uri;
  if (!uri) {
    showUserMessage(he.inventoryReport.failedTitle, he.inventoryReport.failedMessage);
    return;
  }
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      UTI: "com.adobe.pdf",
      mimeType: "application/pdf",
      dialogTitle: inventoryReportDocumentTitles[request.documentTitle],
    });
    return;
  }
  showUserMessage(inventoryReportDocumentTitles[request.documentTitle], uri);
}

function filenameFromDisposition(header: unknown, fallback: string): string {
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

function downloadExcelInBrowser(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export async function shareInventoryReportExcel(
  data: ArrayBuffer,
  contentDisposition: unknown,
  fallbackName: string,
): Promise<void> {
  const bytes = new Uint8Array(data);
  const filename = filenameFromDisposition(contentDisposition, fallbackName);
  if (Platform.OS === "web") {
    downloadExcelInBrowser(bytes, filename);
    return;
  }
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      dialogTitle: he.inventoryReport.exportExcel,
      UTI: "org.openxmlformats.spreadsheetml.sheet",
    });
    return;
  }
  showUserMessage(he.inventoryReport.exportExcel, file.uri);
}
