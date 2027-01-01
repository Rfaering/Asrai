import { foldMarkerFailures } from './lib/fold.mjs';
import { runPreview } from './lib/preview.mjs';
import { iconSpacingFailures } from './lib/icons.mjs';
import { layoutFlowFailures, drawingFlowFailures, dashFailures, nodeSpacingFailures } from './lib/flow.mjs';
import { routeFailures, drawnRouteFailures } from './lib/routes.mjs';
import { performance } from 'node:perf_hooks';
import { isDeepStrictEqual } from 'node:util';
import { adapterPath, candidateExchange, candidateRequest } from './lib/process.mjs';
import { compareResponse } from './lib/compare.mjs';
import { xyGeometryFailures, xyDrawingFailures } from './lib/xy.mjs';
import { geometryFailures, qualityMetrics } from './lib/geometry.mjs';
import { checksFor, operationFor, productOperations } from './lib/operations.mjs';
import { paletteFailures } from './lib/palette.mjs';
import { drawnCheckFailures, handoffMarkerFailures, highlightFailures, sampledPaintMatches } from './lib/frame-motion.mjs';

function edgeValues(edges, property) {
  return edges.map((edge) => JSON.stringify([edge.source, edge.target, edge[property]])).sort();
}

function boundsDiffer(drawn, declared) {
  return ['x', 'y', 'width', 'height'].some((key) => Math.abs(drawn[key] - declared[key]) > 1);
}

