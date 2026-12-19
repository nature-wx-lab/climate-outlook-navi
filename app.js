import { ClimateDataStore, meshBounds, meshCodeFromLatLon, todayInJapan } from "./data.js?v=20261219-2";
import { ClimateMap, TEMPERATURE_ANOMALY_LEGEND } from "./map.js?v=20261219-2";

const ELEMENT_ORDER = ["201", "202", "203", "101", "401", "501", "503", "610"];
const ELEMENT_FALLBACKS = {
  "201": {
    name: "平均気温", unit: "℃", decimals: 2, forecastElement: "temperature",
    definition: "月・年の平均気温です。",
  },
  "202": {
    name: "日最高気温の月平均", unit: "℃", decimals: 2, forecastElement: null,
    definition: "日最高気温を月ごとに平均した値です。月間の最高気温ではありません。",
  },
  "203": {
    name: "日最低気温の月平均", unit: "℃", decimals: 2, forecastElement: null,
    definition: "日最低気温を月ごとに平均した値です。他の気温要素より推定誤差がやや大きい面です。",
  },
  "101": {
    name: "降水量合計", unit: "mm", decimals: 1, forecastElement: "precipitation",
    definition: "各月・年の降水量合計を30年で平均した値です。",
  },
  "401": {
    name: "日照時間", unit: "h", decimals: 1, forecastElement: "sunshine",
    definition: "各月・年の日照時間を30年で平均した値です。",
  },
  "501": {
    name: "最深積雪", unit: "cm", decimals: 1, forecastElement: null,
    definition: "年値は観測地点の12個の月別平均最深積雪の最大を独立に1km内挿した面です。同じ1km地点の月別面12個の最大とは限りません。",
  },
  "503": {
    name: "降雪量合計", unit: "cm", decimals: 1, forecastElement: "snowfall",
    definition: "各月・年の降雪量合計を30年で平均した値です。",
  },
  "610": {
    name: "全天日射量", unit: "MJ/㎡/日", decimals: 2, forecastElement: null,
    definition: "各月の全天日射量の日平均です。月合計ではなく、年値はありません。",
  },
};
const DEFAULT_FORECAST_CLASSES = {
  temperature: ["低い", "平年並", "高い"],
  precipitation: ["少ない", "平年並", "多い"],
  sunshine: ["少ない", "平年並", "多い"],
  snowfall: ["少ない", "平年並", "多い"],
};
const PRODUCT_LABELS = { P1M: "1か月予報", P3M: "3か月予報", WARM: "暖候期予報", COLD: "寒候期予報" };

const store = new ClimateDataStore();
const currentMonth = Number(todayInJapan().slice(5, 7));
const METRICS = { anomaly: "平年差", observedMean: "期間平均", normalMean: "同期間の平年" };
const state = {
  mapMode: "recent",
  element: "201",
  window: "1991_2020",
  month: currentMonth,
  mode: "absolute",
  climateOpacity: 0.86,
  forecastVisible: true,
  forecastProduct: "P1M",
  forecastTerm: "0",
  forecastOpacity: 0.85,
  forecastEdition: "latest",
  forecastProblem: "",
  regionPinned: false,
  base: "pale",
  showPlaceLabels: true,
  placeLabelOpacity: 0.8,
  showDetailMap: false,
  detailMapOpacity: 0.7,
  showTerrain: false,
  terrainStyle: "color",
  terrainOpacity: 0.35,
  meshCode: null,
  selectedMesh: null,
  preview: null,
  regionCode: null,
  regionName: null,
  selectedForecast: null,
  recentPreset: "month",
  metric: "anomaly",
  place: null,
  comparing: false,
  fromForecast: "",
  recentStart: null,
  recentEnd: null,
  recentResult: null,
  recentExplicit: false,
  recentProblem: "",
  recentStation: null,
  recentStationId: null,
  initialized: false,
};

const elements = Object.fromEntries([
  "placeQuery", "placeResults", "searchStatus", "placeComparison", "compareToggle", "compareBody", "compareTitle",
  "compareClimate", "compareStation", "compareRows", "compareForecast", "recentPrev", "recentNext", "recentLatest",
  "recentPrimaryLabel", "observedLabel", "normalLabel", "recentUnpin", "snowSupport", "forecastRecent", "forecastRecentNote", "forecastComparisonNote",
  "loading", "loadingText", "mapInfo", "mapInfoPrimary", "mapInfoSecondary", "elementSelect", "monthSelect", "climateOpacity",
  "climateControlNote", "forecastToggle", "forecastProduct", "forecastTerm", "forecastOpacity",
  "forecastProductField", "forecastTermField", "forecastOpacityField", "forecastControlNote", "forecastEdition", "forecastEditionNote", "forecastElement", "forecastUnpin",
  "climateLegendPanel", "climateLegend", "climateLegendTitle", "climateLegendUnit", "climateLegendTicks",
  "legendLow", "legendMiddle", "legendHigh",
  "seasonLegend", "seasonKeys", "seasonClassBelow", "seasonClassNormal", "seasonClassAbove",
  "seasonStatus", "sourceStatus", "sourceDetailStatus", "pointState", "pointUnpin", "meshCode", "meshValue", "meshPeriod", "meshCoords",
  "windowOldValue", "windowNewValue", "differenceValue", "forecastRegion", "forecastPeriod",
  "probabilityBelowLabel", "probabilityNormalLabel", "probabilityAboveLabel",
  "probabilityBelow", "probabilityNormal", "probabilityAbove", "forecastNote", "copyLink",
  "saveImage", "resetView", "notice", "settingsToggle", "settingsClose", "detailClose", "detailToggle", "pointDetailPanel",
  "pointChartSection", "pointChartMeasure", "pointMonthlyChart", "pointChartCaption", "pointChartTableBody", "pointChartNote",
  "climateControlsSection", "climateControlsHeading", "climateControlsIntro", "recentControlsSection", "forecastControlsSection",
  "recentPresetControls", "recentStart", "recentEnd", "recentApply", "recentCenterField", "recentCenterSlider",
  "recentCenterLabel", "recentControlNote", "recentAvailability", "recentDetailSection", "selectedClimateSection",
  "selectedForecastSection", "climateReadingGuide", "forecastReadingGuide", "recentReadingGuide", "recentStationId",
  "recentStationName", "recentAnomalyValue", "recentPeriodLabel", "recentObservedMean",
  "recentNormalMean", "recentValidDays", "recentStationNote",
  "placeLabelsToggle", "placeLabelOpacity", "placeLabelOpacityValue",
  "detailMapToggle", "detailMapOpacity", "detailMapOpacityValue",
  "terrainToggle", "terrainStyle", "terrainOpacity", "terrainOpacityValue",
].map((id) => [id, document.getElementById(id)]));

function firstDefined(...values) {
  return values.find((value) => value !== undefined);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[character]));
}

function activeCatalogEntry() {
  return store.elements().find((entry) => String(entry.code) === state.element) || {};
}

function elementConfig() {
  const fallback = ELEMENT_FALLBACKS[state.element] || {
    name: `要素${state.element}`, unit: "", decimals: 2, forecastElement: null, definition: "",
  };
  const catalog = activeCatalogEntry();
  const manifest = store.climateManifest?.element || {};
  const display = { ...(catalog.display || {}), ...(manifest.display || {}) };
  const annual = { ...(catalog.annual || {}), ...(manifest.annual || {}) };
  const baseDefinition = firstDefined(
    display.definition, display.note, manifest.definition, manifest.note,
    catalog.definition, catalog.note, fallback.definition,
  );
  return {
    code: state.element,
    name: firstDefined(display.name, manifest.name, catalog.name, catalog.element?.name, fallback.name),
    unit: firstDefined(display.unit, manifest.unit, catalog.unit, fallback.unit),
    decimals: Number(firstDefined(
      display.decimals, display.value_decimals, display.decimal_places,
      manifest.decimals, manifest.value_decimals, manifest.decimal_places,
      catalog.decimals, catalog.value_decimals, catalog.decimal_places, fallback.decimals,
    )),
    forecastElement: firstDefined(
      display.forecast_element, manifest.forecast_element, catalog.forecast_element,
      catalog.forecastElement, fallback.forecastElement,
    ),
    definition: Number(state.month) === 13 && annual.definition ? annual.definition : baseDefinition,
    qualityNote: firstDefined(display.quality_note, manifest.quality_note, catalog.quality_note, ""),
  };
}

function forecastClassLabels(forecastElement = elementConfig().forecastElement) {
  const source = forecastElement ? store.seasonElementMetadata(forecastElement)?.classes : null;
  return Array.isArray(source) && source.length === 3
    ? source
    : DEFAULT_FORECAST_CLASSES[forecastElement] || ["低い", "平年並", "高い"];
}

function forecastLeadLabel(probabilities, labels) {
  const max = Math.max(...probabilities);
  const winners = probabilities
    .map((value, index) => (value === max ? labels[index] : null))
    .filter(Boolean);
  return winners.length === 1 ? `最多は「${winners[0]}」` : `同率首位は「${winners.join("・")}」`;
}

function formatJst(value, withTime = true) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).format(date);
}

function periodLabel(term, region = null) {
  if (!term) return "対象期間なし";
  if (state.forecastProduct === "WARM" && term.id === "1") {
    if (!region) return term.label;
    return `梅雨の時期 ${formatJst(region.start || term.start, false)}〜${formatJst(region.end || term.end, false)}`;
  }
  return `${term.label} ${formatJst(term.start, false)}〜${formatJst(term.end, false)}`;
}

function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return null;
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
}

function isoDate(value) {
  return value.toISOString().slice(0, 10);
}

function addDays(value, days) {
  const parsed = typeof value === "string" ? parseIsoDate(value) : value;
  return isoDate(new Date(parsed.getTime() + days * 86400000));
}

function inclusiveDayCount(start, end) {
  return Math.round((parseIsoDate(end) - parseIsoDate(start)) / 86400000) + 1;
}

function formatIsoDate(value) {
  const parsed = parseIsoDate(value);
  if (!parsed) return value || "--";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric",
  }).format(parsed);
}

function recentPeriodText(result = state.recentResult) {
  if (!result) return "期間未選択";
  const range = `${formatIsoDate(result.start)}〜${formatIsoDate(result.end)}`;
  const period = result.center
    ? `${range}（中心 ${formatIsoDate(result.center)}）`
    : `${range}（${result.expectedDays}日間）`;
  return result.unavailableDays ? `${period}・${result.unavailableDays}日分は集計前` : period;
}

function effectiveForecastStatus(product, productId, term, region = null) {
  if (!product) return "unavailable";
  const reportAgeDays = (Date.now() - new Date(product.report_datetime).getTime()) / 86400000;
  const maximumAge = product.freshness?.maximum_report_age_days || (productId === "P1M" ? 9 : productId === "P3M" ? 45 : 366);
  const targetEnd = new Date(region?.end || term?.end || 0).getTime();
  const status = store.collectionStatus;
  const source = ["WARM", "COLD"].includes(productId) ? "P6M" : productId;
  const failed = status?.fetch_errors?.[source] || status?.fetch_errors?.calendar || status?.fetch_errors?.reference;
  const missing = status?.expected_issues.some(issue => issue.product === productId
    && issue.status === "missing" && Date.parse(issue.report_datetime) >= Date.parse(product.report_datetime));
  return !failed && !missing && product.status === "available" && Date.now() <= targetEnd && reportAgeDays <= maximumAge
    ? "available"
    : "stale";
}

function monthLabel(month = state.month) {
  return store.climateManifest.months.find((entry) => Number(entry.id) === Number(month))?.label
    || (Number(month) === 13 ? "年値" : `${month}月`);
}

function normalizedNumber(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const threshold = 0.5 * (10 ** -decimals);
  return Math.abs(value) < threshold ? 0 : value;
}

function formatClimateValue(value, signedMode = false) {
  const config = elementConfig();
  const number = normalizedNumber(value, config.decimals);
  if (number === null) return "--";
  const prefix = signedMode && number > 0 ? "+" : "";
  return `${prefix}${number.toFixed(config.decimals)}${config.unit}`;
}

function selectedValue(record = state.selectedMesh) {
  if (!record || record.elementCode !== state.element) return null;
  const oldValue = record.values["1991_2020"]?.[state.month];
  const newValue = record.values["1996_2025"]?.[state.month];
  if (!Number.isFinite(oldValue) || !Number.isFinite(newValue)) return null;
  return state.mode === "difference" ? newValue - oldValue : record.values[state.window]?.[state.month];
}

const SVG_NS = "http://www.w3.org/2000/svg";
const OLD_WINDOW = "1991_2020";
const NEW_WINDOW = "1996_2025";

function svgNode(name, attributes = {}, text = null) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
  if (text !== null) node.textContent = text;
  return node;
}

function niceStep(rawStep) {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(rawStep));
  const fraction = rawStep / power;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * power;
}

