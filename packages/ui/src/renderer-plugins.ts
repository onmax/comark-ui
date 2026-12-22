import badge from "comark-badge";
import bundle from "comark-bundle";
import cards from "comark-cards";
import carousel from "comark-carousel";
import cast from "comark-cast";
import charts from "comark-charts";
import chips from "comark-chips";
import code from "comark-code";
import codeNotes from "comark-code-notes";
import colors from "comark-colors";
import details from "comark-details";
import diagrams from "comark-diagrams";
import embed from "comark-embed";
import fields from "comark-fields";
import fileTree from "comark-file-tree";
import files from "comark-files";
import gitGraph from "comark-git-graph";
import { callouts, html, references } from "comark-github";
import icon from "comark-icon";
import { anchors, external } from "comark-links";
import magicMove from "comark-magic-move";
import mark from "comark-mark";
import math from "comark-mathml";
import media from "comark-media";
import metrics from "comark-metrics";
import motion from "comark-motion";
import outline from "comark-outline";
import mermaid from "comark-pele";
import properties from "comark-properties";
import qr from "comark-qr";
import social from "comark-social";
import sources from "comark-sources";
import steps from "comark-steps";
import table from "comark-table";
import tabs from "comark-tabs";
import tests from "comark-tests";
import time from "comark-time";
import zoom from "comark-zoom";
import type { AnyPlugin, PresetOptions } from "./index.ts";
import { register } from "./plugins.ts";

export type { PresetOptions } from "./index.ts";

const components = {};
const part = <P>(plugin: P) => ({ default: plugin, components });

/**
 * The parse plugins of `comark-ui/vue`, `comark-ui/react`, and `comark-ui/svelte`, which are the same, without their
 * components, for a page that renders with a framework's lazy map. A test checks each against its preset's plugins.
 */
export const plugins = (options?: PresetOptions): AnyPlugin[] =>
  register<undefined>(
    {
      badge: part(badge),
      cards: part(cards),
      carousel: part(carousel),
      cast: part(cast),
      charts: part(charts),
      chips: part(chips),
      code: part(code),
      codeNotes: part(codeNotes),
      colors: part(colors),
      details: part(details),
      diagrams: part(diagrams),
      embed: part(embed),
      fields: part(fields),
      fileTree: part(fileTree),
      github: { callouts, references, html, components },
      icon: part(icon),
      links: { external, anchors, components },
      magicMove: part(magicMove),
      mark: part(mark),
      math: part(math),
      media: part(media),
      mermaid: part(mermaid),
      metrics: part(metrics),
      outline: part(outline),
      properties: part(properties),
      social: part(social),
      qr: part(qr),
      sources: part(sources),
      steps: part(steps),
      table: part(table),
      files: part(files),
      tabs: part(tabs),
      tests: part(tests),
      gitGraph: part(gitGraph),
      bundle: part(bundle),
      time: part(time),
      typeset: undefined,
      zoom: part(zoom),
      motion: part(motion),
    },
    options,
  ).plugins;
