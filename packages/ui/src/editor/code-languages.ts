import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/vue-3";
import { theme } from "comark-zoom/theme";
import {
  computed,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  type PropType,
  shallowRef,
  type SlotsType,
} from "vue";
import { addStyles } from "../../../../shared/styles.ts";

/** What the `#select` slot gets for each code block. */
export interface CodeLanguageSlot {
  /** The name in `languages` the block's language stands for. */
  language: string | undefined;
  /** The block's language as written, which shows when it isn't in `languages`. */
  written: string | undefined;
  /** Whether the editor takes edits. */
  editable: boolean;
  /** Sets the block's language. `null` makes it plain text. */
  choose: (language: string | null) => void;
}

interface Block {
  /** Stays with its code block while blocks are added or removed above it, so an open select stays on its block. */
  id: number;
  target: { pos: number; valid: boolean };
  top: number;
  right: number;
  /** The block's `language` attribute. */
  info: string;
}

export const codeLanguagesCss = `@layer comark{${[
  theme(".cel-layer", "primary"),
  `.cel-layer{position:absolute;inset:0;z-index:1;pointer-events:none}`,
  `.cel-block{position:absolute;pointer-events:auto}`,
  `.cel-select{max-width:12rem;padding:.125rem .375rem;border:0;border-radius:calc(var(--_comark-radius)*.6);background:transparent;color:var(--_comark-muted);font:500 .75rem/1.4 var(--_comark-font);cursor:pointer}`,
  `.cel-select:hover{color:var(--_comark-foreground)}`,
  `.cel-select:focus-visible{outline:2px solid var(--_comark-ring);outline-offset:1px}`,
  `.cel-select:disabled{cursor:default}`,
].join("")}}`;

const firstWord = (info: string) => info.trim().split(/\s/, 1)[0] || undefined;

const sameBlock = (a: Block, b: Block | undefined) =>
  a.id === b?.id && a.top === b.top && a.right === b.right && a.info === b.info;

/**
 * A language select in the top right corner of each code block. It sits over the editor rather than inside it, so
 * ProseMirror's DOM stays as the schema draws it, and a choice is an edit to the block's `language` attribute, which a
 * collaborative room syncs like any other. Place it beside `EditorContent` in a positioned element.
 */
