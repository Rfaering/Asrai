import { parseFlowchartDocument, reject } from './flowchart.mjs';

const blankLine = /^[ \t]*$/;
const animatedHeader = /^([ \t]*)animated-(flowchart[ \t]+[A-Z]+[ \t]*)$/;
const animationStart = /^[ \t]*animation[ \t]+\{[ \t]*$/;
const animationEnd = /^[ \t]*\}[ \t]*$/;
const eventLine = /^[ \t]*at[ \t]+([0-9]+)ms[ \t]+(activate|complete)[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]*$/d;
const moveLine = /^[ \t]*move[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+->[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+from[ \t]+([0-9]+)ms[ \t]+to[ \t]+([0-9]+)ms[ \t]*$/d;

export function parseAnimationDocument(source) {
  const lines = source.split(/\r?\n/);
  const first = lines.findIndex(line => !blankLine.test(line));
  if (first === -1) return reject(1, 1, 'Expected an animated-flowchart header.');

  const column = index => lines[index].match(/^[ \t]*/)[0].length + 1;
  const header = animatedHeader.exec(lines[first]);
  if (!header) return reject(first + 1, column(first), 'Expected animated-flowchart followed by a direction.');

  const start = lines.findIndex((line, index) => index > first && animationStart.test(line));
  if (start === -1) return reject(lines.length, lines.at(-1).length + 1, 'Expected an animation block.');

  const graphLines = lines.slice(0, start);
  graphLines[first] = header[1] + header[2];
  const parsed = parseFlowchartDocument(graphLines.join('\n'));
  if (!parsed.model) return parsed;

  const nodeIds = new Set(parsed.model.nodes.map(({ id }) => id));
  const events = [];
  let movement;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (blankLine.test(line)) continue;
    if (animationEnd.test(line)) {
      if (!events.length && !movement) return reject(index + 1, column(index), 'Expected an animation statement.');
      const trailing = lines.findIndex((entry, after) => after > index && !blankLine.test(entry));
      if (trailing !== -1) return reject(trailing + 1, column(trailing), 'Unexpected content after the animation block.');
      return { ...parsed, events, movement };
    }

    const move = moveLine.exec(line);
    if (move) {
      if (movement) return reject(index + 1, column(index), 'Only one marker movement is supported.', 'ASRAI_UNSUPPORTED');
      const [, from, to, startTime, endTime] = move;
      const startMs = Number(startTime);
      const endMs = Number(endTime);
      if (!Number.isSafeInteger(startMs)) {
        return reject(index + 1, move.indices[3][0] + 1, 'Milliseconds must be a nonnegative safe integer.');
      }
      if (!Number.isSafeInteger(endMs)) {
        return reject(index + 1, move.indices[4][0] + 1, 'Milliseconds must be a nonnegative safe integer.');
      }
      if (endMs <= startMs) {
        return reject(index + 1, move.indices[4][0] + 1, 'The end time must follow the start time.');
      }
      const selectorColumn = move.indices[1][0] + 1;
      const matchesEdge = ({ source, target, directed }) => directed && source === from && target === to;
      const edgeIndex = parsed.model.edges.findIndex(matchesEdge);
      if (edgeIndex === -1) {
        return reject(index + 1, selectorColumn, `No directed edge matches ${from} -> ${to}.`);
      }
      if (edgeIndex !== parsed.model.edges.findLastIndex(matchesEdge)) {
        return reject(index + 1, selectorColumn, `Multiple directed edges match ${from} -> ${to}.`);
      }
      movement = { edgeIndex, startMs, endMs, line: index + 1, column: selectorColumn };
      continue;
    }

    const event = eventLine.exec(line);
    if (!event) return reject(index + 1, column(index), 'Expected a timed node event or a marker movement.');
    const [, time, action, id] = event;
    const timeMs = Number(time);
    if (!Number.isSafeInteger(timeMs)) {
      return reject(index + 1, event.indices[1][0] + 1, 'Milliseconds must be a nonnegative safe integer.');
    }
    if (!nodeIds.has(id)) return reject(index + 1, event.indices[3][0] + 1, `Unknown node '${id}' in timed event.`);
    events.push({ id, timeMs, state: action === 'activate' ? 'active' : 'complete' });
  }
  return reject(lines.length, lines.at(-1).length + 1, 'Expected } to close the animation block.');
}

export function sampleNodeStates(events, timestampMs) {
  const latest = new Map();
  for (const event of events) {
    const previous = latest.get(event.id);
    // Events are in source order, so equality replaces an earlier event at the same time.
    if (event.timeMs <= timestampMs && (!previous || event.timeMs >= previous.timeMs)) {
      latest.set(event.id, event);
    }
  }
  return new Map(Array.from(latest, ([id, { state }]) => [id, state]));
}

export function sampleEdgeMarker({ startMs, endMs }, { source, target, points }, timestampMs) {
  if (timestampMs < startMs || timestampMs >= endMs) return;
  const [start, end] = points;
  const progress = (timestampMs - startMs) / (endMs - startMs);
  return {
    source,
    target,
    x: start.x + (end.x - start.x) * progress,
    y: start.y + (end.y - start.y) * progress,
  };
}
