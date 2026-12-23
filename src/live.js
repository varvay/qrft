import { QR_SIZE } from './qr.js';

const QUIET_ZONE = 4; // modules
const BUFFER = 45; // codes; at least 3 seconds
const REFILL = 15;

/** Shows QR codes on a canvas, one pixel per module, as they come from the worker. */
export class LivePlayer {
  #context;
  #image = new ImageData(QR_SIZE, QR_SIZE);
  #request;
  #codes = [];
  #requested = false;
  #nextAt = 0;
  #animation = 0;

  /** `request(count)` must lead to a call of `add` with that many codes. */
  constructor(canvas, fps, request) {
    this.fps = fps;
    this.#request = request;
    canvas.width = canvas.height = QR_SIZE + 2 * QUIET_ZONE;
    this.#context = canvas.getContext('2d');
    this.#context.fillStyle = '#fff';
    this.#context.fillRect(0, 0, canvas.width, canvas.height);
    this.#refill();
    this.#animation = requestAnimationFrame(this.#tick);
  }

  add(codes) {
    this.#codes.push(...codes);
    this.#requested = false;
    this.#refill();
  }

  stop() {
    cancelAnimationFrame(this.#animation);
  }

  #refill() {
    if (this.#requested || this.#codes.length > BUFFER - REFILL) return;
    this.#requested = true;
    this.#request(REFILL);
  }

  #tick = (now) => {
    this.#animation = requestAnimationFrame(this.#tick);
    // Screens refresh at slightly uneven times, so accept a refresh that is a little early.
    if (now < this.#nextAt - 4 || this.#codes.length === 0) return;
    const interval = 1000 / this.fps;
    // After a pause, go on from now instead of rushing to catch up.
    this.#nextAt = now - this.#nextAt > interval ? now + interval : this.#nextAt + interval;
    this.#draw(this.#codes.shift());
    this.#refill();
  };

  #draw(modules) {
    const pixels = new Uint32Array(this.#image.data.buffer);
    for (let i = 0; i < modules.length; i++) pixels[i] = modules[i] ? 0xff000000 : 0xffffffff;
    this.#context.putImageData(this.#image, QUIET_ZONE, QUIET_ZONE);
  }
}
