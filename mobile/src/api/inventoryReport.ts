import { useQuery } from "@tanstack/react-query";
import {
  inventoryReportFileBase,
  type InventoryReport,
  type InventoryReportOptions,
  type InventoryReportRequest,
} from "@avihay-books/shared";
import { api } from "./client";
import { shareInventoryReportExcel } from "../utils/inventoryReportExport";

export const INVENTORY_REPORT_OPTIONS_KEY = ["inventory-report", "options"] as const;

export function useInventoryReportOptions(enabled: boolean) {
  return useQuery<InventoryReportOptions>({
    queryKey: INVENTORY_REPORT_OPTIONS_KEY,
    queryFn: async () => {
      const { data } = await api.get<InventoryReportOptions>("/inventory-report/options");
      return data;
    },
    enabled,
    staleTime: 60_000,
  });
}

export async function fetchInventoryReport(request: InventoryReportRequest): Promise<InventoryReport> {
  const { data } = await api.post<InventoryReport>("/inventory-report", request);
  return data;
}

export async function downloadInventoryReportExcel(
  request: InventoryReportRequest,
  generatedOn: string,
): Promise<void> {
  const response = await api.post<ArrayBuffer>("/inventory-report/xlsx", request, {
    responseType: "arraybuffer",
  });
  const fallback = `${inventoryReportFileBase(request.documentTitle, generatedOn)}.xlsx`;
  await shareInventoryReportExcel(
    response.data,
    response.headers["content-disposition"],
    fallback,
  );
}