function svgFailures(actual, model, inspected) {
  const failures = [...inspected.failures];
  if (!failures.length) {
    const scene = inspected.scene;
    failures.push(...geometryFailures(scene, model));
    if (!isDeepStrictEqual(edgeValues(scene.edges, 'directed'), edgeValues(model.edges, 'directed'))) {
      failures.push('SVG arrow directions differ');
    }
    if (!isDeepStrictEqual(edgeValues(inspected.edgeLabels, 'label'), edgeValues(model.edges.filter(({ label }) => label), 'label'))) {
      failures.push('SVG edge labels differ');
    }
    for (const node of model.nodes) {
      const drawn = scene.nodes.find(({ id }) => id === node.id);
      const declared = Array.isArray(actual.scene?.nodes) ? actual.scene.nodes.find((entry) => entry?.id === node.id) : undefined;
      if (drawn?.label !== node.label) failures.push(`missing SVG label ${node.id}`);
      if (drawn && declared && boundsDiffer(drawn, declared)) {
        failures.push('SVG node geometry differs from scene');
      }
    }
    for (const group of model.subgraphs ?? []) {
      const drawn = scene.subgraphs?.find(({ id }) => id === group.id);
      const declared = Array.isArray(actual.scene?.subgraphs) ? actual.scene.subgraphs.find((entry) => entry?.id === group.id) : undefined;
      if (drawn?.label !== group.label) failures.push(`missing SVG subgraph label ${group.id}`);
      if (drawn && declared && boundsDiffer(drawn, declared)) failures.push('SVG subgraph geometry differs from scene');
    }
    if (actual.scene && ['width', 'height'].some((key) => Math.abs(actual.scene[key] - scene[key]) > 1)) {
      failures.push('SVG canvas differs from scene');
    }
  }
  if (!/\brole=["']img["']/.test(actual.svg) || !/<title(?:\s|>)/.test(actual.svg)) {
    failures.push('SVG needs an accessible title and image role');
  }
  return failures;
}

function directionDiffers(scene, check) {
  if (check.capability !== 'FC008' || !Array.isArray(scene?.nodes) || scene.nodes.length !== 2) return false;
  const a = scene.nodes.find((node) => node?.id === 'A');
  const b = scene.nodes.find((node) => node?.id === 'B');
  if (!a || !b) return false;
  const direction = check.expected.model.direction;
  return !{ LR: a.x < b.x, RL: a.x > b.x, TB: a.y < b.y, BT: a.y > b.y }[direction];
}

function compareFrame(baseline, frame, { activeNodes, completedNodes = [], marker, highlight, nodePaint = {}, drawnChecks }, activePaint) {
  const failures = [];
  if (!isDeepStrictEqual(frame.actual.scene, baseline.actual.scene)) failures.push('frame scene geometry differs from static render');
  if (!isDeepStrictEqual(frame.drawing.scene, baseline.drawing.scene) ||
      !isDeepStrictEqual(frame.drawing.edgePaths, baseline.drawing.edgePaths)) failures.push('drawn frame geometry differs from static render');
  if (frame.drawing.title !== baseline.drawing.title) failures.push('frame accessible title differs from static render');
  if (!isDeepStrictEqual([...frame.drawing.completedNodes].sort(), [...completedNodes].sort())) {
    failures.push('drawn completion checkmarks differ from expected node states');
  }
  failures.push(...drawnCheckFailures(frame.drawing, drawnChecks));
  if (highlight !== undefined) failures.push(...highlightFailures(baseline.drawing, frame.drawing, highlight));
  const [drawnMarker] = frame.drawing.markers;
  if (!marker) {
    if (drawnMarker) failures.push('unexpected animation marker');
  } else {
    const sameEdge = ({ source, target }) => source === marker.source && target === marker.target;
    if (marker.handoff || marker.routed) {
      failures.push(...handoffMarkerFailures(frame.drawing, frame.actual.scene, marker, drawnMarker, sameEdge));
    } else {
      const targets = frame.drawing.markerTargets.filter(sameEdge);
      if (frame.drawing.markers.length !== 1 || !sameEdge(drawnMarker) || targets.length !== 1) {
        failures.push('expected one marker on the specified directed edge');
      } else {
        const [{ x, y }] = targets;
        if (![x, y, drawnMarker.x, drawnMarker.y].every(Number.isFinite) ||
            Math.hypot(drawnMarker.x - x, drawnMarker.y - y) > 1) {
          failures.push('drawn marker is outside its expected position');
        }
      }
    }
  }
  const paintByNode = new Map(frame.drawing.nodePaint.map(({ id, ...paint }) => [id, paint]));
  for (const { id, ...inactive } of baseline.drawing.nodePaint) {
    const paint = paintByNode.get(id);
    if (Object.hasOwn(nodePaint, id)) {
      if (!sampledPaintMatches(frame.drawing, id, paint, nodePaint[id])) {
        failures.push(`node ${id} paint differs from its expected sampled colors`);
      }
      continue;
    }
    if (!activeNodes.includes(id)) {
      if (!isDeepStrictEqual(paint, inactive)) failures.push(`node ${id} must retain its inactive paint`);
      continue;
    }
    const visiblyChanged = paint && ['fill', 'stroke'].some((key) => paint[key] !== null && paint[key] !== inactive[key]);
    if (!visiblyChanged) {
      failures.push(`node ${id} must have a visible active fill or stroke change`);
      continue;
    }
    if (activePaint.has(id) && !isDeepStrictEqual(paint, activePaint.get(id))) {
      failures.push(`node ${id} active paint differs between samples`);
    }
    activePaint.set(id, paint);
  }
  return failures;
}

export function createEngine(candidate) {
  const adapter = adapterPath(candidate);
  let browser;

  async function inspect(svg, options) {
    const { createBrowser, inspectSvg } = await import('../reference/browser.mjs');
    browser ??= createBrowser().catch((error) => {
      browser = undefined;
      throw error;
    });
    return inspectSvg(await browser, svg, options);
  }

  function exchange(input, policy) {
    return candidateExchange(adapter, { protocolVersion: 1, ...input }, {
      timeoutMs: policy.candidateTimeoutMs, maxBytes: policy.maxOutputBytes, seed: policy.seed,
    });
  }

  // An intermediate frame has no authored expectation and cannot earn a verdict.
  async function previewFrame({ source }, timestampMs, policy) {
    const { actual } = await exchange({ operation: 'renderFrame', source, timestampMs }, policy);
    return { result: actual, checks: [] };
  }

  async function runFrameCase({ id, source, baselineSource, model, samples, diagnostic }, policy) {
    const inspectFlow = samples?.some(sample => sample.dash);
    const request = async (input, { diagnostic: expectedDiagnostic, marker } = {}) => {
      try {
        const { actual, output } = await exchange(input, policy);
        if (expectedDiagnostic) {
          const { code, line, column } = expectedDiagnostic;
          const failures = compareResponse(actual, {
            operation: 'validate',
            expected: { accepted: false, diagnosticCode: code, diagnosticLine: line, diagnosticColumn: column },
          });
          if (actual?.svg !== undefined || actual?.scene !== undefined) failures.push('rejected frame must omit scene and SVG');
          return { actual, failures };
        }
        const failures = compareResponse(actual, { operation: input.operation });
        if (failures.length) return { actual, output, failures };
        if (typeof actual.svg !== 'string') return { actual, output, failures: ['missing SVG'] };
        const drawing = await inspect(actual.svg, { recordFrame: true, inspectFlow, markerProgress: marker?.progress,
          route: marker?.routed ? marker : undefined });
        failures.push(...geometryFailures(actual.scene, model), ...svgFailures(actual, model, drawing));
        if (!drawing.failures.length && !drawing.title?.trim()) failures.push('SVG needs a nonempty diagram title');
        return { actual, output, drawing, failures };
      } catch (error) {
        return { failures: [error.message], unavailable: true };
      }
    };
    if (diagnostic) {
      const { timestampMs } = diagnostic;
      const { actual, failures, unavailable } = await request({ operation: 'renderFrame', source, timestampMs }, { diagnostic });
      const outcome = unavailable ? 'unavailable' : failures.length ? 'fail' : 'pass';
      return { caseId: id, samples: [{ timestampMs, diagnostic, result: actual, outcome, failures }] };
    }
    const baseline = await request({ operation: 'render', source: baselineSource });
    if (baseline.drawing?.completedNodes?.length || baseline.drawing?.drawnChecks?.length || baseline.drawing?.markers?.length) {
      baseline.failures.push('unexpected animation decorations in static render');
    }
    const results = [];
    if (inspectFlow && !baseline.failures.length) baseline.failures.push(...drawingFlowFailures(model,baseline.drawing.flow));
    const activePaint = new Map();
    const outputByTime = new Map();
    for (const sample of samples) {
      const { timestampMs, sameAsTimestampMs } = sample;
      const frame = await request({ operation: 'renderFrame', source, timestampMs }, sample);
      const failures = [...baseline.failures.map((failure) => `static baseline: ${failure}`), ...frame.failures];
      if (!failures.length) failures.push(...compareFrame(baseline, frame, sample, activePaint));
      if (sample.dash && !failures.length) {
        failures.push(...dashFailures(model,baseline.drawing.flow,frame.drawing.flow,sample.dash));
      }
      const earlier = outputByTime.get(timestampMs);
      if (earlier && frame.output && !earlier.equals(frame.output)) failures.push('repeated timestamp response bytes differ');
      if (sameAsTimestampMs !== undefined) {
        const held = outputByTime.get(sameAsTimestampMs);
        if (!held || !frame.output?.equals(held)) failures.push('held frame response bytes differ');
      }
      if (!earlier && frame.output) outputByTime.set(timestampMs, frame.output);
      const outcome = baseline.unavailable || frame.unavailable ? 'unavailable' : failures.length ? 'fail' : 'pass';
      results.push({ ...sample, result: frame.actual, outcome, failures });
    }
    return { caseId: id, samples: results };
  }

  async function nodeExports(fixture, request, actual, drawing, model) {
    const {nodeStudy} = fixture;
    const failures = [];
    const layout = (await request(fixture.source, null, 'layout')).actual;
    if (layout.status !== 'ok' || !isDeepStrictEqual(actual.scene,layout.scene)) {
      failures.push('render differs from layout');
    }
    if (nodeStudy.icons && nodeStudy.icons.plain !== fixture.source) {
      const plain = (await request(nodeStudy.icons.plain)).actual;
      const control = {...model,nodes:model.nodes.map(({icon,...node})=>node)};
      if (plain.status !== 'ok' || typeof plain.svg !== 'string' || geometryFailures(plain.scene,control).length) {
        failures.push('invalid icon-free export');
      } else {
        const view = await inspect(plain.svg,{inspectFlow:true,nodeStudy,routes:fixture.routes});
        failures.push(...svgFailures(plain,control,view), ...drawingFlowFailures(control,view.flow,undefined,nodeStudy));
        if (view.title !== drawing.title) failures.push('icon changed accessible title');
      }
    }
    if (nodeStudy.plain) {
      const plain = (await request(nodeStudy.plain)).actual;
      if (plain.status !== 'ok' || typeof plain.svg !== 'string' ||
          !isDeepStrictEqual(actual.scene,plain.scene) ||
          (await inspect(plain.svg,{inspectFlow:true})).title !== drawing.title) {
        failures.push('author colors changed scene or accessible title');
      }
    }
    // The explorer displays the primary sample. Check the other two
    // paints against the very same source, layout and accessible text.
    for (const scheme of [undefined, 'light', 'dark']) {
      if (scheme === nodeStudy.scheme) continue;
      const sample = async () => (await request(fixture.source, scheme ?? null)).actual;
      const variant = await sample();
      const problems = [];
      if (variant.status !== 'ok' || typeof variant.svg !== 'string' ||
          !isDeepStrictEqual(variant.scene,actual.scene)) {
        problems.push('missing export or changed scene');
      } else {
        const study = {...nodeStudy,scheme};
        const other = await inspect(variant.svg, {inspectFlow:true, nodeStudy:study, routes:fixture.routes});
        problems.push(...svgFailures(variant,model,other), ...drawingFlowFailures(model,other.flow,undefined,study));
        if (fixture.routes && !problems.length) problems.push(...drawnRouteFailures(variant.scene,model,other.flow,scheme));
        if (drawing.title !== other.title) problems.push('accessible title changed');
        if (!isDeepStrictEqual(variant,await sample())) problems.push('fresh-process output differs');
      }
      failures.push(...problems.map(reason => (scheme ?? 'standalone') + ' · ' + reason));
    }
    return failures;
  }

  async function runPhase(fixture, operation, policy) {
    if (!productOperations.has(operation)) throw new Error(`Unknown product operation: ${operation}`);
    if (operation === 'preview') {
      return runPreview(fixture, {
        request: async (phase, extra) => (await exchange({ source: fixture.source, operation: phase, ...extra }, policy)).actual,
        inspect: async (actual, model, scheme) => {
          // A folded control has no standalone export. Inspect it before using it as a paint baseline.
          const nodeStudy = scheme ? { scheme } : undefined;
          const drawing = await inspect(actual.svg, { inspectFlow: true, nodeStudy, routes: !!scheme });
          const failures = [...geometryFailures(actual.scene, model), ...svgFailures(actual, model, drawing)];
          if (nodeStudy && !failures.length) {
            failures.push(...drawingFlowFailures(model, drawing.flow, undefined, nodeStudy));
            if (!failures.length) failures.push(...foldMarkerFailures(drawing.flow));
          }
          return failures;
        },
        browser: () => browser,
      });
    }
    const {nodeStudy, routes} = fixture;
    const request = async (source = fixture.source, scheme = nodeStudy?.scheme, phase = operation) => {
      const start = performance.now();
      const color = phase === 'render' && scheme ? {colorScheme:scheme} : {};
      const actual = await candidateRequest(adapter, { protocolVersion: 1, operation:phase, source, ...color }, {
        timeoutMs: policy.candidateTimeoutMs, maxBytes: policy.maxOutputBytes, seed: policy.seed,
      });
      return { actual, elapsedMs: performance.now() - start };
    };
    const checks = checksFor(fixture.checks, operation);
    const inspectFlow = checks.some(({ expected }) => expected.inspectFlow);
    const recordPalette = checks.some(({ expected }) => expected.palette);
    let observation;
    try { observation = await request(); }
    catch (error) {
      return {
        error: error.message,
        checks: checks.map(({ capability, operation }) => ({
          caseId: fixture.id, capability, operation, outcome: 'unavailable', failures: [error.message], metrics: {},
        })),
      };
    }

    const { actual, elapsedMs } = observation;
    const results = [];
    let inspection;
    for (const check of checks) {
      const row = {
        caseId: fixture.id, capability: check.capability, operation: check.operation,
        failures: [], metrics: { elapsedMs },
      };
      try {
        row.failures.push(...compareResponse(actual, check));
        if (actual?.status === 'ok' && (nodeStudy || routes) && check.operation === 'determinism') {
          // The paired render check inspects all three paintings against the model.
          if (!isDeepStrictEqual(actual,(await request()).actual)) row.failures.push('fresh-process output differs');
        } else if (actual?.status === 'ok') {
          const xy = check.expected.model?.type === 'xychart';
          if (xy && (operation === 'layout' || operation === 'render')) {
            row.failures.push(...xyGeometryFailures(actual.scene, check.expected.model));
          } else if (operation === 'layout' || operation === 'render') {
            row.failures.push(...geometryFailures(actual.scene, check.expected.model));
            if (!row.failures.length) row.metrics.quality = qualityMetrics(actual.scene);
            if (directionDiffers(actual.scene, check)) row.failures.push('layout direction differs');
          }

          let controlScene;
          if (check.expected.inspectFlow && !row.failures.length) {
            if (check.expected.spanControl) {
              const { actual: control } = await request(check.expected.spanControl);
              if (control.status !== 'ok') row.failures.push('span control failed');
              controlScene = control.scene;
            }
            row.failures.push(...layoutFlowFailures(actual.scene, check.expected, controlScene, routes));
            if (routes) row.failures.push(...routeFailures(actual.scene,check.expected.model,routes));
            if (nodeStudy && operation === 'layout') {
              const { short, plain, icons } = nodeStudy;
              const control = short || plain || icons ? (await request(short ?? plain ?? icons.plain)).actual : null;
              if (control && (control.status !== 'ok' || geometryFailures(control.scene, check.expected.model).length)) {
                row.failures.push('invalid control layout');
              } else {
                row.failures.push(...nodeSpacingFailures(actual.scene, check.expected.model, short && control.scene));
                if (icons) row.failures.push(...iconSpacingFailures(actual.scene,check.expected.model,control.scene,icons.widths));
                if (plain && !isDeepStrictEqual(actual.scene,control.scene)) row.failures.push('author colors changed layout');
              }
            }
          }

          if (operation === 'layout' && check.expected.baselineSource && !row.failures.length) {
            const { actual: baseline } = await request(check.expected.baselineSource);
            if (baseline?.status !== 'ok' || !isDeepStrictEqual(actual.scene, baseline.scene)) {
              row.failures.push('palette changed geometry');
            }
          }

          if (operation === 'render') {
            if (typeof actual.svg !== 'string') row.failures.push('missing SVG');
            else if (xy) {
              if (!row.failures.length) {
                inspection ??= inspect(actual.svg, { xy: true });
                row.failures.push(...xyDrawingFailures(actual.scene, check.expected.model, await inspection));
              }
            } else {
              inspection ??= inspect(actual.svg, { recordPalette, inspectFlow, nodeStudy, routes });
              const drawing = await inspection;
              row.failures.push(...svgFailures(actual, check.expected.model, drawing));
              if (check.expected.inspectFlow && !row.failures.length) {
                row.failures.push(...layoutFlowFailures(drawing.scene, check.expected, controlScene, routes));
                row.failures.push(...drawingFlowFailures(check.expected.model, drawing.flow, undefined, nodeStudy));
              }
              if (routes && !drawing.failures.length && !geometryFailures(actual.scene,check.expected.model).length) {
                if (!nodeStudy && !isDeepStrictEqual(actual.scene,(await request(fixture.source,null,'layout')).actual.scene)) {
                  row.failures.push('render differs from layout');
                }
                row.failures.push(...drawnRouteFailures(actual.scene,check.expected.model,drawing.flow,nodeStudy?.scheme));
              }
              if (nodeStudy) {
                row.failures.push(...await nodeExports(fixture,request,actual,drawing,check.expected.model));
                row.failures = [...new Set(row.failures)];
              }
              if (check.expected.palette && !drawing.failures.length) {
                row.failures.push(...paletteFailures(check.expected.palette, drawing.palette));
              }
              if (check.expected.baselineSource && !row.failures.length) {
                const { actual: baseline } = await request(check.expected.baselineSource);
                if (baseline?.status !== 'ok' || typeof baseline.svg !== 'string') {
                  row.failures.push('plain render failed');
                } else {
                  const plain = await inspect(baseline.svg, { recordPalette: true });
                  row.failures.push(...svgFailures(baseline, check.expected.model, plain));
                  if (!isDeepStrictEqual(actual.scene, baseline.scene) || !isDeepStrictEqual(drawing.scene, plain.scene)) {
                    row.failures.push('palette changed geometry');
                  }
                  if (!isDeepStrictEqual(drawing.edgeLabels, plain.edgeLabels) || drawing.title !== plain.title) {
                    row.failures.push('palette changed accessible text');
                  }
                }
              }
            }
          }

          if (check.operation === 'determinism') {
            const repeated = await request();
            if (!isDeepStrictEqual(actual, repeated.actual)) row.failures.push('fresh-process output differs');
          }
          if (check.operation === 'benchmark') {
            const samples = [elapsedMs];
            for (let i = 1; i < policy.benchmark.samples; i++) {
              const sample = await request();
              samples.push(sample.elapsedMs);
              if (sample.actual?.status !== 'ok') row.failures.push('benchmark request failed');
            }
            samples.sort((a, b) => a - b);
            const medianMs = samples[Math.floor(samples.length / 2)];
            row.metrics.benchmark = {
              samplesMs: samples, medianMs, includesProcessStartup: true,
              advisoryBudgetExceeded: medianMs > policy.benchmark.advisoryMedianMs,
            };
          }
        }
        row.outcome = row.failures.length ? 'fail' : 'pass';
      } catch (error) {
        row.failures.push(error.message);
        row.outcome = 'unavailable';
      }
      results.push(row);
    }
    return { result: actual, checks: results };
  }
  async function runCase(fixture, policy) {
    const phases = {};
    for (const operation of new Set(fixture.checks.map((check) => operationFor(check.operation)))) {
      phases[operation] = await runPhase(fixture, operation, policy);
    }
    return phases;
  }
  return { runPhase, runCase, runFrameCase, previewFrame, close: async () => { if (browser) await (await browser).close(); } };
}
