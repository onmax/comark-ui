/** The columns a gallery shows at full width: 2 to 6, and 3 for anything else. */
export const GALLERY_COLUMNS = { min: 2, max: 6, default: 3 };

export function parseGalleryColumns(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return;
  const columns = Number(value);
  if (Number.isInteger(columns) && columns >= GALLERY_COLUMNS.min && columns <= GALLERY_COLUMNS.max)
    return columns;
}

export function galleryColumns(value: unknown): string {
  return String(parseGalleryColumns(value) ?? GALLERY_COLUMNS.default);
}
