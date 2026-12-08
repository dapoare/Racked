/*
 * Phones held upright during a match: the app turns its whole interface a quarter turn
 * (see `.app.rot` in styles.css) so the game is always played in landscape. Pointer events
 * still arrive in screen coordinates, so everything that reads a pointer position goes
 * through these helpers to get it back in the interface's own, unrotated axes.
 *
 * The rotation is 90° clockwise: the interface's x axis runs down the screen and its
 * y axis runs right-to-left.
 */
let rotated = false;

export const setRotated = (on: boolean) => { rotated = on; };
export const isRotated = () => rotated;

/** A pointer position inside `el`, measured along the element's own axes, plus its size. */
export function localPoint(el: Element, clientX: number, clientY: number) {
  const r = el.getBoundingClientRect();
  return rotated
    ? { x: clientY - r.top, y: r.right - clientX, w: r.height, h: r.width }
    : { x: clientX - r.left, y: clientY - r.top, w: r.width, h: r.height };
}

/** A pointer position in the interface's axes (only differences between two of these are meaningful). */
export function framePoint(clientX: number, clientY: number) {
  return rotated ? { x: clientY, y: -clientX } : { x: clientX, y: clientY };
}
