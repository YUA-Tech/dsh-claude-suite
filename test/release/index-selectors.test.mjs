import test from "node:test";
import assert from "node:assert/strict";
import { indexSelectors } from "../../tools/build/indexSelectors.mjs";

test("split only equal-weight terminal lists and preserve selector order, states and media", () => {
  assert.equal(
    indexSelectors(
      '@media screen{#root :is(p,li,blockquote),nav>:is(.menu,[role="tab"]):hover{color:red}}',
    ),
    '@media screen{#root p,#root li,#root blockquote,nav>.menu:hover,nav>[role="tab"]:hover{color:red}}',
  );
  assert.equal(
    indexSelectors('.x :is(.a,.b)::before{content:":is(a,b)"}'),
    '.x .a::before,.x .b::before{content:":is(a,b)"}',
  );
});

test("mixed weights, forgiving lists, ancestors and keyed controls keep their original cascade", () => {
  for (const selector of [
    ":is(#root,body)",
    ".box :is(input,[role=button])",
    "input:is([type=url],[type=text])",
    ":is(.left,.right) p",
    ":is(.disabled:focus,.valid:focus)",
    ":is(.a, .b .c)",
    ":where(.a,.b)",
    ":is(.a,.b.c)",
    ":is(.a,:unsupported)",
    ":not(:is(.a,.b))",
    "&:is(.x,.y)",
  ]) {
    const css = selector + "{display:block}";
    assert.equal(indexSelectors(css), css);
  }
});
