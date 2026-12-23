<!-- Every form of `class` that Svelte takes on an element. -->
<script>
  import { MessageParts } from "../../src/svelte/index.js";

  let { parts } = $props();
</script>

<MessageParts {parts} class="text" />
<MessageParts {parts} class={["list", parts.length > 0 && "on", false && "off"]} />
<MessageParts {parts} class={{ map: true, off: false }} />
