import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { root, json } from '../../../evaluation/lib/io.mjs';
import { readBacklog, readCases, readFrameCases } from '../../../evaluation/lib/contract.mjs';
import { candidateDigest } from '../../../evaluation/lib/process.mjs';
import { frameCaseId, productOperations } from '../../../evaluation/lib/operations.mjs';
import { createEngine } from '../../../evaluation/engine.mjs';

const folder = fileURLToPath(new URL('.', import.meta.url));
const { values, positionals } = parseArgs({
  options: { candidate: { type: 'string' } },
  allowPositionals: true,
});
const candidate = resolve(values.candidate ?? root);
const engine = createEngine(candidate);
const port = Number(positionals[0] ?? 4173);
if (positionals.length > 1 || !Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('Usage: node docs/reviews/interactive/preview.mjs [port] [--candidate checkout]');
}

const pages = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/review.mjs', ['review.mjs', 'text/javascript']],
  ['/operations.mjs', [fileURLToPath(new URL('../../../evaluation/lib/operations.mjs', import.meta.url)), 'text/javascript']],
]);

async function catalog() {
  const [{ capabilities }, policy, fixtures] = await Promise.all([
    readBacklog(), json('specs/policy.json'), readFrameCases(),
  ]);
  const ids = new Set(capabilities.filter(({ specification }) => specification === 'specified').map(({ id }) => id));
  const cases = (await readCases(ids, policy.seed)).map(({ id, source, checks, nodeStudy, routes }) =>
    ({ id, source, checks, nodeStudy, routes }));
  const frameFixtures = new Map();
  for (const fixture of fixtures) {
    const { capability, diagnostic } = fixture;
    const endMs = diagnostic ? undefined : Math.max(...fixture.samples.map(sample => sample.timestampMs));
    const labels = new Map(fixture.model?.nodes.map(({ id, label }) => [id, label]));
    for (const { timestampMs, activeNodes, completedNodes = [], dash, marker, highlight, nodePaint, drawnChecks, sameAsTimestampMs }
      of diagnostic ? [diagnostic] : fixture.samples) {
      const id = frameCaseId(fixture.id, timestampMs);
      if (frameFixtures.has(id)) continue;
      if (cases.some((entry) => entry.id === id)) throw new Error(`Duplicate explorer case ${id}.`);
      frameFixtures.set(id, fixture);
      const expected = diagnostic ? { diagnostic } : {
        activeNodes: activeNodes.map((node) => labels.get(node)),
        completedNodes: completedNodes.map((node) => labels.get(node)),
        dash, marker, highlight, nodePaint, drawnChecks, sameAsTimestampMs,
      };
      cases.push({
        id, source: fixture.source, timestampMs, endMs, fixtureId: fixture.id,
        checks: [{ capability, operation: 'renderFrame', expected }],
      });
    }
  }
  return { cases, policy, frameFixtures };
}

const frameRuns = new Map();
async function runFrame(fixture, timestampMs, policy, digest) {
  if (fixture.samples && !fixture.samples.some(sample => sample.timestampMs === timestampMs)) {
    return engine.previewFrame(fixture, timestampMs, policy);
  }
  // Keep the full sample sequence for repeated-response and cross-time checks.
  const key = JSON.stringify([digest, policy, fixture]);
  let run = frameRuns.get(fixture.id);
  if (run?.key !== key) {
    const release = () => {
      if (frameRuns.get(fixture.id) === run) frameRuns.delete(fixture.id);
    };
    const result = engine.runFrameCase(fixture, policy).then(async (report) => {
      if (report.samples.some(sample => sample.outcome === 'unavailable') || await candidateDigest(candidate) !== digest) release();
      return report;
    }).catch(error => {
      release();
      throw error;
    });
    run = { key, result };
    frameRuns.set(fixture.id, run);
  }
  const { samples } = await run.result;
  const atTime = samples.filter((sample) => sample.timestampMs === timestampMs);
  const failures = [...new Set(atTime.flatMap((sample) => sample.failures))];
  const failed = atTime.find((sample) => sample.outcome === 'fail');
  const unavailable = atTime.find((sample) => sample.outcome === 'unavailable');
  const sample = failed ?? unavailable ?? atTime[0];
  return {
    result: sample.result,
    checks: [{ outcome: sample.outcome, failures }],
    ...(sample.result === undefined ? { error: failures.join('; ') } : {}),
  };
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const actualPort = server.address().port;
  const allowedHosts = [`127.0.0.1:${actualPort}`, `localhost:${actualPort}`];
  if (!allowedHosts.includes(request.headers.host)) {
    return send(response, 403, { error: 'Open the preview using its local address.' });
  }
  if (request.method !== 'GET') return send(response, 405, { error: 'Use GET for this endpoint.' });

  try {
    const url = new URL(request.url, `http://127.0.0.1:${actualPort}`);
    if (url.pathname.startsWith('/api/') && request.headers['sec-fetch-site'] === 'cross-site') {
      return send(response, 403, { error: 'Open the preview to run tests.' });
    }
    const page = pages.get(url.pathname);
    if (page) {
      const [file, type] = page;
      const body = await readFile(resolve(folder, file));
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
      return response.end(body);
    }

    if (url.pathname === '/api/catalog') {
      const [{ cases, policy }, digest] = await Promise.all([catalog(), candidateDigest(candidate)]);
      const revision = createHash('sha256').update(JSON.stringify([digest, policy])).digest('hex');
      return send(response, 200, { cases, revision });
    }

    if (url.pathname === '/api/run' || url.pathname === '/api/check') {
      const [{ cases, policy, frameFixtures }, digest] = await Promise.all([catalog(), candidateDigest(candidate)]);
      const id = url.searchParams.get('case');
      const selected = cases.find((entry) => entry.id === id);
      if (!selected) return send(response, 404, { error: 'That case is no longer in the catalog.' });

      const operation = url.searchParams.get('operation');
      const fixture = frameFixtures.get(id);
      const time = url.searchParams.get('timestampMs');
      if (time !== null && (url.pathname !== '/api/run' || selected.endMs === undefined ||
          !/^\d+$/.test(time) || Number(time) > selected.endMs)) {
        return send(response, 400, { error: 'Choose a whole millisecond within a playable fixture.' });
      }
      if (fixture) {
        const run = url.pathname === '/api/run';
        if (run && operation !== 'renderFrame') return send(response, 400, { error: 'Select the frame phase for this case.' });
        const result = await runFrame(fixture, time === null ? selected.timestampMs : Number(time), policy, digest);
        return send(response, 200, run ? result : { results: { renderFrame: result.checks } });
      }
      if (url.pathname === '/api/run' && (!productOperations.has(operation) ||
          (operation === 'preview' && !selected.checks.some(c => c.operation === 'preview')))) {
        return send(response, 400, { error: 'Unknown product operation.' });
      }
      if (url.pathname === '/api/run') return send(response, 200, await engine.runPhase(selected, operation, policy));
      const phases = await engine.runCase(selected, policy);
      return send(response, 200, { results: Object.fromEntries(Object.entries(phases).map(([phase, run]) => [phase, run.checks])) });
    }

    return send(response, 404, { error: 'Page not found.' });
  } catch (error) {
    return send(response, 500, { error: error.message });
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => void engine.close()));
}
await Promise.all([catalog(), candidateDigest(candidate)]);
server.listen(port, '127.0.0.1', () => {
  console.log(`Asrai test explorer: http://127.0.0.1:${server.address().port}/`);
  console.log(`Trusted contract: ${root}`);
  console.log(`Candidate product: ${candidate}`);
});
