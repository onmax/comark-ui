import type { Editor } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { theme } from "comark-zoom/theme";
import { componentPropName, readComponentProp, writeComponentProp } from "../editor-props.ts";
import type {
  ComponentInfo as CatalogInfo,
  ComponentProp as CatalogProp,
} from "../../../../shared/component-info.ts";
import { addStyles } from "../../../../shared/styles.ts";
import { isString } from "../../../../shared/text.ts";

/** One prop a component takes, as the props panel edits it: the catalog's prop with what only an editor needs. */
export interface ComponentProp extends Omit<CatalogProp, "type" | "default"> {
  /**
   * `string` (the default), `number`, `boolean`, or `json`, each with its own field. Any other name, such as `image`,
   * reads and writes a string and is the `field` hook's to draw.
   */
  type?: CatalogProp["type"] | (string & {});
  label?: string;
  /** What the component uses when the prop is left out. The field shows it and doesn't write it. */
  default?: unknown;
}

/**
 * What the editor shows for one component name. An entry of `componentInfo()` or `defineBlocks()` fits as it is. `Icon`
 * is the framework's component type, which an `icon` can be besides a class.
 */
export interface ComponentInfo<Icon = never> extends Partial<Omit<CatalogInfo, "props">> {
  /** A class for an icon element, such as UnoCSS's `i-lucide-chart-bar`, or a component of the framework. */
  icon?: string | Icon;
  /** The props the panel edits with typed fields. Props a document has beyond these show as names and values. */
  props?: Record<string, ComponentProp>;
}

/** A field of the props panel, given to `field` so a host can draw its own control, such as a media picker. */
export interface ComponentField {
  /** The component's name, such as `card`. */
  component: string;
  /** The prop's name, such as `icon`. */
  name: string;
  prop: ComponentProp;
  /** The prop's value read as its type, or `undefined` when the document leaves it out. */
  value: unknown;
  /** Sets the prop through a transaction. `undefined` removes it. */
  update: (value: unknown) => void;
  editable: boolean;
  /** The id the field's label points at. */
  id: string;
}

export interface ComponentViewOptions<Icon = never, Content = never> {
  /** What to show for each component name. A component that isn't listed shows its name and edits props as text. */
  components?: Record<string, ComponentInfo<Icon>>;
  /** Draws a typed field. Return `undefined` for the panel's own field. */
  field?: (field: ComponentField) => Content | undefined;
}

type Props = Record<string, unknown>;

/** How the panel draws one typed prop. `custom` is the host's field, `text` and `number` are inputs. */
export type FieldControl = "custom" | "checkbox" | "select" | "json" | "text" | "number";

export interface FieldModel<Content> {
  /** The prop's name in the document. */
  prop: string;
  id: string;
  label: string;
  description?: string;
  control: FieldControl;
  /** What the host's `field` returned, for the `custom` control. */
  custom?: Content;
  /** What the host's `field` was given, for a framework that renders `custom` with it. */
  field: ComponentField;
  checked: boolean;
  options?: readonly string[];
  /** The select's first option, which leaves the prop out. */
  emptyLabel: string;
  /** What an input or textarea holds. */
  text: string;
  placeholder?: string;
  disabled: boolean;
  /** An `input` event of the field. */
  input: (event: Event) => void;
  /** A `change` event of the field, which commits JSON and sets a select or checkbox. */
  change: (event: Event) => void;
  blur: () => void;
}

export interface RawModel {
  key: string;
  id: string;
  text: string;
  disabled: boolean;
  input: (event: Event) => void;
  /** Absent when the editor is read-only. */
  remove?: () => void;
}

export interface AddModel {
  key: string;
  value: string;
  setKey: (event: Event) => void;
  setValue: (event: Event) => void;
  submit: (event: Event) => void;
}

