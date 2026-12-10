import type { ComarkParsePostState } from "comark";

/** A parse-local hook shared by the separately bundled files and code-notes plugins. */
export const previewCodeNotes = Symbol.for("comark-ui.preview-code-notes");

export type PreviewCodeNotesState = ComarkParsePostState & {
  [previewCodeNotes]?: (state: ComarkParsePostState) => Promise<void>;
};
