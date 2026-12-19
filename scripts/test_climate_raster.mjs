import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ClimateDataStore, meshBounds } from "../data.js";

// Import the map with just enough Leaflet to exercise its real layer methods.
const mounted = new Set();
const noop = () => {};
const stub = { extend: () => class {} };
const rect = { left: 0, top: 0, width: 300, height: 320 };
const pane = {
  appendChild(canvas) { mounted.add(canvas); },
  getBoundingClientRect: () => rect,
  querySelectorAll: selector => selector.includes("canvas.climate-mesh") ? [...mounted] : [],
};
globalThis.L = {
  CircleMarker: stub, Layer: stub,
  DomUtil: {
    create() {
      const cells = [];
      const context = {
        fillRect(left, top, w, h) { cells.push({ left, top, w, h, color: this.fillStyle }); },
      };
      return { style: {}, cells, getContext: () => context, setAttribute: noop, parentElement: pane,
        getBoundingClientRect: () => rect, remove() { mounted.delete(this); } };
    },
    setPosition: noop,
  },
};
globalThis.window = { devicePixelRatio: 1 };
const { ClimateMap } = await import("../map.js");
const state = { element: "201", mode: "absolute", month: 1, window: "1991_2020" };
const target = meshBounds("52386042");
const map = {
  getZoom: () => 11, getPane: () => pane, getContainer: () => pane,
  containerPointToLayerPoint: () => [0, 0],
  getBounds: () => ({
    getWest: () => target.centerLon - 0.02, getEast: () => target.centerLon + 0.02,
    getNorth: () => target.centerLat + 0.02, getSouth: () => target.centerLat - 0.02,
  }),
  getSize: () => ({ x: rect.width, y: rect.height }), getPixelBounds: () => ({ min: { x: 0, y: 0 } }),
  project: ([lat, lon]) => ({
    x: 150 + (lon - target.centerLon) * 1500,
    y: 160 - (lat - target.centerLat) * 1800,
  }),
};

function layer(t) {
  const layer = Object.assign(Object.create(ClimateMap.prototype), { map, handlers: {} });
  t.after(() => layer.setClimateOpacity(0));
  return layer;
}

