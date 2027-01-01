const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

/** The widths, in em, a wide table's `data-width` rounds up to (table-layout.ts). The wide block's maximum caps the last. */
export const TABLE_WIDTHS = [48, 52, 56, 60, 64, 68, 72, 80, 88, 96];
/** The container widths, in em, below which a table stacks its prose (`data-fold`). */
export const FOLD_WIDTHS = range(9, 24).map((step) => step * 4);
/** A table gets a grid of its own columns with at most this many, and its long columns' weights go up to this many steps. */
export const GRID_COLUMNS = 8;
export const WEIGHTS = 12;
/** A table stacks with at most this many columns, and this many prose columns under one another. */
export const STACK_COLUMNS = 6;
export const STACK_ROWS = 3;
