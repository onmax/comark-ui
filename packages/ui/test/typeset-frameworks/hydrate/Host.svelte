<script>
  import { MarkdownDocument } from "@comark/svelte";
  import Typeset from "../../../src/svelte/Typeset.svelte";
  let { values } = $props();
  const components = { "typeset-styles": Typeset };
</script>
{#each values as value, index (index)}
  <section><MarkdownDocument {value} {components} /></section>
{/each}
