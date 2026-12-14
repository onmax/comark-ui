<!-- `:icon` for `@comark/svelte`, and an icon for other plugins' components to draw. -->
<script>
  import { onMount } from "svelte";
  import { addStyles, iconStyle } from "comark-icon/client";

  let { image = undefined, ratio = undefined, mask = undefined, label = undefined } = $props();
  const style = $derived(
    image
      ? Object.entries(iconStyle(image, ratio))
          .map(([property, value]) => `${property}:${value}`)
          .join(";")
      : "",
  );
  onMount(addStyles);
</script>

{#if image}
  {#if label}
    <span class="ci" data-mask={mask ? "" : undefined} role="img" aria-label={label} {style}></span>
  {:else}
    <span class="ci" data-mask={mask ? "" : undefined} aria-hidden="true" {style}></span>
  {/if}
{/if}
