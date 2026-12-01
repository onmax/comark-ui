<!-- Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()`
     zooms the diagram in place, so it doesn't zoom with comark-zoom. The diagram is comark-pele's PeleView (MIT,
     Farnabaz) reaching Pele through `comark-ui/pele`, since this file ships as source and comark-pele isn't installed. -->
<script>
  import { onMount, untrack } from "svelte";
  import { addMermaidStyles, mermaidBar, startMermaid } from "comark-ui/client";
  import {
    diagramInnerHtml,
    mergeOptions,
    mountDiagram,
    renderDiagram,
    toErrorInfo,
  } from "comark-ui/pele";

  let { content = "", language: _language, class: className = "", options, ...rest } = $props();
  const uid = $props.id();
  const defaults = { onRender: addMermaidStyles, onError: addMermaidStyles };

  // Rendered once. The `{@html}` below never changes, so after `mount()` Pele owns the element's children.
  const initial = untrack(() =>
    renderDiagram(content, { idPrefix: `pele-${uid}`, ...mergeOptions(defaults, options) }),
  );
  const html = untrack(() => diagramInnerHtml(initial, content));
  let type = $state(initial.result?.type);
  let error = $state(initial.error?.message);
  let el;
  let mounted;

  const mountOptions = () =>
    mergeOptions(defaults, options, {
      onRender(result) {
        type = result.type;
        error = undefined;
      },
      onError(err) {
        error = toErrorInfo(err).message;
      },
    });

  onMount(() => {
    mounted = mountDiagram(el, content, mountOptions());
    const stop = startMermaid();
    return () => {
      stop();
      mounted?.destroy();
      mounted = undefined;
    };
  });

  // The first run comes right after `mount()`, which drew this content already.
  let firstRun = true;
  $effect(() => {
    const next = content;
    void options;
    if (firstRun) {
      firstRun = false;
      return;
    }
    untrack(() => mounted?.update(next, mountOptions()));
  });
</script>

<div class="cmm" data-comark-frame="" data-source={content}>
  <div
    {...rest}
    bind:this={el}
    class={["pele-diagram", className].filter(Boolean).join(" ")}
    data-diagram={type}
    data-error={error}
  >
    {@html html}
  </div>
  <div class="cmm-bar">{@html mermaidBar()}</div>
</div>
