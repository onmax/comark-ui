<!--
  A step that folds open. Its body, which can be a large tool output, mounts when it first opens. The server draws every
  body, so a page without scripts can still open it. Hydration then drops the closed ones, which Svelte does without a
  warning for an `{#if}` that differs in the browser.
-->
<script>
  import { onMount } from "svelte";
  import Line from "./Line.svelte";

  let { step, children } = $props();
  let details;
  let opened = $state(typeof document === "undefined");
  const open = () => {
    opened = true;
  };
  // A reader can open the server's fold before the page hydrates.
  onMount(() => {
    if (details.open) open();
  });
</script>

<!-- The click comes before the fold opens, so the body is there on the first frame. `toggle` covers opening by script. -->
<details bind:this={details} ontoggle={open}>
  <Line {step} tag="summary" onclick={open} />
  {#if opened}<div class="cht-detail">{@render children()}</div>{/if}
</details>
