import { defineComponent, h, onMounted, type PropType } from "vue";
import { issuesCss, issuesInner, issuesOf, type IssuesOptions } from "./issues.ts";
import { addStyles } from "../../../shared/styles.ts";

/**
 * The problems a parse found in a document, from `meta.issues`, as `comark-ui/html`'s `renderIssues()` draws them. It
 * renders nothing when there are none, and adds its styles when it mounts. Put it above the document.
 */
export const ComarkIssues = defineComponent({
  name: "ComarkIssues",
  props: {
    meta: { type: Object, default: undefined },
    // SAFETY: Vue checks each value is a string or a function, which IssuesOptions calls with the count.
    title: { type: [String, Function] as PropType<IssuesOptions["title"]>, default: undefined },
    // SAFETY: as `title`.
    hint: { type: [String, Function] as PropType<IssuesOptions["hint"]>, default: undefined },
  },
  setup(props) {
    onMounted(() => addStyles("issues", issuesCss));
    return () => {
      const issues = issuesOf(props.meta);
      if (!issues.length) return null;
      const inner = issuesInner(issues, { title: props.title, hint: props.hint });
      return h("details", { class: "cis", "data-comark-frame": "", open: true, innerHTML: inner });
    };
  },
});
