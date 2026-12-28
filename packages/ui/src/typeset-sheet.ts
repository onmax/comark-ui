const ROOT = "data-comark-typeset-root";

const sheets = new WeakMap<Document, CSSStyleSheet>();
const claims = new WeakMap<Element, number>();
/** The pages and shadow roots where one document still has its own `<style>`. */
const kept = new WeakSet<Node>();
/** The CSS the first shared sheet was made from, for a `<style>` that rendered empty and can't use one. */
let shared = "";

/**
 * Whether the page already has the sheet, so a document the browser mounts can render its `<style>` empty instead of
 * having 28 kB parsed and thrown away. A document that hydrates must not ask: the server always writes the CSS.
 */
export function hasSharedTypeset(): boolean {
  if (typeof document === "undefined") return false;
  const sheet = sheets.get(document);
  return sheet !== undefined && document.adoptedStyleSheets.includes(sheet);
}

/**
 * Hands a mounted document's typeset styles to one stylesheet that every document of its page or shadow root shares.
 * A page that holds many documents, such as a chat, otherwise carries one 28 kB `<style>` for each, and Chromium
 * matches every element against all of them. The document's `<style>` stays until now, so a server render and the
 * first paint are styled without a script; here its parent is marked as the scope root and the `<style>` is emptied.
 * That styles the whole page again, about 180 ms for 500 tables, so the first document of a page keeps its `<style>`.
 * A `<style>` that rendered empty has to come here before the browser paints. Returns what to call when the document
 * unmounts.
 */
export function shareTypeset(style: HTMLStyleElement): () => void {
  const parent = style.parentElement;
  // SAFETY: a mounted style is connected, so its root node is the document or a shadow root.
  const root = style.getRootNode() as Document | ShadowRoot;
  const view = style.ownerDocument.defaultView;
  let sheet = sheets.get(style.ownerDocument);
  const usable = parent && view && root.adoptedStyleSheets;
  // It rendered empty for the page's sheet, but went to another window or an element that isn't on the page yet.
  if (!style.textContent && !(usable && sheet)) style.textContent = shared;
  if (!usable) return () => {};
  if (style.textContent && !kept.has(root) && !(sheet && root.adoptedStyleSheets.includes(sheet))) {
    kept.add(root);
    return () => kept.delete(root);
  }
  if (!sheet) {
    shared = style.textContent;
    sheet = new view.CSSStyleSheet();
    sheet.replaceSync(shared.replace("@scope{", `@scope ([${ROOT}]){`));
    sheets.set(style.ownerDocument, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets.push(sheet);
  claims.set(parent, (claims.get(parent) ?? 0) + 1);
  parent.setAttribute(ROOT, "");
  if (style.textContent) style.textContent = "";
  return () => {
    const left = claims.get(parent)! - 1;
    claims.set(parent, left);
    if (!left) parent.removeAttribute(ROOT);
  };
}
