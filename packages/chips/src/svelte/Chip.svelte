<!-- A chip for `@comark/svelte`. -->
<script>
  import { onMount } from "svelte";
  import { addStyles } from "comark-chips/client";

  let { href = undefined, kind = undefined, image = undefined, title = undefined, children } = $props();
  onMount(addStyles);
</script>

<a class="cp" {href} data-kind={kind} {title}
  >{#if image}<img class="cp-img" src={image} alt="" />{/if}{@render children?.()}</a
>
