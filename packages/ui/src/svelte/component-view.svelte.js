// The component view as a Svelte node view: Tiptap's NodeView draws the wrapper and the editable content, and mounts
// `ComponentView.svelte` around them. The panel's state and edits are `PropsPanel`'s, the same ones Vue and React draw.
import { NodeView } from "@tiptap/core";
import { stopEvent } from "comark-ui/editor";
import { mount, unmount } from "svelte";
import ComponentView from "./ComponentView.svelte";

class SvelteNodeView extends NodeView {
  mount() {
    const inline = this.node.isInline;
    const tag = inline ? "span" : "div";
    let drawn = $state.raw(this.node);
    this.setDrawn = (node) => (drawn = node);
    this.root = document.createElement(tag);
    this.body = document.createElement(tag);
    this.root.setAttribute("data-node-view-wrapper", "");
    this.root.style.whiteSpace = "normal";
    this.body.setAttribute("data-node-view-content", "");
    this.body.style.whiteSpace = "pre-wrap";
    this.body.className = inline ? "cev-text" : "cev-body";
    // The class is set once: ProseMirror adds a decoration's classes to this element and takes them off again.
    this.root.classList.add(inline ? "cev-inline" : "cev-block");
    this.draw();
    this.root.append(this.body);
    const { options } = this.component;
    this.app = mount(ComponentView, {
      target: this.root,
      // A block's bar goes above its text, an inline one's tag after it.
      anchor: inline ? undefined : this.body,
      props: {
        get node() {
          return drawn;
        },
        editor: this.editor,
        options,
        // `this.node` is the document's node as soon as `update` receives it, before the view draws.
        live: () => this.node,
        update: (props) => this.updateAttributes({ props }),
      },
    });
  }

  draw() {
    const name = String(this.node.attrs.name);
    this.root.setAttribute(this.node.isInline ? "data-comark-inline" : "data-comark-block", name);
  }

  get dom() {
    return this.root;
  }

  get contentDOM() {
    return this.body;
  }

  update(node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.setDrawn(node);
    this.draw();
    return true;
  }

  destroy() {
    void unmount(this.app);
  }
}

/** The node view `ComarkKit`'s `componentView` option takes, as `comark-ui/editor/vue`'s and `/react`'s are. */
export const componentView =
  (options = {}) =>
  (props) =>
    new SvelteNodeView({ options }, props, { stopEvent });
