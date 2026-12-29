<script>
  // What `comark-ui/editor/vue` and `/react` draw for a component, from the same `PropsPanel`.
  import { onMount } from "svelte";
  import { CHROME, PropsPanel } from "comark-ui/editor";

  let { node, editor, options, live, update } = $props();
  let drawn = $state(0);
  const panel = new PropsPanel({ editor, options, live, update, redraw: () => drawn++ });
  const view = $derived.by(() => {
    void drawn;
    return panel.model(node);
  });
  const chrome = { [CHROME]: "" };
  const { id } = panel;

  onMount(() => panel.mount());
  const element = (target, key) => {
    panel[key] = target;
    return { destroy: () => (panel[key] = undefined) };
  };
  const button = (target) => element(target, "button");
  const popover = (target) => element(target, "panel");
</script>

{#snippet icon(info)}
  {#if info?.icon}
    {#if typeof info.icon === "string"}
      <span class="cev-icon {info.icon}" aria-hidden="true"></span>
    {:else}
      {@const Icon = info.icon}
      <Icon class="cev-icon" aria-hidden="true" />
    {/if}
  {/if}
{/snippet}

{#snippet panelBody()}
  <div
    {id}
    class="cev-panel"
    style:position-anchor="--{id}"
    popover="auto"
    contenteditable="false"
    use:popover
    {...chrome}
  >
    {#if view.opened}
      <p class="cev-panel-title">
        {view.title}
        {#if view.info?.label}<span class="cev-code">{view.tag}</span>{/if}
      </p>
      {#each view.fields as field (field.prop)}
        {@const check = field.control === "checkbox"}
        <div class={check ? "cev-field cev-check" : "cev-field"}>
          {#if !check}<label for={field.id}>{field.label}</label>{/if}
          {#if field.control === "custom"}
            {@const Custom = field.custom}
            <Custom field={field.field} />
          {:else if field.control === "checkbox"}
            <input
              id={field.id}
              type="checkbox"
              checked={field.checked}
              disabled={field.disabled}
              onchange={field.change}
            />
          {:else if field.control === "select"}
            <select id={field.id} value={field.text} disabled={field.disabled} onchange={field.change}>
              <option value="">{field.emptyLabel}</option>
              {#each field.options ?? [] as option (option)}
                <option value={option}>{option}</option>
              {/each}
            </select>
          {:else if field.control === "json"}
            <textarea
              id={field.id}
              class="cev-code"
              rows="3"
              value={field.text}
              placeholder={field.placeholder}
              disabled={field.disabled}
              spellcheck="false"
              oninput={field.input}
              onchange={field.change}
            ></textarea>
          {:else}
            <input
              id={field.id}
              type={field.control === "number" ? "number" : "text"}
              value={field.text}
              placeholder={field.placeholder}
              disabled={field.disabled}
              oninput={field.input}
              onblur={field.blur}
            />
          {/if}
          {#if check}<label for={field.id}>{field.label}</label>{/if}
          {#if field.description}<small>{field.description}</small>{/if}
        </div>
      {/each}
      {#each view.raw as raw (raw.key)}
        <div class="cev-field cev-raw">
          <label for={raw.id} class="cev-code">{raw.key}</label>
          <input id={raw.id} value={raw.text} disabled={raw.disabled} oninput={raw.input} />
          {#if raw.remove}
            <button type="button" class="cev-remove" aria-label="Remove {raw.key}" onclick={raw.remove}>×</button>
          {/if}
        </div>
      {/each}
      {#if view.empty}<p class="cev-empty">No props.</p>{/if}
      {#if view.add}
        <form class="cev-add" onsubmit={view.add.submit}>
          <input
            class="cev-code"
            placeholder="prop"
            aria-label="New prop's name"
            value={view.add.key}
            oninput={view.add.setKey}
          />
          <input
            placeholder="value"
            aria-label="New prop's value"
            value={view.add.value}
            oninput={view.add.setValue}
          />
          <button type="submit">Add</button>
        </form>
      {/if}
    {/if}
  </div>
{/snippet}

{#if view.inline}
  <button
    type="button"
    class="cev-tag"
    style:anchor-name="--{id}"
    popovertarget={id}
    title={view.summary || undefined}
    contenteditable="false"
    use:button
    {...chrome}
  >
    {@render icon(view.info)}<span class="cev-visually-hidden">Props of </span>{view.tag}
  </button>
  {@render panelBody()}
{:else}
  <div class="cev-bar" contenteditable="false" {...chrome}>
    {@render icon(view.info)}
    <span class="cev-name">{view.title}</span>
    {#if view.info?.label}<span class="cev-code cev-tag-name">{view.tag}</span>{/if}
    {#if !view.html}
      <button
        type="button"
        class="cev-props"
        style:anchor-name="--{id}"
        popovertarget={id}
        use:button
      >
        <span class="cev-visually-hidden">Props of {view.title}: </span>
        {view.summary || (view.can ? "Add props" : "No props")}
      </button>
      {@render panelBody()}
    {/if}
  </div>
{/if}
