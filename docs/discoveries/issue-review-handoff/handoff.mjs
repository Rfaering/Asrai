import { execute } from '../../../src/index.mjs';

export const source = 'flowchart LR\n  issue(Issue) --> review(Review)';
export const durationMs = 3500;
export const timing = Object.freeze({ highlight: 200, emerge: 650, depart: 1050, arrive: 2250, check: 2400, done: 2820 });

const { status, scene } = await execute({ protocolVersion: 1, operation: 'layout', source });
if (status !== 'ok') throw new Error('The handoff requires the two-node Asrai layout.');
const [issue, review] = scene.nodes;
const [start, end] = scene.edges[0].points;
const dockDepth = 9;
const edgeLength = Math.hypot(end.x - start.x, end.y - start.y);

const clamp = (value) => Math.max(0, Math.min(1, value));
const fraction = (time, startMs, endMs) => clamp((time - startMs) / (endMs - startMs));
const smooth = (value) => value * value * (3 - 2 * value);
const interpolate = (startValue, endValue, progress) => startValue + (endValue - startValue) * progress;
const round = (value) => Math.round(value * 1000) / 1000;

export function sampleHandoff(timestampMs) {
  if (!Number.isSafeInteger(timestampMs) || timestampMs < 0) {
    throw new TypeError('Use a nonnegative whole millisecond.');
  }
  const highlight = smooth(fraction(timestampMs, timing.highlight, timing.emerge));
  const check = smooth(fraction(timestampMs, timing.check, timing.done));
  const emerge = smooth(fraction(timestampMs, timing.emerge, timing.depart));
  const progress = smooth(fraction(timestampMs, timing.depart, timing.arrive));
  const distance = progress * (edgeLength + dockDepth);
  const entry = clamp((distance - edgeLength) / dockDepth);
  const receive = smooth(entry);
  let ball;
  if (timestampMs > timing.emerge && timestampMs < timing.arrive) {
    ball = {
      x: start.x - dockDepth * (1 - emerge) + distance,
      y: start.y,
      radius: 3.75 * emerge * (1 - entry * entry),
    };
  }

  return { highlight, check, receive, ball };
}

function color(from, to, progress) {
  const bytes = from.map((value, index) => Math.round(interpolate(value, to[index], progress)));
  return `rgb(${bytes.join(',')})`;
}

const ink = '#182a34';
const teal = '#0c6356';
const coral = '#bf412d';
const center = (node) => node.y + node.height / 2;
const timelineX = (time) => round(interpolate(68, 892, fraction(time, 0, durationMs)));

function checkmark(node, progress) {
  if (progress === 0) return '';
  const x = node.x + node.width - 18;
  const y = center(node);
  // Extend the two legs by distance. The drawn path needs no dash or clip definitions.
  const first = { x: x - 4.5, y };
  const elbow = { x: x - 1.3, y: y + 3.2 };
  const tip = { x: x + 5.2, y: y - 3.8 };
  const leg = Math.hypot(elbow.x - first.x, elbow.y - first.y);
  const length = leg + Math.hypot(tip.x - elbow.x, tip.y - elbow.y);
  const distance = length * progress;
  const pastElbow = distance > leg;
  const from = pastElbow ? elbow : first;
  const to = pastElbow ? tip : elbow;
  const drawn = pastElbow ? (distance - leg) / (length - leg) : distance / leg;
  const finishX = round(interpolate(from.x, to.x, drawn));
  const finishY = round(interpolate(from.y, to.y, drawn));
  const corner = pastElbow ? ` L${elbow.x} ${elbow.y}` : '';
  return `<circle cx="${x}" cy="${y}" r="10" fill="#d3ede4" opacity="${round(progress)}"/>
    <path data-drawn-check="issue" d="M${first.x} ${first.y}${corner} L${finishX} ${finishY}" fill="none"
      stroke="${teal}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function nodeCard(node, label, fill, border, mark = '') {
  const { id, x, y, width, height } = node;
  return `<g data-node-id="${id}">
    <rect x="${x}" y="${y + 2.5}" width="${width}" height="${height}" rx="9" fill="#172a34" opacity=".1"/>
    <rect data-node-shape="true" x="${x}" y="${y}" width="${width}" height="${height}" rx="9"
      fill="${fill}" stroke="${border}" stroke-width="1.25"/>
    <text x="${x + 12}" y="${center(node)}" dominant-baseline="central" font-size="13" font-weight="700">${label}</text>
    ${mark}
  </g>`;
}

export function renderHandoff(timestampMs) {
  const { highlight, check, receive, ball } = sampleHandoff(timestampMs);
  const issueFill = check ? color([255, 227, 177], [243, 251, 247], check)
    : color([255, 253, 248], [255, 227, 177], highlight);
  const issueBorder = check ? color([169, 99, 34], [29, 118, 101], check)
    : color([146, 154, 153], [169, 99, 34], highlight);
  const reviewBorder = color([146, 154, 153], [50, 105, 124], receive);
  const reviewPort = color([113, 127, 131], [50, 105, 124], receive);
  const playhead = timelineX(timestampMs);
  const badge = ball && ball.radius >= 0.05 ? `<g data-handoff-ball="true">
    <circle cx="${round(ball.x)}" cy="${ball.y}" r="${round(ball.radius)}" fill="${coral}" stroke="#fff8e9" stroke-width="${round(ball.radius * 0.24)}"/>
    <circle cx="${round(ball.x - ball.radius * 0.28)}" cy="${round(ball.y - ball.radius * 0.32)}" r="${round(ball.radius * 0.23)}" fill="#ffe4b9"/>
  </g>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="handoff-title handoff-description"
    width="960" height="540" viewBox="0 0 960 540" fill="${ink}" font-family="Arial, sans-serif">
    <title id="handoff-title">The Issue to Review handoff</title>
    <desc id="handoff-description">Issue highlights, sends a ball along the arrow into Review, then draws a completion checkmark.</desc>
    <rect width="960" height="540" fill="#f4f0e7"/>
    <text x="68" y="100" font-family="Georgia, serif" font-size="56" letter-spacing="-2.8">The handoff</text>
    <g transform="translate(72 150) scale(3)">
      <path data-edge-source="issue" data-edge-target="review" d="M${start.x} ${start.y} L${end.x} ${end.y}"
        fill="none" stroke="#718084" stroke-width="1.2"/>
      <path d="M${end.x - 6} ${end.y - 3} L${end.x - 2.5} ${end.y} L${end.x - 6} ${end.y + 3}"
        fill="none" stroke="#718084" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      ${nodeCard(issue, 'Issue', issueFill, issueBorder, checkmark(issue, check))}
      ${nodeCard(review, 'Review', '#fbfdfc', reviewBorder)}
      <circle cx="${start.x}" cy="${start.y}" r="2.4" fill="#fff8e9" stroke="${issueBorder}" stroke-width="1.1"/>
      <circle cx="${end.x}" cy="${end.y}" r="2.4" fill="#f3faf9" stroke="${reviewPort}" stroke-width="1.1"/>
      ${badge}
    </g>
    <path d="M68 430 H892" stroke="#b4bab6" stroke-width="2"/>
    <path d="M68 430 H${playhead}" stroke="${teal}" stroke-width="2"/>
    <circle cx="${playhead}" cy="430" r="5" fill="${teal}"/>
    <g font-size="17" font-weight="700">
      <text x="68" y="465">Highlight</text>
      <text x="${timelineX(timing.emerge)}" y="465">Transfer</text>
      <text x="${timelineX(timing.check)}" y="465">Complete</text>
    </g>
  </svg>`;
}
