import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  inventoryReportColumnHeaders,
  inventoryReportColumnKeys,
  inventoryReportDocumentTitles,
  inventoryReportSummaryLine,
  inventoryReportTableHeaders,
  inventoryReportTableRow,
  inventoryReportVisibleColumnKeys,
  type InventoryReport,
  type InventoryReportColumnKey,
  type InventoryReportDocumentTitle,
  type InventoryReportRequest,
  type Supplier,
} from "@avihay-books/shared";
import {
  downloadInventoryReportExcel,
  fetchInventoryReport,
  useInventoryReportOptions,
} from "../../api/inventoryReport";
import { exportInventoryReportPdf, notifyInventoryReportEmpty } from "../../utils/inventoryReportExport";
import { useKeyboardHeight } from "../../hooks/useKeyboardHeight";
import { he } from "../../i18n/he";
import { theme } from "../../theme";

const LIST_HEIGHT = 148;

interface Draft {
  supplierIds: string[];
  topics: string[];
  cellIds: string[];
  priceMin: string;
  priceMax: string;
  allInventory: boolean;
  splitWarehouseStore: boolean;
  includeAuthor: boolean;
  documentTitle: InventoryReportDocumentTitle;
}

const initialDraft: Draft = {
  supplierIds: [],
  topics: [],
  cellIds: [],
  priceMin: "",
  priceMax: "",
  allInventory: true,
  splitWarehouseStore: true,
  includeAuthor: true,
  documentTitle: "inventory",
};

