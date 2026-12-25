// Callers cap UTF-8 bytes before entry. Native parsing checks grammar. Visit
// object keys separately because JSON.parse silently keeps only the last one.
export function parseConfig(text) {
  const value = JSON.parse(text);
  const scopes = [];
  for (let index = 0; index < text.length; index++) {
    const token = text[index];
    if (token === "{" || token === "[") {
      if (scopes.length >= 12) throw new SyntaxError("Configuration too deeply nested");
      scopes.push(token === "{" ? new Set() : null);
    } else if (token === "}" || token === "]") {
      scopes.pop();
    } else if (token === '"') {
      const start = index;
      while (++index < text.length && text[index] !== '"') {
        if (text[index] === "\\") index++;
      }
      let next = index + 1;
      while (next < text.length && text.charCodeAt(next) <= 32) next++;
      if (text[next] !== ":") continue;
      const name = JSON.parse(text.slice(start, index + 1));
      const keys = scopes[scopes.length - 1];
      if (keys.has(name)) throw new SyntaxError("Duplicate configuration key");
      keys.add(name);
    }
  }
  return value;
}