function chartScale(values) {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return null;
  const actualMin = Math.min(...finite);
  const actualMax = Math.max(...finite);
  let spread = actualMax - actualMin;
  if (spread === 0) spread = Math.max(Math.abs(actualMax) * 0.2, 1);
  const resolution = 10 ** -elementConfig().decimals;
  const step = niceStep(Math.max(spread / 4, resolution));
  let minimum = Math.floor((actualMin - spread * 0.08) / step) * step;
  let maximum = Math.ceil((actualMax + spread * 0.08) / step) * step;
  if (actualMin >= 0 && minimum < 0) minimum = 0;
  if ((maximum - minimum) / step < 2) maximum = minimum + step * 3;
  if (maximum <= minimum) maximum = minimum + step;
  const ticks = [];
  for (let value = minimum; value <= maximum + step * 0.25; value += step) ticks.push(value);
  return { minimum, maximum, step, ticks };
}

function axisLabel(value, step) {
  const decimals = Math.abs(step) < 1 ? Math.min(2, Math.max(1, elementConfig().decimals)) : 0;
  return normalizedNumber(value, decimals).toFixed(decimals);
}

function monthlySeries(record) {
  const months = store.climateManifest.months
    .filter((month) => Number(month.id) >= 1 && Number(month.id) <= 12)
    .map((month) => ({ id: Number(month.id), label: month.label }));
  return {
    months,
    oldValues: months.map((month) => record.values[OLD_WINDOW]?.[month.id] ?? null),
    newValues: months.map((month) => record.values[NEW_WINDOW]?.[month.id] ?? null),
  };
}

function renderMonthlyChart(record) {
  const svg = elements.pointMonthlyChart;
  svg.replaceChildren();
  const series = monthlySeries(record);
  const scale = chartScale([...series.oldValues, ...series.newValues]);
  const config = elementConfig();
  elements.pointChartMeasure.textContent = `${config.name}（${config.unit}）`;
  const annualNote = Number(state.month) === 13
    ? state.element === "501"
      ? "表示中の年値は、月別12点の最大値ではありません。"
      : "表示中の年値は、この月別グラフから再計算した値ではありません。"
    : "";
  elements.pointChartNote.textContent = `2つの30年平均を月別に比較。季節予報の推移ではありません。${annualNote ? ` ${annualNote}` : ""}`;
  elements.pointChartCaption.textContent = `1kmメッシュ ${record.meshCode} の${config.name}。1991–2020年平均と1996–2025年平均の1月から12月までの比較。`;
  elements.pointChartTableBody.innerHTML = series.months.map((month, index) => (
    `<tr><th>${escapeHtml(month.label)}</th><td>${escapeHtml(formatClimateValue(series.oldValues[index]))}</td><td>${escapeHtml(formatClimateValue(series.newValues[index]))}</td></tr>`
  )).join("");

  if (!scale) {
    svg.append(svgNode("text", { x: 134, y: 76, "text-anchor": "middle" }, "月別値がありません"));
    return;
  }

  const plot = { left: 36, right: 248, top: 10, bottom: 124 };
  const xAt = (index) => plot.left + ((plot.right - plot.left) * index) / 11;
  const yAt = (value) => plot.bottom - ((value - scale.minimum) / (scale.maximum - scale.minimum)) * (plot.bottom - plot.top);
  const activeIndex = Number(state.month) >= 1 && Number(state.month) <= 12 ? Number(state.month) - 1 : -1;
  if (activeIndex >= 0) {
    svg.append(svgNode("rect", {
      x: xAt(activeIndex) - 8, y: plot.top, width: 16, height: plot.bottom - plot.top,
      fill: "#176f7d", "fill-opacity": 0.08,
    }));
  }

  scale.ticks.forEach((value) => {
    const y = yAt(value);
    svg.append(svgNode("line", { x1: plot.left, y1: y, x2: plot.right, y2: y, stroke: "#d7e1e5", "stroke-width": 1 }));
    svg.append(svgNode("text", { x: plot.left - 4, y: y + 3, "text-anchor": "end" }, axisLabel(value, scale.step)));
  });

  series.months.forEach((month, index) => {
    const x = xAt(index);
    svg.append(svgNode("line", { x1: x, y1: plot.bottom, x2: x, y2: plot.bottom + 3, stroke: "#8da0a8", "stroke-width": 1 }));
    svg.append(svgNode("text", { x, y: 141, "text-anchor": "middle" }, String(month.id)));
  });
  svg.append(svgNode("text", { x: 264, y: 141, "text-anchor": "end" }, "月"));

  const drawSeries = (values, color, dashed) => {
    let path = "";
    values.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      const command = index === 0 || !Number.isFinite(values[index - 1]) ? "M" : "L";
      path += `${command}${xAt(index).toFixed(2)},${yAt(value).toFixed(2)} `;
    });
    if (path) {
      svg.append(svgNode("path", {
        d: path.trim(), fill: "none", stroke: color, "stroke-width": 2,
        ...(dashed ? { "stroke-dasharray": "5 3" } : {}),
      }));
    }
    values.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      const circle = svgNode("circle", { cx: xAt(index), cy: yAt(value), r: 2.25, fill: "#fff", stroke: color, "stroke-width": 1.5 });
      circle.append(svgNode("title", {}, `${index + 1}月 ${formatClimateValue(value)}`));
      svg.append(circle);
    });
  };
  drawSeries(series.oldValues, "#687c85", true);
  drawSeries(series.newValues, "#0f7883", false);
}

const map = new ClimateMap("map", {
  onMapClick: (latlng) => {
    if (state.mapMode === "recent") clearRecentSelection();
    else selectAtLatLon(latlng.lat, latlng.lng);
  },
  onRegionClick: (selection) => {
    if (state.mapMode === "forecast") selectForecastRegion(selection.latlng.lat, selection.latlng.lng, true, selection.class15Code);
  },
  onRecentStationClick: (point) => selectRecentStation(point),
  onViewChange: () => {
    if (state.initialized) syncUrl();
  },
  onPointerMove: (latlng) => {
    if (state.mapMode === "forecast" && !state.regionPinned && !state.place) selectForecastRegion(latlng.lat, latlng.lng, false);
    else if (state.mapMode === "climate") scheduleHover(latlng);
  },
  onPointerLeave: () => {
    if (state.mapMode === "forecast" && !state.regionPinned && !state.place) clearForecastSelection();
    else clearPreview();
  },
  onClimateLoad: () => setNotice("気候面を表示しました", "ok"),
  onClimateError: () => setNotice("気候面を読み込めませんでした", "error"),
});

function setLoading(active, text = "読み込み中") {
  elements.loading.hidden = !active;
  elements.loadingText.textContent = text;
}

let noticeTimer;
function setNotice(text, kind = "info") {
  clearTimeout(noticeTimer);
  elements.notice.textContent = text;
  elements.notice.dataset.kind = kind;
  elements.notice.hidden = false;
  noticeTimer = setTimeout(() => { elements.notice.hidden = true; }, 2800);
}

