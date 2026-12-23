<!--
  An AI SDK message's parts: text as Markdown, files, and the turn's reasoning, tool calls, and sources as one trace.
  Each snippet gets what `read()` made of its part, with `index` and `part`, and then a snippet that draws the default,
  which it renders for a part it leaves alone. `part` replaces any part, and the others replace their kind.
-->
<script>
  import { onMount } from "svelte";
  import { read } from "comark-chat";
  import { addStyles } from "comark-chat/client";
  import Line from "./Line.svelte";
  import MessageMarkdown from "./MessageMarkdown.svelte";

  let {
    parts,
    streaming = false,
    plugins,
    components,
    options,
    markdown,
    part,
    text,
    reasoning,
    tool,
    source,
    file,
    step,
    fallback,
    class: className,
    ...attrs
  } = $props();
  onMount(addStyles);
  const blocks = $derived(read(parts, streaming));
</script>

{#snippet over(custom, props, standard)}
  {#if custom}{@render custom(props, standard)}{:else}{@render standard()}{/if}
{/snippet}

{#snippet prose(value, live)}
  {#snippet standard()}
    <MessageMarkdown {value} streaming={live} {plugins} {components} {options} />
  {/snippet}
  {@render over(markdown, { value, streaming: live }, standard)}
{/snippet}

{#snippet stepBody(item)}
  {#snippet standard()}
    {#if item.kind === "source" && item.href}
      <Line step={item} tag="a" href={item.href} rel="noreferrer" target="_blank" />
    {:else if item.kind === "reasoning" && item.text}
      <details>
        <Line step={item} tag="summary" />
        <div class="cht-detail">{@render prose(item.text, item.status === "running")}</div>
      </details>
    {:else if item.kind === "tool" && item.values.length}
      <details>
        <Line step={item} tag="summary" />
        <div class="cht-detail">
          {#each item.values as value (value.label)}
            <div class="cht-value" data-label={value.label}>
              <div class="cht-value-label">{value.label}</div>
              <pre><code>{value.text}</code></pre>
            </div>
          {/each}
        </div>
      </details>
    {:else}<Line step={item} />{/if}
  {/snippet}
  {@render over(
    item.kind === "source" ? source : item.kind === "reasoning" ? reasoning : tool,
    item,
    standard,
  )}
{/snippet}

{#snippet blockBody(block)}
  {#snippet standard()}
    {#if block.kind === "text"}
      {@render prose(block.text, block.streaming)}
    {:else if block.image}
      <img class="cht-image" alt={block.name} src={block.image} loading="lazy" />
    {:else if block.href}
      <a
        class="cht-file"
        href={block.href}
        download={block.download}
        rel={block.href.startsWith("data:") ? undefined : "noreferrer"}
        target={block.href.startsWith("data:") ? undefined : "_blank"}
      >
        <span class="cht-file-name">{block.name}</span>
        {#if block.mediaType && block.mediaType !== block.name}<span class="cht-file-type">{block.mediaType}</span>{/if}
      </a>
    {:else}
      <span class="cht-file">
        <span class="cht-file-name">{block.name}</span>
        {#if block.mediaType && block.mediaType !== block.name}<span class="cht-file-type">{block.mediaType}</span>{/if}
      </span>
    {/if}
  {/snippet}
  {#if block.kind === "text"}{@render over(text, block, standard)}
  {:else if block.kind === "file"}{@render over(file, block, standard)}
  {:else if block.kind === "step-start"}{@render step?.(block)}
  {:else}{@render fallback?.(block)}{/if}
{/snippet}

<div {...attrs} class={className ? `cht ${className}` : "cht"} data-streaming={streaming ? "" : undefined}>
  {#each blocks as block (block.kind === "trace" ? `trace-${block.index}` : `part-${block.index}`)}
    {#if block.kind === "trace"}
      <ul class="cht-trace">
        {#each block.steps as item (item.kind === "tool" ? item.id : item.index)}
          {#snippet standard()}{@render stepBody(item)}{/snippet}
          <li class="cht-step" data-kind={item.kind} data-status={item.kind === "source" ? undefined : item.status}>
            {@render over(part, { index: item.index, part: item.part }, standard)}
          </li>
        {/each}
      </ul>
    {:else}
      {#snippet standard()}{@render blockBody(block)}{/snippet}
      {@render over(part, { index: block.index, part: block.part }, standard)}
    {/if}
  {/each}
</div>
