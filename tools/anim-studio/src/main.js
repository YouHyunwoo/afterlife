import { showLibrary } from './library.js';
import { Editor } from './editor.js';

const app = document.getElementById('app');
let current = null;

async function route() {
  current?.dispose?.();
  current = null;
  app.innerHTML = '';
  const m = location.hash.match(/^#\/edit\/(.+)$/);
  if (m) {
    current = new Editor(app, decodeURIComponent(m[1]), () => { location.hash = ''; });
    await current.init();
  } else {
    current = await showLibrary(app, id => { location.hash = `#/edit/${encodeURIComponent(id)}`; });
  }
}

window.addEventListener('hashchange', route);
route();
