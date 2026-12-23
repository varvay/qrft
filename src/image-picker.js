const SLOTS = 6; // camera images until the pattern repeats: screens last 1.5, 2, 3 or 6 of them at 30 images per second
const WEIGHT = 0.2; // of the newest image in a slot's average
const MIN_IMAGES = 3; // per slot before it can be judged
const POOR = 0.4; // of the codes in the best slot
const RETRY_EVERY = 8; // images of a poor slot, to notice when it gets better
const SURPRISES = 2; // poor images in a row from good slots before learning again

/**
 * Chooses which camera images are worth reading.
 *
 * The screen changes every 1.5, 2, 3 or 6 camera images. When the camera's shutter is open
 * during a change, the image shows two screens at once and none of its codes can be read.
 * This then happens in a repeating pattern, such as every 2nd or 3rd image, and slowly
 * shifts, because the two devices' clocks differ a little. Such images also take the longest
 * to read. Leaving them out keeps the workers free for the clear ones.
 */
export class ImagePicker {
  skipped = 0;
  #surprises = 0;
  #slots;

  constructor() {
    this.#forget();
  }

  #forget() {
    this.#surprises = 0;
    this.#slots = Array.from({ length: SLOTS }, () => ({ images: 0, codes: 0, passedOver: 0 }));
  }

  get #best() {
    const judged = this.#slots.filter(({ images }) => images >= MIN_IMAGES);
    return Math.max(0, ...judged.map(({ codes }) => codes));
  }

  /** `count` numbers the camera's images, including any that the browser dropped. */
  wants(count) {
    const slot = this.#slots[count % SLOTS];
    if (slot.images < MIN_IMAGES || slot.codes >= this.#best * POOR) return true;
    if (++slot.passedOver % RETRY_EVERY === 0) return true;
    this.skipped++;
    return false;
  }

  /** Tells how many codes were read in the image with this count. */
  result(count, codes) {
    const slot = this.#slots[count % SLOTS];
    const poor = this.#best * POOR;
    if (slot.images >= MIN_IMAGES && slot.codes >= poor) {
      this.#surprises = codes < poor ? this.#surprises + 1 : 0;
      if (this.#surprises >= SURPRISES) return this.#forget(); // the pattern has moved
    }
    slot.images++;
    slot.codes += (codes - slot.codes) * Math.max(WEIGHT, 1 / slot.images);
  }
}

/** Numbers the camera's images by their time, so that the numbers also count dropped ones. */
export class ImageCounter {
  #interval;
  #count = 0;
  #last = null;

  constructor(imagesPerSecond) {
    this.#interval = 1000 / imagesPerSecond;
  }

  /** `time` is when the camera took the image, in milliseconds. */
  next(time) {
    if (this.#last !== null) this.#count += Math.max(1, Math.round((time - this.#last) / this.#interval));
    this.#last = time;
    return this.#count;
  }
}