function populateElements() {
  const available = store.elements().sort((a, b) => {
    const ai = ELEMENT_ORDER.indexOf(String(a.code));
    const bi = ELEMENT_ORDER.indexOf(String(b.code));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  elements.elementSelect.innerHTML = available.map((entry) => {
    const code = String(entry.code);
    const name = entry.display?.short_name || entry.short_name || entry.name
      || entry.element?.short_name || entry.element?.name || ELEMENT_FALLBACKS[code]?.name || code;
    return `<option value="${escapeHtml(code)}">${escapeHtml(name)}</option>`;
  }).join("");
  elements.elementSelect.value = state.element;
}

function normalizeMonth() {
  const available = store.climateManifest.months.map((month) => Number(month.id));
  if (available.includes(Number(state.month))) return;
  state.month = available.includes(currentMonth) ? currentMonth : available[0];
}

function populateMonths() {
  normalizeMonth();
  elements.monthSelect.innerHTML = store.climateManifest.months
    .map((month) => `<option value="${month.id}">${escapeHtml(month.label)}</option>`).join("");
  elements.monthSelect.value = String(state.month);
}

function optionalNumberParam(params, key) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function initializeRecentState() {
  const range = store.recentTemperatureRange();
  if (!range) throw new Error("最近の気温平年差の収録期間がありません");
  const end = todayInJapan();
  state.recentStart = addDays(end, -29);
  state.recentEnd = end;
}

function inferRecentPreset(start, end) {
  const days = inclusiveDayCount(start, end);
  if (days === 5) return "5day";
  if (days === 7) return "7day";
  if (days === 30) return "month";
  if (days === 90) return "90day";
  return "custom";
}

function parseInitialState() {
  const params = new URLSearchParams(location.search);
  if (["climate", "recent", "forecast"].includes(params.get("view"))) state.mapMode = params.get("view");
  if (["1991_2020", "1996_2025"].includes(params.get("window"))) state.window = params.get("window");
  const month = Number(params.get("month"));
  if (Number.isInteger(month)) state.month = month;
  normalizeMonth();
  if (Object.hasOwn(METRICS, params.get("metric"))) state.metric = params.get("metric");
  if (["absolute", "difference"].includes(params.get("mode"))) state.mode = params.get("mode");
  if (Object.hasOwn(PRODUCT_LABELS, params.get("forecast"))) state.forecastProduct = params.get("forecast");
  if (state.mapMode === "forecast") state.forecastEdition = params.get("edition") || "latest";
  if (/^[0-3]$/.test(params.get("term") || "")) state.forecastTerm = params.get("term");
  if (params.get("overlay") === "off") state.forecastVisible = false;
  const climateOpacity = Number(params.get("cop"));
  if (Number.isFinite(climateOpacity) && climateOpacity >= 10 && climateOpacity <= 100) state.climateOpacity = climateOpacity / 100;
  const forecastOpacity = Number(params.get("fop"));
  if (Number.isFinite(forecastOpacity) && forecastOpacity >= 5 && forecastOpacity <= 100) state.forecastOpacity = forecastOpacity / 100;
  if (["blank", "pale", "standard"].includes(params.get("base"))) state.base = params.get("base");
  if (params.get("labels") === "0") state.showPlaceLabels = false;
  const placeLabelOpacity = optionalNumberParam(params, "labelOpacity");
  if (placeLabelOpacity !== null && placeLabelOpacity >= 0 && placeLabelOpacity <= 100) {
    state.placeLabelOpacity = placeLabelOpacity / 100;
  }
  if (params.get("detail") === "1") state.showDetailMap = true;
  const detailMapOpacity = optionalNumberParam(params, "detailOpacity");
  if (detailMapOpacity !== null && detailMapOpacity >= 0 && detailMapOpacity <= 100) {
    state.detailMapOpacity = detailMapOpacity / 100;
  }
  if (params.get("terrain") === "1") state.showTerrain = true;
  if (["color", "mono"].includes(params.get("terrainStyle"))) state.terrainStyle = params.get("terrainStyle");
  const terrainOpacity = optionalNumberParam(params, "terrainOpacity");
  if (terrainOpacity !== null && terrainOpacity >= 0 && terrainOpacity <= 100) {
    state.terrainOpacity = terrainOpacity / 100;
  }
  if (state.mapMode === "forecast" && /^(hoppo|\d{6})$/.test(params.get("region") || "")) {
    state.regionCode = params.get("region");
    state.regionPinned = true;
  }
  if (state.mapMode !== "recent" && !state.regionPinned && /^\d{8}$/.test(params.get("mesh") || "")) {
    state.meshCode = params.get("mesh");
  }
  if (/^\d{5}$/.test(params.get("station") || "")) state.recentStationId = params.get("station");
  if (state.mapMode === "recent" && (params.has("start") || params.has("end"))) {
    state.recentExplicit = true;
    state.recentStart = params.get("start") || "";
    state.recentEnd = params.get("end") || "";
    state.recentPreset = parseIsoDate(state.recentStart) && parseIsoDate(state.recentEnd)
      ? inferRecentPreset(state.recentStart, state.recentEnd) : "custom";
  }
  const lat = optionalNumberParam(params, "lat");
  const lon = optionalNumberParam(params, "lon");
  const zoom = optionalNumberParam(params, "z");
  return {
    lat,
    lon,
    zoom: zoom === null ? null : Math.min(12, Math.max(4, zoom)),
  };
}

function setFieldDisabled(field, input, disabled) {
  input.disabled = disabled;
  field?.classList.toggle("control-disabled", disabled);
}

function syncMapLayerControls() {
  elements.placeLabelsToggle.checked = state.showPlaceLabels;
  elements.placeLabelOpacity.value = String(Math.round(state.placeLabelOpacity * 100));
  elements.placeLabelOpacityValue.value = `${Math.round(state.placeLabelOpacity * 100)}%`;
  elements.placeLabelOpacity.disabled = !state.showPlaceLabels;
  elements.detailMapToggle.checked = state.showDetailMap;
  elements.detailMapOpacity.value = String(Math.round(state.detailMapOpacity * 100));
  elements.detailMapOpacityValue.value = `${Math.round(state.detailMapOpacity * 100)}%`;
  elements.detailMapOpacity.disabled = !state.showDetailMap;
  elements.terrainToggle.checked = state.showTerrain;
  elements.terrainStyle.value = state.terrainStyle;
  elements.terrainStyle.disabled = !state.showTerrain;
  elements.terrainOpacity.value = String(Math.round(state.terrainOpacity * 100));
  elements.terrainOpacityValue.value = `${Math.round(state.terrainOpacity * 100)}%`;
  elements.terrainOpacity.disabled = !state.showTerrain;
}

function observationStatus(end, now = new Date()) {
  const today = todayInJapan(now);
  const yesterday = addDays(today, -1);
  const hour = (now.getUTCHours() + 9) % 24;
  const stale = end < addDays(today, -2) || (end < yesterday && hour >= 18);
  const lines = [formatIsoDate(end) + "まで反映済み"];
  if (end < yesterday) {
    const first = addDays(end, 1);
    const span = (first === yesterday ? "" : formatIsoDate(first) + "〜") + formatIsoDate(yesterday);
    lines.push(span + (stale ? "は更新遅延" : "は更新待ち"));
  }
  if (end < today) lines.push(formatIsoDate(today) + "は観測中");
  return { stale, lines };
}

function showPeriod(end, days) {
  const start = addDays(end, 1 - days);
  if (!Number.isInteger(days) || days < 1 || days > 93 || end > todayInJapan() || start < store.recentTemperatureRange().start) return;
  Object.assign(state, { recentExplicit: true, recentStart: start, recentEnd: end,
    recentPreset: inferRecentPreset(start, end), fromForecast: "" });
  updateRecentTemperature();
}

function applyRecentControls() {
  const range = store.recentTemperatureRange();
  const dates = store.recentTemperature.dates;
  elements.recentStart.min = range.start;
  elements.recentStart.max = todayInJapan();
  elements.recentEnd.min = range.start;
  elements.recentEnd.max = todayInJapan();
  elements.recentStart.value = state.recentStart;
  elements.recentEnd.value = state.recentEnd;
  document.querySelectorAll("[data-recent-preset]").forEach((button) => {
    button.classList.toggle("active", button.dataset.recentPreset === state.recentPreset);
  });
  const isFiveDay = state.recentResult?.expectedDays === 5
    && !state.recentResult?.unavailableDays;
  elements.recentCenterField.hidden = !isFiveDay;
  elements.recentCenterSlider.min = "2";
  elements.recentCenterSlider.max = String(dates.length - 3);
  const center = state.recentResult?.center || "";
  const centerIndex = dates.indexOf(center);
  if (centerIndex >= 2 && centerIndex <= dates.length - 3) {
    elements.recentCenterSlider.value = String(centerIndex);
  }
  elements.recentCenterLabel.textContent = formatIsoDate(center);
  const status = observationStatus(range.end);
  elements.recentAvailability.hidden = false;
  elements.recentAvailability.classList.toggle("warning", status.stale || !!state.recentProblem);
  elements.recentAvailability.textContent = [state.recentProblem, ...status.lines].filter(Boolean).join("\n");
  const days = state.recentResult?.expectedDays;
  elements.recentLatest.disabled = !!days && state.recentEnd === range.end;
  elements.recentLatest.textContent = days ? "取得済み最終日まで表示" : "取得済みの直近30日を表示";
  elements.recentPrev.disabled = !days || addDays(state.recentStart, -days) < range.start;
  elements.recentNext.disabled = !days || addDays(state.recentEnd, days) > todayInJapan();
  elements.forecastComparisonNote.hidden = !state.fromForecast;
  elements.forecastComparisonNote.textContent = state.fromForecast;
  document.querySelectorAll("[data-metric]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.metric === state.metric);
    btn.setAttribute("aria-pressed", String(btn.dataset.metric === state.metric));
  });
  elements.recentControlNote.textContent = [
    "5日は前後2日を含む計5日で、気象庁の「前3か月間の気温経過」と同じ中心日に合わせます。",
    "初期表示・過去1か月は日本時間の今日を含む直近30日です。",
    "未取得分は埋めず、有効日が指定期間の8割以上ある地点を集計します。任意期間は93日以内です。",
  ].join(" ");
}

function syncElementAvailability() {
  const forecastMode = state.mapMode === "forecast";
  [...elements.elementSelect.options].forEach((option) => {
    option.disabled = forecastMode && !ELEMENT_FALLBACKS[option.value]?.forecastElement;
  });
}

function applyControls() {
  document.querySelectorAll("[data-map-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mapMode === state.mapMode);
  });
  document.querySelectorAll("[data-window]").forEach((button) => {
    button.classList.toggle("active", button.dataset.window === state.window);
  });
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === state.mode);
  });
  document.querySelectorAll("[data-base]").forEach((button) => {
    button.classList.toggle("active", button.dataset.base === state.base);
  });
  elements.elementSelect.value = state.element;
  elements.monthSelect.value = String(state.month);
  elements.climateOpacity.value = String(Math.round(state.climateOpacity * 100));
  elements.forecastToggle.checked = state.forecastVisible && !elements.forecastToggle.disabled;
  elements.forecastProduct.value = state.forecastProduct;
  elements.forecastElement.value = state.element;
  elements.forecastOpacity.value = String(Math.round(state.forecastOpacity * 100));
  syncMapLayerControls();
  syncElementAvailability();
  document.getElementById("windowControls").classList.toggle("muted-control", state.mode === "difference");
  const recent = state.mapMode === "recent";
  const climate = state.mapMode === "climate";
  const forecast = state.mapMode === "forecast";
  elements.climateControlsSection.hidden = !climate;
  elements.climateLegendPanel.hidden = forecast;
  elements.climateControlsHeading.textContent = forecast ? "比較する平年値（1km）" : "気候統計（1km）";
  elements.climateControlsIntro.textContent = forecast
    ? "季節予報と同じ要素の平年分布を比較表示します。予報地域は1kmへ補間しません。"
    : "30年平均の分布と、2つの平均期間の更新差を表示します。";
  elements.forecastControlsSection.hidden = !forecast;
  elements.recentControlsSection.hidden = !recent;
  elements.recentDetailSection.hidden = !recent;
  elements.selectedClimateSection.hidden = !climate;
  if (!climate) elements.pointChartSection.hidden = true;
  elements.selectedForecastSection.hidden = !forecast;
  elements.climateReadingGuide.hidden = !climate;
  elements.forecastReadingGuide.hidden = !forecast;
  elements.recentReadingGuide.hidden = !recent;
  syncExportControls();
  if (recent) applyRecentControls();
}

let savingImage = false;
function syncExportControls() {
  const invalid = (state.mapMode === "recent" && !!state.recentProblem)
    || (state.mapMode === "forecast" && !!state.forecastProblem);
  elements.saveImage.disabled = savingImage || invalid;
  elements.copyLink.disabled = invalid;
}

function forecastUnavailableReason(config, productId, elementData, term, regionCount) {
  if (!config.forecastElement) {
    return `${config.name}に直接対応する季節予報要素はありません。`;
  }
  if (!elementData?.supported) {
    if (elementData?.unavailable_reason === "not_supported_by_dataset") {
      return `${config.name}に対応する季節予報データは更新準備中です。`;
    }
    if (config.forecastElement === "sunshine" && productId === "P3M") {
      return "3か月予報には日照時間の地域確率がありません。";
    }
    return `${PRODUCT_LABELS[productId]}では${config.name}に対応する地域確率を利用できません。`;
  }
  if (!term || regionCount === 0 || elementData.status === "unavailable") {
    if (config.forecastElement === "snowfall") {
      return "現在の発表には降雪量の地域確率がありません（季節限定）。";
    }
    return "現在の発表には、この対象期間の地域確率がありません。";
  }
  return null;
}

function forecastContext(normalize = true) {
  const config = elementConfig();
  const forecastElement = config.forecastElement;
  const product = state.forecastProblem ? null : store.forecastProduct(state.forecastProduct);
  const elementData = product && forecastElement ? store.seasonElement(state.forecastProduct, forecastElement) : null;
  const terms = elementData?.terms || [];
  if (normalize && terms.length && !terms.some((term) => String(term.id) === String(state.forecastTerm))) {
    state.forecastTerm = String(terms[0].id);
  }
  const term = terms.find((candidate) => String(candidate.id) === String(state.forecastTerm)) || null;
  const regionCount = Object.keys(term?.regions || {}).length;
  const labels = forecastClassLabels(forecastElement);
  const forecastName = forecastElement
    ? store.seasonElementMetadata(forecastElement)?.name || config.name
    : config.name;
  const reason = state.forecastProblem || (!product ? "この予報の発表版はまだ収録していません。保存開始前の過去版は復元していません。"
    : forecastUnavailableReason(config, state.forecastProduct, elementData, term, regionCount));
  return {
    config, forecastElement, forecastName, product, elementData, terms, term, regionCount, labels, reason,
    supported: Boolean(forecastElement && elementData?.supported),
    canOverlay: Boolean(state.mapMode === "forecast" && state.forecastVisible && !reason),
  };
}

function updateTermOptions(context) {
  if (!context.terms.length) {
    elements.forecastTerm.innerHTML = "<option value=\"\">対象期間なし</option>";
    setFieldDisabled(elements.forecastTermField, elements.forecastTerm, true);
    return;
  }
  elements.forecastTerm.innerHTML = context.terms.map((term) => {
    const suffix = Object.keys(term.regions || {}).length ? "" : "（未発表）";
    return `<option value="${escapeHtml(term.id)}">${escapeHtml(periodLabel(term))}${suffix}</option>`;
  }).join("");
  elements.forecastTerm.value = String(state.forecastTerm);
  setFieldDisabled(elements.forecastTermField, elements.forecastTerm, false);
}

function legendLabels(config, mode) {
  const explicit = config.labels || config.display_labels;
  if (Array.isArray(explicit) && explicit.length === 3) return explicit;
  if (explicit?.low && explicit?.middle && explicit?.high) {
    return [explicit.low, explicit.middle, explicit.high];
  }
  if (config.low_label && config.middle_label && config.high_label) {
    return [config.low_label, config.middle_label, config.high_label];
  }
  const breaks = config.breaks || [];
  const low = breaks[0] ?? 0;
  const high = breaks.at(-1) ?? 0;
  const middle = mode === "difference"
    ? 0
    : breaks.includes(0) && low < 0 && high > 0
      ? 0
      : breaks[Math.floor(breaks.length / 2)] ?? 0;
  const digits = elementConfig().decimals > 0 && [low, middle, high].some((value) => !Number.isInteger(value)) ? 1 : 0;
  const valueText = (value, signedMode = false) => {
    const prefix = signedMode && value > 0 ? "+" : "";
    return `${prefix}${Number(value).toFixed(digits)}${elementConfig().unit}`;
  };
  return [
    `${valueText(low, mode === "difference")}以下`,
    valueText(middle, mode === "difference"),
    `${valueText(high, mode === "difference")}超`,
  ];
}

function activeRasterLegend() {
  const rasters = store.climateManifest.rasters;
  const period = Number(state.month) === 13 ? "annual" : "monthly";
  const mode = state.mode === "difference" ? "difference" : "absolute";
  return rasters.legends?.[period]?.[mode]
    || (state.mode === "difference" ? rasters.difference_legend : rasters.raw_legend);
}

function niceLegendStep(range, unit, mode) {
  if (unit === "℃" && mode === "absolute" && range >= 20) return 5;
  const target = range / 8;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const fraction = target / magnitude;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return niceFraction * magnitude;
}

function legendValuePosition(value, breaks) {
  const low = breaks[0];
  const high = breaks.at(-1);
  const levels = breaks.length + 1;
  if (value <= low) return 100 * (1 - 1 / levels);
  if (value >= high) return 100 / levels;
  for (let index = 0; index < breaks.length - 1; index += 1) {
    const start = breaks[index];
    const end = breaks[index + 1];
    if (value > end) continue;
    const interval = end === start ? 0 : (value - start) / (end - start);
    const palettePosition = (index + 1 + interval) / levels;
    return (1 - palettePosition) * 100;
  }
  return 0;
}

function formatLegendNumber(value, step, signed) {
  const maximumFractionDigits = Number.isInteger(value) ? 0 : 2;
  const formatted = new Intl.NumberFormat("ja-JP", { maximumFractionDigits }).format(value).replace("-", "−");
  return signed && value > 0 ? `+${formatted}` : formatted;
}

function conciseEndpointLabel(rawLabel, value, step, signed) {
  const label = String(rawLabel || "");
  const prefix = label.includes("以下") ? "≤" : label.includes("超") ? ">" : "";
  return `${prefix}${formatLegendNumber(value, step, signed)}`;
}

