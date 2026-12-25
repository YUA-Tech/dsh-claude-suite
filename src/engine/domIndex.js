export default function initDomIndex() {
  function createDomIndex(Le = () => {}) {
    let me = null;
    function clear() {
      me = null;
    }
    function read(ye, B) {
      if (me && me.scope === ye) return (Le("hit"), me.value);
      clear();
      const J = B(ye);
      return (
        (me = {
          scope: ye,
          value: J,
        }),
        Le("build"),
        J
      );
    }
    return {
      read,
      clear,
    };
  }
  return {
    createDomIndex,
  };
}
