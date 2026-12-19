import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as data from "../data.js";

// Run the actual UI handlers without Leaflet, downloads, a browser or network.
const source = readFileSync(new URL("../app.js", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "")
  .replace(/\ninitialize\(\);\s*$/, "\nObject.assign(globalThis, { state, elements, store, map });");

export function createApp(search = "") {
  const nodes = new Map();
  function node() {
    const classes = new Set();
    const attributes = new Map();
    const listeners = new Map();
    return {
      classList: {
        contains: key => classes.has(key),
        add: (...keys) => keys.forEach(key => classes.add(key)),
        remove: (...keys) => keys.forEach(key => classes.delete(key)),
        toggle(key, enabled = !classes.has(key)) {
          if (enabled) classes.add(key);
          else classes.delete(key);
          return enabled;
        },
      },
      dataset: {}, style: { setProperty() {} }, options: [],
      setAttribute: (key, value) => attributes.set(key, String(value)),
      getAttribute: key => attributes.get(key) ?? null,
      addEventListener: (name, handler) => listeners.set(name, handler),
      dispatch(name) { return listeners.get(name)?.({ target: this }); },
      click() { if (!this.disabled) return this.dispatch("click"); },
      focus() { document.activeElement = this; },
      querySelector: () => null, replaceChildren() {}, append() {}, appendChild() {},
    };
  }
  const document = {
    body: node(), createElement: node, createElementNS: node, querySelectorAll: () => [],
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
  };
  class ClimateMap {
    constructor(id, handlers) { this.handlers = handlers; }
    viewState() { return { lat: 34.687, lon: 135.83, zoom: 6 }; }
    setSeasonOverlay(regions, term, visible) { this.overlay = visible ? term : null; }
    setRecentTemperature(points) { this.points = points; }
    async capture(payload) { this.payload = payload; return new Blob(); }
    invalidateSize() {}
    selectMesh() {}
    setClimateOpacity() {}
    setClimateRaster() {}
    selectRecentStation() {}
    setBase() {}
    setPlaceLabels() {}
    setPlaceLabelsVisible() {}
    setPlaceLabelOpacity() {}
    setDetailMap() {}
    setTerrain() {}
    setView(lat, lon, zoom) { this.view = { lat, lon, zoom }; }
    setBoundaries() {}
  }
  const location = new URL(search, "https://example.org/");
  const app = vm.createContext({
    ...data, document, location, ClimateMap, URL, URLSearchParams, console,
    TEMPERATURE_ANOMALY_LEGEND: { colors: ["blue", "red"], breaks: [-5, 5] },
    window: node(), getComputedStyle: () => ({ display: "block" }),
    history: { replaceState(_data, _unused, url) { location.href = url.href; } },
    requestAnimationFrame: handler => handler(), setTimeout(handler, delay) {
      if (delay === 1000) handler();
    }, clearTimeout() {},
  });
  vm.runInContext(source, app, { filename: "app.js" });
  app.store.seasonLatest = { products: {} };
  app.store.climateManifest = { months: [{ id: 1, label: "1月" }], windows: [] };
  return app;
}
