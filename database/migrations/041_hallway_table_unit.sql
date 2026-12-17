-- שולחן מסדרון: משטח שטוח אחד, תא אחד.
-- מזהה היחידה זהה ל-deterministicUuid("unit", "hallway") ב-scripts/importExcel.ts.
-- מדף ותא במזהים נפרדים (hallway-shelf / hallway-cell) כדי לא להתנגש במונה shelf:N של הייבוא.

INSERT INTO shelving_units (id, name, store_position, has_sides, is_display_unit, display_order)
VALUES (
  '5d626845-4144-4b09-8d91-4b43ac84cb89',
  'שולחן מסדרון',
  'hallway',
  FALSE,
  FALSE,
  9
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  store_position = EXCLUDED.store_position,
  has_sides = EXCLUDED.has_sides,
  is_display_unit = EXCLUDED.is_display_unit,
  display_order = EXCLUDED.display_order;

INSERT INTO shelves (id, unit_id, side_id, shelf_number, label)
VALUES (
  '1046875b-7d9a-4d00-bdf9-96cf4851ddaa',
  '5d626845-4144-4b09-8d91-4b43ac84cb89',
  NULL,
  1,
  'משטח מסדרון'
)
ON CONFLICT (id) DO UPDATE SET
  unit_id = EXCLUDED.unit_id,
  side_id = EXCLUDED.side_id,
  shelf_number = EXCLUDED.shelf_number,
  label = EXCLUDED.label;

INSERT INTO cells (id, shelf_id, cell_number, cell_name, capacity)
VALUES (
  '13fc6e92-69f6-4fc3-a29b-d2f4e12476a0',
  '1046875b-7d9a-4d00-bdf9-96cf4851ddaa',
  1,
  'מסדרון',
  200
)
ON CONFLICT (id) DO UPDATE SET
  shelf_id = EXCLUDED.shelf_id,
  cell_number = EXCLUDED.cell_number,
  cell_name = EXCLUDED.cell_name,
  capacity = EXCLUDED.capacity;
