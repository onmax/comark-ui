<script>
  let { field } = $props();
</script>

<button class="pick" type="button" onclick={() => field.update("picked.png")}>Pick</button>
