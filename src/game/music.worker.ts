import { renderLoop } from './soundtrack';

/** Renders the soundtrack loop off the main thread, so the game never stutters while it's made. */
self.onmessage = () => {
  const data = renderLoop();
  (self as unknown as Worker).postMessage(data, [data.buffer]);
};
