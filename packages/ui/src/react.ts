import { type ComponentType, createElement, useEffect } from "react";
import * as badge from "comark-badge/react";
import * as cards from "comark-cards/react";
import * as carousel from "comark-carousel/react";
import * as cast from "comark-cast/react";
import * as charts from "comark-charts/react";
import * as chips from "comark-chips/react";
import * as code from "comark-code/react";
import * as codeNotes from "comark-code-notes/react";
import * as colors from "comark-colors/react";
import * as details from "comark-details/react";
import * as diagrams from "comark-diagrams/react";
import * as embed from "comark-embed/react";
import * as fields from "comark-fields/react";
import * as fileTree from "comark-file-tree/react";
import * as github from "comark-github/react";
import * as icon from "comark-icon/react";
import * as links from "comark-links/react";
import * as magicMove from "comark-magic-move/react";
import * as mark from "comark-mark/react";
import * as math from "comark-mathml/react";
import * as media from "comark-media/react";
import pele, { createPeleComponent } from "comark-pele/react";
import * as metrics from "comark-metrics/react";
import * as outline from "comark-outline/react";
import * as properties from "comark-properties/react";
import * as social from "comark-social/react";
import * as qr from "comark-qr/react";
import * as sources from "comark-sources/react";
import * as steps from "comark-steps/react";
import * as table from "comark-table/react";
import * as files from "comark-files/react";
import * as tabs from "comark-tabs/react";
import * as tests from "comark-tests/react";
import * as gitGraph from "comark-git-graph/react";
import * as bundle from "comark-bundle/react";
import * as time from "comark-time/react";
import * as zoom from "comark-zoom/react";
import * as motion from "comark-motion/react";
import { addMermaidStyles, mermaidBar, startMermaid } from "./client.ts";
import { type Preset, type PresetOptions, preset } from "./index.ts";
import { typesetCss } from "./typeset-css.ts";

export { commentsCss, criticCss } from "./index.ts";
export type { PresetOptions } from "./index.ts";

const Pele = createPeleComponent({ onRender: addMermaidStyles, onError: addMermaidStyles });

// Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()` zooms
// the diagram in place, so it doesn't zoom with comark-zoom.
function Mermaid(props: Parameters<typeof Pele>[0]) {
  useEffect(() => startMermaid(), []);
  return createElement(
    "div",
    { className: "cmm", "data-comark-frame": "", "data-source": props.content },
    createElement(Pele, props),
    createElement("div", {
      className: "cmm-bar",
      dangerouslySetInnerHTML: { __html: mermaidBar() },
    }),
  );
}
const mermaid = { default: pele, components: { pele: Mermaid } };

// oxlint-disable-next-line no-explicit-any -- the type `@comark/react` takes for its components.
type AnyComponent = ComponentType<any>;

// Rendered with the document rather than added on mount, so `@scope` styles its root and server renders arrive styled.
const typeset = () =>
  createElement("style", {
    "data-comark-typeset": "",
    dangerouslySetInnerHTML: { __html: typesetCss },
  });

/** Every plugin with components for `@comark/react`, which leaves out annotate, comments, diff, and quiz. */
export default (options?: PresetOptions): Preset<AnyComponent> =>
  preset<AnyComponent>(
    {
      badge,
      cards,
      carousel,
      cast,
      charts,
      chips,
      code,
      codeNotes,
      colors,
      details,
      diagrams,
      embed,
      fields,
      fileTree,
      github,
      icon,
      links,
      magicMove,
      mark,
      math,
      media,
      mermaid,
      metrics,
      outline,
      properties,
      social,
      qr,
      sources,
      steps,
      table,
      files,
      tabs,
      tests,
      gitGraph,
      bundle,
      time,
      typeset,
      zoom,
      motion,
    },
    options,
  );
