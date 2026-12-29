// The 0.3 renderer stamps the module identity on StoredEntry. Older
// renderers only have the (often minified) diagnostic Cordis name. In
// that case require the Chat children AND matching sibling registrations.
const OFFICIAL = /^(?:@deepseek-ai\/)?dsh-client-ui-(?:chat|conversation)(?:\/client)?$/;
export function ownsAssistant(candidate, entries) {
  if (candidate.module != null) return OFFICIAL.test(candidate.module);
  const owner = candidate.registrant ?? candidate.options.registrant;
  if (owner == null) return false;
  if (OFFICIAL.test(owner)) return true;
  if (candidate.locale !== "chat" || typeof candidate.inject !== "function") return false;
  for (const name of ["conversation.chat.reasoning.body", "conversation.chat.message.images"]) {
    const child = candidate.children?.[name];
    if (child?.scope !== "session" || child.kind !== "single") return false;
  }
  return ["user", "turn-tail"].every((key) =>
    entries.some(
      (row) =>
        row.options?.key === key && row.locale === "chat" && row.registrant === owner && row.module == null,
    ),
  );
}
