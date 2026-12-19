const decoder = new TextDecoder();
const CLIMATE_ROOT = "./data/climate";
const RECENT_TEMPERATURE_ROOT = "./data/recent-temperature";
const EXPECTED_MESH_COUNT = 387717;

export function todayInJapan(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

async function fetchJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function fetchOptionalJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function fetchSeasonAsset(entry) {
  const response = await fetch(`./data/season/${cleanRelativePath(entry.path)}?v=${entry.sha256}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`発表データを取得できませんでした（HTTP ${response.status}）`);
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  if (bytes.byteLength !== entry.bytes || hash !== entry.sha256) throw new Error("発表データの検査に失敗しました");
  return JSON.parse(decoder.decode(bytes));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function cleanRelativePath(value) {
  const path = String(value || "").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!path || path.includes("..") || path.includes("\\")) throw new Error(`Unsafe data path: ${value}`);
  return path;
}

function directoryOf(path) {
  const clean = cleanRelativePath(path);
  const slash = clean.lastIndexOf("/");
  return slash < 0 ? "" : clean.slice(0, slash);
}

function climateUrl(base, path) {
  const relative = cleanRelativePath(path);
  return `${CLIMATE_ROOT}/${base ? `${base}/` : ""}${relative}`;
}

export function meshCodeFromLatLon(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 0 || lon < 100) return null;
  const p = Math.floor(lat * 1.5);
  const q = Math.floor(lon) - 100;
  const latSecond = (lat * 1.5 - p) * 8;
  const lonSecond = (lon - Math.floor(lon)) * 8;
  const r = clamp(Math.floor(latSecond), 0, 7);
  const s = clamp(Math.floor(lonSecond), 0, 7);
  const t = clamp(Math.floor((latSecond - r) * 10 + 1e-8), 0, 9);
  const u = clamp(Math.floor((lonSecond - s) * 10 + 1e-8), 0, 9);
  return `${String(p).padStart(2, "0")}${String(q).padStart(2, "0")}${r}${s}${t}${u}`;
}

export function meshBounds(meshCode) {
  const code = String(meshCode).padStart(8, "0");
  if (!/^\d{8}$/.test(code)) return null;
  const p = Number(code.slice(0, 2));
  const q = Number(code.slice(2, 4));
  const r = Number(code[4]);
  const s = Number(code[5]);
  const t = Number(code[6]);
  const u = Number(code[7]);
  const south = p / 1.5 + r / 12 + t / 120;
  const west = q + 100 + s / 8 + u / 80;
  return {
    south,
    west,
    north: south + 1 / 120,
    east: west + 1 / 80,
    centerLat: south + 1 / 240,
    centerLon: west + 1 / 160,
  };
}

function binarySearch(codes, target) {
  let low = 0;
  let high = codes.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const value = codes[middle];
    if (value === target) return middle;
    if (value < target) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

function geometryBounds(geometry) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const visit = (value) => {
    if (Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1])) {
      west = Math.min(west, value[0]);
      east = Math.max(east, value[0]);
      south = Math.min(south, value[1]);
      north = Math.max(north, value[1]);
      return;
    }
    if (Array.isArray(value)) value.forEach(visit);
  };
  visit(geometry.coordinates);
  return { west, south, east, north };
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = ((yi > lat) !== (yj > lat))
      && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon, lat, polygon) {
  if (!polygon.length || !pointInRing(lon, lat, polygon[0])) return false;
  return !polygon.slice(1).some((hole) => pointInRing(lon, lat, hole));
}

function pointInGeometry(lon, lat, geometry) {
  if (geometry.type === "Polygon") return pointInPolygon(lon, lat, geometry.coordinates);
  if (geometry.type === "MultiPolygon") return geometry.coordinates.some((polygon) => pointInPolygon(lon, lat, polygon));
  return false;
}

function typedValues(buffer, offset, length, dtypeCode) {
  if (dtypeCode === 1) return new Int16Array(buffer, offset, length);
  if (dtypeCode === 2) return new Uint16Array(buffer, offset, length);
  if (dtypeCode === 3) return new Uint32Array(buffer, offset, length);
  throw new Error(`Unsupported climate dtype: ${dtypeCode}`);
}

function parseChunkV1(buffer, view, expected) {
  const count = view.getUint32(12, true);
  const windowCount = view.getUint16(16, true);
  const monthCount = view.getUint16(18, true);
  const scale = view.getUint16(20, true);
  const nodata = view.getInt16(22, true);
  if (view.getUint32(8, true) !== 1 || windowCount !== 2 || monthCount !== 13 || scale !== 100) {
    throw new Error(`Unsupported v1 chunk contract: ${windowCount}/${monthCount}/${scale}`);
  }
  if (expected?.version !== undefined && Number(expected.version) !== 1) throw new Error("Climate v1 manifest mismatch");
  return { count, windowCount, monthCount, scale, nodata, dtypeCode: 1, headerBytes: 24 };
}

function parseChunkV2(buffer, view, expected) {
  const count = view.getUint32(12, true);
  const windowCount = view.getUint16(16, true);
  const monthCount = view.getUint16(18, true);
  const scale = view.getUint16(20, true);
  const dtypeCode = view.getUint8(22);
  const reserved = view.getUint8(23);
  const nodataBits = view.getUint32(24, true);
  const nodata = dtypeCode === 1
    ? ((nodataBits & 0xffff) >= 0x8000 ? (nodataBits & 0xffff) - 0x10000 : nodataBits & 0xffff)
    : dtypeCode === 2
      ? nodataBits & 0xffff
      : nodataBits;
  if (view.getUint32(8, true) !== 2 || windowCount !== 2 || ![12, 13].includes(monthCount)
      || scale !== 100 || ![1, 2, 3].includes(dtypeCode) || reserved !== 0) {
    throw new Error(`Unsupported v2 chunk contract: ${windowCount}/${monthCount}/${scale}/${dtypeCode}`);
  }
  if (expected?.version !== undefined && Number(expected.version) !== 2) throw new Error("Climate v2 manifest mismatch");
  return { count, windowCount, monthCount, scale, nodata, dtypeCode, headerBytes: 28 };
}

function parseChunk(buffer, manifest) {
  if (buffer.byteLength < 24) throw new Error("Climate chunk is shorter than its header");
  const view = new DataView(buffer);
  const magic = decoder.decode(new Uint8Array(buffer, 0, 8)).replace(/\0+$/, "");
  const expected = manifest.chunk_format || {};
  const header = magic === "NWCBCH1"
    ? parseChunkV1(buffer, view, expected)
    : magic === "NWCBCH2"
      ? parseChunkV2(buffer, view, expected)
      : null;
  if (!header) throw new Error(`Unknown chunk magic: ${magic}`);
  if (expected.magic && expected.magic !== magic) throw new Error(`Chunk magic mismatch: ${magic}`);
  if (expected.header_bytes !== undefined && Number(expected.header_bytes) !== header.headerBytes) {
    throw new Error("Chunk header length does not match the element manifest");
  }
  if (expected.dtype_code !== undefined && Number(expected.dtype_code) !== header.dtypeCode) {
    throw new Error("Chunk dtype does not match the element manifest");
  }
  if (expected.nodata !== undefined && Number(expected.nodata) !== header.nodata) {
    throw new Error("Chunk nodata value does not match the element manifest");
  }
  if (header.monthCount !== manifest.months.length || header.windowCount !== manifest.windows.length) {
    throw new Error("Chunk dimensions do not match the element manifest");
  }

  const codesOffset = header.headerBytes;
  const latsOffset = codesOffset + header.count * 4;
  const lonsOffset = latsOffset + header.count * 4;
  const valuesOffset = lonsOffset + header.count * 4;
  const valueCount = header.windowCount * header.monthCount * header.count;
  const bytesPerValue = header.dtypeCode === 3 ? 4 : 2;
  const expectedBytes = valuesOffset + valueCount * bytesPerValue;
  if (buffer.byteLength !== expectedBytes) {
    throw new Error(`Chunk length mismatch: ${buffer.byteLength} != ${expectedBytes}`);
  }
  return {
    ...header,
    codes: new Uint32Array(buffer, codesOffset, header.count),
    lats: new Float32Array(buffer, latsOffset, header.count),
    lons: new Float32Array(buffer, lonsOffset, header.count),
    values: typedValues(buffer, valuesOffset, valueCount, header.dtypeCode),
  };
}

function catalogEntries(catalog) {
  const source = catalog?.elements || {};
  if (Array.isArray(source)) {
    return source.map((entry) => [String(entry.code || entry.element?.code), entry]);
  }
  return Object.entries(source).map(([code, entry]) => [String(code), entry]);
}

function manifestPathFor(code, entry) {
  return entry?.manifest_path || entry?.manifest?.path || entry?.path
    || (code === "201" ? "manifest.json" : `elements/${code}/manifest.json`);
}

// Match the updater's Decimal ROUND_HALF_UP. Keep the numerator in integer
// tenths until rounding, including when the value is negative or exactly tied.
function roundedMeanTenths(sum, count) {
  return Math.sign(sum) * Math.floor((2 * Math.abs(sum) + count) / (2 * count));
}

function temperatureText(sum, count, signed = false) {
  const tenths = roundedMeanTenths(sum, count);
  return `${signed && tenths > 0 ? "+" : ""}${(tenths / 10).toFixed(1)}℃`;
}

export class ClimateDataStore {
  constructor() {
    this.climateCatalog = null;
    this.elementEntries = new Map();
    this.elementManifests = new Map();
    this.activeElementCode = "201";
    this.climateManifest = null;
    this.climateBase = "";
    this.seasonManifest = null;
    this.seasonLatest = { products: {} };
    this.seasonArchive = { editions: [] };
    this.selectedSeasonProducts = new Map();
    this.editionCache = new Map();
    this.regions = null;
    this.regionIndex = [];
    this.chunkCache = new Map();
    this.recentTemperatureManifest = null;
    this.recentTemperature = null;
  }

  async initialize(requestedElement = "201") {
    const [catalog, recentTemperatureManifest] = await Promise.all([
      fetchOptionalJson(`${CLIMATE_ROOT}/catalog.json`),
      fetchJson(`${RECENT_TEMPERATURE_ROOT}/manifest.json`),
    ]);
    this.recentTemperatureManifest = recentTemperatureManifest;

    if (catalog) {
      if (catalog.mesh_count !== undefined && Number(catalog.mesh_count) !== EXPECTED_MESH_COUNT) {
        throw new Error("気候カタログのメッシュ数が一致しません");
      }
      this.climateCatalog = catalog;
      catalogEntries(catalog).forEach(([code, entry]) => this.elementEntries.set(code, entry));
    } else {
      const legacy = await fetchJson(`${CLIMATE_ROOT}/manifest.json`);
      this.climateCatalog = {
        schema_version: 1,
        default_element: "201",
        elements: { "201": { code: "201", name: legacy.element?.name, manifest_path: "manifest.json" } },
      };
      this.elementEntries.set("201", this.climateCatalog.elements["201"]);
      this.elementManifests.set("201", { manifest: legacy, base: "" });
    }
    if (!this.elementEntries.has("201")) {
      this.elementEntries.set("201", { code: "201", name: "平均気温", manifest_path: "manifest.json" });
    }

    const initialCode = this.elementEntries.has(String(requestedElement))
      ? String(requestedElement)
      : String(this.climateCatalog.default_element || "201");
    await this.setElement(initialCode);

    const recentTemperature = await fetchJson(
      `${RECENT_TEMPERATURE_ROOT}/${recentTemperatureManifest.files.latest.path}`
      + `?v=${encodeURIComponent(recentTemperatureManifest.dataset_id)}`,
    );
    if (
      recentTemperature.schema_version !== 2
      || recentTemperature.dataset_id !== recentTemperatureManifest.dataset_id
      || recentTemperature.stations?.length !== recentTemperatureManifest.station_count
      || recentTemperature.dates?.length !== recentTemperatureManifest.date_count
    ) {
      throw new Error("最近の気温平年差データ契約が一致しません");
    }
    this.recentTemperature = recentTemperature;
    return this;
  }

  // An expired or unreachable forecast must not block observations or climate links.
  async loadSeason() {
    const manifest = await fetchJson("./data/season/manifest.json");
    const { latest, regions: boundaries, archive, collection } = manifest.files;
    const [seasonLatest, regions, history, status] = await Promise.all([
      fetchJson(`./data/season/${latest.path}?v=${manifest.dataset_id}`),
      fetchJson(`./data/season/${boundaries.path}?v=${manifest.dataset_id}`),
      fetchSeasonAsset(archive),
      fetchSeasonAsset(collection),
    ]);
    if (seasonLatest.dataset_id !== manifest.dataset_id || regions.features?.length !== 385
      || !Array.isArray(history.editions) || !Array.isArray(status.expected_issues)) {
      throw new Error("季節予報データ契約が一致しません");
    }
    this.seasonLatest = seasonLatest;
    this.latestRegions = regions;
    this.seasonArchive = history;
    this.collectionStatus = status;
    this.seasonManifest = manifest;
  }

  elements() {
    return [...this.elementEntries.entries()].map(([code, entry]) => ({ code, ...entry }));
  }

  hasElement(code) {
    return this.elementEntries.has(String(code));
  }

  async loadElement(code) {
    const elementCode = String(code);
    const entry = this.elementEntries.get(elementCode);
    if (!entry) throw new Error(`Unknown climate element: ${elementCode}`);
    let loaded = this.elementManifests.get(elementCode);
    if (!loaded) {
      const manifestPath = cleanRelativePath(manifestPathFor(elementCode, entry));
      loaded = {
        manifest: await fetchJson(`${CLIMATE_ROOT}/${manifestPath}`),
        base: directoryOf(manifestPath),
      };
      this.elementManifests.set(elementCode, loaded);
    }
    const manifestCode = String(loaded.manifest.element?.code || elementCode);
    if (loaded.manifest.mesh_count !== EXPECTED_MESH_COUNT || manifestCode !== elementCode) {
      throw new Error(`気候データ契約が一致しません: ${elementCode}`);
    }
    return loaded;
  }

  async setElement(code, stillSelected = () => true) {
    const elementCode = String(code);
    const loaded = await this.loadElement(elementCode);
    if (!stillSelected()) return null;
    this.activeElementCode = elementCode;
    this.climateManifest = loaded.manifest;
    this.climateBase = loaded.base;
    return loaded.manifest;
  }

  climateAssetPath(path, elementCode = this.activeElementCode) {
    const loaded = this.elementManifests.get(String(elementCode));
    if (!loaded) throw new Error(`Element manifest is not loaded: ${elementCode}`);
    return climateUrl(loaded.base, path);
  }

  prefecturePath() {
    const local = this.climateManifest.static?.prefectures;
    if (local?.path) return this.climateAssetPath(local.path);
    const shared = this.climateCatalog.static?.prefectures || this.climateCatalog.prefectures;
    if (shared?.path) return climateUrl("", shared.path);
    const assetPath = Object.keys(this.climateCatalog.assets || {})
      .find((path) => /(^|\/)prefectures\.geojson$/.test(path));
    if (assetPath) return climateUrl("", assetPath);
    const legacy = this.elementManifests.get("201");
    const legacyPrefectures = legacy?.manifest.static?.prefectures;
    if (legacyPrefectures?.path) return climateUrl(legacy.base, legacyPrefectures.path);
    return null;
  }

  climateRasterPath(state) {
    const files = this.climateManifest.rasters.files;
    const group = state.mode === "difference" ? "difference" : state.window;
    const entry = files[group]?.[String(state.month)];
    if (!entry) throw new Error(`気候画像がありません: ${this.activeElementCode}/${group}/${state.month}`);
    return `${this.climateAssetPath(entry.path)}?v=${encodeURIComponent(this.climateManifest.dataset_id)}`;
  }

  async loadChunk(meshCode, elementCode = this.activeElementCode) {
    const code = String(meshCode).padStart(8, "0");
    const prefix = code.slice(0, 4);
    const cacheKey = `${elementCode}:${prefix}`;
    if (this.chunkCache.has(cacheKey)) return this.chunkCache.get(cacheKey);
    const loaded = this.elementManifests.get(String(elementCode));
    if (!loaded) throw new Error(`Element manifest is not loaded: ${elementCode}`);
    const entry = loaded.manifest.chunks[prefix];
    if (!entry) return null;
    const path = `${climateUrl(loaded.base, entry.path)}?v=${encodeURIComponent(loaded.manifest.dataset_id)}`;
    const promise = fetch(path)
      .then((response) => {
        if (!response.ok) throw new Error(`${entry.path}: HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then((buffer) => parseChunk(buffer, loaded.manifest))
      .catch((error) => {
        this.chunkCache.delete(cacheKey);
        throw error;
      });
    this.chunkCache.set(cacheKey, promise);
    return promise;
  }

  async meshRecord(meshCode, elementCode = this.activeElementCode) {
    const codeText = String(meshCode).padStart(8, "0");
    const loaded = this.elementManifests.get(String(elementCode));
    if (!loaded) throw new Error(`Element manifest is not loaded: ${elementCode}`);
    const chunk = await this.loadChunk(codeText, elementCode);
    if (!chunk) return null;
    const index = binarySearch(chunk.codes, Number(codeText));
    if (index < 0) return null;
    const values = {};
    loaded.manifest.windows.forEach((window, windowIndex) => {
      values[window.id] = {};
      loaded.manifest.months.forEach((month, monthIndex) => {
        const raw = chunk.values[(windowIndex * chunk.monthCount + monthIndex) * chunk.count + index];
        values[window.id][month.id] = raw === chunk.nodata ? null : raw / chunk.scale;
      });
    });
    return {
      elementCode: String(elementCode),
      meshCode: codeText,
      centerLat: chunk.lats[index],
      centerLon: chunk.lons[index],
      values,
    };
  }

  forecastProduct(product) {
    return this.selectedSeasonProducts.get(product) || this.seasonLatest.products?.[product] || null;
  }

  forecastEditions(product) {
    return this.seasonArchive.editions.filter((entry) => entry.product === product);
  }

  latestEditionId(product) {
    const entries = this.forecastEditions(product);
    const latest = this.seasonManifest?.products?.[product];
    if (!latest) return entries[0]?.id;
    return entries.find(entry => entry.report_datetime === latest.report_datetime
      && entry.id.endsWith(`-${latest.source_sha256.slice(0, 12)}`))?.id;
  }

  async ensureSeason() {
    if (!this.seasonManifest) {
      this.seasonRequest ??= this.loadSeason().finally(() => { this.seasonRequest = null; });
      await this.seasonRequest;
    }
  }

  async useForecastEdition(product, id = "latest") {
    const sequence = this.editionSequence = (this.editionSequence || 0) + 1;
    if (!this.seasonManifest) {
      await this.ensureSeason();
      if (sequence !== this.editionSequence) return false;
    }
    const entries = this.forecastEditions(product);
    const current = this.seasonLatest.products?.[product] || null;
    // Current official delivery wins over archive ordering, including corrections.
    const entry = id === "latest" ? (current ? null : entries[0]) : entries.find((candidate) => candidate.id === id);
    if (id !== "latest" && !entry) throw new Error("この発表版は保存期間外、または未収録です");
    let regions = this.latestRegions;
    let selected = current;
    if (entry) {
      if (!this.editionCache.has(entry.id)) {
        const [edition, geometry] = await Promise.all([fetchSeasonAsset(entry), fetchSeasonAsset(entry.regions)]);
        if (edition.product_id !== product || edition.product.report_datetime !== entry.report_datetime
          || !entry.id.endsWith(`-${edition.source_sha256.slice(0, 12)}`) || geometry.features?.length !== 385) {
          throw new Error("発表版が一致しません");
        }
        this.editionCache.set(entry.id, { product: edition.product, regions: geometry });
      }
      const cached = this.editionCache.get(entry.id);
      selected = cached.product;
      regions = cached.regions;
    }
    if (sequence !== this.editionSequence) return false;
    const index = regions.features.map((feature) => ({ feature, bounds: geometryBounds(feature.geometry) }));
    if (selected) this.selectedSeasonProducts.set(product, selected);
    else this.selectedSeasonProducts.delete(product);
    this.regions = regions;
    this.regionIndex = index;
    return true;
  }

  seasonElement(product, element) {
    const source = this.forecastProduct(product);
    if (!source) return null;
    if (source.elements) return source.elements[element] || null;
    if (element === "temperature" && Array.isArray(source.terms)) {
      return { status: "available", supported: true, unavailable_reason: null, terms: source.terms };
    }
    return { status: "unavailable", supported: false, unavailable_reason: "not_supported_by_dataset", terms: [] };
  }

  seasonElementMetadata(element) {
    if (this.seasonLatest.elements?.[element]) return this.seasonLatest.elements[element];
    if (element === "temperature" && this.seasonLatest.element) return this.seasonLatest.element;
    return null;
  }

  forecastTerm(product, element, termId) {
    const terms = this.seasonElement(product, element)?.terms || [];
    return terms.find((term) => String(term.id) === String(termId)) || null;
  }

  regionAtLatLon(lat, lon) {
    for (const entry of this.regionIndex) {
      const bounds = entry.bounds;
      if (lon < bounds.west || lon > bounds.east || lat < bounds.south || lat > bounds.north) continue;
      if (pointInGeometry(lon, lat, entry.feature.geometry)) return entry.feature;
    }
    return null;
  }

  latestRegion(lat, lon) {
    return this.latestRegions?.features.find(f => pointInGeometry(lon, lat, f.geometry));
  }

  async municipalities() {
    this.placesRequest ??= fetchJson("./data/places.json").then(d => {
      if (d.schema_version !== 1 || d.places.length !== 1918) throw new Error("市区町村データ不一致");
      return d.places.map(([id, pref, name, kana, lat, lon]) => ({ id, pref, name, kana, lat, lon }));
    }).catch(error => { this.placesRequest = null; throw error; });
    return this.placesRequest;
  }

  async snowSupport() {
    this.snowRequest ??= fetchJson("./data/snow-support.json").then(d => {
      if (d.schema_version !== 1 || d.element !== "501" || d.stations.length !== 320
        || !Object.keys(d.windows).every(w => d.windows[w].length === 13
          && d.source_sha256["mesh_" + w] === this.climateCatalog.source.input_sha256["mesh1km_501_" + w + ".csv.gz"])) {
        throw new Error("積雪の観測点データ不一致");
      }
      return d;
    }).catch(error => { this.snowRequest = null; throw error; });
    return this.snowRequest;
  }

  recentTemperatureRange() {
    const dates = this.recentTemperature?.dates || [];
    return dates.length ? {
      start: dates[0],
      end: dates.at(-1),
      latestCenter: this.recentTemperatureManifest.latest_graph_center_date,
      dateCount: dates.length,
    } : null;
  }

  recentTemperaturePeriod(start, end, today = todayInJapan()) {
    const dataset = this.recentTemperature;
    if (!dataset) throw new Error("最近の気温平年差データがありません");
    const startDate = new Date(`${start}T00:00:00Z`);
    const endDate = new Date(`${end}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(start || "")
      || !/^\d{4}-\d{2}-\d{2}$/.test(end || "")
      || !Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime())
      || startDate.toISOString().slice(0, 10) !== start
      || endDate.toISOString().slice(0, 10) !== end
      || start < dataset.dates[0] || start > end || end > today
    ) throw new Error("開始日から日本時間の今日までの範囲で指定してください");
    const expectedDays = Math.round((endDate - startDate) / 86400000) + 1;
    if (expectedDays > 93) throw new Error("指定期間は93日以内にしてください");
    const minimumValidRatio = Number(dataset.validation.minimum_valid_ratio || 0.8);
    const normalIndex = new Map(dataset.normal_days.map((value, index) => [value, index]));
    const dateIndexes = new Map(dataset.dates.map((value, index) => [value, index]));
    const selectedDates = dataset.dates.filter((value) => value >= start && value <= end);
    const points = dataset.stations.flatMap((station) => {
      let observedSum = 0;
      let normalSum = 0;
      let validDays = 0;
      selectedDates.forEach((dateText) => {
        const actual = station.observed_tenths[dateIndexes.get(dateText)];
        const normal = station.normal_tenths[normalIndex.get(dateText.slice(5))];
        if (Number.isFinite(actual) && Number.isFinite(normal)) {
          observedSum += actual;
          normalSum += normal;
          validDays++;
        }
      });
      if (validDays / expectedDays < minimumValidRatio) return [];
      let normalMethod = "daily";
      if (expectedDays === 5) {
        // Use every calendar day in the requested period, including a day
        // whose observation is missing. The five-day ZIP can itself have
        // gaps despite complete official daily normals (Hanamaki, October).
        const fullPeriodNormals = Array.from({ length: 5 }, (_, offset) => {
          const day = new Date(startDate.getTime() + offset * 86400000).toISOString().slice(5, 10);
          return station.normal_tenths[normalIndex.get(day)];
        });
        if (!fullPeriodNormals.every(Number.isFinite)) return [];
        const fiveDayNormal = roundedMeanTenths(fullPeriodNormals.reduce((sum, value) => sum + value, 0), 5);
        // Express the fixed five-day reference over the same denominator as the observations.
        normalSum = fiveDayNormal * validDays;
        normalMethod = "official_daily_full_period";
      }
      const anomalySum = observedSum - normalSum;
      return [{
        stationId: station.station_id,
        stationType: station.station_type,
        name: station.name,
        prefecture: station.prefecture,
        lat: station.lat,
        lon: station.lon,
        elevationM: station.elevation_m,
        anomaly: anomalySum / (validDays * 10),
        observedMean: observedSum / (validDays * 10),
        normalMean: normalSum / (validDays * 10),
        anomalyText: temperatureText(anomalySum, validDays, true),
        observedMeanText: temperatureText(observedSum, validDays),
        normalMeanText: temperatureText(normalSum, validDays),
        validDays,
        expectedDays,
        normalMethod,
      }];
    });
    return {
      start,
      end,
      expectedDays,
      availableStart: selectedDates[0] || null,
      availableEnd: selectedDates.at(-1) || null,
      unavailableDays: expectedDays - selectedDates.length,
      center: expectedDays === 5
        ? new Date(startDate.getTime() + 2 * 86400000).toISOString().slice(0, 10)
        : null,
      points,
    };
  }
}

export { fetchJson, parseChunk };
