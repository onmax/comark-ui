<script>
  import { ComarkEditor } from "../../src/svelte/editor.js";
  import Pick from "./Pick.svelte";

  let { value = $bindable(), components } = $props();
</script>

<ComarkEditor
  bind:value
  {components}
  field={(field) => (field.prop.type === "image" ? Pick : undefined)}
/>
