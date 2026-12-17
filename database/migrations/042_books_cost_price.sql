-- Optional supplier cost, separate from the selling price.
ALTER TABLE books
  ADD COLUMN IF NOT EXISTS cost_price NUMERIC(10,2);

ALTER TABLE books DROP CONSTRAINT IF EXISTS books_cost_price_nonnegative;
ALTER TABLE books
  ADD CONSTRAINT books_cost_price_nonnegative
  CHECK (cost_price IS NULL OR cost_price >= 0);
