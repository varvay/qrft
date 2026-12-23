import { QR_SIZE } from './qr.js';

const GAP = 4; // modules around and between the codes
const BUFFER = 45; // screens; at least 3 seconds
const REFILL = 15; // screens

/** Shows grids of QR codes on a canvas, one pixel per module, as they come from the worker. */
export class LivePlayer {
  #canvas;
  #context;
  #columns;
  #rows;
  #image = new ImageData(QR_SIZE, QR_SIZE);
  #request;
  #codes = [];
  #requested = false;
  #nextAt = 0;
  #animation = 0;

  /** `request(count)` must lead to a call of `add` with that many codes. */
  constructor(canvas, fps, layout, request) {
    this.fps = fps;
    this.#request = request;
    this.#canvas = canvas;
    this.#context = canvas.getContext('2d');
    this.setLayout(layout);
    this.#animation = requestAnimationFrame(this.#tick);
  }

  setLayout({ columns, rows }) {
    this.#columns = columns;
    this.#rows = rows;
    this.#canvas.width = columns * (QR_SIZE + GAP) + GAP;
    this.#canvas.height = rows * (QR_SIZE + GAP) + GAP;
    this.#context.fillStyle = '#fff';
    this.#context.fillRect(0, 0, this.#canvas.width, this.#canvas.height);
    this.#refill();
  }

  get #codesPerScreen() {
    return this.#columns * this.#rows;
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
    if (this.#requested || this.#codes.length > (BUFFER - REFILL) * this.#codesPerScreen) return;
    this.#requested = true;
    this.#request(REFILL * this.#codesPerScreen);
  }

  #tick = (now) => {
    this.#animation = requestAnimationFrame(this.#tick);
    // Screens refresh at slightly uneven times, so accept a refresh that is a little early.
    if (now < this.#nextAt - 4 || this.#codes.length < this.#codesPerScreen) return;
    const interval = 1000 / this.fps;
    // After a pause, go on from now instead of rushing to catch up.
    this.#nextAt = now - this.#nextAt > interval ? now + interval : this.#nextAt + interval;
    for (let row = 0; row < this.#rows; row++) {
      for (let column = 0; column < this.#columns; column++) this.#draw(this.#codes.shift(), column, row);
    }
    this.#refill();
  };

  #draw(modules, column, row) {
    const pixels = new Uint32Array(this.#image.data.buffer);
    for (let i = 0; i < modules.length; i++) pixels[i] = modules[i] ? 0xff000000 : 0xffffffff;
    this.#context.putImageData(this.#image, GAP + column * (QR_SIZE + GAP), GAP + row * (QR_SIZE + GAP));
  }
}
