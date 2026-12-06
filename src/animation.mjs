import { parseFlowchartDocument, reject } from './flowchart.mjs';

const blankLine = /^[ \t]*$/;
const animatedHeader = /^([ \t]*)animated-(flowchart[ \t]+[A-Z]+[ \t]*)$/;
const animationStart = /^[ \t]*animation[ \t]+\{[ \t]*$/;
const animationEnd = /^[ \t]*\}[ \t]*$/;
const eventLine = /^[ \t]*at[ \t]+([0-9]+)ms[ \t]+(activate|complete)[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]*$/d;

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
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (blankLine.test(line)) continue;
    if (animationEnd.test(line)) {
      if (!events.length) return reject(index + 1, column(index), 'Expected a timed node event.');
      const trailing = lines.findIndex((entry, after) => after > index && !blankLine.test(entry));
      if (trailing !== -1) return reject(trailing + 1, column(trailing), 'Unexpected content after the animation block.');
      return { ...parsed, events };
    }

    const event = eventLine.exec(line);
    if (!event) return reject(index + 1, column(index), 'Expected at <time>ms followed by activate or complete and a node ID.');
    const [, time, action, id] = event;
    const timeMs = Number(time);
    if (!Number.isSafeInteger(timeMs)) {
      return reject(index + 1, event.indices[1][0] + 1, 'Milliseconds must be a nonnegative safe integer.');
    }
    if (!nodeIds.has(id)) return reject(index + 1, event.indices[3][0] + 1, 'Unknown node in timed event.');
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
