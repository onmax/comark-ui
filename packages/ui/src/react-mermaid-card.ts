import type { createPeleComponent } from "comark-pele/react";
import {
  Component,
  type ComponentType,
  createElement,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { mermaidBar, mermaidOptions, startMermaid } from "./client.ts";

export type PeleProps = Parameters<ReturnType<typeof createPeleComponent>>[0];

// What Pele draws when it can't: the source, in the same card. The card shows it while Pele loads and when it fails.
const source = (content: string) =>
  createElement(
    "div",
    { className: "pele-diagram" },
    createElement("pre", { className: "pele-source" }, createElement("code", null, content)),
  );

class Failed extends Component<
  { fallback: ReactNode; children?: ReactNode; onFail?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch = () => this.props.onFail?.();
  render = () => (this.state.failed ? this.props.fallback : this.props.children);
}

/**
 * Pele's card in `.cmm` with the bar of buttons, as `comark-ui/html` draws it. In the browser Pele's own `mount()` zooms
 * the diagram in place, so it doesn't zoom with comark-zoom. The server and browser entries share this tree, Suspense
 * included, so a server render hydrates whichever way Pele arrived.
 */
export const createMermaid = (Pele: ComponentType<PeleProps>, onFail?: () => void) =>
  function Mermaid(props: PeleProps) {
    const block = useRef<HTMLDivElement>(null);
    // Pele draws again when its options change identity.
    const options = useMemo(
      () => mermaidOptions(props.options, () => block.current),
      [props.options],
    );
    useEffect(() => startMermaid(block.current), []);
    return createElement(
      "div",
      { ref: block, className: "cmm", "data-comark-frame": "", "data-source": props.content },
      createElement(
        Failed,
        { fallback: source(props.content), onFail },
        createElement(
          Suspense,
          { fallback: source(props.content) },
          createElement(Pele, { ...props, options }),
        ),
      ),
      createElement("div", {
        className: "cmm-bar",
        dangerouslySetInnerHTML: { __html: mermaidBar() },
      }),
    );
  };
