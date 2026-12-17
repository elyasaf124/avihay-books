import {
  inventoryReportDocumentTitles,
  inventoryReportFileBase,
  inventoryReportSummaryLine,
  inventoryReportTableHeaders,
  inventoryReportTableRow,
  type InventoryReport,
  type InventoryReportOptions,
  type InventoryReportRequest,
  type InventoryReportRow,
} from "@avihay-books/shared";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";

const GENERATED_ON_TZ = "Asia/Jerusalem";

function generatedOnLabel(now = new Date()): string {
  return now.toLocaleDateString("he-IL", { timeZone: GENERATED_ON_TZ });
}

function joinLimited(names: string[], max = 12): string {
  if (names.length <= max) return names.join(", ");
  const extra = names.length - max;
  return `${names.slice(0, max).join(", ")} ועוד ${extra}`;
}

async function filterSummary(filters: InventoryReportRequest): Promise<string> {
  const parts: string[] = [];
  const restrictCells = !filters.allInventory && filters.cellIds.length > 0;

  if (!restrictCells) {
    parts.push("כלל המלאי");
  } else {
    const { rows } = await pool.query<{ cell_name: string }>(
      `SELECT c.cell_name
         FROM cells c
         JOIN shelves sh ON sh.id = c.shelf_id
         LEFT JOIN unit_sides us ON us.id = sh.side_id
         JOIN shelving_units su ON su.id = COALESCE(sh.unit_id, us.unit_id)
        WHERE c.id = ANY($1::uuid[])
        ORDER BY su.display_order, su.name, c.cell_name`,
      [filters.cellIds],
    );
    parts.push(`תאים: ${joinLimited(rows.map((r) => r.cell_name))}`);
  }

  if (filters.supplierIds.length > 0) {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT name FROM suppliers WHERE id = ANY($1::uuid[]) ORDER BY name`,
      [filters.supplierIds],
    );
    if (rows.length > 0) parts.push(`ספק: ${joinLimited(rows.map((r) => r.name))}`);
  }

  if (filters.topics.length > 0) {
    parts.push(`נושא: ${joinLimited([...filters.topics].sort((a, b) => a.localeCompare(b, "he")))}`);
  }

  if (filters.priceMin != null || filters.priceMax != null) {
    const min = filters.priceMin ?? 0;
    const max = filters.priceMax != null ? String(filters.priceMax) : "∞";
    parts.push(`מחיר: ₪${min}–₪${max}`);
  }

  return parts.join(" · ");
}

export async function getInventoryReportOptions(): Promise<InventoryReportOptions> {
  const [cellsRes, topicsRes] = await Promise.all([
    pool.query<{ id: string; cell_name: string; unit_name: string }>(
      `SELECT c.id, c.cell_name, su.name AS unit_name
         FROM cells c
         JOIN shelves sh ON sh.id = c.shelf_id
         LEFT JOIN unit_sides us ON us.id = sh.side_id
         JOIN shelving_units su ON su.id = COALESCE(sh.unit_id, us.unit_id)
        ORDER BY su.display_order, su.name, c.cell_name`,
    ),
    pool.query<{ topic: string }>(
      `SELECT DISTINCT NULLIF(TRIM(topic), '') AS topic
         FROM books
        WHERE is_active = TRUE
          AND NULLIF(TRIM(topic), '') IS NOT NULL
        ORDER BY 1`,
    ),
  ]);

  return {
    cells: cellsRes.rows,
    topics: topicsRes.rows.map((r) => r.topic),
  };
}

export async function queryInventoryReport(filters: InventoryReportRequest): Promise<InventoryReport> {
  const conditions: string[] = ["b.is_active = TRUE", "b.stock_quantity > 0"];
  const params: unknown[] = [];
  let i = 1;

  if (filters.supplierIds.length > 0) {
    conditions.push(`b.supplier_id = ANY($${i++}::uuid[])`);
    params.push(filters.supplierIds);
  }
  if (filters.topics.length > 0) {
    conditions.push(`NULLIF(TRIM(b.topic), '') = ANY($${i++}::text[])`);
    params.push(filters.topics);
  }
  if (filters.priceMin != null && !Number.isNaN(filters.priceMin)) {
    conditions.push(`b.price IS NOT NULL AND b.price >= $${i++}`);
    params.push(filters.priceMin);
  }
  if (filters.priceMax != null && !Number.isNaN(filters.priceMax)) {
    conditions.push(`b.price IS NOT NULL AND b.price <= $${i++}`);
    params.push(filters.priceMax);
  }

  const restrictCells = !filters.allInventory && filters.cellIds.length > 0;
  let cellParam = 0;
  if (restrictCells) {
    cellParam = i++;
    params.push(filters.cellIds);
    conditions.push(`EXISTS (
      SELECT 1 FROM book_locations blf
       WHERE blf.book_id = b.id
         AND blf.cell_id = ANY($${cellParam}::uuid[])
         AND blf.quantity_in_cell > 0
    )`);
  }

  const storeQtySql = restrictCells
    ? `COALESCE((
         SELECT SUM(bl.quantity_in_cell)::int
           FROM book_locations bl
          WHERE bl.book_id = b.id
            AND bl.cell_id = ANY($${cellParam}::uuid[])
       ), 0)`
    : `COALESCE((
         SELECT SUM(bl.quantity_in_cell)::int
           FROM book_locations bl
          WHERE bl.book_id = b.id
       ), 0)`;

  const cellNamesSql = restrictCells
    ? `COALESCE((
         SELECT string_agg(names.cell_name, ', ' ORDER BY names.cell_name)
           FROM (
             SELECT DISTINCT c.cell_name
               FROM book_locations bl
               JOIN cells c ON c.id = bl.cell_id
              WHERE bl.book_id = b.id
                AND bl.quantity_in_cell > 0
                AND bl.cell_id = ANY($${cellParam}::uuid[])
           ) names
       ), '')`
    : `COALESCE((
         SELECT string_agg(names.cell_name, ', ' ORDER BY names.cell_name)
           FROM (
             SELECT DISTINCT c.cell_name
               FROM book_locations bl
               JOIN cells c ON c.id = bl.cell_id
              WHERE bl.book_id = b.id
                AND bl.quantity_in_cell > 0
           ) names
       ), '')`;

  const { rows } = await pool.query<InventoryReportRow>(
    `SELECT b.id AS book_id,
            b.title,
            b.author,
            b.topic,
            s.name AS supplier_name,
            b.price::text AS price,
            b.cost_price::text AS cost_price,
            b.stock_quantity,
            ${storeQtySql} AS store_qty,
            GREATEST(
              b.stock_quantity - COALESCE((
                SELECT SUM(blw.quantity_in_cell)::int
                  FROM book_locations blw
                 WHERE blw.book_id = b.id
              ), 0),
              0
            )::int AS warehouse_qty,
            ${cellNamesSql} AS cell_names
       FROM books b
       JOIN suppliers s ON s.id = b.supplier_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY b.title`,
    params,
  );

  const copyCount = rows.reduce((sum, row) => sum + Number(row.stock_quantity), 0);
  const summary = await filterSummary(filters);

  return {
    rows: rows.map((row) => ({
      ...row,
      stock_quantity: Number(row.stock_quantity),
      store_qty: Number(row.store_qty),
      warehouse_qty: Number(row.warehouse_qty),
      topic: row.topic ?? "",
      cell_names: row.cell_names ?? "",
    })),
    title_count: rows.length,
    copy_count: copyCount,
    filter_summary: summary,
    generated_on: generatedOnLabel(),
  };
}

export function buildInventoryReportWorkbook(
  report: InventoryReport,
  filters: InventoryReportRequest,
): Buffer {
  const title = inventoryReportDocumentTitles[filters.documentTitle];
  const headers = inventoryReportTableHeaders(filters.splitWarehouseStore, filters.hiddenColumns);
  const body = report.rows.map((row) => inventoryReportTableRow(row, filters));
  const aoa: string[][] = [
    [title],
    [report.generated_on],
    [report.filter_summary],
    [],
    headers,
    ...body,
    [],
    [inventoryReportSummaryLine(report.title_count, report.copy_count)],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet["!cols"] = headers.map((header, index) => {
    const widest = Math.max(
      header.length,
      ...body.map((row) => (row[index] ?? "").length),
    );
    const wide = index === 0 || index === headers.length - 1;
    const width = wide ? Math.min(42, Math.max(18, widest)) : Math.min(24, Math.max(12, widest));
    return { wch: width };
  });

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  const sheetName = title.replace(/[\\/?*[\]:"]/g, "").trim().slice(0, 31) || "report";
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function inventoryReportDownloadName(filters: InventoryReportRequest, generatedOn: string): string {
  return `${inventoryReportFileBase(filters.documentTitle, generatedOn)}.xlsx`;
}
