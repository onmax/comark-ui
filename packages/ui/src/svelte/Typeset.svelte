<!-- Writes the typeset styles with the document rather than on mount, so `@scope` styles its root and server renders
     arrive styled. Once mounted, they move to the one sheet the page shares, and later documents render without them.
     `{@html}` hides its element and a `<style>` holds no markup for Svelte to hydrate, so an empty `<style>` beside it
     is the handle to it. -->
<script>
  import { onMount } from "svelte";
  import { typesetCss } from "comark-ui/client";
  import { hasSharedTypeset, shareTypeset } from "comark-ui/framework";

  // Svelte gives a component the browser creates an id of `c` and a number, and one that hydrates the server's.
  const uid = $props.id();
  const css = /^c\d+$/.test(uid) && hasSharedTypeset() ? "" : typesetCss;

  let handle;
  onMount(() => shareTypeset(handle.previousElementSibling));
</script>

{@html `<style data-comark-typeset>${css}</style>`}
<svelte:element this={"style"} bind:this={handle} />