export const CodeLanguageSelect = defineComponent({
  name: "CodeLanguageSelect",
  props: {
    // SAFETY: Vue's runtime constructor cannot express the editor's type.
    editor: { type: Object as PropType<Editor>, required: true },
    /** The languages it offers, by name, with the label each shows. */
    // SAFETY: Vue's runtime constructor cannot express the record's value type.
    languages: { type: Object as PropType<Record<string, string>>, required: true },
    /** The name in `languages` a block's language stands for, such as an alias's. Its first word by default. */
    // SAFETY: Vue's runtime constructor cannot express the function's type.
    language: {
      type: Function as PropType<(info: string) => string | undefined>,
      default: undefined,
    },
  },
  // SAFETY: Vue's runtime constructor cannot express the slots' types.
  slots: Object as SlotsType<{ select: CodeLanguageSlot }>,
  setup(props, { slots }) {
    const blocks = shallowRef<Block[]>([]);
    const editable = shallowRef(props.editor.isEditable);
    const layer = shallowRef<HTMLElement>();
    const targets = new Map<number, { pos: number; valid: boolean }>();
    const pluginKey = new PluginKey("codeLanguageTargets");
    let lastId = 0;
    const nameOf = (info: string) => {
      if (props.language) return props.language(info);
      const word = firstWord(info)?.toLowerCase();
      return word && Object.hasOwn(props.languages, word) ? word : undefined;
    };

    function measure() {
      const box = layer.value?.getBoundingClientRect();
      if (!box) return;
      const { view } = props.editor;
      const next: Block[] = [];
      const ids = new Map([...targets].map(([id, { pos }]) => [pos, id]));
      props.editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== "codeBlock") return !node.isTextblock;
        const element = view.nodeDOM(pos);
        if (element instanceof HTMLElement) {
          const rect = element.getBoundingClientRect();
          next.push({
            id: ids.get(pos) ?? ++lastId,
            target: { pos, valid: true },
            top: rect.top - box.top,
            right: box.right - rect.right,
            info: String(node.attrs.language ?? ""),
          });
        }
        return false;
      });
      for (const block of next) {
        const existing = targets.get(block.id);
        if (existing) block.target = existing;
        else targets.set(block.id, block.target);
      }
      const same =
        next.length === blocks.value.length &&
        next.every((block, index) => sameBlock(block, blocks.value[index]));
      if (!same) blocks.value = next;
    }

    // Retained slot callbacks share a mapped target, never a reusable rendering element.
    function choose(block: Block, language: string | null) {
      if (!props.editor.isEditable || !block.target.valid) return;
      const { view } = props.editor;
      const { pos } = block.target;
      if (view.state.doc.nodeAt(pos)?.type.name !== "codeBlock") return;
      props.editor
        .chain()
        .command(({ tr }) => {
          tr.setNodeAttribute(pos, "language", language);
          return true;
        })
        .run();
    }

    // Wrapping, images loading, and the window resizing move blocks without an edit.
    let resize: ResizeObserver | undefined;
    onMounted(() => {
      addStyles("editor-languages", codeLanguagesCss);
      measure();
      props.editor.registerPlugin(
        new Plugin({
          key: pluginKey,
          state: {
            init: () => null,
            apply(tr) {
              if (!tr.docChanged) return null;
              for (const [id, target] of targets) {
                const mapped = tr.mapping.mapResult(target.pos, 1);
                target.pos = mapped.pos;
                if (mapped.deleted || tr.doc.nodeAt(target.pos)?.type.name !== "codeBlock") {
                  target.valid = false;
                  targets.delete(id);
                }
              }
              return null;
            },
          },
          view: () => ({
            update(view, { doc, selection }) {
              editable.value = props.editor.isEditable;
              // Moving the cursor moves no block. Another update can, such as an upload's placeholder.
              if (doc !== view.state.doc || selection.eq(view.state.selection)) measure();
            },
          }),
        }),
      );
      if ("ResizeObserver" in globalThis) {
        resize = new ResizeObserver(() => measure());
        resize.observe(props.editor.view.dom);
      }
    });
    onBeforeUnmount(() => {
      props.editor.unregisterPlugin(pluginKey);
      resize?.disconnect();
    });

    const options = computed(() =>
      Object.entries(props.languages).toSorted(([, a], [, b]) => a.localeCompare(b)),
    );

    const select = ({ language, written, editable, choose }: CodeLanguageSlot) =>
      h(
        "select",
        {
          class: "cel-select",
          "aria-label": "Code language",
          disabled: !editable,
          value: language ?? written ?? "",
          onChange: (event: Event) => {
            // SAFETY: the listener is on this select.
            const { value } = event.target as HTMLSelectElement;
            choose(value || null);
          },
        },
        [
          h("option", { value: "" }, "Plain text"),
          // A language it doesn't offer still shows, as written.
          written && !language ? h("option", { value: written, disabled: true }, written) : null,
          ...options.value.map(([value, label]) => h("option", { value }, label)),
        ],
      );

    return () =>
      h(
        "div",
        { ref: layer, class: "cel-layer" },
        blocks.value.map((block) => {
          const slot: CodeLanguageSlot = {
            language: nameOf(block.info),
            written: firstWord(block.info),
            editable: editable.value,
            choose: (language) => choose(block, language),
          };
          return h(
            "div",
            {
              key: block.id,
              class: "cel-block",
              style: { top: `${block.top + 4}px`, right: `${block.right + 4}px` },
            },
            slots.select ? slots.select(slot) : select(slot),
          );
        }),
      );
  },
});
