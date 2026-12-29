import controlsCss from "./css/personaControls.css";
import panelCss from "./css/personaLayout.css";
import capsuleCss from "./css/capsule.css";
import entranceCss from "./css/usageEntrance.css";
import usageCss from "./css/usage.css";
import initUsage from "./usage/usage.js";
import initLedger from "./usage/ledger.js";
import initCalendar from "./usage/calendar.js";
import initStats from "./usage/stats.js";
import initBlockers from "./usage/blockers.js";
import initLayout from "./usage/layout.js";
import initCopy from "./usage/copy.js";
import initControls from "./sidebar/controls.js";
import initPersona from "./features/persona.js";
import { installIconMorph } from "./engine/morphRuntime.js";
import initHeroTitleMotion from "./features/heroTitleMotion.js";

// The deferred half of the suite: the usage ledger and the sidebar's two
// low-frequency dialogs are not on the first-paint path, so they
// ship as one immutable chunk the entry pulls on demand. It stays a plain
// classic script - the host's module loader never has to understand it - and it
// carries no engine code: every shared module is owned by the entry and handed
// to these factories, so nothing can be duplicated across the two bundles.
window.__CLAUDE_SUITE_LAZY__ = Object.freeze({
  build: __SUITE_BUILD__,
  styles: Object.freeze({ "claude-suite-persona": capsuleCss + panelCss + controlsCss, usage: usageCss + entranceCss }),
  initUsage,
  initLedger,
  initCalendar,
  initStats,
  initBlockers,
  initLayout,
  initCopy,
  initControls,
  initPersona,
  initHeroTitleMotion,
  installIconMorph,
});
