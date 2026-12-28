// Renders a cell the gallery's editor changed, in the browser, with the plugins docs/build.ts renders its example
// with. It loads with the first edit, since it carries every plugin, and Shiki follows with the first example that shows
// code.
import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import { pluginsByGroup, sitePlugins } from "./example-plugins.ts";
import { components } from "./plugins.ts";
import { errorText } from "../shared/text.ts";

// A browser may not download another site's images, so chips and badges load theirs as links.
const pluginsFor = pluginsByGroup(() => sitePlugins(false, { download: false }));

export async function render(source: string, group: string) {
  try {
    const document = await parseMarkdown(source, { plugins: pluginsFor(group) });
    return {
      html: await renderHtmlFromDocument(document, { components }),
      issues: document.meta.issues,
    };
  } catch (error) {
    return { html: "", issues: [errorText(error)] };
  }
}
