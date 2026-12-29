import test from "node:test";
import { paintMatrix } from "../../src/features/effortMatrix.js";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
function trace(paint, dark, dpr, width) {
  const hash = createHash("sha256");
  let ms = 0,
    count = 0;
  const ctx = {
    clearRect(...rect) {
      hash.update("clear" + rect);
    },
    fillRect(...rect) {
      hash.update(this.fillStyle + "/" + rect);
      count++;
    },
  };
  const canvas = {
    isConnected: true,
    ownerDocument: { body: { hasAttribute: () => dark } },
    getContext: () => ctx,
  };
  const env = { devicePixelRatio: dpr, performance: { now: () => ms } };
  const state = { width };
  const palette = { lightRgb: [124, 58, 237], rgb: [163, 89, 255] };
  for (let i = 0; i < 195; i++) {
    ms = (i * 1000) / 30;
    paint(canvas, palette, true, 0, state, env, false);
  }
  paint(canvas, palette, true, 0, state, env, true);
  paint(canvas, palette, false, 0, state, env, false);
  return [count, hash.digest("hex")];
}

for (const [dark, dpr, width, count, digest] of [
  [
    false,
    1.5,
    272,
    50796,
    "079c65b3adcfcbaa2a4b929bb8f1e83c5868f1cd50febfbd148504c7064a8e87",
  ],
  [
    true,
    2,
    338,
    58322,
    "3c158078710f764fb2f11215eb9a3edf29ae617eb13afbf2fd24cea2b023cb67",
  ],
  [
    false,
    1,
    227,
    38586,
    "82feb773fef9339b40087777af16a974a16ec1df65ce7020f8ad9e9937adb67f",
  ],
  [
    true,
    1.25,
    301,
    53635,
    "9849ea7444d3f89e77bca4b322c8a6a30962305016af81bf82dc04749539c845",
  ],
])
  test("matrix geometry, color, alpha and draw order at DPR " + dpr, () => {
    assert.deepEqual(trace(paintMatrix, dark, dpr, width), [count, digest]);
  });
test("matrix reuses geometry across themes and rebinds replaced canvas contexts", () => {
  const env = { devicePixelRatio: 1, performance: { now: () => 500 } };
  let dark = false;
  const state = { width: 272 };
  const draws = [[], []];
  function surface(index) {
    const ctx = {
      clearRect() {},
      fillRect() {
        draws[index].push(this.fillStyle);
      },
    };
    return {
      isConnected: true,
      ownerDocument: { body: { hasAttribute: () => dark } },
      getContext: () => ctx,
    };
  }
  const canvas = surface(0);
  const render = (c) => paintMatrix(c, {}, true, 0, state, env, true);
  render(canvas);
  const field = state.field;
  dark = true;
  render(surface(1));
  assert.equal(state.field, field);
  assert.equal(draws[0].length, draws[1].length);
  assert.notDeepEqual(draws[0], draws[1]);
  env.devicePixelRatio = 2;
  render(canvas);
  assert.notEqual(state.field, field);
});

test("fallback measurement runs once per canvas and yields to observed width", () => {
  const state = {};
  const env = {devicePixelRatio:1,performance:{now:()=>123}};
  let reads = 0;
  const canvas = {isConnected:true, ownerDocument:{body:{hasAttribute:()=>false}},
    getContext:()=>({clearRect(){}, fillRect(){}}),
    get clientWidth() { reads++; return 254; }};
  for(let i=0;i<20;i++) paintMatrix(canvas,{},true,0,state,env,false);
  assert.equal(reads,1);
  state.width=318;
  paintMatrix(canvas,{},true,0,state,env,false);
  assert.equal(canvas.width,318);
  assert.equal(reads,1);
});
