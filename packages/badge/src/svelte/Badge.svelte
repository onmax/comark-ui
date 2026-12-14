<!-- `:badge` for `@comark/svelte`. -->
<script>
  import { onMount } from "svelte";
  import { addStyles } from "comark-badge/client";

  let { color = "primary", image, label, children } = $props();
  onMount(addStyles);
</script>

{#if image}
  <img class="cb-image" src={image} alt={label ?? "Badge"} height="26" />
{:else}
  <span class="cb" data-color={color}>{@render children?.()}</span>
{/if}
