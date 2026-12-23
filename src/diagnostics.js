// Collects everything that could explain why a scan speeds up or slows down, as named
// values per second for the CSV. None of it leaves the device unless the person sends the file.

const REGIONS = ['1', '2', '3', '4', '5', '6'];

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const least = (values) => (values.length ? Math.min(...values) : null);
const most = (values) => (values.length ? Math.max(...values) : null);

/** Averages what the workers report about the images of one second. */
export class ImageDiagnostics {
  #images = [];

  add(image) {
    this.#images.push(image);
  }

  /** Returns the values since the last call. */
  take() {
    const images = this.#images;
    this.#images = [];
    const full = images.filter(({ reportFailed }) => !reportFailed);
    const quick = images.filter(({ reportFailed }) => reportFailed);
    const about = (key) => mean(images.map(({ picture }) => picture[key]));
    const codes = images.flatMap((image) => image.codes);
    const read = codes.filter((code) => code.read);
    const countRead = (list) => list.map((image) => image.codes.filter((code) => code.read).length);
    // Codes shown together have numbers in a row. A wider spread means the image caught two screens.
    const spreads = images
      .map(({ frames }) => frames.map(({ index }) => index))
      .filter((indexes) => indexes.length > 1)
      .map((indexes) => Math.max(...indexes) - Math.min(...indexes) + 1);

    const values = {
      'Codes read per image': mean(countRead(images)),
      'Images with no code': countRead(images).filter((count) => count === 0).length,
      'Most codes in one image': most(countRead(images)),
      'Spread of code numbers in an image': mean(spreads),
      'Quick reads': quick.length,
      'Quick: codes read per image': mean(countRead(quick)),
      'Quick: codes found but unreadable per image': mean(quick.map((image) => image.codes.filter((code) => !code.read).length)),
      'Quick: reading time (ms)': mean(quick.map(({ readTime }) => readTime)),
      'Full: codes read per image': mean(countRead(full)),
      'Full: reading time (ms)': mean(full.map(({ readTime }) => readTime)),
      'Longest copy (ms)': most(images.map(({ copyTime }) => copyTime)),
      'Longest read (ms)': most(images.map(({ readTime }) => readTime)),
      'Measuring time (ms)': mean(images.map(({ measureTime }) => measureTime)),
      'Brightness (0-255)': about('brightness'),
      'Dark level (0-255)': about('dark'),
      'Light level (0-255)': about('light'),
      'Overexposed (%)': about('overexposed'),
      'Sharpness across (%)': about('sharpnessX'),
      'Sharpness down (%)': about('sharpnessY'),
      'Darkest region (0-255)': about('darkestRegion'),
      'Lightest region (0-255)': about('lightestRegion'),
      'QR module size (pixels)': mean(read.map(({ moduleSize }) => moduleSize)),
      'Smallest QR module size (pixels)': least(read.map(({ moduleSize }) => moduleSize)),
      'Largest QR module size (pixels)': most(read.map(({ moduleSize }) => moduleSize)),
      'Code angle (degrees)': mean(read.map(({ angle }) => angle)),
      'Code tilt across (%)': mean(read.map(({ tiltX }) => tiltX)),
      'Code tilt down (%)': mean(read.map(({ tiltY }) => tiltY)),
      'Codes left edge (pixels)': least(codes.map(({ left }) => left)),
      'Codes right edge (pixels)': most(codes.map(({ right }) => right)),
      'Codes top edge (pixels)': least(codes.map(({ top }) => top)),
      'Codes bottom edge (pixels)': most(codes.map(({ bottom }) => bottom)),
    };
    for (const [i, name] of REGIONS.entries()) {
      values[`Region ${name}: codes read`] = read.filter(({ region }) => region === i).length;
    }
    for (const [i, name] of REGIONS.entries()) {
      values[`Region ${name}: found but unreadable (quick reads)`] = codes.filter((code) => !code.read && code.region === i).length;
    }
    return values;
  }
}

/** Every setting the browser reports for the camera, whatever it is called. */
export function cameraSettings(stream) {
  const settings = stream?.getVideoTracks()[0]?.getSettings?.() ?? {};
  return Object.fromEntries(
    Object.entries(settings)
      .filter(([name]) => !['deviceId', 'groupId'].includes(name))
      .map(([name, value]) => [`Camera ${name}`, typeof value === 'object' ? JSON.stringify(value) : value]),
  );
}

/** Watches the device itself: battery, movement, memory, processor load and delays of the page. */
export class DeviceDiagnostics {
  #battery = null;
  #pressure = null;
  #pressureObserver = null;
  #accelerations = [];
  #orientation = null;
  #delays = [];
  #timer = 0;

  constructor() {
    navigator.getBattery?.().then((battery) => (this.#battery = battery), () => {});
    addEventListener('devicemotion', this.#onMotion);
    addEventListener('deviceorientation', this.#onOrientation);
    if (globalThis.PressureObserver) {
      this.#pressureObserver = new PressureObserver((records) => (this.#pressure = records.at(-1).state));
      this.#pressureObserver.observe('cpu', { sampleInterval: 1000 }).catch(() => {});
    }
    // A timer that runs late shows how long the page was busy.
    let expected = performance.now() + 100;
    this.#timer = setInterval(() => {
      const now = performance.now();
      this.#delays.push(Math.max(0, now - expected));
      expected = now + 100;
    }, 100);
  }

  #onMotion = ({ acceleration }) => {
    if (acceleration?.x != null) this.#accelerations.push(Math.hypot(acceleration.x, acceleration.y, acceleration.z));
  };

  #onOrientation = ({ alpha, beta, gamma }) => {
    this.#orientation = { alpha, beta, gamma };
  };

  /** Returns the values since the last call. */
  take() {
    const values = {
      'Page delay (ms)': most(this.#delays),
      'Page hidden': Number(document.hidden),
      'Battery (%)': this.#battery ? 100 * this.#battery.level : null,
      Charging: this.#battery ? Number(this.#battery.charging) : null,
      'Processor pressure': this.#pressure,
      'Memory used (MB)': performance.memory ? performance.memory.usedJSHeapSize / 1e6 : null,
      'Movement, average (m/s²)': mean(this.#accelerations),
      'Movement, strongest (m/s²)': most(this.#accelerations),
      'Phone direction (degrees)': this.#orientation?.alpha,
      'Phone tilt front to back (degrees)': this.#orientation?.beta,
      'Phone tilt left to right (degrees)': this.#orientation?.gamma,
      'Screen rotation (degrees)': screen.orientation?.angle,
    };
    this.#delays = [];
    this.#accelerations = [];
    return values;
  }

  stop() {
    clearInterval(this.#timer);
    this.#pressureObserver?.disconnect();
    removeEventListener('devicemotion', this.#onMotion);
    removeEventListener('deviceorientation', this.#onOrientation);
  }
}

/** What stays the same during a scan. */
export function deviceFacts(stream, workers) {
  const track = stream?.getVideoTracks()[0];
  const { deviceId, groupId, ...capabilities } = track?.getCapabilities?.() ?? {};
  return {
    Browser: navigator.userAgent,
    'Processor cores': navigator.hardwareConcurrency,
    'Memory (GB)': navigator.deviceMemory,
    Workers: workers,
    Camera: track?.label,
    'Camera can do': JSON.stringify(capabilities),
  };
}
