import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

test("model catalog, instruction-block copy, and local-usage transfer are gone", () => {
  const persona = read("src/features/persona.js");
  for (const token of [
    "usagePanel",
    "UsagePanel",
    "composePersonaBlock",
    "listProviders",
    "listModels",
    'tr("应用到新会话")',
    'tr("模型目录")',
    'tr("本地用量")',
  ]) assert.equal(persona.includes(token), false, token + " should be removed from persona settings");
  assert.equal(existsSync("src/usage/transfer.js"), false, "the transfer module is gone");
  assert.doesNotMatch(read("src/usage/usage.js"), /usage-import/);
  assert.doesNotMatch(read("src/usage/ledger.js"), /function (?:backup|restore)\(/);
});

test("the greeting display-name field remains in the appearance section", () => {
  const persona = read("src/features/persona.js");
  const appearance = persona.indexOf('tr("外观")');
  const greetingName = persona.indexOf('Ce("displayName")');
  assert.ok(appearance >= 0 && greetingName > appearance);
  assert.ok(greetingName - appearance < 1500, "display name stays with the appearance controls");
  assert.match(persona, /tr\("首页问候使用；留空称「开发者」。"\)/);
});

test("surfaceGradient preference toggles data-claude-gradient and disables glaze/glint", async () => {
  const { default: initCommon } = await import("../../src/engine/common.js");
  const { default: initPreferences } = await import("../../src/features/preferences.js");
  const prefs = initPreferences(initCommon());
  assert.equal(prefs.PREF_DEFAULTS.surfaceGradient, true);

  const attrs = new Map();
  const rootEl = {
    setAttribute: (k, v) => attrs.set(k, String(v)),
    removeAttribute: (k) => attrs.delete(k),
  };
  let stored = null;
  const env = {
    document: { documentElement: rootEl },
    localStorage: { getItem: () => stored },
    dispatchEvent() {},
  };
  const cse = {
    setMode() {},
    style: {
      attribute: (el, k, v) => el.setAttribute(k, v),
      removeAttribute: (el, k) => el.removeAttribute(k),
    },
  };
  const store = prefs.createPrefsStore(env, cse);
  const dispose = store.install();
  assert.equal(attrs.has("data-claude-gradient"), false, "enabled by default");

  stored = JSON.stringify({ surfaceGradient: false });
  store.apply();
  assert.equal(attrs.get("data-claude-gradient"), "off");

  stored = JSON.stringify({ surfaceGradient: true });
  store.apply();
  assert.equal(attrs.has("data-claude-gradient"), false);

  stored = JSON.stringify({ surfaceGradient: false });
  store.apply();
  dispose();
  assert.equal(attrs.has("data-claude-gradient"), false, "cleaned up on dispose");

  assert.match(read("src/css/material-light.css"), /data-claude-gradient="off"[^}]*--cs-glaze:none;\s*--cs-glint:none;/);
  assert.match(read("src/features/persona.js"), /tr\("界面表面渐变"\)/);
});
