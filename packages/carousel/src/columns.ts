/** The columns a gallery shows at full width: 2 to 6, and 3 for anything else. */
export const GALLERY_COLUMNS = { min: 2, max: 6, default: 3 };

export function galleryColumns(value: unknown): string {
  const columns = Number(value);
  const valid =
    value !== "" &&
    Number.isInteger(columns) &&
    columns >= GALLERY_COLUMNS.min &&
    columns <= GALLERY_COLUMNS.max;
  return String(valid ? columns : GALLERY_COLUMNS.default);
}