function climateLegendTicks(config, mode) {
  const labels = legendLabels(config, mode);
  const breaks = (config.breaks || []).map(Number).filter(Number.isFinite);
  if (breaks.length < 2) {
    return [
      { label: labels[2], position: 0 },
      { label: labels[1], position: 50 },
      { label: labels[0], position: 100 },
    ];
  }
  const low = breaks[0];
  const high = breaks.at(-1);
  const step = niceLegendStep(high - low, elementConfig().unit, mode);
  // Tick marks must fall on real class edges, never inside a uniform band.
  const candidates = [low];
  for (const value of breaks.slice(1, -1)) {
    if (value === 0 || (value - candidates.at(-1) >= step && high - value >= step)) candidates.push(value);
  }
  candidates.push(high);
  const unique = [...new Set(candidates)].map((value) => ({
    value,
    position: legendValuePosition(value, breaks),
  })).sort((a, b) => a.position - b.position);
  const minimumGap = 5.5;
  const ticks = [unique[0]];
  unique.slice(1, -1).forEach((entry) => {
    if (entry.position - ticks.at(-1).position >= minimumGap && unique.at(-1).position - entry.position >= minimumGap) ticks.push(entry);
  });
  ticks.push(unique.at(-1));
  return ticks.map((entry) => ({
    value: entry.value,
    position: entry.position,
    label: entry.value === high
      ? conciseEndpointLabel(labels[2], entry.value, step, mode === "difference")
      : entry.value === low
        ? conciseEndpointLabel(labels[0], entry.value, step, mode === "difference")
        : formatLegendNumber(entry.value, step, mode === "difference"),
  }));
}

function renderClimateLegendTicks(ticks) {
  const nodes = ticks.map((entry) => {
    const tick = document.createElement("span");
    const label = document.createElement("b");
    tick.className = "legend-tick";
    tick.style.setProperty("--position", `${entry.position.toFixed(3)}%`);
    label.textContent = entry.label;
    tick.append(label);
    return tick;
  });
  elements.climateLegendTicks.replaceChildren(...nodes);
}

function updateClimateLegend() {
  const config = activeRasterLegend();
  if (!config?.colors?.length) throw new Error(`凡例がありません: ${state.element}/${state.month}/${state.mode}`);
  const stops = colorBands(config.colors);
  const labels = legendLabels(config, state.mode);
  const title = config.title || (state.mode === "difference" ? "30年平均値の更新差" : elementConfig().name);
  const ticks = climateLegendTicks(config, state.mode);
  elements.climateLegend.style.background = `linear-gradient(to top,${stops})`;
  elements.climateLegendTitle.textContent = title;
  elements.climateLegendUnit.textContent = elementConfig().unit;
  elements.climateLegendPanel.setAttribute("aria-label", `${title}（${elementConfig().unit}）の凡例。${ticks.map((tick) => tick.label).join("、")}`);
  renderClimateLegendTicks(ticks);
  [elements.legendLow.textContent, elements.legendMiddle.textContent, elements.legendHigh.textContent] = labels;
}

function colorBands(colors) {
  return colors.map((color, i) => color + " " + (100 * i / colors.length) + "% " + (100 * (i + 1) / colors.length) + "%").join(",");
}

function recentLegend() {
  if (state.metric === "anomaly") return TEMPERATURE_ANOMALY_LEGEND;
  return {
    title: state.metric === "observedMean" ? "期間平均気温" : "同期間の平年気温", unit: "℃",
    breaks: [-15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35],
    colors: ["#422777","#3655a5","#2985bc","#55b9e3","#a3e2ef","#b6e3b4","#f4eda4","#ffcf6d","#fe974d","#eb573b","#b81c38","#730f3b"],
  };
}

function recentLegendTicks() {
  const { breaks } = recentLegend();
  const values = state.metric === "anomaly" ? [-5,-3,-2,-1,0,1,2,3,5] : breaks;
  return values.map(value => ({
    value, position: legendValuePosition(value, breaks),
    label: (value === breaks[0] ? "≤" : value === breaks.at(-1) ? ">" : "")
      + formatLegendNumber(value, 1, state.metric === "anomaly"),
  }));
}

function updateRecentLegend() {
  const config = recentLegend();
  const stops = colorBands(config.colors);
  const ticks = recentLegendTicks();
  elements.climateLegend.style.background = `linear-gradient(to top,${stops})`;
  elements.climateLegendTitle.textContent = config.title;
  elements.climateLegendUnit.textContent = config.unit;
  elements.climateLegendPanel.setAttribute(
    "aria-label",
    `${config.title}（${config.unit}）の凡例。${ticks.map((tick) => tick.label).join("、")}`,
  );
  renderClimateLegendTicks(ticks);
  elements.legendLow.textContent = ticks.at(0).label + "℃";
  elements.legendMiddle.textContent = "0℃";
  elements.legendHigh.textContent = ticks.at(-1).label + "℃";
}

function climateSubtitle() {
  const config = elementConfig();
  const windowLabel = store.climateManifest.windows.find((entry) => entry.id === state.window)?.label || state.window;
  return state.mode === "difference"
    ? `${config.name}｜${monthLabel()}｜30年平均値の更新差（1996–2025 − 1991–2020）`
    : `${config.name}｜${monthLabel()}｜${windowLabel}`;
}

function mapPrimaryTitle() {
  const config = elementConfig();
  const windowLabel = store.climateManifest.windows.find((entry) => entry.id === state.window)?.label || state.window;
  return state.mode === "difference"
    ? `${config.name}の更新差｜${monthLabel()}｜1996–2025 − 1991–2020`
    : `${config.name}の分布｜${monthLabel()}｜${windowLabel}`;
}

function updateClimateControlNote() {
  const config = elementConfig();
  const definition = [
    config.definition,
    ["203", "610"].includes(state.element) ? config.qualityNote : "",
    state.element === "501" ? "積雪は地形の影響が大きい参考値です。地図で地点を選ぶと推定に使った観測所との距離を確認できます。" : "",
  ].filter(Boolean).join(" ");
  const difference = "更新差は25年間が重なる30年平均同士の差で、30年間の変化量そのものではありません。";
  elements.climateControlNote.textContent = `${definition}${definition ? " " : ""}${difference}`;
}

function updateClimate() {
  if (!["climate", "forecast"].includes(state.mapMode)) return;
  map.setRecentTemperature([], false);
  if (state.mapMode === "forecast") {
    map.setClimateOpacity(0);
    elements.climateLegendPanel.hidden = true;
    map.selectMesh(null, null);
    return;
  }
  const path = store.climateRasterPath(state);
  map.setClimateRaster(path, store.climateManifest.rasters.render, state.climateOpacity, store, state);
  updateClimateLegend();
  updateClimateControlNote();
  renderSelected();
  updateStatus();
  syncUrl();
}

function normalizedSearch(value) {
  return value.normalize("NFKC").replace(/\s+/g, "").replace(/[ぁ-ゖ]/g, ch => String.fromCodePoint(ch.codePointAt(0) + 96));
}

function findPlaces(query, stations, cities) {
  const key = normalizedSearch(query);
  if (!key) return [];
  const candidates = [
    ...stations.map(({ station_id: stationId, name, prefecture: pref, lat, lon }) => ({ stationId, name, pref, lat, lon })),
    ...cities,
  ];
  const score = item => {
    const fields = [item.name, item.pref + item.name, item.kana || "", item.stationId || item.id].map(normalizedSearch);
    if (fields.includes(key)) return 0;
    if (fields.some(field => field.startsWith(key))) return 1;
    return fields.some(field => field.includes(key)) ? 2 : 3;
  };
  return candidates.map(item => ({ item, rank: score(item) })).filter(pair => pair.rank < 3)
    .sort((a,b) => a.rank - b.rank).map(pair => pair.item);
}

function nearestStation(place) {
  let nearest = null;
  const rad = Math.PI / 180;
  for (const station of store.recentTemperature?.stations || []) {
    const a = Math.sin((station.lat - place.lat)*rad/2) ** 2
      + Math.cos(place.lat*rad)*Math.cos(station.lat*rad)*Math.sin((station.lon - place.lon)*rad/2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(a));
    if (!nearest || km < nearest.km) nearest = { station, km };
    if (station.station_id === place.stationId) return { station, km };
  }
  return nearest;
}

