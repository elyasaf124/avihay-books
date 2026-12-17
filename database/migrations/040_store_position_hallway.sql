-- Logical "שולחן מסדרון" — bottom of the floor plan, below the brochure stand.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'store_position'
      AND e.enumlabel = 'hallway'
  ) THEN
    ALTER TYPE store_position ADD VALUE 'hallway';
  END IF;
END
$$;