function parsePrice(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  if (cleaned.length === 0) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toRequest(draft: Draft): InventoryReportRequest {
  let priceMin = parsePrice(draft.priceMin);
  let priceMax = parsePrice(draft.priceMax);
  if (priceMin != null && priceMax != null && priceMin > priceMax) {
    const swap = priceMin;
    priceMin = priceMax;
    priceMax = swap;
  }
  return {
    supplierIds: draft.supplierIds,
    topics: draft.topics,
    cellIds: draft.cellIds,
    priceMin,
    priceMax,
    allInventory: draft.allInventory,
    splitWarehouseStore: draft.splitWarehouseStore,
    includeAuthor: draft.includeAuthor,
    documentTitle: draft.documentTitle,
    hiddenColumns: [],
  };
}

interface Props {
  visible: boolean;
  suppliers: Supplier[];
  onClose: () => void;
}

export function InventoryReportModal({ visible, suppliers, onClose }: Props): JSX.Element {
  const keyboardHeight = useKeyboardHeight();
  const options = useInventoryReportOptions(visible);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [supplierQuery, setSupplierQuery] = useState("");
  const [topicQuery, setTopicQuery] = useState("");
  const [cellQuery, setCellQuery] = useState("");
  const [busy, setBusy] = useState<"pdf" | "xlsx" | "preview" | null>(null);
  const [step, setStep] = useState<"filters" | "preview">("filters");
  const [preview, setPreview] = useState<InventoryReport | null>(null);
  const [previewRequest, setPreviewRequest] = useState<InventoryReportRequest | null>(null);
  const [hiddenColumns, setHiddenColumns] = useState<InventoryReportColumnKey[]>([]);

  useEffect(() => {
    if (!visible) return;
    setDraft(initialDraft);
    setSupplierQuery("");
    setTopicQuery("");
    setCellQuery("");
    setBusy(null);
    setStep("filters");
    setPreview(null);
    setPreviewRequest(null);
    setHiddenColumns([]);
  }, [visible]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierQuery.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => s.name.toLowerCase().includes(q));
  }, [supplierQuery, suppliers]);

  const filteredTopics = useMemo(() => {
    const topics = options.data?.topics ?? [];
    const q = topicQuery.trim().toLowerCase();
    if (!q) return topics;
    return topics.filter((topic) => topic.toLowerCase().includes(q));
  }, [options.data?.topics, topicQuery]);

  const cellGroups = useMemo(() => {
    const cells = options.data?.cells ?? [];
    const q = cellQuery.trim().toLowerCase();
    const filtered = q
      ? cells.filter(
          (cell) =>
            cell.cell_name.toLowerCase().includes(q) || cell.unit_name.toLowerCase().includes(q),
        )
      : cells;
    const groups: { unit: string; cells: typeof filtered }[] = [];
    for (const cell of filtered) {
      const last = groups[groups.length - 1];
      if (!last || last.unit !== cell.unit_name) groups.push({ unit: cell.unit_name, cells: [cell] });
      else last.cells.push(cell);
    }
    return groups;
  }, [cellQuery, options.data?.cells]);

  const toggleId = (key: "supplierIds" | "topics" | "cellIds", id: string) => {
    setDraft((current) => ({
      ...current,
      [key]: current[key].includes(id) ? current[key].filter((item) => item !== id) : [...current[key], id],
    }));
  };

  const toggleHiddenColumn = (key: InventoryReportColumnKey) => {
    if (!previewRequest) return;
    setHiddenColumns((current) => {
      const available = inventoryReportColumnKeys(previewRequest.splitWarehouseStore);
      const hidden = new Set(current);
      if (hidden.has(key)) {
        hidden.delete(key);
        return [...hidden];
      }
      const visibleCount = available.filter((column) => !hidden.has(column)).length;
      if (visibleCount <= 1) return current;
      hidden.add(key);
      return [...hidden];
    });
  };

  const showFailure = () => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${he.inventoryReport.failedTitle}\n\n${he.inventoryReport.failedMessage}`);
      return;
    }
    Alert.alert(he.inventoryReport.failedTitle, he.inventoryReport.failedMessage);
  };

  const showPreview = async () => {
    if (busy) return;
    setBusy("preview");
    try {
      const request = toRequest(draft);
      const report = await fetchInventoryReport(request);
      setPreview(report);
      setPreviewRequest(request);
      setStep("preview");
    } catch (error) {
      console.warn("[inventory-report]", error);
      showFailure();
    } finally {
      setBusy(null);
    }
  };

  const runExport = async (format: "pdf" | "xlsx") => {
    if (busy || !preview || !previewRequest) return;
    if (preview.rows.length === 0) {
      notifyInventoryReportEmpty();
      return;
    }
    setBusy(format);
    try {
      const request = { ...previewRequest, hiddenColumns };
      if (format === "pdf") await exportInventoryReportPdf(preview, request);
      else await downloadInventoryReportExcel(request, preview.generated_on);
    } catch (error) {
      console.warn("[inventory-report]", error);
      showFailure();
    } finally {
      setBusy(null);
    }
  };

  const closeOrBack = () => {
    if (step === "preview") {
      setStep("filters");
      return;
    }
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={closeOrBack}>
      <View style={styles.modalRoot}>
        <View style={styles.backdrop}>
          <Pressable
            style={styles.dismissStrip}
            onPress={closeOrBack}
            accessibilityRole="button"
            accessibilityLabel={he.generic.cancel}
          />
          <SafeAreaView style={styles.sheetSafe} edges={["top"]}>
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              {step === "preview" && preview && previewRequest ? (
                <ReportPreview
                  report={preview}
                  request={{ ...previewRequest, hiddenColumns }}
                  onBack={() => setStep("filters")}
                  onToggleColumn={toggleHiddenColumn}
                />
              ) : (
              <>
              <Text style={styles.sheetTitle}>{he.inventoryReport.title}</Text>
              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetScrollContent}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
              >
                <Text style={styles.sectionTitle}>{he.inventoryReport.documentTitle}</Text>
                <View style={styles.chipRow}>
                  <Chip
                    label={he.inventoryReport.titleInventory}
                    active={draft.documentTitle === "inventory"}
                    onPress={() => {
                      setDraft((d) => ({ ...d, documentTitle: "inventory" }));
                      setHiddenColumns((cols) => cols.filter((column) => column !== "cost_price"));
                    }}
                  />
                  <Chip
                    label={he.inventoryReport.titleQuote}
                    active={draft.documentTitle === "quote"}
                    onPress={() => {
                      setDraft((d) => ({ ...d, documentTitle: "quote" }));
                      setHiddenColumns((cols) =>
                        cols.includes("cost_price") ? cols : [...cols, "cost_price"],
                      );
                    }}
                  />
                </View>

                <Text style={styles.sectionTitle}>{he.inventoryReport.bookName}</Text>
                <View style={styles.chipRow}>
                  <Chip
                    label={he.inventoryReport.withAuthor}
                    active={draft.includeAuthor}
                    onPress={() => setDraft((d) => ({ ...d, includeAuthor: true }))}
                  />
                  <Chip
                    label={he.inventoryReport.withoutAuthor}
                    active={!draft.includeAuthor}
                    onPress={() => setDraft((d) => ({ ...d, includeAuthor: false }))}
                  />
                </View>

                <ToggleRow
                  label={he.inventoryReport.split}
                  value={draft.splitWarehouseStore}
                  onValueChange={(value) => setDraft((d) => ({ ...d, splitWarehouseStore: value }))}
                />
                <ToggleRow
                  label={he.inventoryReport.allInventory}
                  hint={he.inventoryReport.allInventoryHint}
                  value={draft.allInventory}
                  onValueChange={(value) => setDraft((d) => ({ ...d, allInventory: value }))}
                />

                <Text style={styles.sectionTitle}>{he.unit.filterSuppliers}</Text>
                <SearchField value={supplierQuery} onChangeText={setSupplierQuery} />
                <OptionList
                  emptyLabel={he.picker.noMatches}
                  rows={filteredSuppliers.map((supplier) => ({
                    id: supplier.id,
                    label: supplier.name,
                    active: draft.supplierIds.includes(supplier.id),
                  }))}
                  onToggle={(id) => toggleId("supplierIds", id)}
                />

                <Text style={styles.sectionTitle}>{he.unit.filterTopics}</Text>
                <SearchField value={topicQuery} onChangeText={setTopicQuery} />
                <OptionList
                  emptyLabel={he.home.filterNoTopics}
                  rows={filteredTopics.map((topic) => ({
                    id: topic,
                    label: topic,
                    active: draft.topics.includes(topic),
                  }))}
                  onToggle={(id) => toggleId("topics", id)}
                />

                <Text style={styles.sectionTitle}>{he.inventoryReport.cells}</Text>
                {draft.allInventory ? (
                  <Text style={styles.hint}>{he.inventoryReport.cellsIgnored}</Text>
                ) : null}
                <SearchField value={cellQuery} onChangeText={setCellQuery} />
                <View style={[styles.listViewport, draft.allInventory && styles.listDisabled]}>
                  <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {cellGroups.length === 0 ? (
                      <Text style={styles.empty}>{he.inventoryReport.noCells}</Text>
                    ) : (
                      cellGroups.map((group, index) => (
                        <View key={`${group.unit}-${index}`}>
                          <Text style={styles.groupLabel}>{group.unit}</Text>
                          {group.cells.map((cell) => (
                            <CheckRow
                              key={cell.id}
                              label={cell.cell_name}
                              active={draft.cellIds.includes(cell.id)}
                              disabled={draft.allInventory}
                              onPress={() => toggleId("cellIds", cell.id)}
                            />
                          ))}
                        </View>
                      ))
                    )}
                  </ScrollView>
                </View>

                <Text style={styles.sectionTitle}>{he.unit.filterPriceRange}</Text>
                <View style={styles.priceRow}>
                  <View style={styles.priceBlock}>
                    <Text style={styles.priceLabel}>{he.inventoryReport.priceFrom}</Text>
                    <TextInput
                      style={styles.priceInput}
                      value={draft.priceMin}
                      onChangeText={(priceMin) => setDraft((d) => ({ ...d, priceMin }))}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                    />
                  </View>
                  <View style={styles.priceBlock}>
                    <Text style={styles.priceLabel}>{he.inventoryReport.priceTo}</Text>
                    <TextInput
                      style={styles.priceInput}
                      value={draft.priceMax}
                      onChangeText={(priceMax) => setDraft((d) => ({ ...d, priceMax }))}
                      keyboardType="numeric"
                      placeholder="∞"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                    />
                  </View>
                </View>
              </ScrollView>

              <View style={[styles.actions, { paddingBottom: keyboardHeight }]}>
                <Pressable
                  style={styles.primaryBtn}
                  disabled={busy != null}
                  onPress={() => void showPreview()}
                >
                  {busy === "preview" ? (
                    <ActivityIndicator color={theme.colors.onPrimary} />
                  ) : (
                    <Text style={styles.primaryBtnText}>{he.inventoryReport.showPreview}</Text>
                  )}
                </Pressable>
              </View>
              </>
              )}
              {step === "preview" && preview && previewRequest ? (
                <View style={[styles.actions, { paddingBottom: keyboardHeight }]}>
                  <Pressable
                    style={[styles.secondaryBtn, preview.rows.length === 0 && styles.btnDisabled]}
                    disabled={busy != null || preview.rows.length === 0}
                    onPress={() => void runExport("xlsx")}
                  >
                    {busy === "xlsx" ? (
                      <ActivityIndicator color={theme.colors.primary} />
                    ) : (
                      <Text style={styles.secondaryBtnText}>{he.inventoryReport.exportExcel}</Text>
                    )}
                  </Pressable>
                  <Pressable
                    style={[styles.primaryBtn, preview.rows.length === 0 && styles.btnDisabled]}
                    disabled={busy != null || preview.rows.length === 0}
                    onPress={() => void runExport("pdf")}
                  >
                    {busy === "pdf" ? (
                      <ActivityIndicator color={theme.colors.onPrimary} />
                    ) : (
                      <Text style={styles.primaryBtnText}>{he.inventoryReport.exportPdf}</Text>
                    )}
                  </Pressable>
                </View>
              ) : null}
            </View>
          </SafeAreaView>
        </View>
      </View>
    </Modal>
  );
}

const COLUMN_WIDTH: Record<string, number> = {
  [inventoryReportColumnHeaders.book]: 168,
  [inventoryReportColumnHeaders.topic]: 96,
  [inventoryReportColumnHeaders.supplier]: 104,
  [inventoryReportColumnHeaders.price]: 72,
  [inventoryReportColumnHeaders.cost_price]: 88,
  [inventoryReportColumnHeaders.store]: 64,
  [inventoryReportColumnHeaders.warehouse]: 72,
  [inventoryReportColumnHeaders.quantity]: 64,
  [inventoryReportColumnHeaders.cells]: 150,
};

function ReportPreview({
  report,
  request,
  onBack,
  onToggleColumn,
}: {
  report: InventoryReport;
  request: InventoryReportRequest;
  onBack: () => void;
  onToggleColumn: (key: InventoryReportColumnKey) => void;
}): JSX.Element {
  const columns = inventoryReportColumnKeys(request.splitWarehouseStore);
  const visible = new Set(inventoryReportVisibleColumnKeys(request.splitWarehouseStore, request.hiddenColumns));
  const headers = inventoryReportTableHeaders(request.splitWarehouseStore, request.hiddenColumns);
  const rows = report.rows.map((row) => inventoryReportTableRow(row, request));
  const title = inventoryReportDocumentTitles[request.documentTitle];

  return (
    <View style={styles.previewRoot}>
      <Pressable onPress={onBack} style={styles.backRow} accessibilityRole="button">
        <Ionicons name="chevron-forward" size={18} color={theme.colors.primary} />
        <Text style={styles.backText}>{he.inventoryReport.backToFilters}</Text>
      </Pressable>
      <ScrollView style={styles.previewScroll} contentContainerStyle={styles.previewContent}>
        <Text style={styles.docTitle}>{title}</Text>
        <Text style={styles.docMeta}>
          {report.generated_on} · {report.filter_summary}
        </Text>
        <Text style={styles.sectionTitle}>{he.inventoryReport.columns}</Text>
        <Text style={styles.hint}>{he.inventoryReport.columnsHint}</Text>
        <View style={styles.chipRow}>
          {columns.map((key) => (
            <Chip
              key={key}
              label={inventoryReportColumnHeaders[key]}
              active={visible.has(key)}
              onPress={() => onToggleColumn(key)}
            />
          ))}
        </View>
        {rows.length === 0 ? (
          <Text style={styles.empty}>{he.inventoryReport.emptyMessage}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
            <View>
              <View style={styles.tableHead}>
                {headers.map((header) => (
                  <Text key={header} style={[styles.tableHeadCell, { width: COLUMN_WIDTH[header] ?? 88 }]}>
                    {header}
                  </Text>
                ))}
              </View>
              {rows.map((values, rowIndex) => (
                <View
                  key={`${report.rows[rowIndex]?.book_id ?? rowIndex}`}
                  style={[styles.tableRow, rowIndex % 2 === 1 && styles.tableRowAlt]}
                >
                  {values.map((value, colIndex) => (
                    <Text
                      key={`${rowIndex}-${colIndex}`}
                      style={[styles.tableCell, { width: COLUMN_WIDTH[headers[colIndex] ?? ""] ?? 88 }]}
                    >
                      {value}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        )}
        <Text style={styles.docSummary}>
          {inventoryReportSummaryLine(report.title_count, report.copy_count)}
        </Text>
      </ScrollView>
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onValueChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}): JSX.Element {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: theme.colors.primary, false: theme.colors.outlineVariant }}
      />
    </View>
  );
}

function SearchField({
  value,
  onChangeText,
}: {
  value: string;
  onChangeText: (value: string) => void;
}): JSX.Element {
  return (
    <View style={styles.searchRow}>
      <Ionicons name="search-outline" size={18} color={theme.colors.onSurfaceVariant} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={he.picker.searchInList}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        style={styles.searchInput}
        textAlign="left"
      />
    </View>
  );
}

function OptionList({
  rows,
  emptyLabel,
  onToggle,
}: {
  rows: { id: string; label: string; active: boolean }[];
  emptyLabel: string;
  onToggle: (id: string) => void;
}): JSX.Element {
  return (
    <View style={styles.listViewport}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {rows.length === 0 ? (
          <Text style={styles.empty}>{emptyLabel}</Text>
        ) : (
          rows.map((row) => (
            <CheckRow
              key={row.id}
              label={row.label}
              active={row.active}
              onPress={() => onToggle(row.id)}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

function CheckRow({
  label,
  active,
  disabled,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[styles.checkRow, active && styles.checkRowActive]}
    >
      <Text style={[styles.checkLabel, active && styles.checkLabelActive]}>{label}</Text>
      <Ionicons
        name={active ? "checkbox" : "square-outline"}
        size={22}
        color={active ? theme.colors.primary : theme.colors.outlineVariant}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(11, 28, 48, 0.45)",
    justifyContent: "flex-start",
  },
  dismissStrip: { height: 72, width: "100%" },
  sheetSafe: { flex: 1, width: "100%" },
  sheet: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    ...theme.shadow.modal,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.outlineVariant,
    marginBottom: theme.spacing.sm,
  },
  sheetTitle: {
    ...theme.typography.headlineSm,
    color: theme.colors.primary,
    textAlign: "left",
    marginBottom: theme.spacing.sm,
  },
  sheetScroll: { flex: 1 },
  sheetScrollContent: { gap: theme.spacing.sm, paddingBottom: theme.spacing.md },
  sectionTitle: {
    ...theme.typography.labelMd,
    color: theme.colors.onSurfaceVariant,
    textAlign: "left",
    marginTop: theme.spacing.sm,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceContainerLow,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { ...theme.typography.bodyMd, color: theme.colors.onSurface },
  chipTextActive: { color: theme.colors.onPrimary, fontFamily: theme.fontFamily.semibold },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { ...theme.typography.bodyMd, color: theme.colors.onSurface, textAlign: "left" },
  hint: { ...theme.typography.caption, color: theme.colors.onSurfaceVariant, textAlign: "left" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceContainerLowest,
  },
  searchInput: { flex: 1, ...theme.typography.bodyMd, color: theme.colors.onSurface, paddingVertical: 8 },
  listViewport: {
    height: LIST_HEIGHT,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surfaceContainerLowest,
  },
  listDisabled: { opacity: 0.45 },
  empty: { ...theme.typography.bodyMd, color: theme.colors.onSurfaceVariant, padding: theme.spacing.md, textAlign: "left" },
  groupLabel: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    textAlign: "left",
    paddingHorizontal: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 8,
    gap: theme.spacing.sm,
  },
  checkRowActive: { backgroundColor: theme.colors.surfaceContainerLow },
  checkLabel: { ...theme.typography.bodyMd, color: theme.colors.onSurface, flex: 1, textAlign: "left" },
  checkLabelActive: { color: theme.colors.primary },
  priceRow: { flexDirection: "row", gap: theme.spacing.md },
  priceBlock: { flex: 1, gap: 4 },
  priceLabel: { ...theme.typography.caption, color: theme.colors.onSurfaceVariant, textAlign: "left" },
  priceInput: {
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 8,
    ...theme.typography.bodyMd,
    color: theme.colors.onSurface,
    backgroundColor: theme.colors.surfaceContainerLowest,
  },
  actions: { flexDirection: "row", gap: theme.spacing.sm, paddingTop: theme.spacing.sm },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { ...theme.typography.labelMd, color: theme.colors.primary, letterSpacing: 0 },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { ...theme.typography.labelMd, color: theme.colors.onPrimary, letterSpacing: 0 },
  btnDisabled: { opacity: 0.4 },
  previewRoot: { flex: 1, minHeight: 0 },
  previewScroll: { flex: 1 },
  previewContent: { gap: theme.spacing.sm, paddingBottom: theme.spacing.md },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginBottom: theme.spacing.sm,
  },
  backText: { ...theme.typography.labelMd, color: theme.colors.primary, letterSpacing: 0 },
  docTitle: { ...theme.typography.headlineSm, color: theme.colors.primary, textAlign: "left" },
  docMeta: { ...theme.typography.caption, color: theme.colors.onSurfaceVariant, textAlign: "left" },
  docSummary: {
    ...theme.typography.bodyMd,
    color: theme.colors.onSurface,
    textAlign: "left",
    marginTop: theme.spacing.sm,
  },
  tableHead: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceContainerLow,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  tableHeadCell: {
    ...theme.typography.labelMd,
    color: theme.colors.primary,
    letterSpacing: 0,
    paddingHorizontal: 8,
    paddingVertical: 10,
    textAlign: "left",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.outlineVariant,
  },
  tableRowAlt: { backgroundColor: theme.colors.surfaceContainerLowest },
  tableCell: {
    ...theme.typography.caption,
    color: theme.colors.onSurface,
    paddingHorizontal: 8,
    paddingVertical: 10,
    textAlign: "left",
  },
});
