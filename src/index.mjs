import { parseAnimationDocument, sampleMovement, sampleNodeStates, validateMovementRoutes } from './animation.mjs';
import { parseFlowchart, parseFlowchartDocument, validateFlowchart } from './flowchart.mjs';
import { layoutFlowchart } from './layout.mjs';
import { renderFlowchart } from './render.mjs';

export async function execute(request) {
  if (request?.protocolVersion === 1) {
    const { operation, source } = request;
    if (operation === 'validate') {
      if (typeof source !== 'string') throw new TypeError('Validation source must be a string');
      return validateFlowchart(source);
    }
    if (operation === 'parse') {
      if (typeof source !== 'string') throw new TypeError('Parse source must be a string');
      return parseFlowchart(source);
    }
    if (operation === 'renderFrame') {
      const { timestampMs } = request;
      if (typeof source !== 'string') throw new TypeError('Frame source must be a string');
      if (!Number.isSafeInteger(timestampMs) || timestampMs < 0) {
        throw new TypeError('Frame timestampMs must be a nonnegative safe integer');
      }
      const parsed = parseAnimationDocument(source);
      if (!parsed.model) return parsed;
      const scene = layoutFlowchart(parsed.model);
      const invalidRoute = validateMovementRoutes(parsed.movements, parsed.model, scene);
      if (invalidRoute) return invalidRoute;
      const nodeStates = sampleNodeStates(parsed.timelines, timestampMs);
      const movement = sampleMovement(parsed.movements, scene, timestampMs);
      return { status: 'ok', scene, svg: renderFlowchart(parsed.model, scene, parsed.palette, { nodeStates, movement }) };
    }
    if (operation === 'preview' || operation === 'previewPin' || operation === 'previewTrace') {
      const { replayPreview } = await import('./preview.mjs');
      return replayPreview(request);
    }
    if (operation === 'layout' || operation === 'render') {
      if (typeof source !== 'string') {
        const name = operation === 'layout' ? 'Layout' : 'Render';
        throw new TypeError(`${name} source must be a string`);
      }
      const parsed = parseFlowchartDocument(source);
      if (!parsed.model) return parsed;
      const scene = layoutFlowchart(parsed.model);
      if (operation === 'layout') return { status: 'ok', scene };
      return { status: 'ok', scene, svg: renderFlowchart(parsed.model, scene, parsed.palette, { colorScheme: request.colorScheme }) };
    }
  }
  return { status: 'unimplemented', code: 'ASRAI_NOT_IMPLEMENTED' };
}
