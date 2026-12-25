import materialLight from "./material-light.css";
import iconMotion from "./iconMotion.css";
import switches from "./switches.css";
import fontsCss from "./fonts.css";
import typographyCss from "./typography.css";
import tokensCss from "./tokens.css";
import composerMenusCss from "./composer-menus.css";
import shellCss from "./shell.css";
import conversationCss from "./conversation.css";
import accessibilityCss from "./accessibility.css";
import sidebarCss from "./sidebar.css";
import promptsCss from "./prompts.css";
import panelsCss from "./panels.css";
import navigationCss from "./navigation.css";
import readingCss from "./reading.css";
import streamCss from "./stream.css";
import effortCss from "./effort.css";
import motionCss from "./motion.css";
import permissionCss from "./permission.css";
import softMaterialCss from "./soft-material.css";
import layoutCss from "./layout.css";
import panelsChrome from "./panels-chrome.css";
import motionPolicyCss from "./motion-policy.css";
import settingsCss from "./settings.css";

export { fontsCss };

// Optional groups keep their cascade positions and are bound by selector.
export default [
  typographyCss,
  tokensCss,
  composerMenusCss,
  shellCss,
  conversationCss,
  accessibilityCss,
  sidebarCss,
  panelsCss,
  promptsCss,
  navigationCss,
  readingCss,
  streamCss,
  effortCss,
  motionCss,
  permissionCss,
  switches,
  layoutCss,
  panelsChrome,
  softMaterialCss,
  materialLight,
  motionPolicyCss,
  settingsCss,
  iconMotion,
].join("");
