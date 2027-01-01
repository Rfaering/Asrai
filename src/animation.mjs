import { parseFlowchartDocument, reject } from './flowchart.mjs';

const blankLine = /^[ \t]*$/;
const animatedHeader = /^([ \t]*)animated-(flowchart[ \t]+[A-Z]+[ \t]*)$/;
const animationStart = /^[ \t]*animation[ \t]+\{[ \t]*$/;
const animationEnd = /^[ \t]*\}[ \t]*$/;
const eventLine = /^[ \t]*at[ \t]+([0-9]+)ms[ \t]+(activate|complete|deactivate)[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?:[ \t]+(over)(?:[ \t]+([^ \t\r\n][^\r\n]*))?)?[ \t]*$/d;
const nodeState = { activate: 'active', complete: 'complete', deactivate: 'idle' };
const durationToken = /^([0-9]+)ms[ \t]*$/;
const moveLine = /^[ \t]*move[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+->[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+from[ \t]+([0-9]+)ms[ \t]+to[ \t]+([0-9]+)ms(?:[ \t]+with[ \t]+(?:(routed)[ \t]+)?(handoff))?(?:[ \t]+(highlight)(?:[ \t]+([^ \t\r\n]+))?)?[ \t]*$/d;

function firstConflictLine(timelines, lastLine) {
  const hasConflict = throughLine => {
    for (const events of timelines) {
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

function indexDirectedEdges(edges) {
  const indexes = new Map();
  for (const [index, { source, target, directed }] of edges.entries()) {
    if (!directed) continue;
    const key = `${source}->${target}`;
    indexes.set(key, indexes.has(key) ? null : index);
  }
  return indexes;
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
  const parsed = parseFlowchartDocument(graphLines.join('\n'), { allowNodeDecorations: false, allowGroupSources: false });
  if (!parsed.model) return parsed;

  const nodeIds = new Set(parsed.model.nodes.map(({ id }) => id));
  const timelines = new Map();
  const movements = [];
  let directedEdges;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (blankLine.test(line)) continue;
    if (animationEnd.test(line)) {
      if (!timelines.size && !movements.length) return reject(index + 1, column(index), 'Expected an animation statement.');
      const trailing = lines.findIndex((entry, after) => after > index && !blankLine.test(entry));
      if (trailing !== -1) return reject(trailing + 1, column(trailing), 'Unexpected content after the animation block.');
      for (const events of timelines.values()) {
        // Put timed ties first to detect equal starts as overlaps. Instant ties retain source order.
        events.sort((left, right) => left.timeMs - right.timeMs || right.durationMs - left.durationMs);
      }
      const conflictLine = firstConflictLine([...timelines.values()], index);
      if (conflictLine) {
        return reject(conflictLine, column(conflictLine - 1), 'Node cues on the same timeline must not overlap.');
      }
      const movementConflict = firstConflictLine([movements.toSorted((left, right) => left.timeMs - right.timeMs)], index);
      if (movementConflict) {
        return reject(movementConflict, column(movementConflict - 1), 'Marker handoffs must not overlap.');
      }
      return { ...parsed, timelines, movements };
    }

    const move = moveLine.exec(line);
    if (move) {
      const [, from, to, startTime, endTime, routed, preset, highlight, accent] = move;
      const handoff = preset && (routed ? 'routed' : 'centered');
      if (highlight && !handoff) {
        return reject(index + 1, move.indices[7][0] + 1, 'Highlighting requires a handoff.', 'ASRAI_UNSUPPORTED');
      }
      if (highlight && accent !== 'amber' && accent !== 'green') {
        return reject(index + 1, (move.indices[8]?.[0] ?? line.length) + 1, 'Expected amber or green after highlight.');
      }
      if (movements.length && (!handoff || !movements[0].handoff)) {
        return reject(index + 1, column(index), 'Multiple marker movements require the handoff preset on every move.', 'ASRAI_UNSUPPORTED');
      }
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
      directedEdges ??= indexDirectedEdges(parsed.model.edges);
      const edgeIndex = directedEdges.get(`${from}->${to}`);
      if (edgeIndex === undefined) {
        return reject(index + 1, selectorColumn, `No directed edge matches ${from} -> ${to}.`);
      }
      if (edgeIndex === null) {
        return reject(index + 1, selectorColumn, `Multiple directed edges match ${from} -> ${to}.`);
      }
      movements.push({ edgeIndex, timeMs: startMs, durationMs: endMs - startMs, handoff, accent, line: index + 1, column: selectorColumn });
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
    timelines.get(id).push({ timeMs, durationMs, state: nodeState[action], line: index + 1 });
  }
  return reject(lines.length, lines.at(-1).length + 1, 'Expected } to close the animation block.');
}

function smoothstep(elapsed, duration) {
  return { numerator: elapsed ** 2n * (3n * duration - 2n * elapsed), denominator: duration ** 3n };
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
      progress = smoothstep(elapsed, duration);
    }
    states.set(id, { state: latest.state, previousState, progress });
  }
  return states;
}

function isHandoffPort({ shape, x, y, width, height }, port, outside, handoff) {
  if (shape !== 'rounded' || width < 26 || height < 16 || port.y !== outside.y) return false;
  if (port.x !== (outside.x > port.x ? x + width : x)) return false;
  return handoff === 'routed' ? port.y >= y && port.y <= y + height : port.y === y + height / 2;
}

function isHandoffRoute(direction, label, { source, target, points }, nodes, handoff) {
  if (direction !== 'LR' || label || source === target || points.length < 2) return false;
  if (handoff === 'centered' && (points.length !== 2 || points[0].x >= points[1].x)) return false;
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1];
    const end = points[index];
    // Exactly one coordinate must change on every segment.
    if ((start.x === end.x) === (start.y === end.y)) return false;
  }
  return isHandoffPort(nodes.get(source), points[0], points[1], handoff) &&
    isHandoffPort(nodes.get(target), points.at(-1), points.at(-2), handoff);
}

export function validateMovementRoutes(movements, model, scene) {
  if (!movements.length) return;
  const nodes = movements[0].handoff
    ? new Map(model.nodes.map(({ id, shape }, index) => [id, { ...scene.nodes[index], shape }]))
    : undefined;
  for (const { edgeIndex, handoff, line, column } of movements) {
    const edge = scene.edges[edgeIndex];
    if (handoff && !isHandoffRoute(model.direction, model.edges[edgeIndex].label, edge, nodes, handoff)) {
      const message = handoff === 'routed'
        ? 'A routed handoff requires an unlabelled axis-aligned path with horizontal exit and entry at two rounded nodes in an LR graph.'
        : 'A handoff requires an unlabelled forward horizontal edge at the center ports of two rounded nodes in an LR graph.';
      return reject(line, column, message, 'ASRAI_UNSUPPORTED');
    }
    if (!handoff && edge.points.length !== 2) {
      return reject(line, column, 'A marker can move only along a straight edge.', 'ASRAI_UNSUPPORTED');
    }
  }
}

function sampleHandoff(length, elapsedMs, durationMs) {
  const quarterTime = 4n * BigInt(elapsedMs);
  const duration = BigInt(durationMs);
  const inset = 9;
  const fullRadius = 3.75;
  // Compare the radius to 0.05 exactly (3.75 / 0.05 = 75) before converting to SVG units.
  if (quarterTime < duration) {
    const { numerator, denominator } = smoothstep(quarterTime, duration);
    if (75n * numerator < denominator) return;
    const eased = Number(numerator) / Number(denominator);
    return { offset: -inset * (1 - eased), radius: fullRadius * eased };
  }

  const { numerator, denominator } = smoothstep(quarterTime - duration, 3n * duration);
  // Preserve fractional distances from offset bends in the exact radius comparison.
  // A length of at least one SVG unit has at most 52 binary fractional bits.
  const unit = 1n << 52n;
  const routeLength = BigInt(length * Number(unit));
  const insetLength = BigInt(inset) * unit;
  const distance = (routeLength + insetLength) * numerator;
  const offset = Number(distance) / Number(denominator * unit);
  const docking = distance - routeLength * denominator;
  if (docking <= 0n) return { offset, radius: fullRadius };
  const insetSquared = (insetLength * denominator) ** 2n;
  const radiusFraction = insetSquared - docking ** 2n;
  if (75n * radiusFraction < insetSquared) return;
  return { offset, radius: fullRadius * (Number(radiusFraction) / Number(insetSquared)) };
}

function segmentLength(start, end) {
  return Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
}

function pointAtOffset(points, offset) {
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1];
    const end = points[index];
    const length = segmentLength(start, end);
    // Negative offsets and travel past the final port extend the endpoint segments.
    if (offset <= length || index === points.length - 1) {
      return {
        x: start.x + Math.sign(end.x - start.x) * offset,
        y: start.y + Math.sign(end.y - start.y) * offset,
      };
    }
    offset -= length;
  }
}

export function sampleMovement(movements, scene, timestampMs) {
  const active = movements.find(({ timeMs, durationMs }) => timestampMs >= timeMs && timestampMs - timeMs < durationMs);
  if (!active) return;
  const { edgeIndex, timeMs, durationMs, handoff, accent } = active;
  // The accent lasts for the whole interval, even when the ball is too small to draw.
  const marker = sampleMarker(scene.edges[edgeIndex].points, timestampMs - timeMs, durationMs, handoff);
  return { edgeIndex, accent, marker };
}

function sampleMarker(points, elapsedMs, durationMs, handoff) {
  if (handoff) {
    let length = 0;
    for (let index = 1; index < points.length; index++) length += segmentLength(points[index - 1], points[index]);
    const sample = sampleHandoff(length, elapsedMs, durationMs);
    if (!sample) return;
    return { ...pointAtOffset(points, sample.offset), radius: sample.radius };
  }
  const [start, end] = points;
  const dx = end.x - start.x;
  const progress = elapsedMs / durationMs;
  return { x: start.x + dx * progress, y: start.y + (end.y - start.y) * progress, radius: 5 };
}
