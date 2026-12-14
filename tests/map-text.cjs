// Install in an offline Playwright page before loading the map. Canvas turns
// missing strings into visible labels, even when the page reports no errors.
module.exports = function checkMapText() {
  const context = CanvasRenderingContext2D.prototype;
  const fill = context.fillText;
  let reported = false;
  context.fillText = function (value, x, y, ...args) {
    if (
      !reported &&
      (value == null ||
        /^(undefined|null|NaN|\[object Object\])$/.test(String(value)) ||
        !Number.isFinite(x) ||
        !Number.isFinite(y))
    ) {
      reported = true;
      console.error(`Invalid map label "${value}" at ${x}, ${y}`);
    }
    return fill.call(this, value, x, y, ...args);
  };
};
