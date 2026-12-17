import type {
  InventoryReportColumnKey,
  InventoryReportDocumentTitle,
  InventoryReportRequest,
  InventoryReportRow,
} from "./types.js";

export const inventoryReportDocumentTitles: Record<InventoryReportDocumentTitle, string> = {
  inventory: 'דו"ח מלאי',
  quote: "הצעת מחיר",
};

export const inventoryReportColumnHeaders = {
  book: "שם הספר",
  topic: "נושא",
  supplier: "ספק",
  price: "מחיר",
  cost_price: "מחיר עלות",
  store: "בחנות",
  warehouse: "במחסן",
  quantity: "כמות",
  cells: "תאים",
} as const;

export function inventoryReportColumnKeys(splitWarehouseStore: boolean): InventoryReportColumnKey[] {
  const keys: InventoryReportColumnKey[] = ["book", "topic", "supplier", "price", "cost_price"];
  if (splitWarehouseStore) keys.push("store", "warehouse");
  keys.push("quantity", "cells");
  return keys;
}

export function inventoryReportVisibleColumnKeys(
  splitWarehouseStore: boolean,
  hiddenColumns: readonly InventoryReportColumnKey[] | undefined,
): InventoryReportColumnKey[] {
  const hidden = new Set(hiddenColumns ?? []);
  const visible = inventoryReportColumnKeys(splitWarehouseStore).filter((key) => !hidden.has(key));
  const fallback = inventoryReportColumnKeys(splitWarehouseStore)[0];
  return visible.length > 0 ? visible : fallback ? [fallback] : [];
}

export function inventoryReportTableHeaders(
  splitWarehouseStore: boolean,
  hiddenColumns?: readonly InventoryReportColumnKey[],
): string[] {
  return inventoryReportVisibleColumnKeys(splitWarehouseStore, hiddenColumns).map(
    (key) => inventoryReportColumnHeaders[key],
  );
}

export function inventoryReportBookLabel(
  row: Pick<InventoryReportRow, "title" | "author">,
  includeAuthor: boolean,
): string {
  const title = row.title.trim();
  const author = (row.author ?? "").trim();
  if (!includeAuthor || author.length === 0) return title;
  return `${title} — ${author}`;
}

export function formatInventoryReportPrice(price: string | null): string {
  if (price == null || price.trim().length === 0) return "—";
  const n = Number(price);
  if (!Number.isFinite(n)) return price;
  return `₪${n.toLocaleString("he-IL", { maximumFractionDigits: 2 })}`;
}

function inventoryReportColumnValue(
  row: InventoryReportRow,
  key: InventoryReportColumnKey,
  includeAuthor: boolean,
): string {
  switch (key) {
    case "book":
      return inventoryReportBookLabel(row, includeAuthor);
    case "topic":
      return row.topic.trim().length > 0 ? row.topic : "—";
    case "supplier":
      return row.supplier_name;
    case "price":
      return formatInventoryReportPrice(row.price);
    case "cost_price":
      return formatInventoryReportPrice(row.cost_price);
    case "store":
      return String(row.store_qty);
    case "warehouse":
      return String(row.warehouse_qty);
    case "quantity":
      return String(row.stock_quantity);
    case "cells":
      return row.cell_names.trim().length > 0 ? row.cell_names : "—";
  }
}

export function inventoryReportTableRow(
  row: InventoryReportRow,
  options: Pick<InventoryReportRequest, "includeAuthor" | "splitWarehouseStore" | "hiddenColumns">,
): string[] {
  return inventoryReportVisibleColumnKeys(options.splitWarehouseStore, options.hiddenColumns).map((key) =>
    inventoryReportColumnValue(row, key, options.includeAuthor),
  );
}

export function inventoryReportSummaryLine(titleCount: number, copyCount: number): string {
  return `${titleCount} כותרים · ${copyCount} עותקים`;
}

export function inventoryReportFileBase(documentTitle: InventoryReportDocumentTitle, generatedOn: string): string {
  const label = documentTitle === "quote" ? "הצעת-מחיר" : "דוח-מלאי";
  const day = generatedOn.replaceAll("/", "-");
  return `${label}-${day}`;
}
