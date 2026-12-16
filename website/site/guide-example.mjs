import { execute } from './engine/index.mjs';
import { parseDiagram, sampleTime } from './preview-tools.mjs';
import { present } from './guide-diagram.mjs';

export function mountExample(section, step, draft, pauseAll) {
  const find = selector => section.querySelector(selector);
  const id = find('h2').id;
  const source = find('textarea');
  const drawing = find('.drawing');
  const error = find('.diagnostic');
  const feedback = find('.feedback');
  const hint = find('.scroll-hint');
  const play = find('.play');
  const slider = find('input');
  const { durationMs } = step;
  let generation = 0;
  let playing = false;
  let frame;

  source.id = `${id}-source`;
  source.value = draft.source;
  find('label').htmlFor = source.id;
  source.setAttribute('aria-label', `Source for ${step.title}`);
  error.id = `${id}-error`;
  drawing.setAttribute('aria-label', `Diagram for ${step.title}`);
  for (const button of section.querySelectorAll('.draft button')) {
    button.setAttribute('aria-label', `${button.textContent} source for ${step.title}`);
  }

  function checkOverflow() {
    hint.hidden = drawing.scrollWidth <= drawing.clientWidth;
    drawing.tabIndex = hint.hidden ? -1 : 0;
  }

  function fit() {
    source.style.height = 'auto';
    source.style.height = `${source.scrollHeight + 2}px`;
    checkOverflow();
  }

  const observer = new ResizeObserver(fit);
  observer.observe(drawing);
  observer.observe(source);

  function controls() {
    if (!durationMs) return;
    const label = playing ? 'Pause' : draft.ms === durationMs ? 'Replay' : draft.ms ? 'Resume' : 'Play';
    play.dataset.mode = label.toLowerCase();
    find('.play-label').textContent = label;
    play.setAttribute('aria-label', `${label} · ${step.title}`);
    slider.value = draft.ms;
    slider.setAttribute('aria-valuetext', `${draft.ms} of ${durationMs} milliseconds`);
    find('.time').textContent = `${(draft.ms / 1000).toFixed(3)} / ${(durationMs / 1000).toFixed(3)} s`;
  }

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    playing = false;
    controls();
  }

  function pause() {
    if (playing) stop();
  }

  function reject(message) {
    stop();
    drawing.replaceChildren('Fix the source to see the diagram.');
    find('.presentation').textContent = '';
    error.textContent = message;
    source.setAttribute('aria-invalid', 'true');
    source.setAttribute('aria-errormessage', error.id);
    fit();
  }

  async function render(ms, run = ++generation) {
    try {
      const result = await execute({
        protocolVersion: 1, source: draft.source,
        ...(durationMs ? { operation: 'renderFrame', timestampMs: ms } : { operation: 'render' }),
      });
      if (run !== generation) return;
      if (result.status !== 'ok' || result.accepted === false || !result.svg) {
        const diagnostic = result.diagnostics?.[0];
        reject(diagnostic
          ? `Line ${diagnostic.line}, column ${diagnostic.column} · ${diagnostic.message}`
          : 'Could not render this example. Check the source or reset it.');
        return;
      }
      const svg = parseDiagram(result.svg, `${id}-arrow`);
      drawing.replaceChildren(svg);
      section.style.setProperty('--diagram-width', `${result.scene.width}px`);
      find('.presentation').textContent = present(svg, result.scene, Boolean(durationMs));
      error.textContent = '';
      source.removeAttribute('aria-invalid');
      source.removeAttribute('aria-errormessage');
      draft.ms = ms;
      if (ms === durationMs) playing = false;
      controls();
      checkOverflow();
    } catch {
      if (run === generation) reject('Preview unavailable. Edit or reset the source to retry.');
    }
  }

  if (durationMs) {
    slider.max = durationMs;
    slider.setAttribute('aria-label', `Playback position for ${step.title}`);
    slider.addEventListener('input', () => {
      const requested = slider.valueAsNumber;
      pauseAll();
      void render(requested);
    });
    play.addEventListener('click', () => {
      if (playing) return pause();
      pauseAll();
      playing = true;
      controls();
      const from = draft.ms === durationMs ? 0 : draft.ms;
      const start = performance.now();
      const run = ++generation;
      async function tick(now) {
        if (run !== generation) return;
        const ms = sampleTime(from, now - start, durationMs);
        if (ms !== draft.ms || now === start) await render(ms, run);
        if (run === generation && playing) frame = requestAnimationFrame(tick);
      }
      void tick(start);
    });
  } else {
    find('.transport').remove();
  }

  function edit() {
    pauseAll();
    draft.source = source.value;
    draft.ms = 0;
    feedback.textContent = '';
    fit();
    void render(0);
  }

  source.addEventListener('input', edit);
  function loadSource(text) {
    source.value = text;
    edit();
  }
  find('.reset').addEventListener('click', () => loadSource(step.source));
  find('.variation button')?.addEventListener('click', () => {
    loadSource(step.variation.source);
    play.focus();
  });
  find('.copy').addEventListener('click', async () => {
    const text = source.value;
    try {
      await navigator.clipboard.writeText(text);
      if (text === source.value) feedback.textContent = 'Source copied.';
    } catch {
      if (!section.isConnected || text !== source.value) return;
      source.focus();
      source.select();
      feedback.textContent = 'Clipboard unavailable. Select the source and use your device’s Copy command.';
    }
  });

  fit();
  controls();
  void render(draft.ms);
  return { pause, dispose() { stop(); observer.disconnect(); } };
}
