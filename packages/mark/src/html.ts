import type { NodeHandler } from "comark";
import { css } from "./styles.ts";
import { once } from "../../../shared/html.ts";

export { default } from "./index.ts";

const styles = once(`<style data-comark-mark>${css}</style>`);
// The tag renders as it would without the components, with the class beside any the Markdown gave it.
const classed =
  (name: string): NodeHandler =>
  async ([tag, attrs, ...children], state, parent) => {
    // The default handler writes the attributes Comark resolved for this node, not the node's own.
    const outer = state.renderData;
    const className = [name, outer.props.class ?? attrs.class].filter(Boolean).join(" ");
    state.renderData = { ...outer, props: { ...outer.props, class: className } };
    try {
      const html = await state.handlers.html(
        [tag, { ...attrs, class: className }, ...children],
        state,
        parent,
      );
      return styles(state) + html;
    } finally {
      state.renderData = outer;
    }
  };

/** The HTML renderer for highlights and superscripts. Pass it as `components`. */
export const components: Record<"mark" | "sup", NodeHandler> = {
  mark: classed("cmk-mark"),
  sup: classed("cmk-sup"),
};
