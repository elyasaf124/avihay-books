import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import {
  inventoryReportDocumentTitles,
  type InventoryReport,
  type InventoryReportRequest,
} from "@avihay-books/shared";
import { he } from "../i18n/he";
import { buildHtml, filenameFromDisposition, showUserMessage } from "./inventoryReportExport.shared";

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

export async function shareInventoryReportExcel(
  data: ArrayBuffer,
  contentDisposition: unknown,
  fallbackName: string,
): Promise<void> {
  const bytes = new Uint8Array(data);
  const filename = filenameFromDisposition(contentDisposition, fallbackName);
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