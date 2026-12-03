<!-- `::gallery` for `@comark/svelte`. -->
<script>
  import { onMount } from "svelte";
  import { css, start } from "comark-carousel/client";
  import { css as zoomCss, start as startZoom } from "comark-zoom/client";

  let { columns = 3, children } = $props();
  // 2 to 6 columns, and 3 for anything else.
  const perRow = $derived(Number.isInteger(Number(columns)) && columns !== "" && Number(columns) >= 2 && Number(columns) <= 6 ? Number(columns) : 3);

  onMount(() => {
    const stops = [start(css), startZoom(zoomCss)];
    return () => stops.forEach((stop) => stop());
  });
</script>

<div
  class="cc-gallery"
  data-comark-mounts=""
  data-gallery-columns={String(perRow)}
  data-zoom-gallery=""
  role="group"
  aria-label="Gallery"
>
  {@render children?.()}
</div>