/** Everything a framework draws for one component's view, with the handlers that edit the node. */
export interface PanelModel<Icon, Content> {
  /** The panel's id, which the button's `popovertarget` and `anchor-name` use. */
  id: string;
  name: string;
  info: ComponentInfo<Icon> | undefined;
  title: string;
  /** `::name` or `:name`, which the bar shows when the component has a label. */
  tag: string;
  inline: boolean;
  /** Raw HTML parses to a component whose markup Comark's HTML writer owns, so it has no props to edit. */
  html: boolean;
  /** Whether the editor takes edits. */
  can: boolean;
  /** Whether the panel has opened. Until then it stays empty, and `fields`, `raw`, and `add` are left out. */
  opened: boolean;
  fields: FieldModel<Content>[];
  raw: RawModel[];
  /** `prop=value` for each prop the document has, for the button. */
  summary: string;
  empty: boolean;
  add?: AddModel;
}

/** The node at `getPos` in the editor's document, or `drawn` when the view has no position yet. */
export const nodeAt = (editor: Editor, getPos: () => number | undefined, drawn: ProseNode) => {
  const pos = getPos();
  return (pos === undefined ? undefined : editor.state.doc.nodeAt(pos)) ?? drawn;
};

export interface PanelHost<Icon, Content> {
  editor: Editor;
  options: ComponentViewOptions<Icon, Content>;
  /** The node as the document holds it now, which a view that draws after the transaction hasn't received yet. */
  live(): ProseNode;
  /** Writes the node's `props` attribute through a transaction. */
  update: (props: Props | null) => void;
  /** The panel's state changed and its view has to draw again. */
  redraw(): void;
}

// The text of the field an event came from.
const valueOf = (event: Event) =>
  event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
    ? event.target.value
    : "";

const shown = (value: unknown) => (isString(value) ? value : JSON.stringify(value));

// The props panel and the bar of the block hold controls, so the editor leaves their events to the browser.
export const CHROME = "data-cev-chrome";
export const stopEvent = ({ event }: { event: Event }) =>
  event.target instanceof Element && event.target.closest(`[${CHROME}]`) !== null;

let count = 0;

// CSS anchor positioning places the panel where the browser has it (see `componentViewCss`), so the script measures
// only where it's missing.
const anchored = () =>
  CSS.supports(
    "(anchor-name: --a) and (position-area: top) and (position-try-fallbacks: flip-block) and (justify-self: anchor-center)",
  );

