export default function initHero(tokensModule) {
  const { CLAUDE_SPARK_PATH, CLAUDE_SPARK_VIEWBOX } = tokensModule;
  function installClaudeHero(me, doc) {
    function ue({ size: ye = 32, className: B } = {}) {
      return doc.createElement(
        "svg",
        {
          viewBox: CLAUDE_SPARK_VIEWBOX,
          width: ye,
          height: ye,
          className: B,
          "aria-hidden": "true",
          focusable: "false",
        },
        doc.createElement("path", {
          d: CLAUDE_SPARK_PATH,
          fill: "#d97757",
        }),
      );
    }
    return me.slots.inject("conversation.hero.brand.mark", () =>
      me.slots.register(
        {
          name: "conversation.hero.brand.mark",
        },
        ue,
      ),
    );
  }
  return {
    installClaudeHero,
  };
}
