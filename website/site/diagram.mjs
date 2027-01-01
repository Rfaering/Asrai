import { execute } from './engine/index.mjs';
import { parseDiagram } from './preview-tools.mjs';
import { cafeSource, deskStyle } from './cafe-source.mjs';
import { mountDiagram } from './diagram-viewer.mjs';
import { palettes, settings } from './palettes.mjs';

const home = document.querySelector('#home');
const cafe = document.querySelector('#cafe');
const editor = document.querySelector('#cafe-editor');
const source = document.querySelector('#cafe-source');
const error = document.querySelector('#cafe-error');
const edit = document.querySelector('#edit');
const compare = document.querySelector('#compare');
const change = document.querySelector('#change-example');
const host = document.querySelector('#viewer');
const tools = document.querySelector('#tools');
const theme = document.querySelector('#theme');
const notice = document.querySelector('#notice');
const fallback = document.querySelector('#fallback');
const choices = document.querySelector('#palettes');
const feedback = document.querySelector('#feedback');
const front = { source: cafeSource('dark'), compare: true };
const drafts = new Map();
let draft;
let scheme;
let step;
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

async function render(position) {
  dispose();
  const run = generation;
  const text = source.value;
  notice.hidden = true;
  error.replaceChildren();
  source.removeAttribute('aria-invalid');
  source.removeAttribute('aria-errormessage');
  try {
    try {
      diagram = mountDiagram(host, tools, text, scheme, { position, fitSmall: step.fitSmall && !change.hidden });
      compare.disabled = !diagram.canCompare;
      return;
    } catch (error) {
      // Only ask the static renderer for diagnostics or static-only syntax.
      if (!(error instanceof SyntaxError)) throw error;
    }
    const result = await execute({ protocolVersion: 1, operation: 'render', source: text, colorScheme: scheme });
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

function preset(alternate = false) {
  const text = alternate ? step.source.replace(step.change.from, step.change.to) : step.source;
  return step.tint ? text.replace(step.tint.light, step.tint[scheme]) : text;
}

// Only offer the shortcut on the two authored versions. Never discard an edit.
function updateChange() {
  const original = step.change && source.value === preset();
  change.hidden = !step.change || draft.customTint || (!original && source.value !== preset(true));
  if (!change.hidden) change.textContent = original ? step.change.apply : step.change.undo;
}

change.onclick = () => {
  const position = diagram?.position({ keepScale: true });
  const original = source.value === preset();
  source.value = preset(original);
  update(position);
};

function update(position) {
  draft.text = source.value;
  updateChange();
  feedback.textContent = '';
  cafe.dataset.scheme = scheme;
  theme.title = scheme === 'dark' ? 'Switch to light diagram' : 'Switch to dark diagram';
  theme.setAttribute('aria-label', theme.title);
  if (step.palettes) {
    for (const [i, button] of [...choices.children].entries()) {
      button.setAttribute('aria-pressed', String(i === draft.index));
      const [fill, line] = (palettes[i].swatch ?? palettes[i])[scheme];
      button.style.setProperty('--fill', fill);
      button.style.setProperty('--stroke', line);
    }
  }
  void render(position);
}

// Share the recipe across styles. If the reader customizes a settings block,
// keep that exact block with the palette and canvas they edited.
function switchStyle(index, nextScheme) {
  const text = source.value;
  const header = text.match(/^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/)?.[0] ?? '';
  if (text.startsWith('---') && !header) {
    feedback.textContent = 'Close the settings block with --- before switching styles.';
    toggleEditor(true);
    return;
  }
  draft.headers.set(draft.index + scheme, header);
  const next = draft.headers.get(index + nextScheme) ?? settings(palettes[index], nextScheme);
  source.value = next + text.slice(header.length);
  draft.index = index;
  scheme = nextScheme;
  update(diagram?.position());
}

for (const [i, palette] of palettes.entries()) {
  const button = document.createElement('button');
  const swatch = document.createElement('span');
  button.append(swatch, palette.name);
  button.onclick = () => switchStyle(i, scheme);
  choices.append(button);
}

function initial() {
  const dark = step.compare || step.palettes || (!step.tint && !step.source.startsWith('---'));
  return { text: step.source, scheme: dark ? 'dark' : 'light', index: 0, headers: new Map() };
}

source.addEventListener('input', () => {
  // An author can type the other canvas's preset color. Remember the edit
  // even when a later theme switch makes the line look like a preset again.
  if (step.tint && !source.value.split('\n').includes(step.tint[scheme])) draft.customTint = true;
  update();
});
edit.onclick = () => {
  toggleEditor(editor.hidden || source.hasAttribute('aria-invalid'));
  if (!editor.hidden) source.focus();
};
compare.onclick = () => diagram?.compare();
document.querySelector('#copy').onclick = async () => {
  const run = generation;
  try {
    await navigator.clipboard.writeText(source.value);
    if (run === generation) feedback.textContent = 'Source copied.';
  } catch {
    if (run !== generation) return;
    source.focus();
    source.select();
    feedback.textContent = 'Source selected. Use your device’s Copy command.';
  }
};
document.querySelector('#restore').onclick = () => {
  draft.customTint = false;
  if (step.palettes) {
    draft.headers.delete(draft.index + scheme);
    source.value = settings(palettes[draft.index], scheme) + step.source;
  } else {
    source.value = step.compare ? cafeSource(scheme) : preset();
  }
  update();
};
document.querySelector('#clear').onclick = event => {
  void render();
  event.currentTarget.focus({ preventScroll: true });
};
theme.onclick = () => {
  const next = scheme === 'dark' ? 'light' : 'dark';
  if (step.palettes) {
    switchStyle(draft.index, next);
    theme.focus({ preventScroll: true });
    return;
  }
  if (step.compare || (step.tint && !draft.customTint)) {
    const tint = mode => step.compare ? deskStyle(mode) : step.tint[mode];
    source.value = source.value.split('\n').map(line => line === tint(scheme) ? tint(next) : line).join('\n');
  }
  scheme = next;
  update();
  theme.focus({ preventScroll: true });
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

export function showDiagram(lesson = front) {
  if (draft) draft.scheme = scheme;
  if (!lesson) return dispose();
  step = lesson;
  if (!drafts.has(step)) drafts.set(step, initial());
  draft = drafts.get(step);
  scheme = draft.scheme;
  source.value = draft.text;
  source.rows = step === front ? 12 : Math.min(12, Math.max(5, draft.text.split('\n').length));
  cafe.setAttribute('aria-label', step.title ?? 'Café order flowchart');
  compare.hidden = !step.compare;
  choices.hidden = !step.palettes;
  toggleEditor(false);
  update();
}
