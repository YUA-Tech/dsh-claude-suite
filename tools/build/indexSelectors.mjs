import postcss from "postcss";
import selectors from "postcss-selector-parser";

// An unkeyed :is() in the last compound sends even plain Markdown through
// control and panel selectors. Split just the lists for which every branch
// has the same specificity. Keep pseudo classes and complex paths inside
// the forgiving selector list. They can have different support per browser.
function weight(branch) {
  let classes = 0,
    tags = 0;
  for (const part of branch.nodes) {
    if (part.type === "attribute" || part.type === "class") classes++;
    else if (part.type === "tag" && !part.namespace) tags++;
    else return;
  }
  if (classes + tags > 0 && tags <= 1) return classes * 2 + tags;
}

function expand(branch) {
  const parts = branch.nodes;
  const start = parts.findLastIndex((part) => part.type === "combinator") + 1;
  const choice = parts[start];
  if (choice?.type !== "pseudo" || choice.value !== ":is" || choice.nodes.length < 2)
    return String(branch);
  const specificity = weight(choice.first);
  if (!specificity || choice.nodes.some((item) => weight(item) !== specificity)) return String(branch);
  const prefix = parts.slice(0, start).join("");
  const suffix = parts.slice(start + 1).join("");
  return choice.nodes.map((item) => prefix + String(item).trim() + suffix).join(",");
}

export function indexSelectors(css) {
  if (!css.includes(":is(")) return css;
  const sheet = postcss.parse(css);
  sheet.walkRules((rule) => {
    if (!rule.selector.includes(":is(")) return;
    rule.selector = selectors().astSync(rule.selector).nodes.map(expand).join(",");
  });
  return sheet.toString();
}