/** Places an open panel under its button, or above it when there's no room below, inside the viewport. */
function place(panel: HTMLElement, anchor: HTMLElement) {
  const box = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = panel;
  const below = box.bottom + 4 + height <= innerHeight || box.top < height + 4;
  panel.style.top = `${below ? box.bottom + 4 : box.top - height - 4}px`;
  panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - width - 8))}px`;
}

/**
 * The state and the edits of one component view, whatever draws it. A framework's view calls `model()` with the node
 * each time it draws and renders what comes back, and sets `button` and `panel` to the elements it makes.
 */
export class PropsPanel<Icon = never, Content = never> {
  readonly id = `cev-${++count}`;
  button: HTMLElement | undefined;
  private element: HTMLElement | undefined;
  // Most panels never open, so one draws its form the first time it does. It keeps it after, with any unsaved draft.
  private opened = false;
  // `isEditable` isn't reactive, so the panel reads it each time it opens.
  private editable: boolean;
  private adding = { key: "", value: "" };
  private editing: { field: string; prop: string } | undefined;
  // JSON commits on change, so document transactions must leave even an incomplete draft intact.
  private drafts = new Map<string, string>();

  constructor(private host: PanelHost<Icon, Content>) {
    this.editable = host.editor.isEditable;
  }

  get panel() {
    return this.element;
  }

  // The panel listens itself, since React 18 has no `onBeforeToggle` and calls `onToggle` only for `details`.
  set panel(element: HTMLElement | undefined) {
    this.element = element;
    element?.addEventListener("beforetoggle", this.beforeToggle);
    element?.addEventListener("toggle", this.toggle);
  }

  private reposition = () => {
    // A scroll can come between the panel closing and its `toggle` event.
    if (this.panel?.matches(":popover-open") && this.button) place(this.panel, this.button);
  };

  private unfollow = () => {
    window.removeEventListener("scroll", this.reposition, true);
    window.removeEventListener("resize", this.reposition);
  };

  private beforeToggle = ({ newState }: ToggleEvent) => {
    if (newState !== "open") return;
    this.editable = this.host.editor.isEditable;
    this.opened = true;
    this.host.redraw();
  };

  /** The panel's `toggle` event. */
  toggle = () => {
    if (!this.panel?.matches(":popover-open")) {
      this.unfollow();
      return;
    }
    // Where the browser can't anchor the panel, it follows the page while it's open.
    if (!anchored()) {
      window.addEventListener("scroll", this.reposition, true);
      window.addEventListener("resize", this.reposition);
      this.reposition();
    }
    this.panel.querySelector<HTMLElement>("input,select,textarea")?.focus();
  };

  /** Adds the view's styles. Returns the cleanup. */
  mount() {
    addStyles("editor-component-view", componentViewCss);
    return this.unfollow;
  }

  private setProps(update: (current: Props) => Props | undefined) {
    // Two edits in one tick, or a host field that keeps its callback while other props change, must each start from
    // the document's node and not from the one the view last drew.
    // SAFETY: the node's `props` attribute is the `Props` record or null, as the schema declares.
    const current = this.host.live().attrs.props as Props | null;
    if (this.host.editor.isEditable) this.host.update(update(current ?? {}) ?? null);
  }

  private set<T>(apply: () => T) {
    const result = apply();
    this.host.redraw();
    return result;
  }

  model(node: ProseNode): PanelModel<Icon, Content> {
    const { id } = this;
    const name = String(node.attrs.name);
    const current: Props = node.attrs.props ?? {};
    const info = this.host.options.components?.[name];
    const schema = info?.props ?? {};
    const typed = Object.entries(schema).map(([field, spec]) => {
      const type = spec.type ?? "string";
      const prop =
        this.editing?.field === field ? this.editing.prop : componentPropName(current, field, type);
      return { field, prop, spec, type, value: readComponentProp(current, prop, type) };
    });
    const rest = Object.keys(current).filter(
      (key) => key !== "$" && !typed.some(({ prop }) => prop === key || `:${prop}` === key),
    );
    const { editable: can, opened } = this;
    const inline = node.isInline;
    // Raw HTML parses to a component with its markup in `$`, which Comark's HTML writer owns.
    const html = current.$ instanceof Object;

    const drawField = ({
      field,
      prop,
      spec,
      type,
      value,
    }: (typeof typed)[number]): FieldModel<Content> => {
      const fieldId = `${id}-${prop}`;
      const update = (next: unknown) =>
        this.setProps((props) => writeComponentProp(props, prop, next));
      const context: ComponentField = {
        component: name,
        name: prop,
        prop: spec,
        value,
        update,
        editable: can,
        id: fieldId,
      };
      const custom = this.host.options.field?.(context);
      const control: FieldControl =
        custom !== undefined
          ? "custom"
          : type === "boolean"
            ? "checkbox"
            : spec.options
              ? "select"
              : type === "json"
                ? "json"
                : type === "number"
                  ? "number"
                  : "text";
      const placeholder = spec.default === undefined ? undefined : shown(spec.default);
      const json = value === undefined ? "" : JSON.stringify(value);
      return {
        prop,
        id: fieldId,
        label: spec.label ?? prop,
        description: spec.description,
        control,
        custom,
        field: context,
        checked: Boolean(value ?? spec.default === true),
        options: spec.options,
        emptyLabel: placeholder ? `Default (${placeholder})` : "—",
        text:
          control === "json"
            ? (this.drafts.get(prop) ?? json)
            : value === undefined
              ? ""
              : shown(value),
        placeholder,
        disabled: !can,
        input: (event) => {
          if (control === "json") {
            const { target } = event;
            if (target instanceof HTMLTextAreaElement)
              this.set(() => this.drafts.set(prop, target.value));
            return;
          }
          const text = valueOf(event);
          if (type === "string") this.set(() => (this.editing = { field, prop }));
          update(text === "" ? undefined : type === "number" ? Number(text) : text);
        },
        change: (event) => {
          if (control === "checkbox") {
            const checked = event.target instanceof HTMLInputElement && event.target.checked;
            update(checked || spec.default === true ? checked : undefined);
          } else if (control === "select") update(valueOf(event) || undefined);
          else if (control === "json") {
            const target = event.target;
            if (!(target instanceof HTMLTextAreaElement)) return;
            if (!this.drafts.has(prop) && target.value === json) return;
            try {
              update(target.value.trim() ? JSON.parse(target.value) : undefined);
              this.set(() => this.drafts.delete(prop));
              target.removeAttribute("aria-invalid");
            } catch {
              target.setAttribute("aria-invalid", "true");
            }
          }
        },
        blur: () => {
          if (this.editing) this.set(() => (this.editing = undefined));
        },
      };
    };
    const fields = opened ? typed.map(drawField) : [];

    const raw = (opened ? rest : []).map((key): RawModel => ({
      key,
      id: `${id}-raw-${key}`,
      text: shown(current[key]),
      disabled: !can,
      input: (event) => this.setProps((props) => ({ ...props, [key]: valueOf(event) })),
      remove: can
        ? () =>
            this.setProps((props) => writeComponentProp(props, key.replace(/^:/, ""), undefined))
        : undefined,
    }));

    const add: AddModel | undefined =
      can && opened
        ? {
            key: this.adding.key,
            value: this.adding.value,
            setKey: (event) => this.set(() => (this.adding.key = valueOf(event))),
            setValue: (event) => this.set(() => (this.adding.value = valueOf(event))),
            submit: (event) => {
              event.preventDefault();
              const key = this.adding.key.trim();
              if (!/^:?[\w-]+$/.test(key) || key.replace(/^:/, "") === "$") return;
              const value = this.adding.value;
              this.setProps((props) => {
                const without = writeComponentProp(props, key.replace(/^:/, ""), undefined) ?? {};
                return { ...without, [key]: value };
              });
              this.set(() => (this.adding = { key: "", value: "" }));
            },
          }
        : undefined;

    const summary = [
      ...typed.flatMap(({ prop, value }) =>
        value === undefined ? [] : [`${prop}=${shown(value)}`],
      ),
      ...rest.map((key) => `${key}=${shown(current[key])}`),
    ].join(" ");

    return {
      id,
      name,
      info,
      title: html ? `<${name}>` : (info?.label ?? name),
      tag: `${inline ? ":" : "::"}${name}`,
      inline,
      html,
      can,
      opened,
      fields,
      raw,
      summary,
      empty: !typed.length && !rest.length && !can,
      add,
    };
  }
}

/** The view's styles, which it adds to the page with the first component. */
export const componentViewCss = `@layer comark{${[
  theme(".cev-block,.cev-inline,.cev-panel", "shadow", "status"),
  `.cev-block{margin:.75rem 0;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius)}`,
  `.cev-bar{display:flex;align-items:center;gap:.5rem;min-height:2rem;padding:0 .5rem 0 .75rem;border-bottom:1px solid var(--_comark-border);color:var(--_comark-muted);font:500 .75rem/1.4 var(--_comark-font);user-select:none}`,
  `.cev-name{color:var(--_comark-foreground)}`,
  `.cev-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.6875rem}`,
  `.cev-icon{display:inline-block;width:1em;height:1em;flex:none}`,
  `.cev-props{min-width:0;overflow:hidden;padding:.125rem .375rem;border:0;border-radius:calc(var(--_comark-radius)*.75);background:none;color:inherit;font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.6875rem;text-align:start;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}`,
  `.cev-props:hover,.cev-tag:hover{background:var(--_comark-accent);color:var(--_comark-foreground)}`,
  `.cev-props:focus-visible,.cev-tag:focus-visible,.cev-panel :focus-visible{outline:2px solid var(--_comark-ring);outline-offset:1px}`,
  `.cev-body{padding:.25rem .75rem}`,
  `.cev-block [data-comark-slot]{margin:.5rem -.75rem 0;padding:0 .75rem;border-top:1px dashed var(--_comark-border)}`,
  `.cev-block [data-comark-slot]::before{content:"#" attr(data-comark-slot);display:block;padding-top:.25rem;color:var(--_comark-muted);font:500 .6875rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;user-select:none}`,
  `.cev-inline{padding:0 .125rem 0 .25rem;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius)*.75);background:var(--_comark-accent)}`,
  `.cev-tag{display:inline-flex;align-items:center;gap:.25rem;margin-inline-start:.25rem;padding:0 .25rem;border:0;border-radius:calc(var(--_comark-radius)*.5);background:none;color:var(--_comark-muted);font:500 max(.75em,.6875rem)/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;vertical-align:baseline;cursor:pointer;user-select:none}`,
  `.cev-panel{position:fixed;inset:auto;margin:0;width:18rem;max-height:min(24rem,50vh - 3.5rem);overflow:auto;padding:.75rem;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius);background:var(--_comark-background);color:var(--_comark-foreground);box-shadow:var(--_comark-shadow);font:400 .8125rem/1.4 var(--_comark-font);white-space:normal}`,
  `.cev-panel:popover-open{display:grid;gap:.625rem}`,
  // Under its button and from its start, or flipped above it or to its end when that side has no room. Its height,
  // padding included, stays under half the viewport, so it always fits on one side and never covers the button. The
  // button names the anchor and the panel takes it, both inline, since each view has its own.
  `@supports (anchor-name: --a) and (position-area: top) and (position-try-fallbacks: flip-block) and (justify-self: anchor-center){.cev-panel{position-area:block-end span-inline-end;position-try-fallbacks:flip-block,flip-inline,flip-block flip-inline;margin:4px 8px 8px 0}}`,
  `.cev-panel-title{display:flex;align-items:baseline;justify-content:space-between;gap:.5rem;margin:0;font-weight:600}`,
  `.cev-panel-title .cev-code,.cev-tag-name{color:var(--_comark-muted);font-weight:500}`,
  `.cev-field{display:grid;gap:.25rem}`,
  `.cev-field>label{color:var(--_comark-muted);font-size:.75rem}`,
  `.cev-field>small{color:var(--_comark-muted);font-size:.6875rem}`,
  `.cev-check{grid-template-columns:auto minmax(0,1fr);align-items:center;column-gap:.5rem}`,
  `.cev-check>small{grid-column:1/-1}`,
  `.cev-raw{grid-template-columns:minmax(0,1fr) auto}`,
  `.cev-raw>label{grid-column:1/-1}`,
  `.cev-panel input:not([type=checkbox]),.cev-panel select,.cev-panel textarea{width:100%;min-width:0;padding:.25rem .5rem;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius)*.75);background:var(--_comark-background);color:inherit;font:inherit}`,
  `.cev-panel input[type=checkbox]{justify-self:start;accent-color:var(--_comark-foreground)}`,
  `.cev-panel textarea{resize:vertical}`,
  `.cev-panel [aria-invalid=true]{border-color:var(--_comark-danger)}`,
  `.cev-panel button{padding:.25rem .5rem;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius)*.75);background:var(--_comark-accent);color:inherit;font:inherit;cursor:pointer}`,
  `.cev-add{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:.25rem;padding-top:.625rem;border-top:1px solid var(--_comark-border)}`,
  `.cev-empty{margin:0;color:var(--_comark-muted)}`,
  `.cev-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`,
].join("")}}`;
