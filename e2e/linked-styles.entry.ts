// What a page needs from the components that add their own styles: a script that starts (table) and one that adds on mount (links).
export { start as startTable } from "../packages/table/src/client.ts";
export { addStyles as addLinksStyles } from "../packages/links/src/client.ts";
export { css as tableCss } from "../packages/table/src/styles.ts";
export { styleMarker } from "../shared/styles.ts";
