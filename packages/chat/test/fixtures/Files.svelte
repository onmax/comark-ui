<!-- A `file` override that draws only images, and attributes for the root. -->
<script>
  import { MessageParts } from "../../src/svelte/index.js";

  let { parts } = $props();
</script>

<MessageParts {parts} class="mine" data-slot="message-parts">
  {#snippet file(block, standard)}
    {#if block.image}<img class="mine-image" alt={block.name} src={block.image} />
    {:else}{@render standard()}{/if}
  {/snippet}
</MessageParts>
