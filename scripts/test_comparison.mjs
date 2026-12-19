import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createApp } from "./ui_fixture.mjs";

const read = path => new Response(readFileSync(new URL("../" + path.split("?")[0], import.meta.url)));
async function open(t, url = "?view=recent") {
  t.mock.method(globalThis, "fetch", async path => read(path));
  const app = createApp(url);
  await app.initialize();
  assert.ok(app.state.initialized, app.elements.loadingText.textContent);
  return app;
}

test("separate today's ongoing observations, normal waiting, evening and multi-day delays", () => {
  const app = createApp();
  const at = h => new Date("2027-01-01T" + h + ":00+09:00");
  const ok = app.observationStatus("2026-12-31", at("05:23"));
  assert.equal(ok.stale, false);
  assert.equal(ok.lines.length, 2);
  assert.match(ok.lines[1], /2027\/1\/1は観測中/);
  assert.match(app.observationStatus("2026-12-30", at("04:59")).lines[1], /更新待ち/);
  assert.equal(app.observationStatus("2026-12-30", at("17:59")).stale, false);
  assert.equal(app.observationStatus("2026-12-30", at("18:00")).stale, true);
  assert.equal(app.observationStatus("2026-12-29", at("02:00")).stale, true);
});

test("latest button shifts both dates, keeps width, respects both ends and never substitutes on load", async t => {
  const app = await open(t);
  const {state, elements: e, store} = app;
  const {start, end} = store.recentTemperatureRange();
  assert.equal(state.recentEnd, app.todayInJapan());
  app.setRecentPreset("7day");
  e.recentLatest.click();
  assert.equal(state.recentEnd, end);
  assert.equal(state.recentStart, app.addDays(end, -6));
  assert.equal(state.recentResult.expectedDays, 7);
  assert.ok(state.recentResult.points.length);
  e.recentPrev.click();
  assert.equal(state.recentEnd, app.addDays(end, -7));
  e.recentNext.click();
  assert.equal(state.recentEnd, end);
  app.showPeriod(app.addDays(start, 29), 30);
  assert.equal(e.recentPrev.disabled, true);
  app.showPeriod(end, 94);
  assert.equal(state.recentStart, start);
});

test("all observation metrics retain exactly the same 80%-eligible population, point values, link and export", async t => {
  const app = await open(t);
  app.showPeriod(app.store.recentTemperatureRange().end, 7);
  const ids = app.map.points.map(p => p.stationId);
  app.selectRecentStation(app.map.points[0]);
  for (const key of ["observedMean", "normalMean", "anomaly"]) {
    app.changeMetric(key);
    assert.deepEqual(app.map.points.map(p => p.stationId), ids);
    const p = app.map.points[0];
    assert.equal(p.mapValue, p[key]);
    assert.equal(app.elements.recentAnomalyValue.textContent, p[key+"Text"]);
    const url = app.buildUrl({share:true});
    assert.equal(url.searchParams.get("metric") || "anomaly", key);
    await app.elements.saveImage.click();
    assert.equal(app.map.payload.legend.title, app.elements.climateLegendTitle.textContent);
    assert.ok(app.map.payload.subtitle.includes(app.map.payload.legend.title));
    const reload = createApp(url.search);
    await reload.initialize();
    assert.equal(reload.state.metric, key);
    assert.equal(reload.state.recentStationId, p.stationId);
  }
});

test("municipality search keeps homonyms distinct, includes wards and supports kana and station codes", async t => {
  const app = await open(t);
  const cities = await app.store.municipalities();
  const lookup = s => app.findPlaces(s, app.store.recentTemperature.stations, cities);
  assert.equal(cities.length, 1918);
  assert.deepEqual(Array.from(lookup("府中市").slice(0,2), c=>c.pref), ["東京都","広島県"]);
  assert.equal(lookup("ふちゅうし")[0].name, "府中市");
  assert.equal(lookup("札幌市中央区")[0].pref, "北海道");
  assert.equal(lookup("４４１３２")[0].name, "東京");
  assert.equal(lookup("◆◆◆").length, 0);
});

test("city's own coordinates survive observation, climate and forecast changes, then sharing", async t => {
  const app = await open(t);
  const city = (await app.store.municipalities()).find(c => c.name === "新宿区");
  await app.choosePlace(city);
  await app.renderComparison();
  const station = app.state.recentStationId;
  assert.ok(station);
  assert.match(app.elements.compareForecast.textContent, /関東甲信地方/);
  assert.match(app.elements.compareClimate.textContent, /月の平均気温/);
  assert.match(app.elements.compareStation.textContent, /km先/);
  await app.switchMapMode("climate");
  const mesh = app.meshCodeFromLatLon(city.lat,city.lon);
  assert.equal(app.state.selectedMesh.meshCode, mesh);
  await app.switchMapMode("forecast");
  assert.equal(app.state.regionCode, "130011");
  const share = app.buildUrl({share:true});
  const reload = createApp(share.search);
  await reload.initialize();
  assert.equal(reload.state.place.id, city.id);
  assert.ok(reload.state.comparing);
  await reload.switchMapMode("recent");
  assert.equal(reload.state.recentStationId, station);
  reload.elements.recentUnpin.click();
  assert.equal(reload.state.place, null);
  assert.equal(reload.elements.placeComparison.hidden, true);
});

