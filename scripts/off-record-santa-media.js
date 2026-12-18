const original = new URL('../widgets/santa-game/santa.jpg', import.meta.url).href;

export default Object.freeze({
  portrait: original,
  failure: original,
  success: original,
});
