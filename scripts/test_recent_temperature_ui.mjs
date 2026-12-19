import assert from "node:assert/strict";
import test from "node:test";
import { ClimateDataStore, todayInJapan } from "../data.js";

function fixture() {
  const dates = Array.from({ length: 29 }, (_, offset) => (
    new Date(Date.UTC(2026, 7, 29 + offset)).toISOString().slice(0, 10)
  ));
  const store = new ClimateDataStore();
  store.recentTemperature = {
    dates,
    normal_days: dates.map((value) => value.slice(5)),
    validation: { minimum_valid_ratio: 0.8 },
    stations: [{
      station_id: "17531", station_type: "amedas", name: "女満別",
      prefecture: "北海道", lat: 43.88, lon: 144.16, elevation_m: 33,
      observed_tenths: dates.map(() => 200),
      normal_tenths: dates.map(() => 150),
      normal_5day_tenths: dates.map(() => 150),
    }],
  };
  return store;
}

test("Japan's calendar day rolls over at 15:00 UTC", () => {
  assert.equal(todayInJapan(new Date("2026-09-26T14:59:59Z")), "2026-09-26");
  assert.equal(todayInJapan(new Date("2026-09-26T15:00:00Z")), "2026-09-27");
});

test("today's unavailable value is not fabricated or silently removed from the denominator", () => {
  const result = fixture().recentTemperaturePeriod("2026-08-29", "2026-09-27", "2026-09-27");
  assert.equal(result.expectedDays, 30);
  assert.equal(result.availableEnd, "2026-09-26");
  assert.equal(result.unavailableDays, 1);
  assert.equal(result.points[0].validDays, 29);
  assert.equal(result.points[0].expectedDays, 30);
  assert.equal(result.points[0].observedMean, 20);
  assert.equal(result.points[0].normalMean, 15);
});

test("an explicit historical period remains unchanged", () => {
  const result = fixture().recentTemperaturePeriod("2026-09-01", "2026-09-07", "2026-09-27");
  assert.equal(result.start, "2026-09-01");
  assert.equal(result.end, "2026-09-07");
  assert.equal(result.expectedDays, 7);
  assert.equal(result.unavailableDays, 0);
  assert.equal(result.points[0].anomaly, 5);
});

test("a five-day period with one gap averages the entire period's official daily normals", () => {
  const store = fixture();
  const station = store.recentTemperature.stations[0];
  const start = store.recentTemperature.dates.indexOf("2026-09-21");
  station.observed_tenths.splice(start, 5, 189, 160, 156, 149, null);
  station.normal_tenths.splice(start, 5, 151, 149, 146, 144, 142);
  station.normal_5day_tenths[start] = 146;
  const result = store.recentTemperaturePeriod("2026-09-21", "2026-09-25", "2026-09-27");
  assert.equal(result.points[0].normalMethod, "official_daily_full_period");
  assert.equal(result.points[0].validDays, 4);
  assert.equal(result.points[0].normalMean, 14.6);
  assert.ok(Math.abs(result.points[0].anomaly - 1.75) < 1e-10);
});

function pointFor(observed, normals) {
  const store = fixture();
  const { dates, stations } = store.recentTemperature;
  stations[0].observed_tenths = observed;
  stations[0].normal_tenths = normals;
  return store.recentTemperaturePeriod(dates[0], dates[observed.length - 1], dates.at(-1)).points[0];
}

test("five-day displays round both signs half away from zero even with one missing observation", () => {
  // 2026-09-12 to 09-16, 女満別 and 大島北ノ山.
  const positive = pointFor([179, 190, 208, 169, null], [175, 172, 170, 167, 164]);
  assert.equal(positive.observedMeanText, "18.7℃");
  assert.equal(positive.normalMeanText, "17.0℃");
  assert.equal(positive.anomalyText, "+1.7℃");
  assert.equal(positive.anomaly, 1.65);
  const negative = pointFor([217, 227, 266, null, 228], [247, 245, 244, 242, 240]);
  assert.equal(negative.observedMeanText, "23.5℃");
  assert.equal(negative.normalMeanText, "24.4℃");
  assert.equal(negative.anomalyText, "-1.0℃");
  assert.equal(negative.anomaly, -0.95);
});

