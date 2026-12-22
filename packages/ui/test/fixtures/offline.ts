import type { PresetOptions } from "../../src/index.ts";

// No downloads and no Kroki, so the tests stay offline.
const offline: PresetOptions = {
  chips: { download: false },
  badge: { download: false },
  icon: { fetch: false },
  diagrams: { draw: false },
};
export default offline;
