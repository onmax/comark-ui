<script lang="ts">
  import { ComarkHtml } from "../../src/svelte/html.js";

  let { initial, initialTag }: { initial: string; initialTag?: string } = $props();
  let html = $state(initial);
  let tag = $state(initialTag);
  export function update(next: string, nextTag?: string) {
    html = next;
    tag = nextTag;
  }
</script>

<ComarkHtml {html} {tag} />
