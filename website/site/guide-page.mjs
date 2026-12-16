import { guides } from './guides.mjs';
import { mountExample } from './guide-example.mjs';

const home = document.querySelector('#home');
const homeTitle = document.title;
const reader = document.querySelector('#reader');
const indexLink = document.querySelector('.repository a[href="#guides"]');
const template = document.querySelector('#lesson');
const drafts = new Map();
let examples = [];

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function guideLink(guide, text) {
  const link = element('a', text);
  link.href = guide ? `#guides/${guide.slug}` : '#guides';
  return link;
}

function index() {
  const intro = element('div');
  intro.className = 'intro';
  intro.append(element('h1', 'Flowchart guides'),
    element('p', 'Pick a story. Edit the source in each step to see how the diagram changes.'));
  const tiles = element('div');
  tiles.className = 'tiles';
  for (const guide of guides) {
    const link = guideLink(guide);
    const art = element('img');
    art.src = `./${guide.slug}.svg`;
    art.alt = '';
    link.append(art, element('h2', guide.name), element('p', guide.summary));
    tiles.append(link);
  }
  reader.append(intro, tiles);
}

// Backticks in the editorial copy mark inline syntax. Drafts never become HTML.
function appendCopy(parent, copy) {
  copy.split('`').forEach((part, i) => parent.append(i % 2 ? element('code', part) : part));
}

function story(guide) {
  const heading = element('header');
  heading.className = 'story-title';
  heading.append(guideLink(null, 'All guides'), ' / ', guide.name,
    element('h1', guide.title), element('p', guide.intro));
  reader.append(heading);
  for (const [i, step] of guide.steps.entries()) {
    const section = template.content.firstElementChild.cloneNode(true);
    const title = section.querySelector('h2');
    title.id = `${guide.slug}-${i + 1}`;
    section.setAttribute('aria-labelledby', title.id);
    if (guide.steps.length > 1) title.append(element('span', String(i + 1)), ' ');
    title.append(step.title);
    appendCopy(section.querySelector('.explanation'), step.explanation);
    if (step.variation) {
      const option = element('div');
      option.className = 'variation';
      const button = element('button', step.variation.label);
      button.type = 'button';
      const hint = element('p');
      hint.id = `${title.id}-variation`;
      button.setAttribute('aria-describedby', hint.id);
      appendCopy(hint, step.variation.explanation);
      option.append(button, hint);
      section.querySelector('.workbench').before(option);
    }
    appendCopy(section.querySelector('.exercise'), step.exercise);
    reader.append(section);
    if (!drafts.has(step)) drafts.set(step, { source: step.source, ms: 0 });
    examples.push(mountExample(section, step, drafts.get(step), pauseAll));
  }
  const next = guides[(guides.indexOf(guide) + 1) % guides.length];
  const nav = element('nav');
  nav.className = 'story-nav';
  nav.setAttribute('aria-label', 'Continue reading');
  nav.append(guideLink(null, 'All guides'), guideLink(next, `Next guide · ${next.name}`));
  reader.append(nav);
}

function pauseAll() {
  for (const example of examples) example.pause();
}

function navigate() {
  for (const example of examples) example.dispose();
  examples = [];
  reader.replaceChildren();
  const guide = guides.find(item => location.hash === `#guides/${item.slug}`);
  const showReader = Boolean(guide || location.hash === '#guides');
  home.hidden = showReader;
  reader.hidden = !showReader;
  if (guide) story(guide);
  else if (showReader) index();
  document.title = showReader ? `${guide?.name ?? 'Flowchart guides'} — Asrai` : homeTitle;
  if (showReader) indexLink.setAttribute('aria-current', guide ? 'location' : 'page');
  else indexLink.removeAttribute('aria-current');
  const title = (showReader ? reader : home).querySelector('h1');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

indexLink.hidden = false;
if (location.hash.startsWith('#guides')) navigate();
window.addEventListener('hashchange', navigate);
window.addEventListener('pagehide', pauseAll);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseAll();
});
