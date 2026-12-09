<!-- A file or folder's icon in the tree, for `@comark/svelte`. -->
<script>
  import { Icon } from "comark-icon/svelte";

  let { src = undefined, ratio = undefined, mask = undefined } = $props();
</script>

<Icon {src} {ratio} {mask} />
