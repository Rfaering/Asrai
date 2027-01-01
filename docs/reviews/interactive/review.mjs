import { checksFor, frameCaseId } from './operations.mjs';

const byId = (id) => document.getElementById(id);
const phases = [...byId('phases').querySelectorAll('button')];
const operations = new Set(phases.map((button) => button.dataset.operation));
const initial = new URLSearchParams(location.hash.slice(1));
const search = byId('search');
const play = byId('play');
const timeline = byId('timeline');
const verdicts = new Map();
const caseButtons = new Map();
const verdictLabels = {
  pass: 'Matches expectation', fail: 'Does not match expectation', none: 'No expectation',
  checking: 'Checking expectations', unavailable: 'Could not check expectation',
};

let cases = [];
let catalogKey;
let revision;
let selectedId = initial.get('case');
let operation = operations.has(initial.get('phase')) ? initial.get('phase') : 'validate';
let pendingRun;
let displayed;
let animation;
let imageUrl;
let refreshing = false;
let pendingCatalogChecks;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function json(value) {
  return element('pre', JSON.stringify(value, null, 2), 'code');
}

function disclosure(title, content) {
  const details = element('details');
  details.append(element('summary', title), content);
  return details;
}

function svgElement(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function drawVerdict(target, verdict) {
  if (target.dataset.verdict === verdict) return;
  target.dataset.verdict = verdict;
  target.title = verdictLabels[verdict];
  const strokes = { pass: 'M4 8l3 3 5-6', fail: 'M5 5l6 6m0-6-6 6', none: 'M5 8h6', checking: 'M8 4v4l3 1', unavailable: 'M8 4v5m0 3h.01' };
  const icon = svgElement('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
  icon.append(svgElement('circle', { cx: 8, cy: 8, r: 7 }), svgElement('path', { d: strokes[verdict] }));
  target.replaceChildren(icon);
}

function verdictFor(entry, phase) {
  const expected = checksFor(entry?.checks ?? [], phase);
  if (!expected.length) return 'none';
  const result = verdicts.get(entry.id);
  const checked = phase ? result?.[phase] ?? [] : Object.values(result ?? {}).flat();
  if (checked.some(({ outcome }) => outcome === 'fail')) return 'fail';
  if (checked.some(({ outcome }) => outcome === 'unavailable')) return 'unavailable';
  return checked.length === expected.length ? 'pass' : 'checking';
}

function showVerdict(control, entry, phase) {
  const verdict = verdictFor(entry, phase);
  drawVerdict(control.querySelector('.verdict-icon'), verdict);
  control.setAttribute('aria-description', verdictLabels[verdict]);
}

function caseTags(entry) {
  if (entry.timestampMs !== undefined) return ['Animation', `${entry.timestampMs} ms`];
  return [...new Set(entry.checks.map(({ capability }) => capability))];
}

function showExpectations(selected) {
  const panel = byId('expected');
  panel.replaceChildren();
  if (!selected) return;
  const results = verdicts.get(selected.id)?.[operation] ?? [];
  const checks = checksFor(selected.checks, operation);
  if (operation === 'preview' && checks.length) {
    const { target, sample, scheme, elapsedMs, queries } = checks[0].expected;
    const pair = queries?.[0];
    const note = sample === 'fold'
      ? `Fold ${checks[0].expected.group} at ${elapsedMs} ms. ` +
        (pair.routes.length ? 'Keep both paths to Pickup. Check the shared exit and the restored Kitchen choice.'
          : 'Web app still cannot reach Accounts. Check the four Mobile paths across two folds.')
      : sample === 'paths'
      ? `Checking paths from ${pair.anchor} to ${pair.endpoint} at ${elapsedMs} ms in the ${scheme} viewer. ` +
        (pair.routes === null ? 'Expect more than 16 paths and no partial result.'
          : `Expect all ${pair.routes.length} paths. Compare individual choices and Escape.`)
      : sample === 'trace'
      ? `Showing both directions from ${target} at ${elapsedMs} ms in the ${scheme} viewer. Checks upstream, downstream, their union and the return to Focus.`
      : sample === 'pin'
      ? `Showing ${target} pinned at ${elapsedMs} ms in the ${scheme} viewer. Checks direction, timing, click, tap, Enter, transfer, clearing and reduced motion.`
      : `Showing ${sample} on ${target} in the ${scheme} viewer. Checks both pointer and keyboard, rapid changes, Escape, restoration and reduced motion.`;
    panel.append(element('p', note));
  }
  if (selected.nodeStudy && operation === 'render') {
    const view = selected.nodeStudy.scheme ?? 'standalone';
    panel.append(element('p', `Showing the ${view} export. All three palettes are checked at 100% and 75%.`));
  }
  if (!checks.length) {
    const note = element('p', undefined, 'expectation-note');
    const icon = element('span', undefined, 'verdict-icon');
    drawVerdict(icon, 'none');
    note.append(icon, document.createTextNode(selected.endMs
      ? 'Preview only. No expectation at this timestamp.' : 'No expectation for this phase.'));
    panel.append(note);
  }
  for (const [index, check] of checks.entries()) {
    const result = results[index];
    const outcome = result?.outcome ?? 'checking';
    const group = element('div', undefined, 'expectation-group');
    const verdict = element('p', undefined, 'expectation-note');
    const icon = element('span', undefined, 'verdict-icon');
    drawVerdict(icon, outcome);
    verdict.append(icon, document.createTextNode(verdictLabels[outcome]));
    group.append(element('h4', `${check.capability ?? 'Animation'} · ${check.operation}`, 'mono'), verdict);
    if (result?.failures.length) {
      const failures = element('ul', undefined, 'expectation-failures');
      for (const failure of result.failures) failures.append(element('li', failure));
      group.append(failures);
    }
    if (check.operation !== 'renderFrame') {
      group.append(json(check.expected));
    } else if (check.expected.diagnostic) {
      const { code, line, column } = check.expected.diagnostic;
      group.append(element('p', `Expected diagnostic: ${code} (${line}:${column})`));
    } else {
      const { activeNodes, completedNodes, dash, marker, highlight, nodePaint, drawnChecks, sameAsTimestampMs } = check.expected;
      if (dash) group.append(element('p', `Expected dash offset on ${dash.source} → ${dash.target}: ${dash.offset}`));
      if (activeNodes.length || !nodePaint) group.append(element('p', `Expected active nodes: ${activeNodes.join(', ') || 'None'}`));
      if (completedNodes.length) {
        group.append(element('p', `Expected completed nodes: ${completedNodes.join(', ')}`));
      }
      if (highlight !== undefined) {
        const selection = highlight ? `${highlight.source} → ${highlight.target} (${highlight.accent})` : 'None';
        group.append(element('p', `Expected route highlight: ${selection}`));
      }
      if (marker) {
        const route = `${marker.source} → ${marker.target}`;
        const detail = marker.routed
          ? `(${marker.routed.center.join(', ')}), radius ${marker.routed.radius}`
          : marker.handoff
          ? `${percent(marker.handoff.eased)} ${marker.handoff.phase === 'emerge' ? 'emergence' : 'of eased travel'}`
          : percent(marker.progress);
        group.append(element('p', `Expected marker: ${route} at ${detail}`));
      }
      for (const [id, { fill, stroke }] of Object.entries(nodePaint ?? {})) {
        group.append(element('p', `Expected ${id} paint: fill ${fill}, stroke ${stroke}`));
      }
      for (const [id, progress] of Object.entries(drawnChecks ?? {})) {
        group.append(element('p', `Expected ${id} check: ${percent(progress)} drawn`));
      }
      if (sameAsTimestampMs !== undefined) group.append(element('p', `Expected hold from ${sameAsTimestampMs} ms`));
    }
    panel.append(group);
  }
}

const percent = (fraction) => `${Number((fraction * 100).toFixed(3))}%`;

function storeVerdicts(entry, results, fromDisplayedRun = false) {
  const previous = verdicts.get(entry.id);
  verdicts.set(entry.id, fromDisplayedRun ? { ...previous, ...results } : { ...results, ...previous });
  const button = caseButtons.get(entry.id);
  if (button) showVerdict(button, entry);
  if (entry.id === displayed?.id) {
    for (const button of phases) showVerdict(button, entry, button.dataset.operation);
    if (Object.hasOwn(results, operation)) showExpectations(entry);
  }
}

function checkCatalog() {
  pendingCatalogChecks?.abort();
  const controller = new AbortController();
  pendingCatalogChecks = controller;
  const queue = cases.filter((entry) => entry.checks.length);
  queue.sort((left, right) => Number(right.id === selectedId) - Number(left.id === selectedId));
  const signal = controller.signal;
  async function work() {
    while (queue.length && !signal.aborted) {
      const entry = queue.shift();
      try {
        const query = new URLSearchParams({ case: entry.id });
        const { results } = await fetchJson(`./api/check?${query}`, { signal });
        if (!signal.aborted) storeVerdicts(entry, results);
      } catch (error) {
        if (signal.aborted) return;
        const results = {};
        for (const button of phases) {
          const phase = button.dataset.operation;
          results[phase] = checksFor(entry.checks, phase).map(() => ({ outcome: 'unavailable', failures: [error.message] }));
        }
        storeVerdicts(entry, results);
      }
    }
  }
  const workers = Math.min(3, queue.length);
  for (let i = 0; i < workers; i++) void work();
}

function sceneDrawing(scene, subgraphLabels) {
  const { width, height, nodes, edges, bars, zeroY, tenY } = scene;
  if (Array.isArray(bars) && [width,height,zeroY,tenY].every(Number.isFinite)) {
    const chart = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role:'img', 'aria-label':'Bar bounds and scale' });
    for (const [value, y] of [[0, zeroY], [10, tenY]]) {
      const label = svgElement('text', { x:2, y, 'dominant-baseline':'middle', 'font-size':12 });
      label.textContent = value;
      chart.append(label, svgElement('line', { x1:20, y1:y, x2:width, y2:y, stroke:'#647795' }));
    }
    for (const bar of bars) {
      const {x, y, width:w, height:h} = bar ?? {};
      if (![x,y,w,h].every(Number.isFinite)) continue;
      const label = svgElement('text', { x:x+w/2, y:(height+zeroY)/2, 'dominant-baseline':'middle', 'text-anchor':'middle', 'font-size':12 });
      label.textContent = bar.label;
      chart.append(svgElement('rect', { x, y, width:w, height:h, fill:'#4266a5' }), label);
    }
    return chart;
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0
      || !Array.isArray(nodes) || !Array.isArray(edges)) return null;
  const drawing = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Node bounds and edge paths' });
  if (Array.isArray(scene.subgraphs)) {
    for (const { id, x, y, width, height } of scene.subgraphs) {
      if (![x, y, width, height].every(Number.isFinite)) continue;
      const frame = svgElement('rect', { x, y, width, height, fill: 'none', stroke: '#647795', 'stroke-dasharray': '5 3' });
      const title = svgElement('title', {});
      title.textContent = id;
      frame.append(title);
      const label = svgElement('text', {
        x: x + 8, y: y + 5, 'dominant-baseline': 'hanging',
        'font-size': 14, 'font-weight': 600, fill: '#172642',
      });
      label.textContent = subgraphLabels.get(id) ?? id;
      drawing.append(frame, label);
    }
  }
  for (const edge of edges) {
    if (!Array.isArray(edge.points) || !edge.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) continue;
    drawing.append(svgElement('polyline', {
      points: edge.points.map(({ x, y }) => `${x},${y}`).join(' '),
      fill: 'none', stroke: '#4266a5', 'stroke-width': 2,
    }));
  }
  for (const node of nodes) {
    const { x, y, width, height } = node;
    if (![x, y, width, height].every(Number.isFinite)) continue;
    drawing.append(svgElement('rect', { x, y, width, height, fill: '#e8efff', stroke: '#4266a5' }));
    const label = svgElement('text', {
      x: x + width / 2, y: y + height / 2, 'text-anchor': 'middle',
      'dominant-baseline': 'middle', 'font-size': 14, fill: '#172642',
    });
    label.textContent = node.id;
    drawing.append(label);
  }
  return drawing;
}

