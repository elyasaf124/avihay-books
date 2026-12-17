import {
  type InventoryReportRequest,
} from "@avihay-books/shared";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/errorHandler.js";
import {
  buildInventoryReportWorkbook,
  getInventoryReportOptions,
  inventoryReportDownloadName,
  queryInventoryReport,
} from "../services/inventoryReport.js";

export const inventoryReportRouter = Router();

const reportBodySchema = z.object({
  supplierIds: z.array(z.string().uuid()).max(200).default([]),
  topics: z.array(z.string().trim().max(100)).max(200).default([]),
  cellIds: z.array(z.string().uuid()).max(2000).default([]),
  priceMin: z.number().nonnegative().nullable().default(null),
  priceMax: z.number().nonnegative().nullable().default(null),
  allInventory: z.boolean().default(true),
  splitWarehouseStore: z.boolean().default(false),
  includeAuthor: z.boolean().default(true),
  documentTitle: z.enum(["inventory", "quote"]).default("inventory"),
  hiddenColumns: z
    .array(z.enum(["book", "topic", "supplier", "price", "cost_price", "store", "warehouse", "quantity", "cells"]))
    .max(9)
    .default([]),
});

function parseReportBody(body: unknown): InventoryReportRequest {
  const parsed = reportBodySchema.parse(body);
  const priceMin = parsed.priceMin;
  const priceMax = parsed.priceMax;
  const swapped =
    priceMin != null && priceMax != null && priceMin > priceMax
      ? { priceMin: priceMax, priceMax: priceMin }
      : { priceMin, priceMax };
  return {
    supplierIds: parsed.supplierIds,
    topics: parsed.topics.filter((topic) => topic.length > 0),
    cellIds: parsed.cellIds,
    priceMin: swapped.priceMin,
    priceMax: swapped.priceMax,
    allInventory: parsed.allInventory,
    splitWarehouseStore: parsed.splitWarehouseStore,
    includeAuthor: parsed.includeAuthor,
    documentTitle: parsed.documentTitle,
    hiddenColumns: parsed.hiddenColumns,
  };
}

inventoryReportRouter.get(
  "/options",
  asyncHandler(async (_req, res) => {
    res.json(await getInventoryReportOptions());
  }),
);

inventoryReportRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const filters = parseReportBody(req.body);
    res.json(await queryInventoryReport(filters));
  }),
);

inventoryReportRouter.post(
  "/xlsx",
  asyncHandler(async (req, res) => {
    const filters = parseReportBody(req.body);
    const report = await queryInventoryReport(filters);
    const buffer = buildInventoryReportWorkbook(report, filters);
    const filename = inventoryReportDownloadName(filters, report.generated_on);
    const encoded = encodeURIComponent(filename);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="inventory-report.xlsx"; filename*=UTF-8''${encoded}`,
    );
    res.send(buffer);
  }),
);
