/** Whether a poll's detail repeats the label in full. Keep short labels like "Wait…" separate from their reasons. */
export function isPollPreview(label: string, detail: string): boolean {
  if (label === detail) return true;
  const prefix = /^(.*?)(?:…|\.{3})$/.exec(label)?.[1]?.trimEnd() ?? "";
  return prefix.length >= 60 && detail.length > prefix.length && detail.startsWith(prefix);
}
