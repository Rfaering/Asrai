import { guides } from './guides.mjs';
import { showDiagram } from './diagram.mjs';

const home = document.querySelector('#home');
const homeTitle = document.title;
const welcome = document.querySelector('#welcome');
const lesson = document.querySelector('#lesson');
const exercise = document.querySelector('#exercise');
const steps = document.querySelector('#steps');
const reader = document.querySelector('#reader');
const indexLink = document.querySelector('.repository a[href="#guides"]');

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function link(href, text) {
  const anchor = element('a', text);
  anchor.href = href;
  return anchor;
}

function lessonURL(guide, i) {
  return '#guides/' + guide.slug + (i ? '/' + (i + 1) : '');
}

function index() {
  const tiles = element('div');
  tiles.className = 'tiles';
  for (const guide of guides) {
    const card = link(lessonURL(guide, 0));
    const art = element('img');
    art.src = './' + guide.slug + '.svg';
    art.alt = '';
    const action = element('span', guide.steps.length + ' examples →');
    card.append(art, element('h2', guide.name), element('p', guide.summary), action);
    tiles.append(card);
  }
  reader.replaceChildren(element('h1', 'Flowchart guides'),
    element('p', 'Explore a diagram, then open its source to make it yours.'), tiles);
}

function copy(node, text) {
  node.replaceChildren(...text.split('`').map((part, i) => i % 2 ? element('code', part) : part));
}

function showLesson(guide, i) {
  const step = guide.steps[i];
  const select = element('select');
  select.setAttribute('aria-label', 'Choose an example in ' + guide.name);
  guide.steps.forEach((item, j) => {
    select.add(new Option((j + 1) + '. ' + item.title, lessonURL(guide, j)));
  });
  select.selectedIndex = i;
  select.onchange = () => { location.hash = select.value; };
  const path = element('div');
  path.append(link('#guides', 'Guides'), ' / ', element('strong', guide.name));
  const controls = element('div');
  if (i) controls.append(link(lessonURL(guide, i - 1), '← Back'));
  controls.append(select);
  const next = guides[(guides.indexOf(guide) + 1) % guides.length];
  controls.append(i + 1 < guide.steps.length ? link(lessonURL(guide, i + 1), 'Next →')
    : link(lessonURL(next, 0), next.name + ' →'));
  steps.replaceChildren(path, controls);
  lesson.querySelector('h1').textContent = step.title;
  copy(lesson.querySelector('p'), step.explanation);
  copy(exercise.querySelector('p'), step.exercise);
  document.title = step.title + ' · ' + guide.name + ' · Asrai';
  showDiagram(step);
}

function navigate(event) {
  const [route, slug, page] = location.hash.split('/');
  const guide = route === '#guides' && guides.find(item => item.slug === slug);
  const i = page ? Number(page) - 1 : 0;
  const inLesson = Boolean(guide && Number.isInteger(i) && guide.steps[i]);
  const atIndex = route === '#guides' && !inLesson;
  if (atIndex && location.hash !== '#guides') history.replaceState(null, '', '#guides');
  home.hidden = atIndex;
  reader.hidden = !atIndex;
  if (!atIndex) reader.replaceChildren();
  steps.hidden = lesson.hidden = exercise.hidden = !inLesson;
  welcome.hidden = inLesson;
  if (route === '#guides') indexLink.setAttribute('aria-current', atIndex ? 'page' : 'location');
  else indexLink.removeAttribute('aria-current');
  if (atIndex) {
    showDiagram(null);
    index();
    document.title = 'Flowchart guides · Asrai';
  } else if (inLesson) {
    showLesson(guide, i);
  } else {
    document.title = homeTitle;
    showDiagram();
  }
  const title = (atIndex ? reader : inLesson ? lesson : welcome).querySelector('h1');
  title.tabIndex = -1;
  if (event) title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

indexLink.hidden = false;
navigate();
window.addEventListener('hashchange', navigate);
