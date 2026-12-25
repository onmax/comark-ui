<!-- A file or folder's icon in the tree, for `@comark/svelte`. -->
<script>
  import { Icon } from "comark-icon/svelte/renderers";

  let { image = undefined, ratio = undefined, mask = undefined } = $props();
</script>

<Icon {image} {ratio} {mask} />
