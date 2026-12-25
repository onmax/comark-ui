/** One document of the page: its Markdown, and whether the preset's typeset plugin is on for it. */
export interface Source {
  markdown: string;
  typeset: boolean;
}

export interface Handle {
  /** Unmounts the document at `index` and leaves the others. */
  drop(index: number): void;
  /** Parses `markdown` again and draws it in place of the document at `index`, as a streaming reply does. */
  update(index: number, markdown: string): Promise<void>;
}

/** What each framework's fixture gives the suite: a page of documents, each parsed with the typeset plugin and drawn by the framework's component. */
export interface Fixture {
  mount(host: HTMLElement, sources: Source[]): Promise<Handle>;
}
