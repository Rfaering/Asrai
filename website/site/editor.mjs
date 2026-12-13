const editor = document.querySelector('.editor');
export const source = document.querySelector('#source');
const lines = document.querySelector('#lines');
const error = document.querySelector('#error');
const drafts = new Map();

function numberLines() {
  const count = source.value.split('\n').length;
  lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  lines.scrollTop = source.scrollTop;
}

source.addEventListener('scroll', () => { lines.scrollTop = source.scrollTop; });

export function clearError() {
  error.replaceChildren();
  source.removeAttribute('aria-invalid');
  source.removeAttribute('aria-errormessage');
}

export function showError({ line, column, message }) {
  const location = document.createElement('button');
  location.type = 'button';
  location.textContent = `Line ${line}, column ${column}`;
  location.addEventListener('click', () => {
    const start = source.value.split('\n').slice(0, line - 1).join('\n').length;
    const index = start + (line > 1 ? 1 : 0) + column - 1;
    source.focus();
    source.setSelectionRange(index, index);
  });
  error.replaceChildren(location, ' · ', message);
  source.setAttribute('aria-invalid', 'true');
  source.setAttribute('aria-errormessage', error.id);
}

export function saveDraft(example) {
  drafts.set(example, source.value);
  numberLines();
  clearError();
}

export function loadDraft(example, reset = false) {
  if (reset) drafts.delete(example);
  source.value = drafts.get(example) ?? example.source;
  source.scrollTop = source.scrollLeft = 0;
  document.querySelector('#hint').textContent = example.hint;
  document.querySelector('#window').textContent =
    `Preview ends at ${example.durationMs} ms. Later cues won’t play.`;
  editor.hidden = false;
  numberLines();
  clearError();
}
