import { execute } from './engine/index.mjs';
import { parseDiagram } from './preview-tools.mjs';
import { cafeSource, deskStyle } from './cafe-source.mjs';
import { mountDiagram } from './cafe-viewer.mjs';

const home = document.querySelector('#home');
const cafe = document.querySelector('#cafe');
const editor = document.querySelector('#cafe-editor');
const source = document.querySelector('#cafe-source');
const error = document.querySelector('#cafe-error');
const edit = document.querySelector('#edit');
const compare = document.querySelector('#compare');
const host = document.querySelector('#viewer');
const tools = document.querySelector('#tools');
const theme = document.querySelector('#theme');
const notice = document.querySelector('#notice');
const fallback = document.querySelector('#fallback');
let scheme = cafe.dataset.scheme;
let diagram;
let generation = 0;

function dispose() {
  generation++;
  diagram?.detach();
  diagram = undefined;
  host.replaceChildren();
  compare.disabled = true;
}

function toggleEditor(open) {
  editor.hidden = !open;
  edit.setAttribute('aria-expanded', String(open));
}

function reject(message, diagnostic) {
  notice.textContent = 'Fix the source or reset the example to see the diagram.';
  notice.hidden = false;
  toggleEditor(true);
  source.setAttribute('aria-invalid', 'true');
  source.setAttribute('aria-errormessage', error.id);
  if (!diagnostic) {
    error.textContent = message;
    return;
  }
  const { line, column } = diagnostic;
  const location = document.createElement('button');
  location.textContent = `Line ${line}, column ${column}`;
  location.onclick = () => {
    const start = source.value.split('\n').slice(0, line - 1).reduce((sum, row) => sum + row.length + 1, 0);
    source.focus();
    source.setSelectionRange(start + column - 1, start + column - 1);
  };
  error.replaceChildren(location, ' · ', message);
}

async function render() {
  dispose();
  const run = generation;
  const draft = source.value;
  notice.hidden = true;
  error.replaceChildren();
  source.removeAttribute('aria-invalid');
  source.removeAttribute('aria-errormessage');
  try {
    try {
      diagram = mountDiagram(host, tools, draft, scheme);
      compare.disabled = !diagram.canCompare;
      return;
    } catch (error) {
      // Only ask the static renderer for diagnostics or static-only syntax.
      if (!(error instanceof SyntaxError)) throw error;
    }
    const result = await execute({ protocolVersion: 1, operation: 'render', source: draft, colorScheme: scheme });
    if (run !== generation) return;
    if (!result.svg) {
      const diagnostic = result.diagnostics?.[0];
      reject(diagnostic?.message ?? 'Could not draw this flowchart.', diagnostic);
      return;
    }
    // A group frame can be a source in static SVG but has no viewer target.
    const drawing = document.createElement('div');
    drawing.className = 'static-draft';
    drawing.tabIndex = 0;
    drawing.append(parseDiagram(result.svg, 'draft'));
    host.append(drawing);
    notice.textContent = 'Static preview. To explore connections, start the arrow at a step inside the group.';
    notice.hidden = false;
  } catch {
    if (run !== generation) return;
    reject('The viewer could not open this diagram.');
  } finally {
    if (run === generation) fallback.hidden = true;
  }
}

source.value = cafeSource(scheme);
source.addEventListener('input', render);
edit.onclick = () => {
  toggleEditor(editor.hidden || source.hasAttribute('aria-invalid'));
  if (!editor.hidden) source.focus({ preventScroll: true });
};
compare.onclick = () => diagram?.compare();
document.querySelector('#restore').onclick = () => {
  source.value = cafeSource(scheme);
  void render();
};
document.querySelector('#clear').onclick = () => void render();
theme.onclick = () => {
  const preset = deskStyle(scheme);
  scheme = scheme === 'dark' ? 'light' : 'dark';
  cafe.dataset.scheme = scheme;
  const fill = deskStyle(scheme);
  source.value = source.value.split('\n').map(line => line === preset ? fill : line).join('\n');
  theme.title = scheme === 'dark' ? 'Switch to light diagram' : 'Switch to dark diagram';
  theme.setAttribute('aria-label', theme.title);
  void render();
};

document.querySelector('.cafe-actions').hidden = false;
const invitation = document.querySelector('#invitation');
if (matchMedia('(pointer: coarse)').matches) invitation.textContent = 'Swipe to explore. Tap a step to pin it.';
invitation.hidden = false;
tools.hidden = false;
window.addEventListener('pagehide', dispose);
window.addEventListener('pageshow', event => {
  if (event.persisted && !home.hidden) void render();
});

export function setCafeVisible(visible) {
  if (visible) void render();
  else dispose();
}
