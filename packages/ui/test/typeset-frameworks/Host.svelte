<script>
  import { MarkdownDocument } from "@comark/svelte";
  import Typeset from "../../src/svelte/Typeset.svelte";

  let { values } = $props();
  let dropped = $state([]);
  export const drop = (index) => (dropped = [...dropped, index]);
  const components = { "typeset-styles": Typeset };
</script>

{#each values as value, index (index)}
  {#if !dropped.includes(index)}
    <section><MarkdownDocument {value} {components} /></section>
  {/if}
{/each}
