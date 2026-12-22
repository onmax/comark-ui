<!-- HTML that `comark-ui/html` rendered, with its inline scripts running: `html.d.ts` has the details. -->
<script>
  import { untrack } from "svelte";
  import { runScripts } from "comark-ui/framework";

  let { html, tag = "div", ...rest } = $props();
  let root;
  // Drawn once. Svelte tracks the nodes of an `{@html}` to replace them, and a script that ran is a new node it
  // doesn't know, so later HTML goes in below.
  const first = untrack(() => html);
  let drawn = false;

  $effect(() => {
    // A new `tag` is a new element, which Svelte fills with the first HTML again.
    void tag;
    if (drawn) root.innerHTML = html;
    else void html;
    drawn = true;
    runScripts(root);
  });
</script>

<svelte:element this={tag} bind:this={root} {...rest}>{@html first}</svelte:element>
