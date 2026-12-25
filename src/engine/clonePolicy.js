const blockedTags = new Set([
    "script",
    "style",
    "link",
    "meta",
    "base",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "video",
    "audio",
    "source",
    "track",
    "img",
    "image",
    "picture",
    "canvas",
    "template",
    "foreignobject",
    "animate",
    "animatetransform",
    "animatemotion",
    "set",
    "form",
    "portal",
    "fencedframe",
    "feimage",
  ]),
  blockedAttributes = new Set([
    "srcdoc",
    "src",
    "srcset",
    "ping",
    "autoplay",
    "background",
    "poster",
  ]),
  paintAttributes = new Set([
    "style",
    "fill",
    "stroke",
    "filter",
    "clip-path",
    "mask",
    "marker-start",
    "marker-mid",
    "marker-end",
    "cursor",
  ]),
  resource = /(?:url\s*\(|image-set\s*\()/i,
  imageSet = /image-set\s*\(/i,
  url = /url\s*\(/i,
  localRef = /url\s*\(\s*(['"]?)#[\w:.-]+\1\s*\)/gi,
  spaces = /[\u0000-\u0020\u007f]/g,
  unsafeScheme = /^(?:javascript|vbscript|data):/i;
export function safeCloneNode(node, budget) {
  if (node.nodeType !== 1) return true;
  const tag = (node.localName || "").toLowerCase();
  if (
    blockedTags.has(tag) ||
    tag.includes("-") ||
    node.hasAttribute?.("is") ||
    node.shadowRoot ||
    (node.attributes?.length || 0) > 100
  )
    return false;
  const attributes = node.attributes;
  if (!attributes) return true;
  for (let index = 0; index < attributes.length; index++) {
    const attr = attributes[index],
      name = attr.name.toLowerCase(),
      value = attr.value;
    budget.attributes += attr.name.length + value.length;
    if (
      budget.attributes > budget.limit ||
      value.length > 65536 ||
      name.startsWith("on") ||
      blockedAttributes.has(name) ||
      (paintAttributes.has(name) &&
        (value.includes("\\") ||
          value.includes("/*") ||
          (resource.test(value) &&
            (imageSet.test(value) ||
              url.test(value.replace(localRef, "")))))) ||
      ((name === "href" || name === "xlink:href") &&
        (tag === "use"
          ? !value.startsWith("#")
          : unsafeScheme.test(value.replace(spaces, ""))))
    )
      return false;
  }
  return true;
}
