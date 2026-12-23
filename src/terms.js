import terms from '../TERMS.md?raw';
import { $ } from './util.js';

const ACCEPTED = 'qrft-accepted-terms';

/** Asks the person to accept the terms before they use the app, and again if the terms change. */
export function askForAgreement() {
  if (recall() === terms) return;
  const dialog = $('terms');
  let accepted = false;
  $('terms-text').replaceChildren(...render(terms));
  $('terms-accept').addEventListener('click', () => {
    accepted = true;
    remember();
    dialog.close();
  });
  // Escape and the back gesture close dialogs too, but don't accept anything.
  dialog.addEventListener('close', () => {
    if (!accepted) dialog.showModal();
  });
  dialog.showModal();
  dialog.scrollTop = 0;
}

/** Turns the few kinds of Markdown in the terms into elements. */
function render(markdown) {
  const elements = [];
  for (const line of markdown.split('\n').filter(Boolean)) {
    const [, marker, text] = line.match(/^(# |\d+\. )?(.*)$/);
    const element = document.createElement(marker === '# ' ? 'h2' : 'p');
    const plain = text.replace(/\[(.+?)\]\(.+?\)/g, '$1');
    if (marker && marker !== '# ') element.append(marker);
    for (const [i, part] of plain.split('**').entries()) {
      if (i % 2 === 0) element.append(part);
      else element.append(Object.assign(document.createElement('strong'), { textContent: part }));
    }
    elements.push(element);
  }
  return elements;
}

// Storage can be blocked, for example in a private window. Then the app asks every time.
function recall() {
  try {
    return localStorage.getItem(ACCEPTED);
  } catch {
    return null;
  }
}

function remember() {
  try {
    localStorage.setItem(ACCEPTED, terms);
  } catch {
    // it asks again next time
  }
}