test("arbitrary-period anomalies are rounded independently of the displayed means", () => {
  // 2026-10-21 to 10-22, 福岡. Subtracting displayed means would give +2.3.
  const point = pointFor([221, 197], [186, 185]);
  assert.equal(point.observedMeanText, "20.9℃");
  assert.equal(point.normalMeanText, "18.6℃");
  assert.equal(point.anomalyText, "+2.4℃");
  assert.equal(point.anomaly, 2.35);
  const cold = pointFor([-221, -197], [-186, -185]);
  assert.equal(cold.normalMeanText, "-18.6℃");
  assert.equal(cold.anomalyText, "-2.4℃");
});

test("signed ties at zero, sub-tenths, and raw color boundaries stay distinct", () => {
  assert.equal(pointFor([0, 1], [0, 0]).anomalyText, "+0.1℃");
  assert.equal(pointFor([0, -1], [0, 0]).anomalyText, "-0.1℃");
  assert.equal(pointFor([0, -1, 0], [0, 0, 0]).anomalyText, "0.0℃");
  assert.equal(pointFor([83], [78]).anomaly, 0.5);
  assert.equal(pointFor([78], [83]).anomaly, -0.5);
  const above = pointFor([81, 81, 82], [76, 76, 76]);
  assert.equal(above.anomalyText, "+0.5℃");
  assert.ok(above.anomaly > 0.5);
});

test("Hanamaki remains comparable when the five-day archive normal is missing or inconsistent", () => {
  const store = fixture();
  const dataset = store.recentTemperature;
  dataset.dates = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"];
  dataset.normal_days = dataset.dates.map((day) => day.slice(5));
  const station = dataset.stations[0];
  station.station_id = "33576";
  station.name = "花巻";
  station.observed_tenths = [151, 160, 163, 109, 93];
  station.normal_tenths = [121, 119, 117, 115, 114];
  station.normal_5day_tenths = [null, null, null, null, null];
  const period = () => store.recentTemperaturePeriod("2026-10-19", "2026-10-23", "2026-10-24");
  assert.equal(period().points.length, 1);
  assert.equal(period().points[0].normalMean, 11.7);
  assert.ok(Math.abs(period().points[0].anomaly - 1.82) < 1e-10);
  station.normal_5day_tenths[0] = 109;
  assert.equal(period().points[0].normalMean, 11.7);
  station.normal_tenths[4] = null;
  assert.equal(period().points.length, 0);
});

test("coverage below 80 percent produces no point", () => {
  const result = fixture().recentTemperaturePeriod("2026-09-23", "2026-09-29", "2026-09-29");
  assert.equal(result.expectedDays, 7);
  assert.equal(result.unavailableDays, 3);
  assert.equal(result.points.length, 0);
});

test("a wholly unavailable period reports no data", () => {
  const result = fixture().recentTemperaturePeriod("2026-09-27", "2026-09-27", "2026-09-27");
  assert.equal(result.availableEnd, null);
  assert.equal(result.unavailableDays, 1);
  assert.equal(result.points.length, 0);
});

test("future dates, invalid dates, and ranges over 93 days are rejected", () => {
  const store = fixture();
  assert.throws(() => store.recentTemperaturePeriod("2026-09-01", "2026-09-28", "2026-09-27"));
  assert.throws(() => store.recentTemperaturePeriod("2026-09-31", "2026-09-31", "2026-10-01"));
  assert.throws(
    () => store.recentTemperaturePeriod("2026-08-29", "2026-12-01", "2026-12-01"),
    /93日以内/,
  );
});
