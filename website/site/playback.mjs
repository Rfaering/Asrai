import { execute } from './engine/index.mjs';
import { durationMs, storyboard } from './storyboard.mjs';

const diagram = document.querySelector('#diagram');
const staticDiagram = diagram.innerHTML;
const play = document.querySelector('#play');
const playLabel = document.querySelector('#play-label');
const progress = document.querySelector('#progress');
const elapsed = document.querySelector('#elapsed');
const status = document.querySelector('#status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let playing = false;

async function showFrame(timestampMs) {
  const response = await execute({ protocolVersion: 1, operation: 'renderFrame', source: storyboard, timestampMs });
  if (response.status !== 'ok' || typeof response.svg !== 'string') {
    throw new Error('The pinned engine rejected the example storyboard.');
  }
  // Only render SVG from the pinned engine and the fixed, authored storyboard.
  diagram.innerHTML = response.svg;
}

function showProgress(timestampMs) {
  progress.value = timestampMs;
  elapsed.textContent = (timestampMs / 1000).toFixed(2);
}

function showStatus(message) {
  if (status.textContent !== message) status.textContent = message;
}

function announceFrame() {
  if (diagram.querySelector('[data-completion-node-id="merged"]')) showStatus('Workflow complete');
  else if (diagram.querySelector('[data-node-id="review"] [fill="#fde68a"]')) showStatus('Review is active');
  else if (diagram.querySelector('[data-animation-marker]')) showStatus('Moving to Review');
  else if (diagram.querySelector('[data-completion-node-id="issue"]')) showStatus('Issue is complete');
}

async function start() {
  if (playing) return;
  playing = true;
  play.setAttribute('aria-disabled', 'true');
  play.removeAttribute('data-mode');
  playLabel.textContent = 'Playing';
  const step = reducedMotion.matches ? 1000 : 1;
  const startTime = performance.now();
  let lastFrame = 0;
  showProgress(0);
  showStatus('Issue is active');

  try {
    await showFrame(0);
    while (lastFrame < durationMs) {
      const now = await new Promise(resolve => requestAnimationFrame(resolve));
      const next = Math.min(durationMs, Math.max(0, Math.floor((now - startTime) / step) * step));
      if (next === lastFrame) continue;
      await showFrame(next);
      showProgress(next);
      lastFrame = next;
      announceFrame();
    }

    play.dataset.mode = 'replay';
    playLabel.textContent = 'Replay';
  } catch (error) {
    console.error(error);
    diagram.innerHTML = staticDiagram;
    showProgress(0);
    playLabel.textContent = 'Play';
    showStatus('Playback failed. Try Play again.');
  } finally {
    play.removeAttribute('aria-disabled');
    playing = false;
  }
}

play.addEventListener('click', start);
showStatus('Ready to play');
play.disabled = false;
