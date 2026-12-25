<!-- Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()`
     zooms the diagram in place, so it doesn't zoom with comark-zoom. The diagram is comark-pele's PeleView (MIT,
     Farnabaz) reaching Pele through `comark-ui/pele`, since this file ships as source and comark-pele isn't installed.
     A server draws it as it renders. In the browser Pele loads once a document has a diagram, so until then the card
     holds the source, or the server's drawing when it hydrates. -->
<script>
  import { onMount, untrack } from "svelte";
  import { escapeHtml } from "comark/utils";
  import { addMermaidStyles, mermaidBar, startMermaid } from "comark-ui/client";
  import { helpers, load } from "comark-ui/pele";

  let { content = "", language: _language, class: className = "", options, ...rest } = $props();
  const uid = $props.id();
  const defaults = { onRender: addMermaidStyles, onError: addMermaidStyles };

  // Rendered once. After `mount()` Pele owns the element's children, and `html` stops changing.
  const initial = untrack(() =>
    helpers?.renderDiagram(content, {
      idPrefix: `pele-${uid}`,
      ...helpers.mergeOptions(defaults, options),
    }),
  );
  const sourceHtml = (text) => `<pre class="pele-source"><code>${escapeHtml(text)}</code></pre>`;
  // The server's drawing stays until Pele mounts. Without one, the source follows the content until then.
  let html = $state(
    untrack(() => (initial ? helpers.diagramInnerHtml(initial, content) : sourceHtml(content))),
  );
  let type = $state(initial?.result?.type);
  let error = $state(initial?.error?.message);
  let el;
  let mounted;

  const mountOptions = ({ mergeOptions, toErrorInfo }) =>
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
    const stop = startMermaid();
    let gone = false;
    load().then(
      (pele) => {
        if (gone) return;
        mounted = pele.mountDiagram(el, content, mountOptions(pele));
      },
      () => {},
    );
    return () => {
      gone = true;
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
    untrack(() => {
      if (mounted) mounted.update(next, mountOptions(helpers));
      else if (!initial) html = sourceHtml(next);
    });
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
    <!-- svelte-ignore hydration_html_changed -->
    {@html html}
  </div>
  <div class="cmm-bar">{@html mermaidBar()}</div>
</div>