test("combining latest P1M with historical views cannot replace the original edition or element", async t => {
  const app = await open(t, "?view=forecast&region=290011");
  const oldest = app.store.forecastEditions("P1M").at(-1);
  app.elements.forecastEdition.value = oldest.id;
  await app.elements.forecastEdition.dispatch("change");
  app.selectForecastRegion(34.68,135.83,true,"290011");
  await app.switchElement("101");
  const before = app.forecastContext().product;
  await app.elements.compareToggle.click();
  assert.match(app.elements.compareForecast.textContent,/近畿地方/);
  assert.equal(app.state.element,"101");
  assert.equal(app.store.activeElementCode,"101");
  assert.equal(app.forecastContext().product,before);
  assert.equal(app.state.forecastEdition,oldest.id);
});

test("forecast link uses exact local inclusive dates, regional rainy-season overrides, and rejects partial windows", async t => {
  const app = await open(t, "?view=forecast");
  const range = app.store.recentTemperatureRange();
  const term = { id:"1", start:range.start+"T00:00:00+09:00", end:range.end+"T23:59:59+09:00" };
  const context = { canOverlay:true, term };
  assert.match(app.forecastWindow(context).reason,/93日/);
  app.state.forecastProduct = "WARM";
  assert.match(app.forecastWindow(context).reason,/固定/);
  app.state.regionPinned = true;
  app.state.selectedForecast = {start:app.addDays(range.end,-60)+"T00:00:00+09:00",end:term.end};
  assert.equal(app.forecastWindow(context).start, app.addDays(range.end,-60));
  assert.equal(app.forecastWindow(context).end, range.end);
  app.state.selectedForecast.start = app.addDays(range.start,-1)+"T00:00:00+09:00";
  assert.match(app.forecastWindow(context).reason,/保存範囲外/);
  app.state.selectedForecast.end = app.addDays(range.end,1)+"T23:59:59+09:00";
  app.state.selectedForecast.start = term.end;
  assert.match(app.forecastWindow(context).reason,/反映後/);
  assert.ok(app.forecastWindow({canOverlay:false,term}).reason);
});

test("a completed forecast links to exactly that period without issuing a hit/miss assessment", async t => {
  const app = await open(t, "?view=forecast");
  const end = app.store.recentTemperatureRange().end;
  const start = app.addDays(end, -30);
  const context = app.forecastContext();
  context.term.start = start+"T00:00:00+09:00";
  context.term.end = end+"T23:59:59+09:00";
  app.updateForecast();
  assert.equal(app.elements.forecastRecent.disabled,false);
  await app.elements.forecastRecent.click();
  assert.equal(app.state.mapMode, "recent");
  assert.equal(app.state.recentResult.start, start);
  assert.equal(app.state.recentResult.end, end);
  assert.equal(app.state.recentResult.expectedDays,31);
  assert.match(app.elements.forecastComparisonNote.textContent,/的中判定には使えません/);
  assert.equal(app.location.searchParams.get("start"),start);
});

test("snow monthly and annual reference distances follow actual eligible stations and clear on a different element", async t => {
  const app = await open(t,"?view=climate&element=501&month=13&mesh=60407677");
  const snow = app.state.selectedMesh;
  await app.renderSnow(snow);
  assert.match(app.elements.snowSupport.textContent,/青森 約20\.6km/);
  assert.match(app.elements.snowSupport.textContent,/378\.14cm/);
  assert.equal(app.elements.meshValue.textContent,"84.70cm");
  app.state.month = 2;
  await app.renderSnow(snow);
  assert.match(app.elements.snowSupport.textContent,/酸ケ湯 約0\.5km/);
  await app.switchElement("201");
  assert.equal(app.elements.snowSupport.hidden,true);
});

test("legend bands, screen ticks and PNG mark exact thresholds with inclusive lower class", async t => {
  const app = await open(t, "?view=climate&element=202&month=7&mesh=37411202");
  const legend = app.activeRasterLegend();
  const ticks = app.climateLegendTicks(legend,"absolute");
  assert.equal(ticks[0].label,">30");
  assert.ok(Math.abs(ticks[0].position - 100/legend.colors.length)<1e-6);
  assert.equal(app.elements.meshValue.textContent,"30.00℃");
  assert.ok(ticks.every(tick => legend.breaks.includes(tick.value)));
  await app.elements.saveImage.click();
  assert.deepEqual(app.map.payload.legend.ticks, ticks);
});
