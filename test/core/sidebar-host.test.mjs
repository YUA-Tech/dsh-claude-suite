import assert from "node:assert/strict";
import test from "node:test";
import initActions from "../../src/sidebar/actions.js";
import initCommon from "../../src/engine/common.js";
import initPose from "../../src/engine/pose.js";
import initSpatial from "../../src/engine/spatial.js";
const common = initCommon(),
  pose = initPose(common);
function host() {
  const log = [],
    source = () => {
      let value = null;
      return { getSnapshot: () => value, set: (v) => (value = v) };
    };
  const noticeSource = source(),
    deleteSource = source(),
    sidebarFaceSource = source();
  const service = (names) =>
    Object.fromEntries(
      names.split(" ").map((name) => [
        name,
        (...args) => {
          log.push([name, ...args]);
          return true;
        },
      ]),
    );
  const ctx = {
    get: (key) => ctx[key],
    layout: service("selectPanel toggleSidebar"),
    uiWorkspace: service(
      "openSession startSession forkSession pinSession unpinSession archiveSession unarchiveSession pickDirectory",
    ),
    workspaces: service("archiveSession create rename delete"),
  };
  const env = { document: {}, navigator: { clipboard: service("writeText") } };
  const actions = initActions(common, new WeakMap()).createSidebarActions({
    ctx,
    env,
    noticeSource,
    deleteSource,
    sidebarFaceSource,
    getSessions: () => null,
  });
  return { ctx, actions, log, noticeSource, deleteSource, sidebarFaceSource };
}
test("session actions route to host and report refusals", async () => {
  const { actions: a, ctx, log, noticeSource, sidebarFaceSource } = host();
  a.openSession("s");
  a.newSession("p");
  a.toggleSidebar();
  a.togglePanel("tools", false);
  a.togglePanel("tools", true);
  assert.deepEqual(log.slice(0, 7), [
    ["selectPanel", null],
    ["openSession", "s"],
    ["selectPanel", null],
    ["startSession", "p", undefined],
    ["toggleSidebar"],
    ["selectPanel", "tools"],
    ["selectPanel", null],
  ]);
  a.setSidebarFace("rail");
  assert.equal(sidebarFaceSource.getSnapshot(), "rail");
  assert.ok(a.canBatchArchive());
  await a.togglePin("s", false);
  await a.togglePin("s", true);
  await a.archiveSession("s");
  await a.unarchiveSession("s");
  await a.forkSession("s");
  assert.deepEqual(
    log.slice(7).map((x) => x[0]),
    ["pinSession", "unpinSession", "archiveSession", "unarchiveSession", "forkSession"],
  );
  assert.equal(await a.applyBatch("invalid", "s"), false);
  ctx.uiWorkspace.archiveSession = () => false;
  await a.archiveSession("s");
  assert.equal(noticeSource.getSnapshot(), "archiveRefused");
  assert.equal(await a.applyBatch("archive", "s"), true);
  a.copySessionId("s");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(noticeSource.getSnapshot(), "sessionIdCopied");
  a.clearListNotice();
  assert.equal(noticeSource.getSnapshot(), null);
});
test("workspace permissions and pending deletion are checked against the current host", () => {
  const { actions: a, ctx, log, deleteSource, noticeSource } = host();
  assert.ok(a.canPickWorkspace() && a.canAddWorkspace() && a.canWorkspace("p", "rename", "rename"));
  a.pickWorkspacePath();
  a.createWorkspace("/tmp/example");
  a.renameWorkspace("p", "New");
  a.removeWorkspace("p");
  assert.deepEqual(log, [
    ["pickDirectory"],
    ["create", { path: "/tmp/example" }],
    ["rename", "p", "New"],
    ["delete", "p"],
  ]);
  let allowed = false;
  ctx.remoteAccess = { source: () => ({ getSnapshot: () => allowed }) };
  for (const value of [false, true]) {
    allowed = value;
    assert.equal(a.canDelete("s"), allowed);
    assert.equal(a.canRenameSession("s"), allowed);
    assert.equal(a.canWorkspace("p", "rename", "rename"), allowed);
    a.requestDelete("s", "Title");
    assert.equal(!!deleteSource.getSnapshot(), allowed);
  }
  a.requestDelete("other", "Other");
  assert.equal(deleteSource.getSnapshot().id, "s");
  a.finishDelete({ id: "s" }, true, false, false, true);
  assert.equal(deleteSource.getSnapshot(), null);
  assert.equal(noticeSource.getSnapshot(), "deleteSuccessLeftover");
});
test("native menus keep their opener and dispose disabled and enabled commands", async () => {
  const { actions: a, ctx, log, noticeSource } = host();
  a.openExtensionMenu({ id: "s" }, null);
  assert.equal(noticeSource.getSnapshot(), "actionFailed");
  let disabled = true;
  ctx.contextMenus = {
    opener: { getSnapshot: () => "open" },
    open: (_, point) => log.push(point),
    close: () => log.push("close"),
    resolve: () => ({
      source: { getSnapshot: () => [{ id: "pin", disabled }] },
      select: (id) => log.push(id),
      dispose: () => log.push("disposed"),
    }),
  };
  const button = { isConnected: true, focus() {}, getBoundingClientRect: () => ({ left: 20, bottom: 30 }) };
  assert.equal(a.contextMenuSource(), ctx.contextMenus.opener);
  a.openNativeMenu({ kind: "session" }, button, "open");
  a.openExtensionMenu({ id: "s" }, button);
  assert.ok(await a.runNativeSessionAction("s", "S", "pin"));
  disabled = false;
  assert.ok(await a.runNativeSessionAction("s", "S", "pin"));
  assert.deepEqual(log, ["close", { x: 20, y: 30 }, "disposed", "pin", "disposed"]);
});
test("sidebar placement avoids reserved areas, invalidates anchors and detaches media subscriptions", () => {
  const env = new EventTarget(),
    queries = new Map(),
    settles = [],
    shifts = [];
  env.document = new EventTarget();
  env.matchMedia = (q) => {
    const m = new EventTarget();
    queries.set(q, m);
    return m;
  };
  const media = common.createMediaRegistry(env);
  const core = initSpatial(common, pose).createSpatialCore(env, {}, media);
  const off = core.onSettle((reason) => settles.push(reason)),
    stop = core.onLayoutShift((items) => shifts.push(items[0].source));
  core.start();
  core.start();
  const rect = { left: 10, top: 10, width: 40, height: 20 };
  core.recordAnchor("sidebar", rect);
  assert.equal(core.consumeAnchor("sidebar").rect.right, 50);
  assert.equal(core.consumeAnchor("sidebar"), null);
  const remove = core.registerRegion("toolbar", () => rect);
  assert.equal(
    core.avoidRegions({ x: 12, y: 12, width: 40, height: 40 }, null, { width: 500, height: 500 }).y,
    38,
  );
  remove();
  assert.deepEqual(core.getRegions(), []);
  core.recordAnchor("sidebar", rect);
  env.dispatchEvent(new Event("resize"));
  assert.equal(core.peekAnchor("sidebar"), null);
  env.document.dispatchEvent(new Event("visibilitychange"));
  for (const [q, m] of queries) {
    m.matches = true;
    m.dispatchEvent(new Event("change"));
    assert.equal(media.matches(q), true);
  }
  assert.deepEqual(shifts, ["viewport"]);
  assert.deepEqual(settles, ["resize", "visibility", "reduced-motion", "forced-colors"]);
  assert.equal(core.snapshot().handoffs, 1);
  off();
  stop();
  core.dispose();
  media.dispose();
  env.dispatchEvent(new Event("resize"));
  assert.equal(core.snapshot().settles, 4);
});
test("sidebar retargeting preserves offset and velocity and skips offscreen rows", () => {
  const target = {},
    animation = {
      playbackRate: 1,
      playState: "running",
      effect: {
        target,
        getTiming: () => ({
          duration: 200,
          iterations: 1,
          iterationStart: 0,
          delay: 0,
          endDelay: 0,
          direction: "normal",
          easing: "linear",
        }),
        getComputedTiming: () => ({ localTime: 100, progress: 0.5 }),
        getKeyframes: () =>
          [0, 1].map((i) => ({
            computedOffset: i,
            translate: "0px " + 40 * i + "px",
            composite: "auto",
            easing: "linear",
          })),
      },
    };
  assert.deepEqual(pose.trackVelocity(animation, target, "translate"), [0, 0.2]);
  assert.deepEqual(pose.sampleTrackOffset(animation, target, "translate"), [0, 20]);
  assert.equal(pose.trackVelocity(animation, {}, "translate"), null);
  assert.equal(pose.springTrack([0, 20], [0, 0.2], 200, "translate").frames.at(-1).translate, "0px 0px");
  assert.ok(pose.motionSlope("ease-out", 0.4) > 0);
  const near = { top: 0, bottom: 20 },
    far = { top: 500, bottom: 520 };
  const plan = pose.planSidebarMotion(
    { top: 0, bottom: 200 },
    [near, far, far, far],
    [
      [near, 20],
      [far, 20],
    ],
    true,
    () => true,
    () => 5,
    (x) => x,
  );
  assert.deepEqual(plan.entering, [near]);
  assert.equal(plan.moves[0].from, 25);
  assert.equal(plan.offscreen[0].item, far);
});
