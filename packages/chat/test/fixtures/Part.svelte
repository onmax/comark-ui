<!-- A `part` override that draws text and tool calls itself and leaves the other parts alone. -->
<script>
  import { MessageParts } from "../../src/svelte/index.js";

  let { parts } = $props();
</script>

<MessageParts {parts}>
  {#snippet part({ index, part }, standard)}
    {#if part.type === "text"}<i data-index={index}>{part.type}</i>
    {:else if part.type.startsWith("tool-")}<b data-index={index}>{part.type}</b>
    {:else}{@render standard()}{/if}
  {/snippet}
</MessageParts>
