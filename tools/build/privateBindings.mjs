// Render and index helpers are private, single-call modules. Keep named dependencies in
// source, but avoid allocating large argument objects on every host render.
// Match fields by name. Keep argument evaluation in source order.
import { parse } from "acorn";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";

function parseModule(text) {
  return parse(text, { ecmaVersion: "latest", sourceType: "module" });
}
function* walk(node) {
  if (!node?.type) return;
  yield node;
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) for (const item of child) yield* walk(item);
    else if (child?.type) yield* walk(child);
  }
}
export function privateBindings(api) {
  for (const entry of ["src/sidebar/components.js", "src/engine/streamFade.js", "src/usage/usage.js"])
    lowerBindings(api, resolve(entry));
}
function lowerBindings(api, entry) {
  let source = readFileSync(entry, "utf8");
  const tree = parseModule(source),
    nodes = [...walk(tree)],
    files = new Map(),
    edits = [];
  for (const decl of tree.body) {
    if (
      decl.type !== "ImportDeclaration" ||
      !/^\.\/(components\/|createStreamIndex\.|createUsageRenderer\.|createCardMount\.)/.test(
        decl.source.value,
      ) ||
      decl.specifiers.length !== 1
    )
      continue;
    const spec = decl.specifiers[0],
      name = spec.local.name;
    if (spec.imported?.name !== name) continue;
    const refs = nodes.filter((n) => n.type === "Identifier" && n.name === name && n.start > decl.end);
    const call = nodes.find((n) => n.type === "CallExpression" && n.callee === refs[0]);
    if (refs.length !== 1 || !call || call.arguments.length !== 1) continue;
    const arg = call.arguments[0];
    if (arg.type !== "ObjectExpression") continue;
    const path = resolve(dirname(entry), decl.source.value),
      text = readFileSync(path, "utf8");
    const mod = parseModule(text);
    const fn = mod.body.find(
      (n) => n.type === "ExportNamedDeclaration" && n.declaration?.id?.name === name,
    )?.declaration;
    if (fn?.type !== "FunctionDeclaration" || fn.params.length !== 1) continue;
    const pattern = fn.params[0];
    const parameters = matchPrivateFields(pattern, arg);
    if (!parameters) continue;
    files.set(path, text.slice(0, pattern.start) + parameters.join(",") + text.slice(pattern.end));
    edits.push([
      arg.start,
      arg.end,
      arg.properties.map((p) => source.slice(p.value.start, p.value.end)).join(","),
    ]);
  }
  for (const [start, end, value] of edits.sort((a, b) => b[0] - a[0]))
    source = source.slice(0, start) + value + source.slice(end);
  files.set(entry, source);
  // A second caller would still pass the original object. Refuse to ship
  // mismatched signatures, even when both files parse and minify correctly.
  api.onEnd(({ metafile }) => {
    if (!metafile) return;
    for (const [importer, module] of Object.entries(metafile.inputs)) {
      for (const dependency of module.imports) {
        const target = resolve(dependency.path);
        if (!dependency.external && target !== entry && files.has(target) && resolve(importer) !== entry)
          throw Error(
            dependency.path +
              " is private to " +
              entry +
              ". Extract shared logic before importing it from " +
              importer,
          );
      }
    }
  });
  api.onLoad({ filter: /\.js$/ }, ({ path }) =>
    files.has(path) ? { contents: files.get(path), loader: "js" } : undefined,
  );
}

// Only simple shorthand bindings qualify. Defaults, rest, expressions and
// duplicate keys must retain JavaScript object semantics.
export function matchPrivateFields(pattern, argument) {
  if (pattern.type !== "ObjectPattern" || argument.type !== "ObjectExpression") return null;
  const remaining = new Set();
  for (const field of pattern.properties) {
    if (!field.shorthand || field.value.type !== "Identifier") return null;
    remaining.add(field.key.name);
  }
  const fields = [];
  for (const field of argument.properties) {
    if (
      field.kind !== "init" ||
      field.computed ||
      field.key.type !== "Identifier" ||
      !(field.shorthand || field.value.type === "ArrowFunctionExpression") ||
      !remaining.delete(field.key.name)
    )
      return null;
    fields.push(field.key.name);
  }
  return remaining.size ? null : fields;
}
