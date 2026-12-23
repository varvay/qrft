import { MEASURES } from './timeline.js';
import { formatTime } from './util.js';

const POINTS = 60;
const HEIGHT = 56;
const LEFT = 36; // room for the axis labels
const PAD = 6;

const svg = (name, attributes) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};

const html = (name, className, text = '') => {
  const element = document.createElement(name);
  element.className = className;
  element.textContent = text;
  return element;
};

/** The next round number: 1, 2 or 5 times a power of ten. */
function roundUp(value) {
  const power = 10 ** Math.floor(Math.log10(value || 1));
  return [1, 2, 5, 10].map((step) => step * power).find((step) => step >= value);
}

const average = (values) => {
  const known = values.filter((value) => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
};
const format = (value) => (value === null ? '–' : value.toFixed(value < 10 ? 1 : 0));

let selectedAt = null; // seconds; kept when the charts are redrawn during a scan

export function clearSelection() {
  selectedAt = null;
}

/** Draws one small chart per measure, all over the same time. */
export function drawTimeline(container, timeline) {
  const points = timeline.points(POINTS);
  container.replaceChildren();
  container.hidden = points.length < 2;
  if (container.hidden) return;

  const width = container.clientWidth;
  const end = points.at(-1).seconds;
  const x = (seconds) => LEFT + (seconds / end) * (width - LEFT - PAD);
  const edge = Math.max(1, Math.round(points.length / 10));

  const time = html('p', 'chart-time');
  container.append(time);
  const panels = MEASURES.filter(({ chart }) => chart !== false).map(({ key, name, unit, max }) => {
    const title = unit ? `${name}, ${unit}` : name;
    const values = points.map((point) => point[key]);
    const top = max ?? roundUp(Math.max(...values.filter((value) => value !== null)));
    const y = (value) => PAD + (1 - value / top) * (HEIGHT - 2 * PAD);

    const summary = `${format(average(values.slice(0, edge)))} → ${format(average(values.slice(-edge)))}`;
    const label = html('span', 'chart-value');
    const heading = html('p', 'chart-heading');
    heading.append(html('span', '', title), label);

    const plot = svg('svg', { width, height: HEIGHT, role: 'img', 'aria-label': `${title}: ${summary}` });
    for (const tick of [0, top]) {
      plot.append(svg('line', { class: 'chart-grid', x1: LEFT, x2: width - PAD, y1: y(tick), y2: y(tick) }));
      const text = svg('text', { class: 'chart-tick', x: LEFT - 6, y: y(tick) + 4 });
      text.textContent = tick;
      plot.append(text);
    }
    let path = '';
    values.forEach((value, i) => {
      if (value === null) return;
      const joined = i > 0 && values[i - 1] !== null;
      path += `${joined ? 'L' : 'M'}${x(points[i].seconds).toFixed(1)} ${y(value).toFixed(1)}`;
    });
    const cursor = svg('line', { class: 'chart-cursor', y1: 0, y2: HEIGHT });
    plot.append(cursor, svg('path', { class: 'chart-line', d: path }));
    container.append(heading, plot);
    return { values, summary, label, cursor };
  });
  const axis = html('p', 'chart-axis');
  axis.append(html('span', '', 'Start'), html('span', '', formatTime(end)));
  container.append(axis);

  const select = (index) => {
    time.textContent = index === null ? 'Average of the first and last tenth. Touch a chart to see one moment.' : `After ${formatTime(points[index].seconds)}:`;
    for (const { values, summary, label, cursor } of panels) {
      label.textContent = index === null ? summary : format(values[index]);
      cursor.style.visibility = index === null ? 'hidden' : 'visible';
      if (index !== null) for (const side of ['x1', 'x2']) cursor.setAttribute(side, x(points[index].seconds));
    }
  };
  const nearest = (seconds) =>
    points.reduce((best, { seconds: at }, i) => (Math.abs(at - seconds) < Math.abs(points[best].seconds - seconds) ? i : best), 0);
  const selectAt = (seconds) => {
    selectedAt = seconds;
    select(seconds === null ? null : nearest(seconds));
  };
  container.onpointermove = container.onpointerdown = (event) => {
    selectAt(((event.clientX - container.getBoundingClientRect().left - LEFT) / (width - LEFT - PAD)) * end);
  };
  // After a touch, the moment stays selected so that it can be read.
  container.onpointerleave = ({ pointerType }) => pointerType === 'mouse' && selectAt(null);
  container.onkeydown = ({ key }) => {
    if (key === 'Escape') selectAt(null);
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    const index = nearest(selectedAt ?? 0) + (key === 'ArrowLeft' ? -1 : 1);
    selectAt(points[Math.min(points.length - 1, Math.max(0, index))].seconds);
  };
  selectAt(selectedAt);
}
