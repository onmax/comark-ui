<!-- A text or reasoning part's Markdown, rendered by `@comark/svelte`. -->
<script>
  import { Markdown } from "@comark/svelte";
  import { caret } from "comark/effects";

  let { value = "", streaming = false, plugins, components, options } = $props();
</script>

<div class="cht-text">
  <Markdown {value} {streaming} effects={[caret()]} {plugins} {components} {options} />
</div>
