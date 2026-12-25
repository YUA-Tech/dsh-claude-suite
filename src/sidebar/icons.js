import { glyphs, stateGlyphs } from "./lucide.js";
export default function initIcons(storageModule) {
  const {
      isActiveStatusKind,
      sidebarStatusLabel,
    } = storageModule,
    me = Object.freeze({
      display: "block",
      flex: "none",
    }),
    ie = Object.freeze({
      approval: [
        "M12 3 20 6v6c0 4-3.5 7.2-8 9-4.5-1.8-8-5-8-9V6Z",
        "M12 8v4",
        "M12 16h.01",
      ],
      question: [
        "M4 5h16v11H10l-5 4v-4H4Z",
        "M10 8.8a2 2 0 1 1 3.5 1.3c-1 .8-1.5 1.1-1.5 1.9",
        "M12 14h.01",
      ],
      plan: ["M6 4h12v16H6Z", "M9 8h6", "M9 12h6", "M9 16h3"],
      pending: [
        "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
        "M12 7v6",
        "M12 17h.01",
      ],
      failed: [
        "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
        "M8.5 8.5l7 7",
        "m15.5 8.5-7 7",
      ],
    });
  function createSidebarIcons(React) {
    const createElement = React.createElement;
    function opticalIcon(t, o, y = "line", x = 1) {
      const L = Number.isFinite(o) && o > 0 ? o : 16,
        l =
          L <= 12
            ? (24 / L) * 1.02
            : L <= 14
              ? (24 / L) * 1.08
              : L <= 16
                ? (24 / L) * 1.16
                : L <= 20
                  ? (24 / L) * 1.28
                  : (24 / L) * 1.45;
      return createElement(
        "svg",
        {
          width: L,
          height: L,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: Number((l * x).toFixed(2)),
          strokeLinecap: "round",
          strokeLinejoin: "round",
          shapeRendering: "geometricPrecision",
          className: "csb-v3-icon",
          "data-csb-icon": y,
          "aria-hidden": !0,
          focusable: "false",
          style: me,
        },
        t.map((c, d) =>
          createElement("path", {
            key: d,
            d: c,
          }),
        ),
      );
    }
    function glyphStroke(size) {
      const iconPx = Number.isFinite(size) && size > 0 ? size : 16;
      const screenWeight =
        iconPx <= 12
          ? 1.08
          : iconPx <= 14
            ? 1.14
            : iconPx <= 16
              ? 1.18
              : iconPx <= 18
                ? 1.22
                : 1.26;
      return Number(((24 / iconPx) * screenWeight).toFixed(2));
    }
    function glyph(name, size = 16, role = name) {
      const layers = glyphs[name] || [];
      const morphId = name === "folder" ? undefined : name;
      return createElement(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: glyphStroke(size),
          strokeLinecap: "round",
          strokeLinejoin: "round",
          shapeRendering: "geometricPrecision",
          overflow: "visible",
          className: "csb-v3-icon",
          "data-csb-icon": role,
          "data-lucide": name,
          "data-csb-morph": morphId,
          "aria-hidden": true,
          focusable: "false",
          style: me,
        },
        layers.map((pathData, index) =>
          createElement("path", {
            key: index,
            "data-csb-morph-layer": morphId ? String(index) : undefined,
            d: pathData,
          }),
        ),
      );
    }
    function MorphStateGlyph({ role, morphId, size, active, lucideName }) {
      const pair = stateGlyphs[morphId];
      const hasHooks =
        typeof React.useRef === "function" &&
        typeof React.useLayoutEffect === "function";
      const svgRef = hasHooks ? React.useRef(null) : null;
      const initialActiveRef = hasHooks ? React.useRef(Boolean(active)) : null;
      const initialLayers = (initialActiveRef ? initialActiveRef.current : Boolean(active))
        ? pair.active
        : pair.rest;
      if (hasHooks) {
        React.useLayoutEffect(() => {
          const svgNode = svgRef.current;
          if (!svgNode || svgNode.getAttribute("data-csb-morph-live") === "1") return;
          const targetLayers = active ? pair.active : pair.rest;
          const pathNodes = svgNode.querySelectorAll("path[data-csb-morph-layer]");
          for (let index = 0; index < targetLayers.length; index++) {
            pathNodes[index]?.setAttribute("d", targetLayers[index]);
          }
        }, [active]);
      }
      return createElement(
        "svg",
        {
          ref: svgRef || undefined,
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: glyphStroke(size),
          strokeLinecap: "round",
          strokeLinejoin: "round",
          shapeRendering: "geometricPrecision",
          overflow: "visible",
          className: "csb-v3-icon",
          "data-csb-icon": role,
          "data-lucide": lucideName,
          "data-csb-morph": morphId,
          "data-open": active ? "yes" : "no",
          "aria-hidden": true,
          focusable: "false",
          style: me,
        },
        initialLayers.map((pathData, index) =>
          createElement("path", {
            key: index,
            "data-csb-morph-layer": String(index),
            d: pathData,
          }),
        ),
      );
    }
    function stateIcon(role, morphId, size, active, lucideName) {
      return createElement(MorphStateGlyph, {
        role,
        morphId,
        size,
        active: Boolean(active),
        lucideName,
      });
    }
    function panelGlyph(label,size) {
      if (/^(插件|Plugins|Extensions)$/i.test(label)) return glyph("blocks",size);
      if (/^(自动化任务|Automations|Scheduled tasks)$/i.test(label)) return glyph("clock-3",size);
    }
    const PlusIcon = ({size})=>glyph("plus",size),
      NewChatIcon = ({size})=>glyph("square-pen",size,"new"),
      SearchIcon = ({size})=>glyph("search",size),
      CloseIcon = ({size})=>glyph("x",size,"close"),
      FolderIcon = ({size})=>glyph("folder",size);
    return {
      glyph, panelGlyph,
      ViewOptionsIcon: ({ active }) => stateIcon("view-options", "view-options", 15, active),
      opticalIcon,
      PlusIcon,
      NewChatIcon,
      SearchIcon,
      CloseIcon,
      FolderIcon,
      PinIcon: ({ size: t }) => {
        const iconSize = Number.isFinite(t) && t > 0 ? t : 16;
        const pinLayers = glyphs.pin;
        return createElement(
          "svg",
          {
            width: iconSize,
            height: iconSize,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: glyphStroke(iconSize),
            strokeLinecap: "round",
            strokeLinejoin: "round",
            shapeRendering: "geometricPrecision",
            overflow: "visible",
            className: "csb-v3-icon",
            "data-csb-icon": "pin",
            "data-lucide": "pin",
            "data-csb-morph": "pin",
            "aria-hidden": !0,
            focusable: "false",
            style: me,
          },
          createElement("path", {
            className: "csb-pin-body",
            "data-csb-morph-layer": "0",
            d: pinLayers[0],
          }),
          createElement("path", {
            "data-csb-morph-layer": "1",
            d: pinLayers[1],
          }),
        );
      },
      ProjectFolderIcon: ({ size: t, open: o }) =>
        createElement(
          "span",
          {
            className: "csb-v2-folder",
            "data-open": o ? "yes" : "no",
            "aria-hidden": !0,
            style: {
              width: t,
              height: t,
            },
          },
          stateIcon("folder-fold", "folder-fold", t, o),
        ),
      ProjectChevron: ({ open: t }) =>
        createElement(
          "span",
          {
            className: "csb-v2-chevron",
            "data-open": t ? "yes" : "no",
            "aria-hidden": !0,
          },
          stateIcon("chevron", "chevron-right", 12, t, "chevron-right"),
        ),
      BatchIcon: ({ active: t }) =>
        createElement(
          "span",
          {
            className: "csb-v2-batch-icon",
            "data-open": t ? "yes" : "no",
            "aria-hidden": !0,
          },
          stateIcon("batch-fold", "batch-fold", 16, t),
        ),
      RecentIcon: ({size})=>glyph("messages-square",size,"recent"),
      DensityIcon: ({ size: t, density: o }) => {
        const iconSize = Number.isFinite(t) && t > 0 ? t : 16;
        const mode = o === "compact" || o === "comfortable" ? o : "normal";
        const densityLayers = stateGlyphs.density[mode];
        return createElement(
          "svg",
          {
            width: iconSize,
            height: iconSize,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: glyphStroke(iconSize),
            strokeLinecap: "round",
            strokeLinejoin: "round",
            shapeRendering: "geometricPrecision",
            overflow: "visible",
            className: "csb-v3-icon",
            "data-csb-icon": "density",
            "data-csb-morph": "density",
            "data-density": mode,
            "aria-hidden": !0,
            focusable: "false",
            style: me,
          },
          densityLayers.map((pathData, index) =>
            createElement("path", {
              key: index,
              "data-csb-morph-layer": String(index),
              d: pathData,
            }),
          ),
        );
      },
      RenameIcon: ({ size }) => glyph("pencil", size, "rename"),
      CopyIcon: ({ size }) => glyph("copy", size, "copy"),
      ArchiveIcon: ({ size }) => glyph("archive", size, "archive"),
      RestoreIcon: ({ size }) => glyph("archive-restore", size, "restore"),
      GripIcon: ({ size: t }) => glyph("grip-vertical", Number.isFinite(t) && t > 0 ? t : 16, "grip"),
      MoreIcon: ({size})=>glyph("ellipsis",size,"more"),
      BranchIcon: ({ size }) => glyph("git-branch", size, "branch"),
      SessionStatusGlyph: ({ kind: t, t: o, margin: y = !0 }) => {
        if (!isActiveStatusKind(t)) return null;
        if (t === "running")
          return createElement("span", {
            className: "csb-row-dot",
            "aria-hidden": !0,
          });
        const x =
          t === "unread"
            ? createElement(
                "svg",
                {
                  width: 12,
                  height: 12,
                  viewBox: "0 0 24 24",
                  fill: "currentColor",
                  "aria-hidden": !0,
                  focusable: "false",
                },
                createElement("circle", {
                  cx: 12,
                  cy: 12,
                  r: 5.5,
                }),
              )
            : opticalIcon(ie[t] || ie.pending, 12, "status");
        return createElement(
          "span",
          {
            className: "csb-v3-session-state",
            "data-csb-state": t,
            "data-csb-state-margin": y ? "yes" : "no",
            title: o(sidebarStatusLabel(t)),
            "aria-hidden": !0,
          },
          x,
        );
      },
      DotIcon: ({ size: t }) =>
        createElement(
          "svg",
          {
            width: t,
            height: t,
            viewBox: "0 0 24 24",
            fill: "currentColor",
            "aria-hidden": !0,
            focusable: "false",
            style: me,
          },
          createElement("circle", {
            cx: 12,
            cy: 12,
            r: 3.2,
          }),
        ),
      MarkIcon: ({ size: t, collapsed: o = !1 }) =>
        createElement(
          "svg",
          {
            width: t,
            height: t,
            viewBox: "0 0 24 24",
            fill: "none",
            shapeRendering: "geometricPrecision",
            className: "csb-mark-svg",
            "data-csb-mark-state": o ? "collapsed" : "expanded",
            "aria-hidden": !0,
            focusable: "false",
            style: me,
          },
          createElement("rect", {
            className: "csb-mark-frame",
            x: 3.25,
            y: 4.25,
            width: 17.5,
            height: 15.5,
            rx: 4.25,
            stroke: "currentColor",
            strokeWidth: 1.55,
            strokeOpacity: 0.54,
          }),
          createElement("rect", {
            className: "csb-mark-pane",
            x: o ? 13.2 : 6.4,
            y: 7.3,
            width: 4.4,
            height: 9.4,
            rx: 1.65,
            fill: "currentColor",
          }),
        ),
      TrashIcon: ({size=15}={})=>glyph("trash-2",size,"trash"),
    };
  }
  return {
    createSidebarIcons,
  };
}
