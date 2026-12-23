import type { UIMessage } from "ai";

/** One message with every shape an override meets: text, an image, a file that isn't one, and a tool call. */
export const mixed: UIMessage["parts"] = [
  { type: "text", text: "Two files.", state: "done" },
  { type: "file", mediaType: "image/png", url: "/uploads/a.png", filename: "a.png" },
  {
    type: "file",
    mediaType: "application/pdf",
    url: "https://example.com/r.pdf",
    filename: "r.pdf",
  },
  {
    type: "tool-read_file",
    toolCallId: "c1",
    state: "output-available",
    input: { path: "a.ts" },
    output: "ok",
  },
];
