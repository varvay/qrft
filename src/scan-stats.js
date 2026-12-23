/**
 * Tells apart the two reasons for missed codes: the device checks too few of the
 * camera's images, or the images it checks can't be read. Times are in milliseconds.
 */
export class ScanStats {
  checked = 0;
  readable = 0;
  #startedAt = null;
  #now = 0;
  #firstImage = null;
  #lastImage = 0;
  #codes = 0;
  #moduleSizes = 0;
  #copyTime = 0;
  #readTime = 0;

  /** `count` is the browser's running total of camera images. */
  image(count, now) {
    if (this.#startedAt === null) return;
    this.#firstImage ??= count;
    this.#lastImage = count;
    this.#now = now;
  }

  /** `frames` are those read in one image. Counting starts with the first readable image, so aiming is left out. */
  result(frames, copyTime, readTime, now) {
    if (this.#startedAt === null) {
      if (frames.length > 0) this.#startedAt = this.#now = now;
      return;
    }
    this.checked++;
    if (frames.length > 0) this.readable++;
    this.#codes += frames.length;
    for (const { moduleSize } of frames) this.#moduleSizes += moduleSize;
    this.#copyTime += copyTime;
    this.#readTime += readTime;
    this.#now = now;
  }

  /** Everything counted so far. */
  totals() {
    return {
      images: this.#lastImage - (this.#firstImage ?? 0),
      checked: this.checked,
      readable: this.readable,
      codes: this.#codes,
      moduleSizes: this.#moduleSizes,
      copyTime: this.#copyTime,
      readTime: this.#readTime,
    };
  }

  /** Returns null until there is a second of data. */
  summary() {
    const seconds = (this.#now - this.#startedAt) / 1000;
    if (this.#startedAt === null || seconds < 1 || this.checked === 0) return null;
    return {
      cameraRate: (this.#lastImage - (this.#firstImage ?? 0)) / seconds,
      checkedRate: this.checked / seconds,
      readableShare: this.readable / this.checked,
      codesPerImage: this.#codes / Math.max(1, this.readable),
      copyTime: this.#copyTime / this.checked,
      readTime: this.#readTime / this.checked,
    };
  }
}
