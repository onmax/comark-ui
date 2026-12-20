const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// Lucide's copy, check, and chevron-down (ISC).
const copyIcon = icon(
  '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
);
const doneIcon = icon('<path d="M20 6 9 17l-5-5"/>');
const moreIcon = icon('<path d="m6 9 6 6 6-6"/>');

// Lucide's table and file-text (ISC), and the Markdown mark on the same grid.
const paths = {
  table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  markdown: '<path d="M4 7v10M4 7l4 5 4-5v10M17 7v10M14 14l3 3 3-3"/>',
  csv: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v5h6M16 13H8M16 17H8M10 9H8"/>',
};

export function copyBar(
  prefix: string,
  attr: string,
  format: string,
  label: string,
  items: [keyof typeof paths, string, string][],
): string {
  const menu = items
    .map(
      ([value, name, hint]) =>
        `<button type="button" role="menuitem" tabindex="-1" ${attr}="${value}">${icon(paths[value])}<span><b>${name}</b><small>${hint}</small></span></button>`,
    )
    .join("");
  return (
    `<span class="${prefix}-status" role="status"></span><div class="${prefix}-copy">` +
    `<button type="button" class="${prefix}-copy-main" ${attr}="${format}" aria-label="${label}" title="${label}">${copyIcon}${doneIcon}</button>` +
    `<button type="button" class="${prefix}-copy-more" aria-label="More ways to copy" title="More ways to copy" aria-haspopup="menu" aria-expanded="false">${moreIcon}</button>` +
    `<div class="${prefix}-menu" role="menu" aria-label="Copy as" hidden>${menu}</div></div>`
  );
}
