import { execute } from './engine/index.mjs';
import { examples } from './storyboard.mjs';
import { parseDiagram, sampleTime } from './preview-tools.mjs';
import { source, saveDraft, loadDraft, clearError, showError } from './editor.mjs';

const diagram = document.querySelector('#diagram');
const staticDiagram = diagram.querySelector('svg').cloneNode(true);
const canvas = document.querySelector('.canvas');
const staticLabel = canvas.getAttribute('aria-label');
const emptyPreview = document.querySelector('#empty-preview');
const buttons = document.querySelectorAll('[data-example]');
const play = document.querySelector('#play');
const playLabel = document.querySelector('#play-label');
const progress = document.querySelector('#progress');
const elapsed = document.querySelector('#elapsed');
const duration = document.querySelector('#duration');
const status = document.querySelector('#status');

let example = examples.handoffs;
let position = 0;
let playing = false;
let edited = false;
let generation = 0;
let frameId;

function updateControls(ms) {
  position = ms;
  progress.value = ms;
  elapsed.textContent = (ms / 1000).toFixed(3);
  progress.setAttribute('aria-valuetext', `${ms / 1000} of ${example.durationMs / 1000} seconds`);
  let label = ms ? 'Resume' : 'Play';
  if (ms === example.durationMs) label = 'Replay';
  if (edited) label = 'Replay edit';
  if (playing) label = 'Pause';
  if (playLabel.textContent !== label) {
    playLabel.textContent = label;
    play.dataset.mode = label.toLowerCase();
  }
}

function announce(message) {
  if (status.textContent !== message) status.textContent = message;
}

// Translate the pinned engine's sampled paint into the site's palette. The
// blue channel spans 255 (idle #eff6ff) to 138 (active #fde68a).
function styleNodes() {
  for (const shape of diagram.querySelectorAll('[data-node-shape]')) {
    const blue = parseInt(shape.getAttribute('fill').slice(-2), 16);
    const weight = (255 - blue) / (255 - 138);
    shape.style.setProperty('--highlight', `${weight * 100}%`);
    shape.parentElement.classList.toggle('light', weight >= 0.38);
  }
  fitLabels();
}

// Leave space for the marker inside each end of a node, even on mobile.
function fitLabels() {
  for (const text of diagram.querySelectorAll('[data-node-id] > text:not([data-completion-node-id])')) {
    text.style.removeProperty('font-size');
    const available = text.previousElementSibling.getBBox().width - 28;
    const width = text.getComputedTextLength();
    if (width > available && available > 0) {
      text.style.fontSize = `${parseFloat(getComputedStyle(text).fontSize) * available / width}px`;
    }
  }
}

document.fonts.ready.then(fitLabels);
window.addEventListener('resize', fitLabels);

function nodeLabel(node) {
  return node.querySelector('text:not([data-completion-node-id])')?.textContent || node.dataset.nodeId;
}

function describeFrame(ms) {
  if (source.value === example.source && ms >= example.completeMs) return 'Workflow complete';
  if (ms === example.durationMs) return 'Preview ended';
  const nodes = [...diagram.querySelectorAll('[data-node-id]')];
  const marker = diagram.querySelector('[data-animation-marker]');
  if (marker) {
    const target = nodes.find(node => node.dataset.nodeId === marker.dataset.edgeTarget);
    return `Moving to ${nodeLabel(target)}`;
  }
  for (const node of nodes.reverse()) {
    const label = nodeLabel(node);
    // A timed check is visible before it finishes. Edited cues can have any duration.
    if (node.querySelector('path[data-completion-node-id]')) {
      if (node.dataset.nodeId === 'merged' && source.value === example.source) return 'Finishing merge';
      return `Check on ${label}`;
    }
    if (node.querySelector('text[data-completion-node-id]')) return `${label} is complete`;
    const fill = node.querySelector('[data-node-shape]').getAttribute('fill');
    if (fill === '#fde68a') return `${label} is active`;
    // An edited timeline can reach the same paint on its way back to idle.
    if (fill !== '#eff6ff') return source.value === example.source ? `Activating ${label}` : `${label} is changing state`;
  }
  return playing ? 'Starting workflow' : ms ? 'Paused' : 'Ready to play';
}

function stop() {
  cancelAnimationFrame(frameId);
  playing = false;
  generation++;
}

function reset(message) {
  stop();
  diagram.replaceChildren(staticDiagram.cloneNode(true));
  canvas.setAttribute('aria-label', staticLabel);
  emptyPreview.hidden = true;
  edited = false;
  updateControls(0);
  announce(message);
}

// A pause, seek or example change invalidates even a render already in flight.
async function showFrame(ms, run) {
  try {
    const response = await execute({
      protocolVersion: 1, operation: 'renderFrame', source: source.value, timestampMs: ms,
    });
    if (run !== generation) return;
    if (response.accepted === false && response.diagnostics?.length) {
      stop();
      edited = true;
      diagram.replaceChildren();
      emptyPreview.hidden = false;
      canvas.setAttribute('aria-label', emptyPreview.textContent);
      updateControls(0);
      announce('Check the source');
      showError(response.diagnostics[0]);
      return;
    }
    if (response.status !== 'ok' || response.accepted === false || !response.svg) {
      throw new Error('Frame unavailable');
    }
    // Parse only the pinned renderer's XML. User source and messages stay plain text.
    const svg = parseDiagram(response.svg);
    diagram.replaceChildren(svg);
    emptyPreview.hidden = true;
    edited = false;
    if (source.hasAttribute('aria-invalid')) clearError();
    const labels = [...diagram.querySelectorAll('[data-node-id]')].map(nodeLabel);
    canvas.setAttribute('aria-label', `Flowchart with ${labels.join(', ')}.`);
    styleNodes();
    if (ms === example.durationMs) playing = false;
    updateControls(ms);
    announce(describeFrame(ms));
  } catch (error) {
    if (run !== generation) return;
    console.error(error);
    reset('Playback failed. Try Play again.');
  }
}

play.addEventListener('click', async () => {
  if (playing) {
    stop();
    updateControls(position);
    announce(describeFrame(position));
    return;
  }
  const run = ++generation;
  const from = edited || position === example.durationMs ? 0 : position;
  const start = performance.now();
  playing = true;
  await showFrame(from, run);

  async function tick(now) {
    if (run !== generation) return;
    const next = sampleTime(from, now - start, example.durationMs);
    if (next !== position) await showFrame(next, run);
    if (run === generation && playing) frameId = requestAnimationFrame(tick);
  }
  if (run === generation && playing) frameId = requestAnimationFrame(tick);
});

function leavePlayback() {
  stop();
  updateControls(position);
}
window.addEventListener('hashchange', leavePlayback);
window.addEventListener('pagehide', leavePlayback);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leavePlayback();
});

progress.addEventListener('input', () => {
  stop();
  void showFrame(progress.valueAsNumber, generation);
});

source.addEventListener('input', () => {
  stop();
  saveDraft(example);
  edited = true;
  updateControls(position);
  announce('Edits pending');
});

function selectExample(selected, restoreOriginal = false) {
  example = selected;
  loadDraft(example, restoreOriginal);
  progress.max = example.durationMs;
  duration.textContent = (example.durationMs / 1000).toFixed(3);
  reset('Ready to play');
  void showFrame(0, generation);
}

document.querySelector('#reset').addEventListener('click', () => selectExample(example, true));

for (const button of buttons) {
  button.disabled = false;
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    selectExample(examples[button.dataset.example]);
  });
}
loadDraft(example);
reset('Ready to play');
progress.disabled = false;
play.disabled = false;
