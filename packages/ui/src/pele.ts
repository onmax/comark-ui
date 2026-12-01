// The Svelte files ship as source for the app to compile, so they reach comark-pele through this bundled entry: comark-ui
// bundles comark-pele and Pele instead of installing them.
export { default } from "comark-pele";
export {
  diagramInnerHtml,
  mergeOptions,
  mountDiagram,
  renderDiagram,
  toErrorInfo,
} from "comark-pele/render";
