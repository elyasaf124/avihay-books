import type { InventoryReport, InventoryReportRequest } from "@avihay-books/shared";
import { he } from "../i18n/he";
import { buildHtml, filenameFromDisposition, showUserMessage } from "./inventoryReportExport.shared";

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
  printHtmlInBrowserWindow(buildHtml(report, request));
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
  downloadExcelInBrowser(bytes, filename);
}