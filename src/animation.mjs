import { parseFlowchartDocument, reject } from './flowchart.mjs';

const blankLine = /^[ \t]*$/;
const animatedHeader = /^([ \t]*)animated-(flowchart[ \t]+[A-Z]+[ \t]*)$/;
const animationStart = /^[ \t]*animation[ \t]+\{[ \t]*$/;
const animationEnd = /^[ \t]*\}[ \t]*$/;
const eventLine = /^[ \t]*at[ \t]+([0-9]+)ms[ \t]+(activate|complete)[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?:[ \t]+(over)(?:[ \t]+([^ \t\r\n][^\r\n]*))?)?[ \t]*$/d;
const durationToken = /^([0-9]+)ms[ \t]*$/;
const moveLine = /^[ \t]*move[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+->[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+from[ \t]+([0-9]+)ms[ \t]+to[ \t]+([0-9]+)ms[ \t]*$/d;

function firstConflictLine(timelines, lastLine) {
  const hasConflict = throughLine => {
    for (const events of timelines.values()) {
      let endMs = -1;
      for (const event of events) {
        if (event.line > throughLine) continue;
        if (event.timeMs < endMs) return true;
        endMs = event.timeMs + event.durationMs;
      }
    }
    return false;
  };

  if (!hasConflict(lastLine)) return;
  // Find the first source prefix containing a conflict, independent of cue time order.
  let first = 1;
  while (first < lastLine) {
    const middle = Math.floor((first + lastLine) / 2);
    if (hasConflict(middle)) lastLine = middle;
    else first = middle + 1;
  }
  return first;
}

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
  const timelines = new Map();
  let movement;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (blankLine.test(line)) continue;
    if (animationEnd.test(line)) {
      if (!timelines.size && !movement) return reject(index + 1, column(index), 'Expected an animation statement.');
      const trailing = lines.findIndex((entry, after) => after > index && !blankLine.test(entry));
      if (trailing !== -1) return reject(trailing + 1, column(trailing), 'Unexpected content after the animation block.');
      for (const events of timelines.values()) {
        // Put timed ties first to detect equal starts as overlaps. Instant ties retain source order.
        events.sort((left, right) => left.timeMs - right.timeMs || right.durationMs - left.durationMs);
      }
      const conflictLine = firstConflictLine(timelines, index);
      if (conflictLine) {
        return reject(conflictLine, column(conflictLine - 1), 'Node cues on the same timeline must not overlap.');
      }
      return { ...parsed, timelines, movement };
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
    const [, time, action, id, over, duration = ''] = event;
    const timeMs = Number(time);
    if (!Number.isSafeInteger(timeMs)) {
      return reject(index + 1, event.indices[1][0] + 1, 'Milliseconds must be a nonnegative safe integer.');
    }
    if (!nodeIds.has(id)) return reject(index + 1, event.indices[3][0] + 1, `Unknown node '${id}' in timed event.`);
    let durationMs = 0;
    if (over) {
      const durationColumn = (event.indices[5]?.[0] ?? line.length) + 1;
      const durationMatch = durationToken.exec(duration);
      if (durationMatch) durationMs = Number(durationMatch[1]);
      if (durationMs <= 0 || !Number.isSafeInteger(timeMs + durationMs)) {
        return reject(index + 1, durationColumn, 'Duration must be a positive safe integer in milliseconds and end at a safe time.');
      }
    }
    if (!timelines.has(id)) timelines.set(id, []);
    timelines.get(id).push({ timeMs, durationMs, state: action === 'activate' ? 'active' : 'complete', line: index + 1 });
  }
  return reject(lines.length, lines.at(-1).length + 1, 'Expected } to close the animation block.');
}

export function sampleNodeStates(timelines, timestampMs) {
  const states = new Map();
  for (const [id, events] of timelines) {
    let previousState;
    let latest;
    for (const event of events) {
      if (event.timeMs > timestampMs) break;
      previousState = latest?.state;
      latest = event;
    }
    if (!latest) continue;

    let progress;
    if (latest.durationMs) {
      // Keep smoothstep exact so long durations still round paint at the correct byte boundary.
      const duration = BigInt(latest.durationMs);
      const elapsed = BigInt(Math.min(timestampMs - latest.timeMs, latest.durationMs));
      progress = { numerator: elapsed ** 2n * (3n * duration - 2n * elapsed), denominator: duration ** 3n };
    }
    states.set(id, { state: latest.state, previousState, progress });
  }
  return states;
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
