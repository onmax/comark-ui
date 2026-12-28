<!-- A text or reasoning part's Markdown, rendered by `@comark/svelte`. -->
<script module>
  import { caret } from "comark/effects";

  const effects = [caret()];
</script>

<script>
  import { Markdown } from "@comark/svelte";

  let { value = "", streaming = false, plugins, components, options } = $props();
</script>

<div class="cht-text">
  <Markdown {value} {streaming} {effects} {plugins} {components} {options} />
</div>
