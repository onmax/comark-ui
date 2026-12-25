<script>
  import { MarkdownDocument } from "@comark/svelte";
  import Typeset from "../../src/svelte/Typeset.svelte";

  let { values } = $props();
  let list = $state.raw(values);
  export const replace = (index, value) => (list = list.map((old, at) => (at === index ? value : old)));
  let dropped = $state([]);
  export const drop = (index) => (dropped = [...dropped, index]);
  const components = { "typeset-styles": Typeset };
</script>

{#each list as value, index (index)}
  {#if !dropped.includes(index)}
    <section><MarkdownDocument {value} {components} /></section>
  {/if}
{/each}
