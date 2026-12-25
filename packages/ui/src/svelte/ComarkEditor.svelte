<!-- `createComarkEditor` as a component: `<ComarkEditor bind:value />`. -->
<script>
  import { rowsOf } from "comark-properties";
  import { Properties } from "comark-properties/svelte";
  import { createComarkEditor, editorContent } from "./editor.svelte.js";

  let {
    value = $bindable(""),
    properties = true,
    extensions,
    kit,
    plugins,
    registerDefaultPlugins,
    components,
    field,
    ...rest
  } = $props();

  // The editor is made once, from the first render's options, as Vue's and React's are.
  const binding = createComarkEditor(() => value, {
    extensions,
    kit,
    plugins,
    registerDefaultPlugins,
    components,
    field: (...args) => field?.(...args),
    onChange: (markdown) => (value = markdown),
  });
  const rows = $derived(
    properties === false ? [] : rowsOf(binding.frontmatter, properties === true ? {} : properties).rows,
  );
</script>

{#snippet draw(node)}
  {#if Array.isArray(node)}
    {#if typeof node[0] === "string"}
      <svelte:element this={node[0]} {...node[1]}>
        {#each node.slice(2) as child}{@render draw(child)}{/each}
      </svelte:element>
    {/if}
  {:else}{node}{/if}
{/snippet}

{#if binding.editor}
  {#if rows.length}
    <Properties>
      {#each rows as row}{@render draw(row)}{/each}
    </Properties>
  {/if}
  <div use:editorContent={binding.editor} {...rest}></div>
{/if}