async function localStore(t) {
  t.mock.method(globalThis, "fetch", async path => {
    assert.match(path, /^\.\/data\//);
    return new Response(readFileSync(new URL("../" + path.split("?")[0], import.meta.url)));
  });
  const store = new ClimateDataStore();
  await store.initialize();
  return store;
}

function at(canvas, lat, lon) {
  const { x, y } = map.project([lat, lon]);
  const px = x * window.devicePixelRatio, py = y * window.devicePixelRatio;
  const cells = canvas.cells.filter(c => px >= c.left && px < c.left + c.w && py >= c.top && py < c.top + c.h);
  assert.equal(cells.length, 1, "pixel is painted once, with no holes or overlap");
  return cells[0].color;
}

test("high zoom uses shared mesh edges, not enlarged pixels or the northwest neighbor", async t => {
  const view = layer(t);
  const store = await localStore(t);
  for (const dpr of [1, 2]) {
    window.devicePixelRatio = dpr;
    view.setClimateRaster("", {}, 1, store, state);
    assert.equal(await view.climatePending, true);
    const canvas = view.climateCanvas;
    assert.equal(canvas.width, rect.width * dpr);
    assert.equal(at(canvas, target.centerLat, target.centerLon), "#64d69b");
    assert.equal(at(canvas, target.north - 0.001, target.west + 0.001), "#64d69b");
    assert.equal(at(canvas, target.north + 0.001, target.west - 0.001), "#c4e85d");
    assert.equal(mounted.size, 1);
  }
});

test("upper bounds, signed changes and zero remain distinct in high zoom", async t => {
  const view = layer(t);
  const store = await localStore(t);
  // One controlled cell, using the real annual and monthly palettes.
  const values = new Int16Array(26);
  const cell = { count: 1, monthCount: 13, lons: [target.centerLon], lats: [target.centerLat],
    values, scale: 100, nodata: -32768 };
  store.loadChunk = async () => cell;
  async function paint(a, b, mode) {
    values[12] = a;
    values[25] = b;
    view.setClimateRaster("", {}, 1, store, { ...state, month: 13, mode });
    assert.ok(await view.climatePending);
    return at(view.climateCanvas, target.centerLat, target.centerLon);
  }
  assert.equal(await paint(3000, 3001, "absolute"), "#4c123f");
  assert.equal(await paint(3001, 3000, "absolute"), "#2c102f");
  assert.equal(await paint(0, 0, "absolute"), "#eced72");
  assert.equal(await paint(1030, 1040, "difference"), "#f2f2ee");
  assert.equal(await paint(1030, 1041, "difference"), "#f7ddd0");
  assert.equal(await paint(1030, 1020, "difference"), "#d9e8f2");
});

test("changing the viewport or leaving climate cancels a delayed mesh, including failure", async t => {
  const view = layer(t);
  const store = await localStore(t);
  const realChunk = await store.loadChunk("52386042");
  let next, errors = 0;
  view.handlers.onClimateError = () => errors++;
  store.loadChunk = () => new Promise((resolve, reject) => { next = { resolve, reject }; });
  view.setClimateRaster("", {}, 1, store, state);
  const first = next, previous = view.climatePending;
  view.refreshClimateLayer(true);
  view.setClimateOpacity(0.6);
  next.resolve(realChunk);
  assert.ok(await view.climatePending);
  assert.equal(view.climateCanvas.style.opacity, "0.6");
  first.resolve(realChunk);
  assert.equal(await previous, false);
  assert.equal(mounted.size, 1);
  view.refreshClimateLayer();
  const pending = view.climatePending;
  view.setClimateOpacity(0);
  next.reject(new Error("old request"));
  assert.equal(await pending, false);
  assert.equal(mounted.size, 0);
  assert.equal(errors, 0);
  view.setClimateRaster("", {}, 1, store, state);
  next.reject(new Error("current request"));
  await assert.rejects(view.capture({}), /気候面/);
  assert.equal(errors, 1);
  assert.equal(mounted.size, 0);
});

test("PNG waits for the current mesh and uses the same opacity without smoothing", async t => {
  const store = await localStore(t);
  const view = layer(t);
  const drawn = [];
  const context = {
    drawImage(el) { drawn.push([el, this.globalAlpha, this.imageSmoothingEnabled]); },
    measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop: noop }),
    beginPath: noop, save: noop, restore: noop, fillRect: noop, fillText: noop, strokeRect: noop,
    moveTo: noop, closePath: noop, arcTo: noop, fill: noop, scale: noop,
  };
  globalThis.document = { createElement: () => ({ getContext: () => context, toBlob: done => done(new Blob()) }) };
  globalThis.HTMLImageElement = class {};
  globalThis.getComputedStyle = el => el.style;
  view.setClimateRaster("", {}, 0.75, store, state);
  await view.capture({ subtitle: "冬", detailLines: [], legend: { colors: ["#abc"], ticks: [] } });
  assert.deepEqual(drawn, [[view.climateCanvas, 0.75, false]]);
});

test("crossing zoom 9 in both directions leaves only one active climate layer", async t => {
  const store = await localStore(t);
  const view = layer(t);
  let zoom = 8;
  const overview = new Set();
  view.map = { ...map, getZoom: () => zoom, removeLayer: layer => overview.delete(layer) };
  L.imageOverlay = (path, bounds, options) => {
    const layer = {
      once(event, callback) { if (event === "load") this.loaded = callback; },
      addTo() { overview.add(layer); this.loaded(); },
      setOpacity(value) { options.opacity = value; },
      options,
    };
    return layer;
  };
  view.setClimateRaster("climate.webp", store.climateManifest.rasters.render, 0.86, store, state);
  assert.ok(await view.climatePending);
  assert.deepEqual([overview.size, mounted.size], [1, 0]);
  zoom = 9;
  view.refreshClimateLayer(true);
  assert.ok(await view.climatePending);
  assert.deepEqual([overview.size, mounted.size], [0, 1]);
  view.setClimateOpacity(0.45);
  zoom = 8;
  view.refreshClimateLayer(true);
  assert.ok(await view.climatePending);
  assert.deepEqual([overview.size, mounted.size], [1, 0]);
  assert.equal(view.climateLayer.options.opacity, 0.45);
  view.setClimateOpacity(0);
  assert.deepEqual([overview.size, mounted.size], [0, 0]);
});