let searchSequence = 0;
async function searchLocations() {
  const token = ++searchSequence;
  const key = elements.placeQuery.value.trim();
  elements.placeResults.replaceChildren();
  elements.placeResults.hidden = true;
  elements.searchStatus.hidden = !key;
  if (!key) return;
  elements.searchStatus.textContent = "検索中…";
  let cities = [], error = "";
  try { cities = await store.municipalities(); }
  catch { error = "市区町村を読み込めません。観測地点のみ検索。"; }
  if (token !== searchSequence) return;
  const matches = findPlaces(key, store.recentTemperature.stations, cities);
  elements.searchStatus.textContent = error + (matches.length ? `${matches.length}件${matches.length > 12 ? "のうち先頭12件を表示。地名を絞ってください" : ""}` : "該当なし。市区町村名か観測地点名で検索してください。");
  elements.placeResults.hidden = !matches.length;
  for (const item of matches.slice(0, 12)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${item.name}（${item.pref}）· ${item.stationId ? "観測地点" : "代表点"}`;
    button.addEventListener("click", () => choosePlace(item));
    elements.placeResults.append(button);
  }
}

function rememberPlace(place) {
  state.place = place;
  state.comparing = false;
  if (!place) {
    state.recentStation = state.recentStationId = state.selectedMesh = state.meshCode = null;
    state.regionPinned = false;
    state.regionCode = state.regionName = state.selectedForecast = null;
  }
}

// Preserve the chosen coordinates, not a previous pin or the nearest station's coordinates.
function locateForMode(mode) {
  if (!state.place) return;
  const {lat, lon} = state.place;
  if (mode === "recent") {
    state.recentStationId = nearestStation(state.place)?.station.station_id ?? null;
    state.recentStation = null;
  } else if (mode === "forecast") {
    state.regionPinned = false;
    state.regionCode = state.selectedForecast = null;
  } else {
    state.meshCode = meshCodeFromLatLon(lat, lon);
    state.selectedMesh = null;
  }
}

async function choosePlace(place) {
  searchSequence++;
  elements.placeQuery.value = "";
  elements.placeResults.hidden = elements.searchStatus.hidden = true;
  document.body.classList.remove("settings-open", "detail-collapsed");
  elements.pointDetailPanel.scrollTop = 0;
  rememberPlace(place);
  locateForMode(state.mapMode);
  map.setView(place.lat, place.lon, 9);
  if (state.mapMode === "recent") updateRecentTemperature();
  else if (state.mapMode === "climate") await restoreClimateMesh();
  else {
    state.forecastVisible = true;
    await loadForecastEdition({ fromMesh: true });
  }
  if (state.place !== place) return;
  state.comparing = true;
  renderSelected();
  syncUrl();
}

function stationAnchor(station) {
  return { name: station.name, pref: station.prefecture, stationId: station.station_id, lat: station.lat, lon: station.lon };
}

async function restorePlace() {
  const params = new URLSearchParams(location.search);
  const city = params.get("city");
  const xy = params.get("point")?.split(",").map(Number);
  if (/^\d{6}$/.test(city || "")) {
    try { state.place = (await store.municipalities()).find(item => item.id === city) || null; }
    catch { setNotice("市区町村の代表点を読み込めませんでした", "warn"); }
  }
  if (!state.place && xy?.length === 2 && xy[0] >= 20 && xy[0] < 46 && xy[1] >= 122 && xy[1] < 155) {
    state.place = { lat: xy[0], lon: xy[1] };
  }
  // Old URLs may combine stale selections. An explicit, mode-specific key always wins.
  if (state.mapMode === "recent" && state.recentStationId) {
    const station = store.recentTemperature.stations.find(item => item.station_id === state.recentStationId);
    if (station && (!state.place || nearestStation(state.place)?.station.station_id !== station.station_id)) state.place = stationAnchor(station);
  }
  if (state.mapMode === "climate" && state.meshCode && state.place && meshCodeFromLatLon(state.place.lat, state.place.lon) !== state.meshCode) state.place = null;
  if (state.place && !state.regionPinned) locateForMode(state.mapMode);
  state.comparing = params.get("compare") === "1";
}

function placeName(place) {
  if (place?.name) return `${place.name}${place.id ? "（市区町村の代表点）" : ""}`;
  return place ? `北緯${place.lat.toFixed(3)}° 東経${place.lon.toFixed(3)}°` : "";
}

const comparisonPeriods = new Map();
function comparisonPeriod(end, days) {
  const key = end + "/" + days;
  if (!comparisonPeriods.has(key)) comparisonPeriods.set(key, store.recentTemperaturePeriod(addDays(end, 1 - days), end));
  return comparisonPeriods.get(key);
}

let comparisonSequence = 0;
let lastComparisonKey = "";
let comparisonPending;
function renderComparison() {
  const { place, comparing } = state;
  elements.placeComparison.hidden = !place;
  elements.compareBody.hidden = !place || !comparing;
  elements.compareToggle.setAttribute("aria-expanded", String(Boolean(place && comparing)));
  elements.compareToggle.textContent = comparing ? "気温の比較を閉じる" : "この場所の気温を比べる";
  if (!place || !comparing) {
    comparisonSequence++;
    lastComparisonKey = "";
    return;
  }
  const key = JSON.stringify([place, state.month, state.window]);
  if (key === lastComparisonKey) return comparisonPending;
  lastComparisonKey = key;
  const token = ++comparisonSequence;
  const mesh = meshCodeFromLatLon(place.lat, place.lon);
  const month = state.month <= 12 ? state.month : currentMonth;
  const period = state.window;
  elements.compareTitle.textContent = placeName(place);
  elements.compareClimate.textContent = elements.compareForecast.textContent = "読み込み中…";
  elements.compareRows.replaceChildren();
  const { station, km } = nearestStation(place);
  const end = store.recentTemperatureRange().end;
  elements.compareStation.textContent = `${station.name}（${station.prefecture}）${km > 0.05 ? ` · 約${km.toFixed(1)}km先` : ""}\n${formatIsoDate(end)}まで · 有効日8割以上`;
  for (const days of [7, 30, 90]) {
    const result = comparisonPeriod(end, days);
    const point = result.points.find(p => p.stationId === station.station_id);
    const tr = document.createElement("tr");
    for (const text of [`${days}日`, point?.observedMeanText, point?.normalMeanText, point?.anomalyText]) {
      const td = document.createElement("td");
      td.textContent = text ?? "—";
      tr.append(td);
    }
    elements.compareRows.append(tr);
  }
  const describe = async (node, read) => {
    try {
      const text = await read();
      if (token === comparisonSequence) node.textContent = text;
    } catch {
      if (token === comparisonSequence) node.textContent = "読み込めません。比較を開き直してください。";
    }
  };
  comparisonPending = Promise.all([
    describe(elements.compareClimate, async () => {
      await store.loadElement("201");
      const record = await store.meshRecord(mesh, "201");
      const value = record?.values[period]?.[month];
      return Number.isFinite(value)
        ? `${month}月の平均気温 ${value.toFixed(2)}℃\n${period.replace("_","–")}年 · 独自算出 ${mesh}`
        : "この場所には1kmデータがありません";
    }),
    describe(elements.compareForecast, async () => {
      await store.ensureSeason();
      const product = store.seasonLatest.products.P1M;
      const term = product?.elements.temperature.terms.find(t => t.id === "0");
      const code = store.latestRegion(place.lat, place.lon)?.properties.code;
      const region = term?.regions[code];
      if (!region) return "この場所の予報はありません";
      const latest = effectiveForecastStatus(product, "P1M", term, region) === "available";
      const [low, normal, high] = region.probabilities;
      return `${latest ? "" : "更新待ち・過去の発表\n"}${region.forecast_region_name} · ${formatJst(product.report_datetime)}発表\n${formatJst(term.start, false)}〜${formatJst(term.end, false)}\n低い ${low}%　平年並 ${normal}%　高い ${high}%`;
    }),
  ]);
  return comparisonPending;
}

let snowSequence = 0;
async function renderSnow(record) {
  const token = ++snowSequence;
  const node = elements.snowSupport;
  node.hidden = state.element !== "501" || !record;
  if (node.hidden) return;
  node.textContent = "推定に使った観測所を確認中…";
  node.classList.remove("warning");
  try {
    const support = await store.snowSupport();
    if (token !== snowSequence) return;
    const { centerLat, centerLon } = meshBounds(record.meshCode);
    const lat = Number(centerLat.toFixed(6)), lon = Number(centerLon.toFixed(6));
    const descriptions = [state.window, state.window === OLD_WINDOW ? NEW_WINDOW : OLD_WINDOW].map(w => {
      const list = support.windows[w][state.month - 1].map(index => {
        const s = support.stations[index];
        const km = 111 * Math.hypot(s.lat - lat, (s.lon - lon) * Math.cos(37*Math.PI/180));
        return { km, name: s.name };
      }).sort((a,b) => a.km - b.km);
      const first = list[0];
      return { ...first, text: `${w.replace("_","–")}年　${first.name} 約${first.km.toFixed(1)}km` };
    });
    const far = descriptions.some(d => d.km >= 20);
    node.classList.toggle("warning", far);
    const lines = ["推定に使った最寄りの観測所（概算）", ...descriptions.map(d => d.text)];
    if (state.month === 13) {
      const peak = Math.max(...Array.from({length:12}, (_,i) => record.values[state.window][i+1]));
      lines.push(`年値は全月が有効な観測所の月平均の最大を別に内挿。ここでの月別最大は${peak.toFixed(2)}cm（${state.window.replace("_","–")}年）。`);
    }
    if (far) lines.push("最寄りの観測所まで20km以上ある期間があります。地形や標高で積雪が変わるため参考値です。");
    node.textContent = lines.join("\n");
  } catch {
    if (token === snowSequence) node.textContent = "観測所までの距離を確認できません。積雪の推定値は参考としてご覧ください。";
  }
}

function forecastWindow(context, range = store.recentTemperatureRange()) {
  const { term, canOverlay } = context;
  if (!canOverlay || !term || !range) return { reason: "対象期間のある予報を表示してください。" };
  const regional = state.forecastProduct === "WARM" && term.id === "1";
  if (regional && (!state.selectedForecast || !state.regionPinned)) return {reason: "梅雨の時期は地域ごとに異なります。地図で予報地域を固定してください。"};
  const region = state.regionPinned && state.selectedForecast;
  const start = todayInJapan(new Date(region?.start || term.start));
  const end = todayInJapan(new Date(region?.end || term.end));
  if (start < range.start) return {reason: `実況の保存範囲外です（${formatIsoDate(range.start)}以降）。`};
  if (end > range.end) return {reason: `期間全体の実況は${formatIsoDate(end)}分の反映後に表示できます。`};
  const days = inclusiveDayCount(start, end);
  if (days < 1 || days > 93) return {reason: "実況は1〜93日間の範囲で表示できます。"};
  return {start, end};
}

function renderForecastLink(context) {
  const {reason} = forecastWindow(context);
  elements.forecastRecent.disabled = Boolean(reason);
  elements.forecastRecentNote.textContent = reason || "同期間の気温平年差を地点別に表示します。地域予報の的中判定はできません。";
}

async function openForecastPeriod() {
  const context = forecastContext(false);
  const {start, end, reason} = forecastWindow(context);
  if (reason) return;
  Object.assign(state, { recentStart: start, recentEnd: end, recentExplicit: true, metric: "anomaly",
    recentPreset: inferRecentPreset(start, end), fromForecast: `${formatJst(context.product.report_datetime)}発表の${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}と同じ期間です。表示は各地点の気温平年差です。地域予報の的中判定には使えません。` });
  document.body.classList.remove("settings-open");
  await switchMapMode("recent");
  setNotice("予報と同じ期間の気温平年差を表示しています。地域予報の的中判定ではありません。");
}

function changeMetric(metric) {
  if (!Object.hasOwn(METRICS, metric)) return;
  state.metric = metric;
  updateRecentTemperature();
}

function renderRecentSelection() {
  renderComparison();
  const point = state.recentStation;
  elements.recentUnpin.hidden = !point && !state.place;
  elements.recentPrimaryLabel.textContent = METRICS[state.metric];
  elements.observedLabel.textContent = state.metric === "observedMean" ? "平年差" : "期間平均";
  elements.normalLabel.textContent = state.metric === "normalMean" ? "平年差" : "同期間の平年";
  document.body.classList.toggle("has-selection", Boolean(point || state.place));
  document.body.classList.remove("has-preview");
  syncDetailToggle();
  if (!point) {
    elements.recentStationId.textContent = "地点を選択";
    elements.recentStationName.textContent = state.place
      ? placeName(state.place) + " · 最寄りの観測地点はこの期間の有効値なし"
      : "地図の四角に触れると値を確認できます";
    elements.recentAnomalyValue.textContent = "--";
    elements.recentPeriodLabel.textContent = recentPeriodText();
    elements.recentObservedMean.textContent = "--";
    elements.recentNormalMean.textContent = "--";
    elements.recentValidDays.textContent = "--";
    elements.recentStationNote.textContent = "地点値を色分けしたMAPです。観測地点間を面的に補間していません。";
    return;
  }
  elements.recentStationId.textContent = [
    state.place && !state.place.stationId ? `${state.place.name || "選択位置"}から約${nearestStation(state.place).km.toFixed(1)}km` : "",
    `観測所 ${point.stationId}`,
    point.stationType === "amedas" ? "アメダス" : "気象台等",
    `標高 ${point.elevationM.toFixed(1)}m`,
  ].filter(Boolean).join("｜");
  elements.recentStationName.textContent = point.name;
  elements.recentAnomalyValue.textContent = point[state.metric + "Text"];
  elements.recentPeriodLabel.textContent = recentPeriodText();
  elements.recentObservedMean.textContent = state.metric === "observedMean" ? point.anomalyText : point.observedMeanText;
  elements.recentNormalMean.textContent = state.metric === "normalMean" ? point.anomalyText : point.normalMeanText;
  elements.recentValidDays.textContent = `${point.validDays}/${point.expectedDays}日`;
  elements.recentStationNote.textContent = point.normalMethod === "official_daily_full_period"
    ? "平年側は気象庁の日別平年値を対象5日間で平均した独自集計。地点間は補間していません。"
    : "日別平年値を指定期間で平均した独自集計値。地点間は補間していません。";
}

function selectRecentStation(point, pan = false) {
  if (state.mapMode !== "recent") return;
  if (Number.isFinite(point.lat)) rememberPlace({ name: point.name, stationId: point.stationId, lat: point.lat, lon: point.lon });
  state.recentStation = point;
  state.recentStationId = point.stationId;
  map.selectRecentStation(point.stationId, pan);
  document.body.classList.remove("settings-open");
  renderRecentSelection();
  syncUrl();
}

function clearRecentSelection() {
  if (!state.recentStation && !state.place) return;
  rememberPlace(null);
  state.recentStation = null;
  state.recentStationId = null;
  map.selectRecentStation(null);
  renderRecentSelection();
  syncUrl();
}

function setRecentPreset(preset) {
  const range = store.recentTemperatureRange();
  const end = todayInJapan();
  state.fromForecast = "";
  state.recentPreset = preset;
  state.recentExplicit = true;
  if (preset === "5day") {
    state.recentStart = addDays(range.latestCenter, -2);
    state.recentEnd = addDays(range.latestCenter, 2);
  } else if (preset === "7day") {
    state.recentStart = addDays(end, -6);
    state.recentEnd = end;
  } else if (preset === "dekad") {
    const parsed = parseIsoDate(end);
    const day = parsed.getUTCDate();
    const startDay = day <= 10 ? 1 : day <= 20 ? 11 : 21;
    state.recentStart = `${end.slice(0, 8)}${String(startDay).padStart(2, "0")}`;
    state.recentEnd = end;
  } else if (preset === "month") {
    state.recentStart = addDays(end, -29);
    state.recentEnd = end;
  } else if (preset === "90day") {
    state.recentStart = addDays(end, -89);
    state.recentEnd = end;
  }
  updateRecentTemperature();
}

function updateRecentTemperature() {
  if (state.mapMode !== "recent") return;
  state.recentProblem = "";
  let result;
  try {
    result = store.recentTemperaturePeriod(state.recentStart, state.recentEnd);
  } catch (error) {
    const range = store.recentTemperatureRange();
    state.recentProblem = parseIsoDate(state.recentStart) && state.recentStart < range.start
      ? `指定期間は保存範囲外です。${formatIsoDate(range.start)}以降を選んでください。`
      : `指定期間を表示できません。${error.message}。`;
    state.recentResult = null;
    state.recentStation = null;
    state.recentPreset = "custom";
    map.selectMesh(null, null);
    map.setClimateOpacity(0);
    map.setSeasonOverlay(store.regions, null, false);
    map.setRecentTemperature([], false);
    elements.seasonLegend.hidden = true;
    applyControls();
    elements.climateLegendPanel.hidden = true;
    renderRecentSelection();
    updateStatus();
    syncUrl();
    return;
  }
  state.recentResult = result;
  if (state.recentStationId) {
    state.recentStation = result.points.find(
      (point) => point.stationId === state.recentStationId,
    ) || null;
    if (!state.recentStation && !state.place) state.recentStationId = null;
  }
  clearPreview({ render: false });
  map.selectMesh(null, null);
  map.setClimateOpacity(0);
  map.setSeasonOverlay(store.regions, null, false);
  const legend = recentLegend();
  map.setRecentTemperature(result.points.map(point => ({ ...point, mapValue: point[state.metric], mapLegend: legend })), true);
  map.selectRecentStation(state.recentStation?.stationId || null);
  updateRecentLegend();
  elements.seasonLegend.hidden = true;
  applyControls();
  renderRecentSelection();
  updateStatus();
  syncUrl();
  if (!result.points.length) {
    setNotice("指定期間に有効日数8割以上の地点がありません。未取得の日を含め、データ状況を確認してください。", "warn");
  }
}

async function switchMapMode(mode) {
  if (!["climate", "recent", "forecast"].includes(mode) || mode === state.mapMode) return;
  ++selectionSequence;
  selectionPending = false;
  elementRequest++;
  elements.elementSelect.disabled = false;
  setLoading(false);
  if (!state.regionPinned && state.mapMode === "forecast") clearForecastSelection();
  if (state.mapMode === "forecast") {
    forecastRequest++;
  }
  if (state.mapMode === "forecast" && !state.place && state.regionPinned) {
    state.recentStationId = state.recentStation = state.meshCode = state.selectedMesh = null;
  }
  state.mapMode = mode;
  locateForMode(mode);
  document.body.classList.toggle("recent-view", mode === "recent");
  document.body.classList.toggle("forecast-view", mode === "forecast");
  elements.sourceStatus.title = mode === "recent"
    ? "気象台等とアメダスの全国観測地点値。地点間は補間していません。"
    : mode === "forecast"
      ? "気象庁が発表した地域単位の季節予報です。"
      : "全国表示用ラスターは描画縮約。地点値は全387,717メッシュを保持した要素別バイナリから参照します。";
  clearPreview({ render: false });
  if (mode === "recent") {
    updateRecentTemperature();
  } else {
    map.setRecentTemperature([], false);
    if (mode === "forecast") {
      state.forecastVisible = true;
      applyControls();
      updateClimate();
      await loadForecastEdition({ fromMesh: true });
      return;
    }
    renderSelected();
    applyControls();
    updateClimate();
    updateForecast();
    if (state.meshCode) {
      if (state.selectedMesh?.elementCode === state.element) map.selectMesh(state.meshCode, meshBounds(state.meshCode));
      else await restoreClimateMesh();
    }
  }
}

function updateForecastClassLabels(labels) {
  [elements.seasonClassBelow.textContent, elements.seasonClassNormal.textContent, elements.seasonClassAbove.textContent] = labels;
  [elements.probabilityBelowLabel.textContent, elements.probabilityNormalLabel.textContent, elements.probabilityAboveLabel.textContent] = labels;
}

function updateForecast() {
  if (state.mapMode !== "forecast") {
    map.setSeasonOverlay(store.regions, null, false);
    elements.seasonLegend.hidden = true;
    return;
  }
  const context = forecastContext(true);
  const editions = store.forecastEditions(state.forecastProduct);
  elements.forecastEdition.innerHTML = '<option value="latest">最新の発表</option>' + editions.map((entry) =>
    `<option value="${escapeHtml(entry.id)}">${escapeHtml(formatJst(entry.report_datetime))} 発表</option>`).join("");
  if (state.forecastEdition !== "latest" && !editions.some(entry => entry.id === state.forecastEdition)) {
    elements.forecastEdition.innerHTML += `<option value="${escapeHtml(state.forecastEdition)}" disabled>指定の発表版</option>`;
  }
  elements.forecastEdition.value = state.forecastEdition;
  const past = state.forecastEdition !== "latest";
  elements.forecastEditionNote.textContent = state.forecastProblem || (past
    ? `過去の発表です。現在の予報ではありません。発表 ${formatJst(context.product?.report_datetime)}`
    : context.product ? `発表 ${formatJst(context.product.report_datetime)}｜履歴は発表日から1年間（収録済みの版のみ）` : "未収録：今後の発表から順次保存します。");
  updateTermOptions(context);
  updateForecastClassLabels(context.labels);
  state.selectedForecast = null;
  if (state.regionCode && context.canOverlay) {
    const feature = store.regions.features.find(candidate => candidate.properties.code === state.regionCode);
    state.regionName = feature?.properties.name || null;
    state.selectedForecast = context.term.regions?.[state.regionCode] || null;
  }
  map.setSeasonOverlay(
    store.regions,
    context.term,
    context.canOverlay,
    state.forecastOpacity,
    context.labels,
  );

  Object.keys(PRODUCT_LABELS).forEach((productId) => {
    const option = elements.forecastProduct.querySelector(`option[value="${productId}"]`);
    if (option) option.disabled = false;
  });
  elements.forecastProduct.value = state.forecastProduct;
  setFieldDisabled(elements.forecastProductField, elements.forecastProduct, false);
  elements.forecastElement.disabled = Boolean(state.forecastProblem);
  [...elements.forecastElement.options].forEach((option) => {
    const key = ELEMENT_FALLBACKS[option.value]?.forecastElement;
    option.disabled = Boolean(context.product && !store.seasonElement(state.forecastProduct, key)?.supported);
  });
  elements.forecastToggle.disabled = Boolean(context.reason);
  elements.forecastOpacity.disabled = !context.canOverlay;
  elements.forecastOpacityField.classList.toggle("control-disabled", !context.canOverlay);
  elements.forecastControlNote.textContent = context.reason
    || "色は地域内で最も確率が高い階級。確率値を気候平均へ足したり、1kmへ補間したりしません。";

  const showReason = Boolean(context.reason);
  elements.seasonLegend.hidden = !showReason && !state.forecastVisible;
  elements.seasonKeys.hidden = showReason;
  renderSeasonStatus(context);
  renderForecastLink(context);
  renderSelected();
  updateStatus();
  applyControls();
  syncUrl();
}

function renderSeasonStatus(context) {
  const past = state.forecastEdition !== "latest";
  const effectiveStatus = effectiveForecastStatus(context.product, state.forecastProduct, context.term, state.selectedForecast);
  elements.seasonStatus.innerHTML = context.reason
    ? `<b>${escapeHtml(context.forecastElement ? context.forecastName : context.config.name)}の季節予報</b><span class="unavailable">${escapeHtml(context.reason)}</span>`
    : [
      `<b>${PRODUCT_LABELS[state.forecastProduct]}・${escapeHtml(context.forecastName)}</b>`,
      `<span>${escapeHtml(periodLabel(context.term, state.selectedForecast))}</span>`,
      `<span>発表 ${formatJst(context.product?.report_datetime)}｜${past ? "過去の発表" : effectiveStatus === "available" ? "利用可能" : "更新注意・最新発表をご確認ください"}</span>`,
      `<small>色は最多階級。同率首位は灰色。確率3値は地点詳細で確認。</small>`,
    ].join("");
}

function updateStatus() {
  if (state.mapMode === "recent") {
    const manifest = store.recentTemperatureManifest;
    elements.sourceStatus.textContent = [
      `最近の気温 ${manifest.dataset_id}`,
      `観測 ${formatIsoDate(manifest.observation_start)}〜${formatIsoDate(manifest.observation_end)}`,
      `${manifest.station_count}地点`,
    ].join("｜");
    elements.sourceDetailStatus.textContent = "気象台等とアメダスの全国観測地点値です。未取得分は埋めず、有効日が指定期間の8割以上の地点を集計します。観測地点間は補間していません。";
    if (state.recentProblem) {
      elements.mapInfoPrimary.textContent = state.recentProblem;
      elements.mapInfoSecondary.textContent = "実況値｜期間を選び直してください";
      return;
    }
    elements.mapInfoPrimary.textContent = `${recentLegend().title}｜${recentPeriodText()}`;
    elements.mapInfoSecondary.textContent = `${state.recentResult?.points.length || 0}/${manifest.station_count}地点｜1991–2020平年値`
      + (state.recentResult?.unavailableDays ? `｜${observationStatus(manifest.observation_end).lines.join("・")}` : "");
    return;
  }
  if (state.mapMode === "climate") {
    elements.sourceStatus.textContent = `気候データ ${store.climateManifest.dataset_id}｜${store.climateManifest.mesh_count.toLocaleString("ja-JP")}メッシュ`;
    elements.sourceDetailStatus.textContent = "30年平均を独自算出・独自内挿した1km面です。季節予報は予測値モードで表示します。";
    elements.mapInfoPrimary.textContent = mapPrimaryTitle();
    elements.mapInfoSecondary.textContent = "平年値モード｜1km気候統計";
    return;
  }
  const context = forecastContext(false);
  elements.sourceStatus.textContent = `${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}｜発表 ${formatJst(context.product?.report_datetime)}`;
  elements.sourceDetailStatus.textContent = "気象庁の発表値・地域区分を保ち、Nature Wx Labが独自に地図化しています。発表日と対象期間を確認してください。";
  const forecastTitle = context.canOverlay
    ? `${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}｜${periodLabel(context.term, state.selectedForecast)}`
    : context.reason
      ? `${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}｜表示なし`
      : `${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}｜OFF`;
  elements.mapInfoPrimary.textContent = forecastTitle;
  elements.mapInfoSecondary.textContent = state.forecastProblem || `${state.forecastEdition !== "latest" ? "過去の発表｜" : ""}発表 ${formatJst(context.product?.report_datetime)}｜気象庁・地域確率`;
}

function clearForecastSelection() {
  state.regionPinned = false;
  state.regionCode = null;
  state.regionName = null;
  state.selectedForecast = null;
  if (state.mapMode === "forecast") renderSelected();
  if (state.mapMode === "forecast" && state.forecastProduct === "WARM") refreshRegionalPeriod();
}

function refreshRegionalPeriod() {
  const context = forecastContext(false);
  if (context.term?.id === "1") {
    renderSeasonStatus(context);
    updateStatus();
  }
}

function selectForecastRegion(lat, lon, pinned = true, class15Code = null) {
  const context = forecastContext(false);
  if (!context.canOverlay) return;
  const feature = class15Code
    ? store.regions.features.find(candidate => candidate.properties.code === class15Code)
    : store.regionAtLatLon(lat, lon);
  state.regionCode = feature?.properties.code || null;
  state.regionName = feature?.properties.name || null;
  state.regionPinned = pinned && Boolean(feature);
  state.selectedForecast = context.term.regions[state.regionCode] || null;
  if (pinned) {
    rememberPlace(feature ? { lat, lon } : null);
    document.body.classList.remove("settings-open");
  }
  renderForecastLink(context);
  renderSelected();
  if (state.forecastProduct === "WARM") refreshRegionalPeriod();
  if (pinned) syncUrl();
}

let forecastRequest = 0;
async function loadForecastEdition({ fromMesh = false } = {}) {
  const request = ++forecastRequest;
  elementRequest++;
  elements.elementSelect.disabled = false;
  const { forecastProduct: product, forecastEdition: edition } = state;
  state.forecastProblem = "発表版を読み込んでいます";
  setLoading(true, state.forecastProblem);
  updateForecast();
  try {
    if (!await store.useForecastEdition(product, edition) || request !== forecastRequest) return;
    const selected = store.forecastProduct(product);
    if (!elementConfig().forecastElement || (selected && !store.seasonElement(product, elementConfig().forecastElement)?.supported)) {
      await store.setElement("201", () => request === forecastRequest);
      if (request !== forecastRequest) return;
      state.element = "201";
      populateMonths();
    }
    if (state.regionPinned && state.place && store.regionAtLatLon(state.place.lat, state.place.lon)?.properties.code !== state.regionCode) {
      state.place = null;
    }
    if (fromMesh && !state.regionPinned && (state.place || state.meshCode)) {
      const bounds = state.place || meshBounds(state.meshCode);
      const feature = store.regionAtLatLon(bounds.lat ?? bounds.centerLat, bounds.lon ?? bounds.centerLon);
      state.regionCode = feature?.properties.code || null;
      state.regionPinned = Boolean(state.regionCode);
    }
    state.forecastProblem = "";
  } catch (error) {
    if (request !== forecastRequest) return;
    const missing = error.message.includes("保存期間外");
    state.forecastProblem = missing ? error.message : "発表版を読み込めません。別の発表を選ぶか、再読み込みしてください。";
  } finally {
    if (request === forecastRequest) {
      setLoading(false);
      updateForecast();
    }
  }
}

async function restoreClimateMesh() {
  const bounds = meshBounds(state.meshCode);
  await selectAtLatLon(bounds.centerLat, bounds.centerLon, { quiet: true });
}

let selectionSequence = 0;
let selectionPending = false;

async function selectAtLatLon(lat, lon, options = {}) {
  if (state.mapMode === "forecast") { selectForecastRegion(lat, lon); return; }
  const code = meshCodeFromLatLon(lat, lon);
  if (!code) return;
  const sequence = ++selectionSequence;
  selectionPending = true;
  clearPreview({ render: false });
  setNotice(`1kmメッシュ ${code} を確認中…`);
  const requestedElement = state.element;
  let record;
  try {
    record = await store.meshRecord(code, requestedElement);
  } catch (error) {
    if (sequence === selectionSequence) {
      selectionPending = false;
      setNotice(`地点値を取得できませんでした: ${error.message}`, "error");
    }
    return;
  }
  if (sequence !== selectionSequence || requestedElement !== state.element) return;
  selectionPending = false;
  if (!record) {
    if (!state.selectedMesh) {
      state.meshCode = null;
      map.selectMesh(null, null);
      renderSelected();
      syncUrl();
    }
    setNotice("この1kmメッシュには気候値がありません（海域など）", "warn");
    return;
  }
  if (!options.quiet || !state.place) {
    const compare = Boolean(options.quiet && state.comparing);
    rememberPlace({lat, lon});
    state.comparing = compare;
  }
  state.meshCode = code;
  state.selectedMesh = record;
  document.body.classList.remove("settings-open");
  map.selectMesh(code, meshBounds(code), options.pan === true);
  renderSelected();
  syncUrl();
  if (!options.quiet) setNotice(`1kmメッシュ ${code} を固定しました`, "ok");
}

function clearPinnedSelection() {
  rememberPlace(null);
  selectionSequence += 1;
  selectionPending = false;
  clearPreview({ render: false });
  state.meshCode = null;
  state.selectedMesh = null;
  map.selectMesh(null, null);
  renderSelected();
  syncUrl();
  setNotice("地点の固定を解除しました", "ok");
}

function renderSelected() {
  if (state.mapMode === "recent") {
    renderRecentSelection();
    return;
  }
  renderComparison();
  if (state.mapMode === "forecast") {
    document.body.classList.toggle("has-selection", Boolean(state.regionCode || state.place));
    document.body.classList.remove("has-preview");
    syncDetailToggle();
    elements.pointChartSection.hidden = true;
    elements.forecastUnpin.hidden = !state.regionPinned && !state.place;
    const context = forecastContext(false);
    const forecast = context.canOverlay ? context.term?.regions?.[state.regionCode] : null;
    elements.forecastRegion.textContent = forecast?.forecast_region_name || context.reason
      || (!state.forecastVisible ? "地域表示はオフです" : state.regionCode ? "この地域は発表なし" : "地図に触れると地域の確率を表示します");
    elements.forecastPeriod.textContent = periodLabel(context.term, forecast);
    [elements.probabilityBelow, elements.probabilityNormal, elements.probabilityAbove].forEach((element, index) => { element.textContent = forecast ? `${forecast.probabilities[index]}%` : "--"; });
    elements.forecastNote.textContent = forecast ? `${forecastLeadLabel(forecast.probabilities, context.labels)}。気象庁発表の地域全体の確率です。` : "予報が発表されていない地域には値を表示しません。";
    return;
  }
  const pinnedRecord = state.selectedMesh?.elementCode === state.element ? state.selectedMesh : null;
  const preview = !pinnedRecord && state.preview?.elementCode === state.element ? state.preview : null;
  const selection = pinnedRecord
    ? { kind: "pinned", status: "ready", record: pinnedRecord, meshCode: pinnedRecord.meshCode }
    : preview ? { kind: "preview", ...preview } : null;
  const record = selection?.record || null;
  renderSnow(record);
  document.body.classList.toggle("has-selection", Boolean(pinnedRecord || state.place));
  document.body.classList.toggle("has-preview", Boolean(preview));
  syncDetailToggle();
  elements.pointUnpin.hidden = selection?.kind !== "pinned" && !state.place;
  elements.pointChartSection.hidden = selection?.kind !== "pinned" || !record;

  if (!selection) {
    elements.pointState.dataset.state = "idle";
    elements.pointState.textContent = state.place ? "選択位置" : "カーソルで確認・クリックで固定";
    elements.meshCode.textContent = "地点未選択";
    elements.meshValue.textContent = "--";
    elements.meshPeriod.textContent = state.place ? "この位置の1kmデータは表示できません" : "地図上のカーソル位置を表示します";
    elements.meshCoords.textContent = "海域には値を表示しません";
    elements.windowOldValue.textContent = "--";
    elements.windowNewValue.textContent = "--";
    elements.differenceValue.textContent = "--";
  } else if (!record) {
    elements.pointState.dataset.state = "preview";
    elements.pointState.textContent = "カーソル位置（プレビュー）";
    elements.meshCode.textContent = `1kmメッシュ ${selection.meshCode}`;
    elements.meshValue.textContent = "--";
    elements.meshPeriod.textContent = selection.status === "error" ? "地点値を取得できませんでした" : "このメッシュには気候値がありません";
    elements.meshCoords.textContent = "海域など、地点参照データのない場所です";
    elements.windowOldValue.textContent = "--";
    elements.windowNewValue.textContent = "--";
    elements.differenceValue.textContent = "--";
  } else {
    const oldValue = record.values[OLD_WINDOW]?.[state.month];
    const newValue = record.values[NEW_WINDOW]?.[state.month];
    elements.pointState.dataset.state = selection.kind;
    elements.pointState.textContent = selection.kind === "pinned" ? "選択地点（固定）" : "カーソル位置（プレビュー）";
    elements.meshCode.textContent = `1kmメッシュ ${record.meshCode}`;
    elements.meshValue.textContent = formatClimateValue(selectedValue(record), state.mode === "difference");
    elements.meshPeriod.textContent = climateSubtitle();
    elements.meshCoords.textContent = `中心 ${record.centerLat.toFixed(4)}°N, ${record.centerLon.toFixed(4)}°E｜独自算出・独自内挿`;
    elements.windowOldValue.textContent = formatClimateValue(oldValue);
    elements.windowNewValue.textContent = formatClimateValue(newValue);
    elements.differenceValue.textContent = Number.isFinite(oldValue) && Number.isFinite(newValue)
      ? formatClimateValue(newValue - oldValue, true)
      : "--";
    if (selection.kind === "pinned") renderMonthlyChart(record);
  }

}

const HOVER_INTERVAL_MS = 100;
let hoverTimer = null;
let hoverSequence = 0;
let hoverLastStarted = 0;
let pendingHover = null;
let latestHoverKey = null;

function supportsLivePreview() {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

function queueHover() {
  if (hoverTimer !== null || !pendingHover) return;
  const delay = Math.max(0, HOVER_INTERVAL_MS - (performance.now() - hoverLastStarted));
  hoverTimer = setTimeout(processHover, delay);
}

async function processHover() {
  hoverTimer = null;
  const request = pendingHover;
  pendingHover = null;
  if (!request) return;
  hoverLastStarted = performance.now();
  let record = null;
  let status = "empty";
  try {
    record = await store.meshRecord(request.meshCode, request.elementCode);
    status = record ? "ready" : "empty";
  } catch {
    status = "error";
  }
  if (request.sequence === hoverSequence && request.elementCode === state.element && !state.selectedMesh) {
    state.preview = { ...request, status, record };
    renderSelected();
  }
  queueHover();
}

function scheduleHover(latlng) {
  if (!state.initialized || state.selectedMesh || state.place || selectionPending || !supportsLivePreview()) {
    if (state.preview) clearPreview();
    return;
  }
  const code = meshCodeFromLatLon(latlng.lat, latlng.lng);
  if (!code) {
    clearPreview();
    return;
  }
  const key = `${state.element}:${code}`;
  if (key === latestHoverKey) return;
  latestHoverKey = key;
  const sequence = ++hoverSequence;
  pendingHover = {
    sequence,
    elementCode: state.element,
    meshCode: code,
    lat: latlng.lat,
    lon: latlng.lng,
  };
  queueHover();
}

function clearPreview({ render = true } = {}) {
  if (hoverTimer !== null) clearTimeout(hoverTimer);
  hoverTimer = null;
  pendingHover = null;
  latestHoverKey = null;
  hoverSequence += 1;
  const hadPreview = Boolean(state.preview);
  state.preview = null;
  if (render && hadPreview) renderSelected();
}

function buildUrl({ share = false } = {}) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("view", state.mapMode);
  url.searchParams.set("element", state.element);
  url.searchParams.set("window", state.window);
  url.searchParams.set("month", state.month);
  url.searchParams.set("mode", state.mode);
  if (state.mapMode === "forecast") {
    url.searchParams.set("forecast", state.forecastProduct);
    const edition = share && state.forecastEdition === "latest"
      ? store.latestEditionId(state.forecastProduct) : state.forecastEdition;
    if (edition && edition !== "latest") url.searchParams.set("edition", edition);
    url.searchParams.set("term", state.forecastTerm);
    url.searchParams.set("overlay", state.forecastVisible ? "on" : "off");
    if (state.regionPinned && state.regionCode) url.searchParams.set("region", state.regionCode);
  }
  url.searchParams.set("cop", Math.round(state.climateOpacity * 100));
  url.searchParams.set("fop", Math.round(state.forecastOpacity * 100));
  url.searchParams.set("base", state.base);
  url.searchParams.set("labels", state.showPlaceLabels ? "1" : "0");
  url.searchParams.set("labelOpacity", Math.round(state.placeLabelOpacity * 100));
  url.searchParams.set("detail", state.showDetailMap ? "1" : "0");
  url.searchParams.set("detailOpacity", Math.round(state.detailMapOpacity * 100));
  url.searchParams.set("terrain", state.showTerrain ? "1" : "0");
  url.searchParams.set("terrainStyle", state.terrainStyle);
  url.searchParams.set("terrainOpacity", Math.round(state.terrainOpacity * 100));
  if (state.mapMode === "recent") {
    // A normal reload follows the current day. A copied link fixes the viewed dates.
    if (share || state.recentExplicit) {
      url.searchParams.set("start", state.recentStart);
      url.searchParams.set("end", state.recentEnd);
    }
    if (state.metric !== "anomaly") url.searchParams.set("metric", state.metric);
    if (state.recentStationId) url.searchParams.set("station", state.recentStationId);
  }
  if (state.place) {
    if (state.place.id) url.searchParams.set("city", state.place.id);
    else if (!state.place.stationId || state.mapMode !== "recent") url.searchParams.set("point", [state.place.lat, state.place.lon].join(","));
    if (state.comparing) url.searchParams.set("compare", "1");
  }
  const view = map.viewState();
  url.searchParams.set("z", view.zoom);
  if (state.mapMode === "climate" && state.meshCode) url.searchParams.set("mesh", state.meshCode);
  url.searchParams.set("lat", view.lat.toFixed(3));
  url.searchParams.set("lon", view.lon.toFixed(3));
  return url;
}

function syncUrl() {
  if (!state.initialized) return;
  history.replaceState(null, "", buildUrl());
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const result = document.execCommand("copy");
    area.remove();
    return result;
  }
}

let elementRequest = 0;
async function switchElement(code) {
  const request = ++elementRequest;
  if (String(code) === state.element) {
    elements.elementSelect.disabled = false;
    setLoading(false);
    return;
  }
  const previousMesh = state.mapMode === "climate" && state.meshCode;
  elements.elementSelect.disabled = true;
  setLoading(true, "気候要素を切り替えています");
  selectionSequence += 1;
  selectionPending = false;
  clearPreview();
  try {
    await store.setElement(code, () => request === elementRequest);
    if (request !== elementRequest) return;
    state.element = String(code);
    state.selectedMesh = null;
    if (!elementConfig().forecastElement) state.forecastVisible = false;
    populateMonths();
    applyControls();
    updateClimate();
    updateForecast();
    if (previousMesh && state.mapMode === "climate") await restoreClimateMesh();
    if (request !== elementRequest) return;
    setNotice(`${elementConfig().name}へ切り替えました`, "ok");
  } catch (error) {
    if (request !== elementRequest) return;
    console.error(error);
    setNotice(`要素を切り替えられませんでした: ${error.message}`, "error");
    applyControls();
  } finally {
    if (request === elementRequest) {
      elements.elementSelect.disabled = false;
      setLoading(false);
    }
  }
}

let recentSliderFrame = null;

function syncDetailToggle() {
  const expanded = getComputedStyle(elements.pointDetailPanel).display !== "none";
  const label = expanded ? "右パネルを収納" : "右パネルを表示";
  elements.detailToggle.setAttribute("aria-expanded", String(expanded));
  elements.detailToggle.setAttribute("aria-label", label);
  elements.detailToggle.title = label;
  elements.detailToggle.textContent = expanded ? "›" : "‹";
}

function setDetailPanelCollapsed(collapsed) {
  document.body.classList.toggle("detail-collapsed", collapsed);
  document.body.classList.toggle("detail-manually-open", !collapsed);
  syncDetailToggle();
  requestAnimationFrame(() => map.invalidateSize());
}

function bindControls() {
  elements.forecastRecent.addEventListener("click", openForecastPeriod);
  elements.placeQuery.addEventListener("input", searchLocations);
  elements.placeQuery.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      elements.placeQuery.value = "";
      searchLocations();
    }
    if (event.key === "Enter" && !elements.placeResults.hidden) elements.placeResults.querySelector("button")?.click();
  });
  elements.compareToggle.addEventListener("click", () => {
    state.comparing = !state.comparing;
    syncUrl();
    return renderComparison();
  });
  elements.settingsToggle.addEventListener("click", () => document.body.classList.toggle("settings-open"));
  elements.settingsClose.addEventListener("click", () => document.body.classList.remove("settings-open"));
  elements.detailClose.addEventListener("click", () => {
    setDetailPanelCollapsed(true);
    elements.detailToggle.focus();
  });
  elements.detailToggle.addEventListener("click", () => {
    setDetailPanelCollapsed(elements.detailToggle.getAttribute("aria-expanded") === "true");
  });
  window.addEventListener("resize", syncDetailToggle);
  elements.pointUnpin.addEventListener("click", clearPinnedSelection);
  document.querySelectorAll("[data-map-mode]").forEach((button) => button.addEventListener("click", () => {
    switchMapMode(button.dataset.mapMode);
  }));
  document.querySelectorAll("[data-recent-preset]").forEach((button) => button.addEventListener("click", () => {
    setRecentPreset(button.dataset.recentPreset);
  }));
  elements.recentLatest.addEventListener("click", () => showPeriod(store.recentTemperatureRange().end, state.recentResult?.expectedDays ?? 30));
  elements.recentPrev.addEventListener("click", () => showPeriod(addDays(state.recentStart, -1), state.recentResult.expectedDays));
  elements.recentNext.addEventListener("click", () => showPeriod(addDays(state.recentEnd, state.recentResult.expectedDays), state.recentResult.expectedDays));
  elements.recentUnpin.addEventListener("click", clearRecentSelection);
  document.querySelectorAll("[data-metric]").forEach(btn => btn.addEventListener("click", () => changeMetric(btn.dataset.metric)));
  elements.recentApply.addEventListener("click", () => {
    const range = store.recentTemperatureRange();
    const start = elements.recentStart.value;
    const end = elements.recentEnd.value;
    const days = parseIsoDate(start) && parseIsoDate(end) ? inclusiveDayCount(start, end) : 0;
    if (!days || start < range.start || end > todayInJapan() || start > end) {
      setNotice("開始日から日本時間の今日までの範囲で指定してください", "error");
      return;
    }
    if (days > 93) {
      setNotice("任意期間は93日以内にしてください", "error");
      return;
    }
    state.fromForecast = "";
    state.recentExplicit = true;
    state.recentStart = start;
    state.recentEnd = end;
    state.recentPreset = inferRecentPreset(start, end);
    updateRecentTemperature();
  });
  elements.recentCenterSlider.addEventListener("input", () => {
    const dates = store.recentTemperature.dates;
    const centerIndex = Number(elements.recentCenterSlider.value);
    state.recentExplicit = true;
    state.fromForecast = "";
    state.recentPreset = "5day";
    state.recentStart = dates[centerIndex - 2];
    state.recentEnd = dates[centerIndex + 2];
    elements.recentCenterLabel.textContent = formatIsoDate(dates[centerIndex]);
    if (recentSliderFrame !== null) cancelAnimationFrame(recentSliderFrame);
    recentSliderFrame = requestAnimationFrame(() => {
      recentSliderFrame = null;
      updateRecentTemperature();
    });
  });
  elements.elementSelect.addEventListener("change", () => switchElement(elements.elementSelect.value));
  document.querySelectorAll("[data-window]").forEach((button) => button.addEventListener("click", () => {
    state.window = button.dataset.window;
    if (state.mode === "difference") state.mode = "absolute";
    applyControls();
    updateClimate();
  }));
  document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    applyControls();
    updateClimate();
  }));
  document.querySelectorAll("[data-base]").forEach((button) => button.addEventListener("click", () => {
    state.base = map.setBase(button.dataset.base);
    applyControls();
    syncUrl();
  }));
  elements.placeLabelsToggle.addEventListener("change", () => {
    state.showPlaceLabels = elements.placeLabelsToggle.checked;
    map.setPlaceLabelsVisible(state.showPlaceLabels);
    syncMapLayerControls();
    syncUrl();
  });
  elements.placeLabelOpacity.addEventListener("input", () => {
    state.placeLabelOpacity = Number(elements.placeLabelOpacity.value) / 100;
    map.setPlaceLabelOpacity(state.placeLabelOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.detailMapToggle.addEventListener("change", () => {
    state.showDetailMap = elements.detailMapToggle.checked;
    map.setDetailMap(state.showDetailMap, state.detailMapOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.detailMapOpacity.addEventListener("input", () => {
    state.detailMapOpacity = Number(elements.detailMapOpacity.value) / 100;
    map.setDetailMapOpacity(state.detailMapOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.terrainToggle.addEventListener("change", () => {
    state.showTerrain = elements.terrainToggle.checked;
    map.setTerrain(state.showTerrain, state.terrainStyle, state.terrainOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.terrainStyle.addEventListener("change", () => {
    state.terrainStyle = elements.terrainStyle.value;
    map.setTerrain(state.showTerrain, state.terrainStyle, state.terrainOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.terrainOpacity.addEventListener("input", () => {
    state.terrainOpacity = Number(elements.terrainOpacity.value) / 100;
    map.setTerrainOpacity(state.terrainOpacity);
    syncMapLayerControls();
    syncUrl();
  });
  elements.monthSelect.addEventListener("change", () => {
    state.month = Number(elements.monthSelect.value);
    updateClimate();
  });
  elements.climateOpacity.addEventListener("input", () => {
    state.climateOpacity = Number(elements.climateOpacity.value) / 100;
    map.setClimateOpacity(state.climateOpacity);
    syncUrl();
  });
  elements.forecastToggle.addEventListener("change", () => {
    state.forecastVisible = elements.forecastToggle.checked;
    updateForecast();
  });
  elements.forecastProduct.addEventListener("change", () => {
    state.forecastProduct = elements.forecastProduct.value;
    state.forecastTerm = "0";
    state.forecastEdition = "latest";
    state.forecastVisible = true;
    return loadForecastEdition();
  });
  elements.forecastEdition.addEventListener("change", () => {
    state.forecastEdition = elements.forecastEdition.value;
    state.forecastVisible = true;
    return loadForecastEdition();
  });
  elements.forecastElement.addEventListener("change", () => switchElement(elements.forecastElement.value));
  elements.forecastUnpin.addEventListener("click", () => { rememberPlace(null); clearForecastSelection(); renderForecastLink(forecastContext(false)); syncUrl(); });
  elements.forecastTerm.addEventListener("change", () => {
    state.forecastTerm = elements.forecastTerm.value;
    updateForecast();
  });
  elements.forecastOpacity.addEventListener("input", () => {
    state.forecastOpacity = Number(elements.forecastOpacity.value) / 100;
    updateForecast();
  });
  elements.resetView.addEventListener("click", () => map.resetView());
  elements.copyLink.addEventListener("click", async () => {
    const ok = await copyText(buildUrl({ share: true }).toString());
    setNotice(ok ? "表示状態のリンクをコピーしました" : "リンクをコピーできませんでした", ok ? "ok" : "error");
  });
  elements.saveImage.addEventListener("click", async () => {
    savingImage = true;
    syncExportControls();
    setNotice("地図画像を作成中…");
    try {
      let blob;
      let filename;
      if (state.mapMode === "recent") {
        const point = state.recentStation;
        blob = await map.capture({
          subtitle: `${recentLegend().title}｜${recentPeriodText()}｜${formatIsoDate(store.recentTemperatureRange().end)}まで反映`,
          detailLines: [
            point
              ? `${point.name}｜平年差 ${point.anomalyText}｜期間平均 ${point.observedMeanText}｜平年 ${point.normalMeanText}`
              : `全国 ${state.recentResult.points.length}/${store.recentTemperatureManifest.station_count}地点`,
            "平年：気象庁2020年平年値（1991–2020）",
            state.recentResult.expectedDays === 5
              ? "5日：気象庁の日別平年値を対象5日間で平均（独自集計）"
              : "任意期間：公式日別平年値から独自集計",
            "表示：気象台等＋アメダス（地点間の面的補間なし）",
          ],
          legend: {
            ...recentLegend(),
            ticks: recentLegendTicks(),
          },
        });
        filename = `climate-outlook-navi-temperature-${state.metric}-${state.recentStart}-${state.recentEnd}.png`;
      } else if (state.mapMode === "forecast") {
        const context = forecastContext(false);
        blob = await map.capture({
          subtitle: `${PRODUCT_LABELS[state.forecastProduct]}・${context.forecastName}｜${periodLabel(context.term, state.selectedForecast)}`,
          detailLines: [
            `${state.forecastEdition !== "latest" ? "過去の発表｜" : ""}発表 ${formatJst(context.product?.report_datetime)}`,
            elements.forecastRegion.textContent,
            context.canOverlay && state.selectedForecast ? context.labels.map((label, index) => `${label} ${state.selectedForecast.probabilities[index]}%`).join("｜") : context.reason || "地域確率",
            "出典：気象庁「季節予報」｜Nature Wx Labが地図化",
            "予報値・予報地域は気象庁発表のまま",
          ],
          legend: { title: "季節予報", unit: "地域確率", categories: [...context.labels, "同率首位"], colors: ["#315eb3", "#b59a31", "#d04a3e", "#646f78"] },
        });
        filename = `climate-outlook-navi-${state.forecastProduct}-${context.product?.report_datetime?.slice(0, 10) || "unavailable"}-${state.forecastTerm}.png`;
      } else {
        const config = activeRasterLegend();
        const ticks = climateLegendTicks(config, state.mode);
        const detail = state.selectedMesh
          ? `${state.selectedMesh.meshCode}｜${formatClimateValue(selectedValue(), state.mode === "difference")}`
          : "地点未選択";
        const detailLines = [
          detail,
          "平年値：気象庁観測から独自算出・独自内挿",
          "標高：国土数値情報 G04-a（国土交通省）",
          ...(state.element === "501" ? ["最深積雪は参考値。年値は全月が有効な観測所の月平均最大を独自内挿。"] : []),
        ];
        blob = await map.capture({
          subtitle: mapPrimaryTitle(),
          detailLines,
          legend: {
            title: elements.climateLegendTitle.textContent,
            unit: elementConfig().unit,
            colors: config.colors,
            ticks,
            low: elements.legendLow.textContent,
            middle: elements.legendMiddle.textContent,
            high: elements.legendHigh.textContent,
          },
        });
        filename = `climate-outlook-navi-${state.element}-${state.mode}-m${String(state.month).padStart(2, "0")}.png`;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setNotice("地図画像を保存しました", "ok");
    } catch (error) {
      console.error(error);
      setNotice(`画像保存に失敗しました: ${error.message}`, "error");
    } finally {
      savingImage = false;
      syncExportControls();
    }
  });
}

async function initialize() {
  try {
    setLoading(true, "地図データを読み込んでいます");
    const requestedElement = new URLSearchParams(location.search).get("element") || "201";
    await store.initialize(requestedElement);
    state.element = store.activeElementCode;
    populateElements();
    initializeRecentState();
    const initialView = parseInitialState();
    await restorePlace();
    populateMonths();
    document.body.classList.toggle("recent-view", state.mapMode === "recent");
    document.body.classList.toggle("forecast-view", state.mapMode === "forecast");
    applyControls();
    map.setBase(state.base);
    map.setPlaceLabels(store.recentTemperature.stations);
    map.setPlaceLabelsVisible(state.showPlaceLabels);
    map.setPlaceLabelOpacity(state.placeLabelOpacity);
    map.setDetailMap(state.showDetailMap, state.detailMapOpacity);
    map.setTerrain(state.showTerrain, state.terrainStyle, state.terrainOpacity);
    if (initialView.lat !== null && initialView.lon !== null) {
      map.setView(initialView.lat, initialView.lon, initialView.zoom);
    }
    const prefectures = store.prefecturePath();
    if (prefectures) await map.setBoundaries(prefectures);
    if (state.mapMode === "recent") {
      updateRecentTemperature();
    } else {
      updateClimate();
      if (state.mapMode === "forecast") await loadForecastEdition({ fromMesh: true });
      else if (state.meshCode) await restoreClimateMesh();
      if (state.meshCode && (initialView.lat === null || initialView.lon === null)) {
        const bounds = meshBounds(state.meshCode);
        map.setView(bounds.centerLat, bounds.centerLon, initialView.zoom || 9);
      }
    }
    state.initialized = true;
    elements.sourceStatus.title = state.mapMode === "recent"
      ? "気象台等とアメダスの全国観測地点値。地点間は補間していません。"
      : state.mapMode === "forecast"
        ? "気象庁が発表した地域単位の季節予報です。"
        : "全国表示用ラスターは描画縮約。地点値は全387,717メッシュを保持した要素別バイナリから参照します。";
    bindControls();
    renderSelected();
    syncUrl();
    setLoading(false);
  } catch (error) {
    console.error(error);
    setLoading(true, `読み込みに失敗しました: ${error.message}`);
    elements.loading.classList.add("error");
  }
}

initialize();