function modelTable(columns, rows) {
  const table = element('table');
  const head = table.createTHead().insertRow();
  for (const text of columns) {
    const cell = element('th', text);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  return table;
}

function showResult(result, subgraphLabels) {
  const output = byId('response');
  if (result.status === 'unimplemented') {
    output.append(element('p', result.code, 'mono'));
  } else if (result.diagnostics?.length) {
    const list = element('ul', undefined, 'diagnostics');
    for (const diagnostic of result.diagnostics) {
      const entry = element('li');
      entry.append(element('p', diagnostic.message),
        element('p', `Line ${diagnostic.line}, column ${diagnostic.column} · ${diagnostic.code}`, 'muted mono'));
      list.append(entry);
    }
    output.append(list);
  } else if (typeof result.svg === 'string') {
    imageUrl = URL.createObjectURL(new Blob([result.svg], { type: 'image/svg+xml' }));
    const preview = element('img', undefined, 'drawing');
    preview.alt = 'SVG rendered by Asrai';
    preview.src = imageUrl;
    output.append(preview, disclosure('SVG markup', element('pre', result.svg, 'code')));
  } else if (result.scene) {
    const drawing = sceneDrawing(result.scene, subgraphLabels);
    if (drawing) {
      drawing.classList.add('drawing');
      output.append(drawing);
    }
  } else if (Array.isArray(result.model?.bars)) {
    output.append(modelTable(['Category', 'Value'], result.model.bars.map(bar => [bar?.label, bar?.value])));
  } else if (result.model && Array.isArray(result.model.nodes)) {
    const { direction, edges, nodes, subgraphs } = result.model;
    output.append(element('p', `Direction ${direction} · ${edges?.length ?? 0} edges`, 'muted mono'),
      modelTable(['ID', 'Label', 'Shape'], nodes.map(({ id, label, shape }) => [id, label, shape])));
    if (Array.isArray(subgraphs) && subgraphs.length) {
      output.append(modelTable(['Subgraph ID', 'Label', 'Parent', 'Direct members'],
        subgraphs.map(({ id, label, parentId, nodeIds }) => [id, label, parentId ?? '—', nodeIds?.join(', ') || '—'])));
    }
  }
  const raw = disclosure('Response JSON', json(result));
  if (result.scene && !result.svg) raw.open = true;
  output.append(raw);
}

async function fetchJson(path, options) {
  const response = await fetch(path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return payload;
}

function clearResult() {
  byId('response').replaceChildren();
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = undefined;
}

// Only exact samples own verdicts and permanent case links.
function showFrame(entry) {
  caseButtons.get(displayed.id)?.setAttribute('aria-pressed', 'false');
  if (entry.checks.length) {
    caseButtons.get(entry.id)?.setAttribute('aria-pressed', 'true');
    if (selectedId !== entry.id) {
      selectedId = entry.id;
      updateCaseLink();
    }
  }
  displayed = entry;
  timeline.value = entry.timestampMs;
  timeline.setAttribute('aria-valuetext', `${entry.timestampMs} milliseconds`);
  byId('position').textContent = `${entry.timestampMs} / ${entry.endMs} ms`;
  byId('case-heading').textContent = entry.id;
  byId('case-meta').textContent = caseTags(entry).join(' · ');
  showVerdict(byId('phases').querySelector('[data-operation="renderFrame"]'), entry, 'renderFrame');
  showExpectations(entry);
  if (!animation) play.textContent = entry.timestampMs === entry.endMs ? 'Replay' : 'Play';
}

async function runCase(selected, advancing = false) {
  pendingRun?.abort();
  const status = byId('run-status');
  if (!advancing) clearResult();
  if (!selected) {
    status.textContent = 'Select a case to run a phase.';
    return;
  }
  const request = new AbortController();
  pendingRun = request;
  if (!advancing) {
    status.textContent = 'Running…';
    status.className = 'muted';
    play.disabled = true;
  }
  let receivedChecks;
  try {
    const query = new URLSearchParams({ case: selectedId, operation });
    if (selected.endMs) query.set('timestampMs', selected.timestampMs);
    const { result, error, checks } = await fetchJson(`./api/run?${query}`, { signal: request.signal });
    if (request.signal.aborted) return;
    if (advancing) {
      clearResult();
      showFrame(selected);
    }
    if (selected.checks.length) {
      receivedChecks = checks;
      storeVerdicts(selected, { [operation]: checks }, true);
    }
    if (error) throw new Error(error);
    const subgraphLabels = new Map();
    if (operation === 'layout' && result.scene?.subgraphs?.length) {
      // The scene has IDs and bounds. Use the candidate's model for display names.
      query.set('operation', 'parse');
      const parsed = await fetchJson(`./api/run?${query}`, { signal: request.signal }).catch(() => undefined);
      if (request.signal.aborted) return;
      const subgraphs = parsed?.result?.model?.subgraphs;
      if (Array.isArray(subgraphs)) {
        for (const group of subgraphs) {
          if (typeof group?.label === 'string' && group.label.trim()) subgraphLabels.set(group.id, group.label);
        }
      }
    }
    const rejected = result.accepted === false || result.status === 'rejected';
    const label = result.status === 'unimplemented' ? 'Unimplemented'
      : rejected ? 'Rejected' : result.accepted === true ? 'Accepted' : result.status === 'ok' ? 'Completed' : result.status;
    status.textContent = label;
    status.className = `status ${rejected ? 'bad' : result.status === 'ok' ? 'good' : 'neutral'}`;
    showResult(result, subgraphLabels);
  } catch (error) {
    if (request.signal.aborted) return;
    if (selected.endMs) {
      clearResult();
      showFrame(selected);
      if (selected.checks.length && !receivedChecks) {
        storeVerdicts(selected, { renderFrame: [{ outcome: 'unavailable', failures: [error.message] }] }, true);
      }
      pause();
    }
    status.className = 'status bad';
    status.textContent = 'Execution error';
    byId('response').append(element('p', error.message));
  } finally {
    if (pendingRun === request) play.disabled = false;
  }
}

function pause() {
  if (!animation) return;
  cancelAnimationFrame(animation.handle);
  animation = undefined;
  pendingRun?.abort();
  play.textContent = displayed.timestampMs === displayed.endMs ? 'Replay' : 'Play';
}

function frameAt(timestampMs) {
  const id = frameCaseId(displayed.fixtureId, timestampMs);
  return cases.find(entry => entry.id === id) ?? { ...displayed, id, timestampMs, checks: [] };
}

timeline.addEventListener('input', () => {
  pause();
  const frame = frameAt(timeline.valueAsNumber);
  showFrame(frame);
  void runCase(frame);
});

play.addEventListener('click', () => {
  if (animation) return pause();
  const { timestampMs, endMs } = displayed;
  const start = timestampMs === endMs ? 0 : timestampMs;
  const origin = performance.now() - start;
  const session = {};
  animation = session;
  play.textContent = 'Pause';

  // Only one candidate request at a time. Sample elapsed time, not the number of replies.
  async function advance(now) {
    if (animation !== session) return;
    const time = Math.min(endMs, Math.max(start, Math.floor(now - origin)));
    if (time !== displayed.timestampMs) await runCase(frameAt(time), true);
    if (animation !== session) return;
    if (time === endMs) return pause();
    session.handle = requestAnimationFrame(advance);
  }
  void advance(origin + start);
});

function showList() {
  const list = byId('case-list');
  const query = search.value.trim().toLowerCase();
  const matches = cases.filter((entry) => [entry.id, ...caseTags(entry)]
    .some((part) => part.toLowerCase().includes(query)));
  const focusedId = document.activeElement?.dataset.caseId;
  byId('case-count').textContent = query ? `${matches.length} / ${cases.length}` : String(cases.length);
  list.replaceChildren();
  caseButtons.clear();
  if (!matches.length) list.append(element('p', 'No cases match your search.', 'empty'));
  let active;
  for (const entry of matches) {
    const button = element('button', undefined, 'case-choice');
    button.type = 'button';
    button.dataset.caseId = entry.id;
    button.setAttribute('aria-pressed', String(entry.id === (displayed?.id ?? selectedId)));
    const label = element('span', undefined, 'case-label');
    const icon = element('span', undefined, 'verdict-icon');
    label.append(element('strong', entry.id), element('span', caseTags(entry).join(' · '), 'mono'));
    button.append(icon, label);
    caseButtons.set(entry.id, button);
    showVerdict(button, entry);
    button.addEventListener('click', () => {
      selectedId = entry.id;
      for (const item of list.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
      showSelection(true);
      if (matchMedia('(max-width: 46rem)').matches) {
        byId('case-heading').scrollIntoView({ block: 'start' });
      }
    });
    list.append(button);
    if (entry.id === selectedId) active = button;
    if (entry.id === focusedId) button.focus({ preventScroll: true });
  }
  if (active) {
    const buttonRect = active.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (buttonRect.top < listRect.top) list.scrollTop += buttonRect.top - listRect.top;
    if (buttonRect.bottom > listRect.bottom) list.scrollTop += buttonRect.bottom - listRect.bottom;
  }
}

function updateCaseLink() {
  const hash = new URLSearchParams({ case: selectedId, phase: operation });
  history.replaceState(null, '', `#${hash}`);
}

function showSelection(updateUrl = false) {
  pause();
  const selected = cases.find((entry) => entry.id === selectedId);
  displayed = selected;
  const isFrame = selected?.timestampMs !== undefined;
  const hasPreview = selected?.checks.some(check => check.operation === 'preview');
  if (isFrame) operation = 'renderFrame';
  else if (operation === 'renderFrame' || (operation === 'preview' && !hasPreview)) operation = 'validate';
  byId('source').textContent = selected ? selected.source || '(empty source)' : '';
  for (const button of phases) {
    button.hidden = button.dataset.operation === 'preview' ? !hasPreview : (button.dataset.operation === 'renderFrame') !== isFrame;
    button.setAttribute('aria-pressed', String(button.dataset.operation === operation));
    if (!selected?.endMs) showVerdict(button, selected, button.dataset.operation);
  }
  byId('playback').hidden = !selected?.endMs;
  if (selected?.endMs) {
    timeline.max = selected.endMs;
    showFrame(selected);
  } else {
    byId('case-heading').textContent = selected?.id ?? 'Select a test case';
    byId('case-meta').textContent = selected ? caseTags(selected).join(' · ') : '';
    showExpectations(selected);
  }

  if (selected && updateUrl) updateCaseLink();
  void runCase(selected);
}

async function refresh(force = false) {
  if (refreshing) return;
  refreshing = true;
  const error = byId('load-error');
  const button = byId('refresh');
  button.disabled = true;
  try {
    const current = await fetchJson('./api/catalog');
    const nextKey = JSON.stringify(current.cases);
    const changed = nextKey !== catalogKey;
    const rerun = changed || revision !== current.revision || force;
    if (rerun) verdicts.clear();
    if (changed) {
      cases = current.cases;
      catalogKey = nextKey;
      if (!cases.some((entry) => entry.id === selectedId)) selectedId = cases[0]?.id;
    }
    if (rerun) {
      showList();
      revision = current.revision;
      showSelection(true);
      checkCatalog();
    }
    error.hidden = true;
  } catch (failure) {
    const message = `Could not refresh tests. ${failure.message}`;
    if (error.textContent !== message) error.textContent = message;
    error.hidden = false;
  } finally {
    refreshing = false;
    button.disabled = false;
  }
}

for (const button of phases) {
  button.addEventListener('click', () => {
    operation = button.dataset.operation;
    showSelection(true);
  });
}
search.addEventListener('input', showList);
byId('refresh').addEventListener('click', () => void refresh(true));
await refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
