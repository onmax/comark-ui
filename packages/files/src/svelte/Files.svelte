<!-- `::files` for `@comark/svelte`. -->
<script>
  import { onMount } from "svelte";
  import { css, start } from "comark-files/client";

  let { uid = undefined, children } = $props();

  onMount(() => start(css));
</script>

<div class="cfs" id={uid} data-comark-frame="" data-comark-mounts="" data-wide="">
  {@render children?.()}
</div>
