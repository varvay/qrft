import './sender.js';
import { stopCamera } from './reader.js';

function showPage() {
  const page = location.hash === '#receive' ? 'receive' : 'send';
  for (const main of document.querySelectorAll('main')) main.hidden = main.id !== page;
  for (const link of document.querySelectorAll('nav a')) {
    link.ariaCurrent = link.hash === `#${page}` ? 'page' : null;
  }
  if (page !== 'receive') stopCamera();
}

addEventListener('hashchange', showPage);
showPage();
