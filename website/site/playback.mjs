import { execute } from './engine/index.mjs';
import { examples } from './storyboard.mjs';

const diagram = document.querySelector('#diagram');
const staticDiagram = diagram.innerHTML;
const buttons = document.querySelectorAll('[data-example]');
const play = document.querySelector('#play');
const playLabel = document.querySelector('#play-label');
const progress = document.querySelector('#progress');
const elapsed = document.querySelector('#elapsed');
const duration = document.querySelector('#duration');
const status = document.querySelector('#status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let example = examples.handoffs;
let position = 0;
let playing = false;
let generation = 0;
let frameId;

function updateControls(ms) {
  position = ms;
  progress.value = ms;
  elapsed.textContent = (ms / 1000).toFixed(3);
  progress.setAttribute('aria-valuetext', `${ms / 1000} of ${example.durationMs / 1000} seconds`);
  const label = playing ? 'Pause' : ms === example.durationMs ? 'Replay' : ms ? 'Resume' : 'Play';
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
}

function describeFrame(ms) {
  if (ms >= example.completeMs) return 'Workflow complete';
  const marker = diagram.querySelector('[data-animation-marker]');
  if (marker) return marker.dataset.edgeTarget === 'review' ? 'Moving to Review' : 'Moving to Merged';
  for (const node of [...diagram.querySelectorAll('[data-node-id]')].reverse()) {
    const label = node.querySelector('text').textContent;
    if (node.querySelector('[data-completion-node-id]')) {
      return node.dataset.nodeId === 'merged' ? 'Finishing merge' : `${label} is complete`;
    }
    const fill = node.querySelector('[data-node-shape]').getAttribute('fill');
    if (fill === '#fde68a') return `${label} is active`;
    if (fill !== '#eff6ff') return `Activating ${label}`;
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
  diagram.innerHTML = staticDiagram;
  updateControls(0);
  announce(message);
}

// A pause, seek or example change invalidates even a render already in flight.
async function showFrame(ms, run) {
  try {
    const response = await execute({
      protocolVersion: 1, operation: 'renderFrame', source: example.source, timestampMs: ms,
    });
    if (run !== generation) return;
    if (response.status !== 'ok' || !response.svg) throw new Error('Rejected example storyboard');
    diagram.innerHTML = response.svg;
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
  const from = position === example.durationMs ? 0 : position;
  const start = performance.now();
  playing = true;
  await showFrame(from, run);

  async function tick(now) {
    if (run !== generation) return;
    const elapsedMs = Math.max(0, Math.floor(now - start));
    const step = reducedMotion.matches ? 1000 : 1;
    const next = elapsedMs >= example.durationMs - from
      ? example.durationMs
      : from + Math.floor(elapsedMs / step) * step;
    if (next !== position) await showFrame(next, run);
    if (run === generation && playing) frameId = requestAnimationFrame(tick);
  }
  if (run === generation && playing) frameId = requestAnimationFrame(tick);
});

progress.addEventListener('input', () => {
  stop();
  void showFrame(progress.valueAsNumber, generation);
});

for (const button of buttons) {
  button.disabled = false;
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    example = examples[button.dataset.example];
    progress.max = example.durationMs;
    duration.textContent = (example.durationMs / 1000).toFixed(3);
    reset('Ready to play');
    void showFrame(0, generation);
  });
}
reset('Ready to play');
progress.disabled = false;
play.disabled = false;
