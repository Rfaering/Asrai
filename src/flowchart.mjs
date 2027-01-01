import { iconPaths } from './icons.mjs';

const header = /^(?:flowchart|graph)[ \t]+(TB|TD|BT|LR|RL)$/;
const subgraphDeclaration = /^subgraph\s+([A-Za-z_][A-Za-z0-9_]*)(.*)$/;
const nodeIdentifier = /^[A-Za-z_][A-Za-z0-9_]*/;
const nodeShapes = {
  '[': { closing: ']', shape: 'rect', alternateOpeners: ['/', '\\'] },
  '[[': { closing: ']]', shape: 'subroutine', alternateOpeners: ['['] },
  '[(': { closing: ')]', shape: 'cylinder', alternateOpeners: ['('] },
  '(': { closing: ')', shape: 'rounded', alternateOpeners: [] },
  '([': { closing: '])', shape: 'stadium', alternateOpeners: [] },
  '((': { closing: '))', shape: 'circle', alternateOpeners: ['('] },
  '{': { closing: '}', shape: 'diamond', alternateOpeners: [] },
  '{{': { closing: '}}', shape: 'hexagon', alternateOpeners: ['{'] },
};
// A directly attached o or x extends the open operator to an unsupported link type.
const edgeOperator = /^(?:(?:-\.->|<-->|--->|-->|==>|--[ox])(?![-=<>])|(?:-\.-|---|===)(?![-=<>ox]))/;
const destinationTips = { '--o': 'circle', '--x': 'cross' };
const inlineSolid = /^--[ \t]+(\w+)[ \t]+-->(?![-=<>])/;
const inlineDotted = /^-\.[ \t]+(\w+)[ \t]+\.->(?![-=<>])/;
const inlineThick = /^==[ \t]+(\w+)[ \t]+==>(?![-=<>])/;
const quotedLabel = /^"([^"]*)"\s*$/;
// Recognize just the ordered document fields, up to the closing brace.
const documentFields = /^@\{[ \t]*shape:[ \t]*doc[ \t]*,[ \t]*label:[ \t]*"([^"\r\n\u2028\u2029]*)"[ \t]*/;
const plainLabelDelimiters = /[\[\](){}"]/;
const frontmatterDelimiter = /^--- *$/;
const frontmatterEntry = /^( *)([A-Za-z_][A-Za-z0-9_-]*):( *)(.*)$/;
const frontmatterKeys = [
  new Set(['config']),
  new Set(['theme', 'themeVariables']),
  new Set(['primaryColor', 'primaryBorderColor', 'primaryTextColor', 'lineColor']),
];
const quotedColor = /^(["'])(#[0-9a-fA-F]{6})\1$/;
const nodeFillPrefix = /^style[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+fill:/;
// Leave bare icon, icon[Mix] and icon --> B to the ordinary node parser.
const iconPrefix = /^icon[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?:[ \t]+|$)/d;

export function reject(line, column, message, code = 'ASRAI_SYNTAX') {
  return {
    status: 'ok',
    accepted: false,
    diagnostics: [{ code, severity: 'error', line, column, message }],
  };
}

function parseFrontmatter(lines) {
  const palette = {};
  if (!frontmatterDelimiter.test(lines[0])) return { firstGraphLine: 0, palette };

  const end = lines.findIndex((line, index) => index > 0 && frontmatterDelimiter.test(line));
  if (end === -1) return reject(1, 1, 'Expected a closing frontmatter delimiter.');

  const seen = new Map();
  let inVariables = false;
  for (let index = 1; index < end; index++) {
    const line = lines[index].replace(/ +$/, '');
    if (!line) continue;

    const lineNumber = index + 1;
    const entry = frontmatterEntry.exec(line);
    if (!entry) {
      const column = line.length - line.trimStart().length + 1;
      return reject(lineNumber, column, 'Expected a frontmatter mapping entry.');
    }
    const [, indent, key, spacing, value] = entry;
    const column = indent.length + 1;
    const depth = indent.length / 2;
    const keys = frontmatterKeys[depth];
    if (!keys || (depth === 1 && !seen.has('config')) || (depth === 2 && !inVariables)) {
      return reject(lineNumber, column, 'Unexpected frontmatter indentation.');
    }
    if (!keys.has(key)) return reject(lineNumber, column, 'Unsupported frontmatter key.', 'ASRAI_UNSUPPORTED');
    if (seen.has(key)) return reject(lineNumber, column, 'Duplicate frontmatter key.');
    seen.set(key, lineNumber);

    const valueColumn = column + key.length + 1 + spacing.length;
    if (depth < 2) inVariables = key === 'themeVariables';
    if (key === 'theme') {
      if (!spacing || !/^[A-Za-z0-9_-]+$/.test(value)) {
        return reject(lineNumber, valueColumn, 'Expected an unquoted theme name.');
      }
      if (value !== 'base') return reject(lineNumber, valueColumn, 'Unsupported theme name.', 'ASRAI_UNSUPPORTED');
    } else if (depth === 2) {
      const color = quotedColor.exec(value);
      if (!spacing || !color) return reject(lineNumber, valueColumn, 'Expected a quoted six-digit hex color.');
      palette[key] = color[2];
    } else if (value) {
      return reject(lineNumber, valueColumn, 'Expected an indented frontmatter mapping.');
    }
  }

  if (!seen.has('config')) return reject(1, 1, 'Expected a frontmatter config mapping.');
  if (!seen.has('theme')) return reject(seen.get('config'), 1, 'Expected theme: base in config.');
  if (seen.has('themeVariables') && !Object.keys(palette).length) {
    return reject(seen.get('themeVariables'), 3, 'Expected a color in themeVariables.');
  }
  return { firstGraphLine: end + 1, palette };
}

function shapeAt(text, index) {
  return nodeShapes[text.slice(index, index + 2)] ?? nodeShapes[text[index]];
}

function findLabelEnd(text, closing, opener = 0) {
  const start = opener + closing.length;
  const label = text.slice(start).trimStart();
  if (label.startsWith('"')) {
    const closingQuote = text.indexOf('"', text.length - label.length + 1);
    return closingQuote === -1 ? -1 : text.indexOf(closing, closingQuote + 1);
  }
  return text.indexOf(closing, start);
}

function* statementEnds(line) {
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === ';') {
      yield index;
      continue;
    }

    // Braces and semicolons inside a document's quoted label are ordinary text.
    if (character === '@') {
      const fields = documentFields.exec(line.slice(index));
      if (fields) index += fields[0].length - 1;
      continue;
    }

    const closing = character === '|' ? '|' : shapeAt(line, index)?.closing;
    if (!closing) continue;
    const labelEnd = findLabelEnd(line, closing, index);
    // Let the parser diagnose an unclosed label using the rest of the physical line.
    if (labelEnd === -1) break;
    index = labelEnd + closing.length - 1;
  }
  yield line.length;
}

function* flowchartStatements(lines, firstGraphLine) {
  for (let index = firstGraphLine; index < lines.length; index++) {
    const line = lines[index];
    const trimmedLine = line.trimStart();
    if (trimmedLine.startsWith('%%') && !trimmedLine.startsWith('%%{')) continue;

    let start = 0;
    for (const end of statementEnds(line)) {
      const trimmedStart = line.slice(start, end).trimStart();
      const statement = trimmedStart.trimEnd();
      if (statement || end < line.length) {
        yield { statement, lineNumber: index + 1, column: end - trimmedStart.length + 1 };
      }
      start = end + 1;
    }
  }
}

function parseLabel(text, closing, kind, line, column) {
  const labelEnd = findLabelEnd(text, closing);
  if (labelEnd === -1) {
    return reject(line, column, `Expected ${closing} to close the ${kind} label.`);
  }
  if (shapeAt(text, 0)?.alternateOpeners.includes(text[closing.length])) {
    return reject(line, column, 'Unsupported node shape.', 'ASRAI_UNSUPPORTED');
  }
  let label = text.slice(closing.length, labelEnd);
  if (label.startsWith('"')) {
    const quoted = quotedLabel.exec(label);
    if (!quoted) {
      return reject(line, column, `Only one quoted label is supported per ${kind}.`, 'ASRAI_UNSUPPORTED');
    }
    label = quoted[1];
  } else if (plainLabelDelimiters.test(label)) {
    return reject(line, column, `Expected a plain or double-quoted ${kind} label.`);
  }
  if (!label) return reject(line, column, `Expected text inside the ${kind} label.`);
  return { label: label.trim(), rest: text.slice(labelEnd + closing.length).trimStart() };
}

function parseNode(text, line, column, operatorColumn) {
  const id = nodeIdentifier.exec(text)?.[0];
  if (!id || id === 'end') {
    if (operatorColumn !== undefined) {
      return id === 'end'
        ? reject(line, column, 'The identifier end is reserved.')
        : reject(line, operatorColumn, 'Expected an edge target after the edge operator.');
    }
    return reject(line, column, 'Expected an ASCII node identifier other than end.');
  }

  const suffix = text.slice(id.length).trimStart();
  const labelColumn = column + text.length - suffix.length;
  const fields = documentFields.exec(suffix);
  if (fields) {
    if (labelColumn !== column + id.length) return reject(line, labelColumn, 'Expected @ immediately after the node identifier.');
    const label = fields[1].trim();
    if (!label) return reject(line, labelColumn, 'Expected text inside the document label.');
    const rest = suffix.slice(fields[0].length);
    if (rest.startsWith(',')) return reject(line, labelColumn, 'Unsupported document field.', 'ASRAI_UNSUPPORTED');
    if (!rest.startsWith('}')) return reject(line, labelColumn, 'Expected } to close the document node.');
    return { node: { id, label, shape: 'doc' }, rest: rest.slice(1).trimStart(), labeled: true };
  }
  const shape = shapeAt(suffix, 0);
  if (!shape) {
    return { node: { id, label: id, shape: 'rect' }, rest: suffix, labeled: false };
  }

  const parsed = parseLabel(suffix, shape.closing, 'node', line, labelColumn);
  if (!Object.hasOwn(parsed, 'label')) return parsed;
  if (labelColumn !== column + id.length) {
    return reject(line, labelColumn, 'The label opener must immediately follow the node identifier.');
  }
  return { node: { id, label: parsed.label, shape: shape.shape }, rest: parsed.rest, labeled: true };
}

function parseLink(text, line, column) {
  const inline = inlineSolid.exec(text) ?? inlineDotted.exec(text) ?? inlineThick.exec(text);
  const operator = inline?.[0] ?? edgeOperator.exec(text)?.[0];
  if (!operator) {
    return reject(line, column, 'Expected a supported edge operator or the end of the statement.', 'ASRAI_UNSUPPORTED');
  }
  const startTip = operator === '<-->' ? 'arrow' : undefined;
  const endTip = destinationTips[operator];
  const minSpan = operator === '--->' ? 2 : undefined;
  const directed = operator.endsWith('>') || endTip !== undefined;
  const stroke = operator.startsWith('=') ? 'thick' : operator.includes('.') ? 'dotted' : undefined;
  let label = inline?.[1] ?? '';
  let rest = text.slice(operator.length).trimStart();
  if (!inline && rest.startsWith('|')) {
    const labelColumn = column + text.length - rest.length;
    if (stroke || startTip || endTip || minSpan) return reject(line, labelColumn, 'Pipe labels require a standard solid arrow.', 'ASRAI_UNSUPPORTED');
    if (!directed) {
      return reject(line, labelColumn, 'Pipe-delimited labels require a directed edge.', 'ASRAI_UNSUPPORTED');
    }
    const parsed = parseLabel(rest, '|', 'edge', line, labelColumn);
    if (!Object.hasOwn(parsed, 'label')) return parsed;
    ({ label, rest } = parsed);
  }

  const target = parseNode(rest, line, column + text.length - rest.length, column);
  if (!target.node) return target;
  return { target, label, directed, stroke, startTip, endTip, minSpan };
}

function parseStatement(statement, line, column) {
  const source = parseNode(statement, line, column);
  if (!source.node) return source;

  const endpoints = [source];
  const edges = [];

  let previous = source;
  while (previous.rest) {
    const link = parseLink(previous.rest, line, column + statement.length - previous.rest.length);
    if (!link.target) return link;
    const { target, label, directed, stroke, startTip, endTip, minSpan } = link;
    endpoints.push(target);
    const edge = { source: previous.node.id, target: target.node.id, label, directed };
    if (stroke) edge.stroke = stroke;
    if (startTip) edge.startTip = startTip;
    if (endTip) edge.endTip = endTip;
    if (minSpan) edge.minSpan = minSpan;
    edges.push(edge);
    previous = target;
  }
  return { endpoints, edges };
}

function checkIconTarget({ id, shape, label }, line, column) {
  if (shape !== 'rect') return reject(line, column, 'Icons require a rectangular step.', 'ASRAI_UNSUPPORTED');
  if (!label) return reject(line, column, `Step ${id} needs a nonblank label to show an icon.`, 'ASRAI_UNSUPPORTED');
}

export function parseFlowchartDocument(source, { allowNodeDecorations = true, allowGroupSources = true } = {}) {
  const lines = source.split(/\r?\n/);
  const frontmatter = parseFrontmatter(lines);
  if (frontmatter.diagnostics) return frontmatter;
  const { firstGraphLine, palette } = frontmatter;
  // Resolve forward references before a frame can claim a node's place in
  // source order or membership. Only actual statements can declare groups.
  const groupIds = new Set();
  if (source.includes('subgraph')) {
    for (const { statement } of flowchartStatements(lines, firstGraphLine)) {
      const declaration = subgraphDeclaration.exec(statement);
      if (declaration) groupIds.add(declaration[1]);
    }
  }
  const groupArrows = [];
  let lastStatementLine;
  let direction;
  let nodeFill;
  const icons = new Map();
  const nodes = new Map();
  const edges = [];
  const subgraphs = new Map();
  const stack = [];
  const membership = new Map();
  const isAncestor = (ancestor, descendant) => {
    for (let id = descendant; id !== null; id = subgraphs.get(id).parentId) {
      if (id === ancestor) return true;
    }
    return false;
  };

  for (const { statement, lineNumber, column } of flowchartStatements(lines, firstGraphLine)) {
    if (statement.startsWith('%%{')) {
      return reject(lineNumber, column, 'Directives are unsupported.', 'ASRAI_UNSUPPORTED');
    }
    if (!direction) {
      const match = header.exec(statement);
      if (!match) {
        return reject(lineNumber, column, 'Expected flowchart or graph followed by TB, TD, BT, LR, or RL.');
      }
      direction = match[1] === 'TD' ? 'TB' : match[1];
      continue;
    }
    if (!statement) continue;
    lastStatementLine = lineNumber;

    const style = nodeFillPrefix.exec(statement);
    if (style) {
      const [prefix, id] = style;
      const color = statement.slice(prefix.length);
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
        return reject(lineNumber, column + prefix.length, 'Expected a six-digit hex fill.');
      }
      if (!allowNodeDecorations || firstGraphLine || nodeFill) {
        return reject(lineNumber, column, 'Only one node fill on a static graph without frontmatter is supported.', 'ASRAI_UNSUPPORTED');
      }
      if (!nodes.has(id)) return reject(lineNumber, column, 'Expected a previously declared node for the fill.', 'ASRAI_UNSUPPORTED');
      nodeFill = { id, color: color.toLowerCase() };
      continue;
    }

    const icon = iconPrefix.exec(statement);
    if (icon) {
      const [prefix, id] = icon;
      const name = statement.slice(prefix.length);
      const targetColumn = column + icon.indices[1][0];
      const nameColumn = column + prefix.length;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        return reject(lineNumber, nameColumn, 'Expected one built-in icon name.');
      }
      if (!allowNodeDecorations) return reject(lineNumber, column, 'Icons require a static graph.', 'ASRAI_UNSUPPORTED');
      if (!nodes.has(id)) return reject(lineNumber, targetColumn, `Unknown icon target ${id}.`, 'ASRAI_UNSUPPORTED');
      const error = checkIconTarget(nodes.get(id), lineNumber, targetColumn);
      if (error) return error;
      if (icons.has(id)) return reject(lineNumber, targetColumn, `Node ${id} already has an icon.`, 'ASRAI_UNSUPPORTED');
      if (!Object.hasOwn(iconPaths, name)) return reject(lineNumber, nameColumn, `Unknown icon ${name}.`, 'ASRAI_UNSUPPORTED');
      icons.set(id, name);
      continue;
    }

    if (/^subgraph(?:\s|$)/.test(statement)) {
      const declaration = subgraphDeclaration.exec(statement);
      if (!declaration || declaration[1] === 'end') return reject(lineNumber, column, 'Expected a subgraph identifier.');
      const [, id, suffix] = declaration;
      let label = id;
      if (suffix.trim()) {
        const text = suffix.trimStart();
        if (!text.startsWith('[')) return reject(lineNumber, column, 'Expected a bracketed subgraph label.');
        const parsed = parseLabel(text, ']', 'subgraph', lineNumber, column + statement.length - text.length);
        if (!Object.hasOwn(parsed, 'label')) return parsed;
        if (parsed.rest || !parsed.label) return reject(lineNumber, column, 'Expected one nonempty subgraph label.');
        label = parsed.label;
      }
      if (subgraphs.has(id)) return reject(lineNumber, column, 'Subgraph identifiers must be unique.', 'ASRAI_UNSUPPORTED');
      subgraphs.set(id, { id, label, parentId: stack.at(-1) ?? null, nodeIds: [] });
      stack.push(id);
      continue;
    }
    if (statement === 'end') {
      if (!stack.length) return reject(lineNumber, column, 'Unmatched subgraph end.');
      stack.pop();
      continue;
    }
    if (stack.length && /^direction(?:\s|$)/.test(statement)) {
      return reject(lineNumber, column, 'Per-subgraph directions are unsupported.', 'ASRAI_UNSUPPORTED');
    }

    const result = parseStatement(statement, lineNumber, column);
    if (!result.endpoints) return result;

    for (const [index, { node, labeled }] of result.endpoints.entries()) {
      if (groupIds.has(node.id)) {
        const edge = result.edges[0];
        if (!allowGroupSources || index !== 0 || labeled || !edge?.directed || edge.startTip || edge.endTip || edge.stroke || edge.minSpan) {
          return reject(lineNumber, column, 'A group ID can only start a standard outgoing arrow in a static flowchart.', 'ASRAI_UNSUPPORTED');
        }
        edge.groupSource = true;
        groupArrows.push({ edge, lineNumber, column });
        continue;
      }
      const group = stack.at(-1);
      const previous = membership.get(node.id);
      if (group !== undefined) {
        if (previous === undefined || isAncestor(previous, group)) membership.set(node.id, group);
        else if (!isAncestor(group, previous)) return reject(lineNumber, column, 'A node cannot belong to unrelated subgraphs.', 'ASRAI_UNSUPPORTED');
      }
      if (labeled && icons.has(node.id)) {
        const error = checkIconTarget(node, lineNumber, column);
        if (error) return error;
      }
      if (labeled || !nodes.has(node.id)) nodes.set(node.id, node);
    }
    for (const edge of result.edges) edges.push(edge);
  }

  if (stack.length) return reject(lastStatementLine, lines[lastStatementLine - 1].length + 1, 'Expected end to close the subgraph.');
  for (const { edge, lineNumber, column } of groupArrows) {
    if (isAncestor(edge.source, membership.get(edge.target) ?? null)) {
      return reject(lineNumber, column, 'An outgoing group arrow must target a node outside the group.', 'ASRAI_UNSUPPORTED');
    }
  }
  // Later explicit labels can replace the node object while retaining the same ID.
  if (nodeFill) nodes.get(nodeFill.id).fill = nodeFill.color;
  for (const [id, name] of icons) nodes.get(id).icon = name;
  for (const id of nodes.keys()) {
    const group = membership.get(id);
    if (group !== undefined) subgraphs.get(group).nodeIds.push(id);
  }
  for (const group of subgraphs.values()) {
    if (![...membership.values()].some(id => isAncestor(group.id, id))) {
      return reject(lines.length, lines.at(-1).length + 1, 'Empty subgraphs are unsupported.', 'ASRAI_UNSUPPORTED');
    }
  }
  if (!nodes.size) {
    const message = direction ? 'Expected a node.' : 'Expected a flowchart or graph header.';
    return reject(lines.length, lines.at(-1).length + 1, message);
  }
  return {
    status: 'ok',
    palette,
    model: {
      type: 'flowchart',
      direction,
      nodes: [...nodes.values()],
      edges,
      ...(subgraphs.size ? { subgraphs: [...subgraphs.values()] } : {}),
    },
  };
}

export function parseFlowchart(source) {
  const result = parseFlowchartDocument(source);
  if (!result.model) return result;

  return { status: result.status, model: result.model };
}

export function validateFlowchart(source) {
  const result = parseFlowchartDocument(source);
  if (!result.model) return result;

  return { status: 'ok', accepted: true, diagramType: 'flowchart', diagnostics: [] };
}
