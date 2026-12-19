import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createApp } from "./ui_fixture.mjs";

// The original defect was a CSS selector overriding the user's explicit close.
// Check the actual mobile display rule before simulating its computed style.
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const visibleRules = [...css.matchAll(/([^{}]+)\{[^{}]*\bdisplay:\s*block\s*;[^{}]*\}/g)]
  .map(match => match[1].trim()).filter(selector => selector.includes(".detail-panel"));
const mobileRule = /^body:not\(\.detail-collapsed\):is\(([^)]+)\)\s+\.detail-panel$/.exec(visibleRules[0]);

test("all mobile panel opening conditions respect the collapsed state", () => {
  assert.equal(visibleRules.length, 1);
  assert.ok(mobileRule, visibleRules[0]);
  assert.match(css, /body\.detail-collapsed\s+\.detail-panel\s*\{\s*display:\s*none/);
});

function panelApp() {
  const app = createApp();
  const classes = app.document.body.classList;
  const openClasses = mobileRule[1].split(",").map(selector => selector.trim().slice(1));
  app.getComputedStyle = () => {
    const open = !classes.contains("detail-collapsed")
      && (!app.mobile || openClasses.some(classes.contains));
    return { display: open ? "block" : "none" };
  };
  app.mobile = true;
  app.bindControls();
  return app;
}

function checkPanel(app, open) {
  const { detailToggle, pointDetailPanel } = app.elements;
  assert.equal(app.getComputedStyle(pointDetailPanel).display, open ? "block" : "none");
  assert.equal(detailToggle.getAttribute("aria-expanded"), String(open));
  assert.equal(detailToggle.getAttribute("aria-label"), open ? "右パネルを収納" : "右パネルを表示");
  assert.equal(detailToggle.textContent, open ? "›" : "‹");
}

const selections = {
  recent: { recentStation: { stationId: "17531", name: "女満別", elevationM: 33 } },
  climate: { selectedMesh: {
    elementCode: "201", meshCode: "53394611", centerLat: 35.68, centerLon: 139.76,
    values: { "1991_2020": { 1: 6.23 }, "1996_2025": { 1: 6.20 } },
  } },
  forecast: { regionCode: "290011", regionPinned: true },
};

for (const [mapMode, selection] of Object.entries(selections)) {
  test(mapMode + " keeps a selection while closing and reopening the panel", () => {
    const app = panelApp();
    const { detailClose, detailToggle } = app.elements;
    Object.assign(app.state, { mapMode, month: 1 }, selection);
    app.renderSelected();
    checkPanel(app, true);
    detailClose.click();
    checkPanel(app, false);
    assert.equal(app.document.activeElement, detailToggle);
    app.renderSelected();
    checkPanel(app, false);
    detailToggle.click();
    checkPanel(app, true);
    detailToggle.click();
    checkPanel(app, false);
    app.mobile = false;
    app.window.dispatch("resize");
    checkPanel(app, false);
    detailToggle.click();
    checkPanel(app, true);
    for (const [key, value] of Object.entries(selection)) assert.equal(app.state[key], value);
  });
}

test("narrow preview cannot reopen a closed panel or leak into a forecast", () => {
  const app = panelApp();
  app.renderSelected();
  checkPanel(app, false);
  app.state.mapMode = "climate";
  app.state.preview = { elementCode: "201", meshCode: "53394611", status: "loading" };
  app.renderSelected();
  checkPanel(app, true);
  app.elements.detailToggle.click();
  app.renderSelected();
  checkPanel(app, false);
  app.state.mapMode = "forecast";
  app.renderSelected();
  assert.equal(app.document.body.classList.contains("has-preview"), false);
  app.elements.detailToggle.click();
  checkPanel(app, true);
});
