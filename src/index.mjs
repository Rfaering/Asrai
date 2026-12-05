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
    if (operation === 'layout' || operation === 'render') {
      if (typeof source !== 'string') {
        const name = operation === 'layout' ? 'Layout' : 'Render';
        throw new TypeError(`${name} source must be a string`);
      }
      const parsed = parseFlowchartDocument(source);
      if (!parsed.model) return parsed;
      const scene = layoutFlowchart(parsed.model);
      if (operation === 'layout') return { status: 'ok', scene };
      return { status: 'ok', scene, svg: renderFlowchart(parsed.model, scene, parsed.palette) };
    }
  }
  return { status: 'unimplemented', code: 'ASRAI_NOT_IMPLEMENTED' };
}
