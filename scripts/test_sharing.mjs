import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createApp } from "./ui_fixture.mjs";

// Use the installed product and its own archive. No dependency on a specific
// issue remaining in the rotating one-year window or on live weather services.
async function localData(path) {
  assert.match(path, /^\.\/data\//);
  return new Response(readFileSync(new URL("../" + path.split("?")[0], import.meta.url)));
}

async function start(t, search) {
  t.mock.method(globalThis, "fetch", localData);
  const app = createApp(search);
  await app.initialize();
  assert.equal(app.state.initialized, true, app.elements.loadingText.textContent);
  return app;
}

const nara = "290011";
const tokyo = "130011";
function assertRegion(app, code) {
  const term = app.forecastContext().term;
  assert.ok(term?.regions[code]);
  assert.equal(app.state.regionCode, code);
  assert.equal(app.state.regionPinned, true);
  assert.equal(app.location.searchParams.get("region"), code);
  assert.equal(app.location.searchParams.has("mesh"), false);
  assert.equal(app.elements.forecastRegion.textContent, term.regions[code].forecast_region_name);
  const boxes = ["probabilityBelow", "probabilityNormal", "probabilityAbove"];
  assert.deepEqual(boxes.map(id => app.elements[id].textContent), term.regions[code].probabilities.map(p => p + "%"));
}

test("a pinned forecast survives a past climate selection, layer changes, sharing and reload", async t => {
  const app = await start(t, "?view=climate&month=1&mesh=53394611&z=6");
  assert.equal(app.state.selectedMesh.meshCode, "53394611");
  await app.switchMapMode("forecast");
  assertRegion(app, tokyo);
  app.map.handlers.onRegionClick({ latlng: { lat: 34.68, lng: 135.83 }, class15Code: nara });
  assertRegion(app, nara);
  await app.switchElement("101");
  app.map.handlers.onPointerMove({ lat: 35.68, lng: 139.76 });
  app.map.handlers.onPointerLeave();
  assertRegion(app, nara);
  const url = app.buildUrl({ share: true });
  const latest = app.store.seasonManifest.products.P1M;
  assert.ok(url.searchParams.get("edition").endsWith(latest.source_sha256.slice(0, 12)));
  assert.equal(url.searchParams.get("lat"), "34.687");
  const reload = createApp(url.search);
  await reload.initialize();
  assertRegion(reload, nara);
  assert.equal(reload.state.element, "101");
  assert.equal(reload.forecastContext().product.report_datetime, latest.report_datetime);
  await reload.elements.saveImage.click();
  assert.match(reload.map.payload.detailLines[0], /過去の発表/);
  assert.ok(reload.map.payload.detailLines[1].includes(reload.elements.forecastRegion.textContent));
  await reload.switchMapMode("recent");
  for (const key of ["mesh", "region", "edition", "forecast", "term"]) assert.equal(reload.location.searchParams.has(key), false);
});

test("old URLs prefer the explicit region over a conflicting mesh, and hover never pins or shares", async t => {
  const app = await start(t, "?view=forecast&mesh=53394611&region=290011");
  assertRegion(app, nara);
  app.elements.forecastUnpin.click();
  app.map.handlers.onPointerMove({ lat: 35.68, lng: 139.76 });
  assert.equal(app.state.regionCode, tokyo);
  assert.equal(app.buildUrl({ share: true }).searchParams.has("region"), false);
  app.map.handlers.onPointerLeave();
  app.updateForecast();
  assert.equal(app.state.regionCode, null);
  assert.equal(app.elements.probabilityBelow.textContent, "--");
  app.selectForecastRegion(34.68, 135.83);
  assertRegion(app, nara);
});

test("missing edition is explicit, never falls through to latest, and can recover", async t => {
  const app = await start(t, "?view=forecast&edition=expired&region=290011");
  assert.match(app.elements.forecastEditionNote.textContent, /保存期間外/);
  assert.equal(app.location.searchParams.get("edition"), "expired");
  assert.equal(app.map.overlay, null);
  assert.equal(app.elements.probabilityAbove.textContent, "--");
  assert.equal(app.elements.saveImage.disabled, true);
  app.elements.forecastEdition.value = "latest";
  await app.elements.forecastEdition.dispatch("change");
  assertRegion(app, nara);
  assert.equal(app.elements.saveImage.disabled, false);
});

test("503 and corrupt issue bytes cannot relabel a previous forecast after a toggle", async t => {
  const app = await start(t, "?view=forecast&region=290011");
  const entry = app.store.forecastEditions("P1M").at(-1);
  for (const response of [new Response("", { status: 503 }), new Response("{}")]) {
    globalThis.fetch.mock.mockImplementation(path => path.includes(entry.path) ? response : localData(path));
    app.elements.forecastEdition.value = entry.id;
    await app.elements.forecastEdition.dispatch("change");
    app.state.forecastVisible = true;
    app.updateForecast();
    assert.equal(app.forecastContext().product, null);
    assert.equal(app.map.overlay, null);
    assert.equal(app.state.selectedForecast, null);
    assert.equal(app.elements.forecastToggle.disabled, true);
    assert.equal(app.elements.copyLink.disabled, true);
    assert.match(app.elements.forecastEditionNote.textContent, /読み込めません/);
  }
});

test("a late success or failure cannot overwrite a newer selection", async t => {
  const app = await start(t, "?view=forecast&region=290011");
  const entry = app.store.forecastEditions("P1M").at(-1);
  for (const delayed of [new Response("", { status: 503 }), await localData("./data/season/" + entry.path)]) {
    let finish;
    globalThis.fetch.mock.mockImplementation(path => path.includes(entry.path)
      ? new Promise(resolve => { finish = resolve; }) : localData(path));
    app.elements.forecastEdition.value = entry.id;
    const pending = app.elements.forecastEdition.dispatch("change");
    assert.equal(app.map.overlay, null);
    assert.equal(app.elements.probabilityBelow.textContent, "--");
    app.elements.forecastEdition.value = "latest";
    await app.elements.forecastEdition.dispatch("change");
    finish(delayed);
    await pending;
    assert.equal(app.state.forecastProblem, "");
    assert.equal(app.forecastContext().product, app.store.seasonLatest.products.P1M);
    assertRegion(app, nara);
  }
});

test("expired edition parameters never fetch or block forecasts in other modes", async t => {
  const app = await start(t, "?view=recent&edition=expired");
  const climate = createApp("?view=climate&edition=expired");
  await climate.initialize();
  assert.equal(globalThis.fetch.mock.calls.some(call => call.arguments[0].includes("/season/")), false);
  for (const page of [app, climate]) {
    assert.equal(page.state.initialized, true);
    assert.equal(page.location.searchParams.has("edition"), false);
  }
});

test("invalid and expired recent links show no substituted period and can be corrected", async t => {
  const app = await start(t, "?view=recent&start=2026-08-01&end=2026-08-14");
  assert.equal(app.location.searchParams.get("start"), "2026-08-01");
  assert.match(app.elements.mapInfoPrimary.textContent, /保存範囲外/);
  assert.equal(app.map.points.length, 0);
  assert.equal(app.state.recentResult, null);
  assert.equal(app.elements.saveImage.disabled, true);
  app.setRecentPreset("5day");
  assert.equal(app.state.recentResult.expectedDays, 5);
  assert.equal(app.elements.saveImage.disabled, false);
  for (const query of ["start=2026-02-30", "end=2099-01-01", "start=bad&end=bad"]) {
    const broken = createApp("?view=recent&" + query);
    await broken.initialize();
    assert.equal(broken.state.initialized, true);
    assert.equal(broken.state.recentResult, null);
    assert.equal(broken.elements.recentAvailability.hidden, false);
  }
});

test("a default reload follows JST today, copied dates stay fixed and the PNG uses the displayed rounding", async t => {
  const app = await start(t, "?view=recent");
  assert.equal(app.location.searchParams.has("start"), false);
  const share = app.buildUrl({ share: true });
  assert.equal(share.searchParams.get("end"), app.todayInJapan());
  assert.equal(share.searchParams.get("start"), app.addDays(app.todayInJapan(), -29));
  const point = { name: "女満別", stationId: "17531", anomaly: 1.64999999999, anomalyText: "+1.7℃",
    observedMean: 18.65, observedMeanText: "18.7℃", normalMeanText: "17.0℃", elevationM: 33 };
  app.selectRecentStation(point);
  assert.equal(app.elements.recentAnomalyValue.textContent, "+1.7℃");
  await app.elements.saveImage.click();
  assert.match(app.map.payload.detailLines[0], /平年差 \+1\.7℃｜期間平均 18\.7℃/);
});

test("freshness uses the selected week, product failure and missing reports independently", () => {
  const app = createApp();
  const now = Date.now();
  const product = { status: "available", report_datetime: new Date(now - 1000).toISOString() };
  const term = { end: new Date(now + 86400000).toISOString() };
  const ended = { end: new Date(now - 1).toISOString() };
  const status = app.store.collectionStatus = { expected_issues: [], fetch_errors: { P3M: "product_not_updated" } };
  assert.equal(app.effectiveForecastStatus(product, "P1M", term), "available");
  assert.equal(app.effectiveForecastStatus(product, "P1M", ended), "stale");
  assert.equal(app.effectiveForecastStatus(product, "P3M", term), "stale");
  status.expected_issues.push({ product: "P1M", status: "missing", report_datetime: new Date(now).toISOString() });
  assert.equal(app.effectiveForecastStatus(product, "P1M", term), "stale");
  assert.equal(app.effectiveForecastStatus(product, "WARM", term, ended), "stale");
});

test("warm season rainy dates use regional overrides without a contradictory nationwide date", () => {
  const app = createApp();
  app.state.forecastProduct = "WARM";
  const term = { id: "1", label: "梅雨の時期（奄美・沖縄は5～6月、その他は6～7月）", start: "2027-06-01", end: "2027-07-31" };
  assert.equal(app.periodLabel(term), term.label);
  assert.equal(app.periodLabel(term, {}), "梅雨の時期 2027/6/1〜2027/7/31");
  assert.equal(app.periodLabel(term, { start: "2027-05-01", end: "2027-06-30" }), "梅雨の時期 2027/5/1〜2027/6/30");
});
