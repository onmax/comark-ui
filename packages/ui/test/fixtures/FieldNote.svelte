<script lang="ts">
  import type { Snippet } from "svelte";
  let { headline, children, speaker }: { headline?: Snippet; children?: Snippet; speaker?: string } = $props();
</script>

<section>
  <h2>{@render headline?.()}</h2>
  {@render children?.()}
  <footer>{speaker}</footer>
</section>
