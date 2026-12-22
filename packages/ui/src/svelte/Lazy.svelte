<!-- One block of `comark-ui/svelte/lazy`: its component once the package has loaded, and nothing before. -->
<script module>
  let next;
  // A component takes no argument but its props, so `lazy.js` names the block right before it renders this.
  export const bind = (block) => {
    next = block;
  };
</script>

<script>
  import { onMount } from "svelte";

  let props = $props();
  const block = next;
  let Block = $state.raw(block.component);

  // Not on the server, which renders once and couldn't show it: `preload()` is for that.
  onMount(async () => {
    Block ??= await block.load();
  });
</script>

{#if Block}
  <Block {...props} />
{/if}
