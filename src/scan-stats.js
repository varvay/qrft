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
  #copyTime = 0;
  #readTime = 0;

  /** `count` is the browser's running total of camera images. */
  image(count, now) {
    if (this.#startedAt === null) return;
    this.#firstImage ??= count;
    this.#lastImage = count;
    this.#now = now;
  }

  /** Counting starts with the first readable image, so aiming the camera is left out. */
  result(readable, copyTime, readTime, now) {
    if (this.#startedAt === null) {
      if (readable) this.#startedAt = this.#now = now;
      return;
    }
    this.checked++;
    if (readable) this.readable++;
    this.#copyTime += copyTime;
    this.#readTime += readTime;
    this.#now = now;
  }

  /** Returns null until there is a second of data. */
  summary() {
    const seconds = (this.#now - this.#startedAt) / 1000;
    if (this.#startedAt === null || seconds < 1 || this.checked === 0) return null;
    return {
      cameraRate: (this.#lastImage - (this.#firstImage ?? 0)) / seconds,
      checkedRate: this.checked / seconds,
      readableShare: this.readable / this.checked,
      copyTime: this.#copyTime / this.checked,
      readTime: this.#readTime / this.checked,
    };
  }
}
