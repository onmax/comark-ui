// Every plugin with components for `@comark/svelte`, which leaves out annotate, comments, diff, and quiz.
import { preset } from "comark-ui";
import * as badge from "comark-badge/svelte";
import * as cards from "comark-cards/svelte";
import * as carousel from "comark-carousel/svelte";
import * as cast from "comark-cast/svelte";
import * as charts from "comark-charts/svelte";
import * as chips from "comark-chips/svelte";
import * as code from "comark-code/svelte";
import * as codeNotes from "comark-code-notes/svelte";
import * as colors from "comark-colors/svelte";
import * as details from "comark-details/svelte";
import * as diagrams from "comark-diagrams/svelte";
import * as embed from "comark-embed/svelte";
import * as fields from "comark-fields/svelte";
import * as fileTree from "comark-file-tree/svelte";
import * as github from "comark-github/svelte";
import * as icon from "comark-icon/svelte";
import * as links from "comark-links/svelte";
import * as magicMove from "comark-magic-move/svelte";
import * as mark from "comark-mark/svelte";
import * as math from "comark-mathml/svelte";
import * as media from "comark-media/svelte";
import pele from "comark-ui/pele";
import * as metrics from "comark-metrics/svelte";
import * as outline from "comark-outline/svelte";
import * as properties from "comark-properties/svelte";
import * as social from "comark-social/svelte";
import * as qr from "comark-qr/svelte";
import * as sources from "comark-sources/svelte";
import * as steps from "comark-steps/svelte";
import * as table from "comark-table/svelte";
import * as files from "comark-files/svelte";
import * as tabs from "comark-tabs/svelte";
import * as tests from "comark-tests/svelte";
import * as gitGraph from "comark-git-graph/svelte";
import * as bundle from "comark-bundle/svelte";
import * as time from "comark-time/svelte";
import * as zoom from "comark-zoom/svelte";
import * as motion from "comark-motion/svelte";
import Mermaid from "./Mermaid.svelte";
import typeset from "./Typeset.svelte";

export { commentsCss, criticCss } from "comark-ui";

const mermaid = { default: pele, components: { pele: Mermaid } };

export default (options) =>
  preset(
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
