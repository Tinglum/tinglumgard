(() => {
  const main = document.querySelector('main.doc');
  const agenda = document.querySelector('#toc > ol');
  const menu = document.querySelector('#tocbtn');
  const rail = document.querySelector('#rail');
  if (!main || !agenda || !menu || !rail) return;

  const slug = location.pathname.split('/')[2];
  const lesson = window.bniLessons?.[slug]?.points ?? {};
  const progressKey = 'bni-lesson:' + slug;
  const screens = [];
  const items = new Map();
  const overview = document.createElement('section');
  overview.id = 'start';
  const mast = main.querySelector('.mast');
  mast.before(overview);
  overview.append(mast, main.querySelector('.tldr'));
  const startItem = document.createElement('li');
  const startLink = anchor('Oversikt', 'start');
  startItem.append(startLink);
  agenda.prepend(startItem);
  const resume = anchor('Fortsett der du slapp', 'start');
  resume.className = 'action';
  resume.hidden = true;
  overview.append(resume);
  const habitLesson = slug === 'referanser-uten-a-tenke';
  const practice = anchor(habitLesson ? 'Velg ukas handling' : 'Skriv presentasjonen min', habitLesson ? 'del10' : 'del6');
  practice.className = 'lesson-quick-practice';
  mast.insertBefore(practice, mast.querySelector('.lesson-mast-photo'));

  addScreen(overview, 'start');
  for (const point of main.querySelectorAll(':scope > .part')) {
    const config = lesson[point.id];
    addScreen(point, point.id);
    const subnav = document.createElement('ol');
    subnav.className = 'lesson-subnav';
    const item = [...agenda.children].find(li => li.firstElementChild.hash === '#' + point.id);
    if (item) items.set(point.id, item);
    let current = point;
    for (const node of [...point.children]) {
      if (node.matches('h3') && config?.splits?.includes(node.textContent.trim())) {
        current = document.createElement('section');
        current.id = node.id || point.id + '-' + (subnav.children.length + 1);
        node.removeAttribute('id');
        current.className = 'part';
        screens.at(-1).element.after(current);
        addScreen(current, point.id);
        const li = document.createElement('li');
        li.append(anchor(node.textContent, current.id));
        subnav.append(li);
      }
      if (current !== point) current.append(node);
    }
    if (subnav.children.length && item) item.append(subnav);
    if (config?.facilitator) addFacilitator(current, point, config.facilitator);
  }

  if (slug === 'bli-refererbar') {
    for (const [parentId, childIds] of [
      ['del4', ['del1', 'del2', 'del3', 'del5']],
      ['del6', ['del7', 'del8']],
    ]) {
      const parent = items.get(parentId);
      const children = document.createElement('ol');
      children.className = 'lesson-agenda-group';
      for (const id of childIds) children.append(items.get(id));
      parent.append(children);
    }
  }

  for (const { element } of screens) {
    if (!element.querySelector('[data-exercise], .builder')) continue;
    const share = document.createElement('button');
    share.type = 'button';
    share.className = 'lesson-share-screen';
    share.textContent = 'Del denne øvelsen';
    share.addEventListener('click', () => copyLink(element, share, 'Lenke til øvelsen'));
    element.append(share);
  }

  const controls = document.createElement('nav');
  controls.className = 'lesson-controls';
  controls.setAttribute('aria-label', 'Bla i treningen');
  const previous = anchor('Forrige', 'start');
  const next = anchor('Neste', 'start');
  previous.className = 'lesson-prev';
  next.className = 'lesson-next';
  const context = document.createElement('span');
  context.className = 'lesson-context';
  controls.append(previous, context, next);
  document.documentElement.classList.add('lesson-ready');

  function anchor(text, id) {
    const link = document.createElement('a');
    link.href = '#' + id;
    link.textContent = text;
    return link;
  }

  function addScreen(element, point) {
    element.classList.add('lesson-screen');
    screens.push({ element, point });
  }

  function readProgress() {
    try { return localStorage.getItem(progressKey); } catch { return null; }
  }

  function addFacilitator(screen, point, config) {
    const id = point.id + '-utdanningspunkt';
    const link = anchor('Utdanningspunkt', id);
    link.className = 'lesson-facilitator-link';
    screen.append(link);
    const dialog = document.createElement('dialog');
    dialog.id = id;
    dialog.className = 'lesson-facilitator';
    dialog.setAttribute('aria-labelledby', id + '-title');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Lukk';
    close.addEventListener('click', () => dialog.close());

    const title = document.createElement('h2');
    title.id = id + '-title';
    title.textContent = point.querySelector('h2')?.textContent ?? 'Utdanningspunkt';
    const prompt = document.createElement('blockquote');
    prompt.className = 'lesson-projection-prompt';
    prompt.textContent = config.prompt ?? '';
    const pointScreens = screens.filter(item => item.point === point.id);
    const illustration = selector => pointScreens
      .map(({ element }) => element.querySelector(selector))
      .find(Boolean);
    const figure = illustration('[data-exercise] .lesson-figure img')
      || illustration('.lesson-figure img');
    const image = figure?.cloneNode();
    if (image) {
      image.removeAttribute('id');
      image.classList.add('lesson-projection-figure');
      image.loading = 'eager';
    }
    const dialogue = illustration('.need-choices');
    const lines = document.createElement('ul');
    lines.className = 'lesson-projection-lines';
    for (const choice of dialogue?.querySelectorAll('button[data-feedback]') ?? []) {
      const line = document.createElement('li');
      line.textContent = choice.textContent;
      lines.append(line);
    }
    const notes = document.createElement('div');
    notes.className = 'lesson-facilitator-notes';
    const present = document.createElement('button');
    present.type = 'button';
    present.textContent = 'Vis for teamet';
    present.addEventListener('click', () => {
      present.textContent = dialog.classList.toggle('lesson-presenting') ? 'Vis veiledning' : 'Vis for teamet';
    });
    dialog.addEventListener('close', () => {
      dialog.classList.remove('lesson-presenting');
      present.textContent = 'Vis for teamet';
      if (location.hash === '#' + id) {
        history.replaceState(null, '', '#' + screen.id);
        link.focus();
      }
    });
    const time = document.createElement('p');
    time.textContent = (config.minutes ?? '3–5') + ' min';
    notes.append(time);
    if (config.timingNote) {
      const timing = document.createElement('p');
      timing.textContent = config.timingNote;
      notes.append(timing);
    }
    for (const [label, value] of [['Innledning', config.say], ['Oppgave', config.activity], ['Avslutning', config.close]]) {
      if (!value) continue;
      const heading = document.createElement('h3');
      heading.textContent = label;
      const copy = document.createElement('p');
      copy.textContent = value;
      notes.append(heading, copy);
    }
    const share = document.createElement('button');
    share.type = 'button';
    share.textContent = 'Kopier lenke';
    share.addEventListener('click', () => copyLink(dialog, share));
    notes.append(share);
    if (config.stages?.length) {
      const timer = document.createElement('div');
      timer.dataset.stageTimer = '';
      for (const stage of config.stages) {
        const item = document.createElement('span');
        item.hidden = true;
        item.dataset.timerStage = stage.seconds;
        item.dataset.timerLabel = stage.label;
        timer.append(item);
      }
      notes.append(timer);
    }
    dialog.append(close, title, prompt);
    if (image) dialog.append(image);
    if (lines.childElementCount) dialog.append(lines);
    dialog.append(present, notes);
    screen.append(dialog);
  }

  async function copyLink(element, button, label = 'Lenke til utdanningspunktet') {
    const url = new URL(location.href);
    url.hash = element.id;
    try {
      await navigator.clipboard.writeText(url.href);
      button.textContent = 'Lenken er kopiert';
    } catch {
      const link = document.createElement('input');
      link.readOnly = true;
      link.value = url.href;
      link.setAttribute('aria-label', label);
      button.replaceWith(link);
      link.select();
    }
  }

  let active = -1;
  function render(focus) {
    let target;
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
    const destination = target?.closest('.lesson-screen');
    const index = Math.max(0, screens.findIndex(screen => screen.element === destination));
    const { element, point } = screens[index];
    const changed = index !== active;
    active = index;
    for (const dialog of main.querySelectorAll('dialog[open]')) {
      if (dialog !== target) dialog.close();
    }
    for (const screen of screens) screen.element.hidden = screen.element !== element;
    for (const [id, item] of items) {
      const submenu = item.querySelector('.lesson-subnav');
      if (submenu) submenu.hidden = id !== point;
      item.classList.toggle('lesson-current-point', id === point);
    }
    for (const link of agenda.querySelectorAll('a')) {
      const current = link.hash === '#' + element.id;
      link.classList.toggle('active', current);
      if (current) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
    previous.hidden = index === 0;
    next.hidden = index === screens.length - 1;
    if (!previous.hidden) previous.href = '#' + screens[index - 1].element.id;
    if (!next.hidden) next.href = '#' + screens[index + 1].element.id;
    next.textContent = index ? 'Neste' : 'Start treningen';
    menu.textContent = index === 0 ? 'Innhold' : 'Innhold · ' + (items.get(point)?.firstElementChild.textContent.trim() ?? '');
    context.textContent = (index + 1) + ' / ' + screens.length;
    element.append(controls);
    rail.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
    const saved = readProgress();
    resume.hidden = !saved || saved === 'start' || !screens.some(screen => screen.element.id === saved);
    if (!resume.hidden) resume.href = '#' + saved;
    if (index) {
      try { localStorage.setItem(progressKey, element.id); } catch {}
    }
    const heading = element.querySelector('h1, h2, h3');
    if (focus && changed) {
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (target instanceof HTMLDialogElement && !target.open) target.showModal();
    document.dispatchEvent(new CustomEvent('lesson:change', { detail: { screen: element, point } }));
  }

  window.addEventListener('beforeprint', () => {
    if (!main.querySelector('dialog[open]')) screens.forEach(({ element }) => { element.hidden = false; });
  });
  window.addEventListener('afterprint', () => render(false));
  window.addEventListener('hashchange', () => render(true));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link?.hash === location.hash) render(true);
  });
  render(false);
})();
(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const figure of document.querySelectorAll('[data-motion-figure]')) {
    const button = figure.querySelector('[data-motion-src]');
    const image = figure.querySelector('img');
    const still = image.src;
    let playback = 0;
    const reset = () => {
      image.src = still;
      button.hidden = reducedMotion.matches;
      button.textContent = 'Spill av figuren';
    };
    button.addEventListener('click', () => {
      image.src = button.dataset.motionSrc + '?avspilling=' + ++playback;
      button.textContent = 'Spill av igjen';
    });
    reducedMotion.addEventListener('change', reset);
    reset();
  }
})();
(() => {
  const builder = document.querySelector('#builder');
  const habit = document.querySelector('.habit-plan');
  const source = builder || habit;
  if (!source) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'action ghost';
  button.textContent = 'Skriv ut arbeidsarket';
  source.append(button);
  button.addEventListener('click', () => {
    const article = document.createElement('article');
    article.className = 'lesson-handout';
    const add = (tag, text) => {
      const element = document.createElement(tag);
      element.textContent = text;
      article.append(element);
    };
    add('p', 'BNI Norge');
    add('h1', builder ? 'Min partnerpresentasjon' : 'Min nye vane');
    const fields = source.querySelectorAll(builder ? 'textarea[data-target]' : '[data-output-label]');
    for (const field of fields) {
      const title = field.dataset.outputLabel || field.labels?.[0]?.textContent.trim();
      if (title) add('h2', title);
      add('p', field.value.trim() || '____________________________________________________________');
    }
    if (builder) {
      add('h2', 'Tilbakemelding');
      add('p', 'Hvilken setning husket du? Kom du på noen?');
      add('p', '____________________________________________________________');
    }
    document.body.append(article);
    document.body.classList.add('lesson-print-handout');
    try {
      window.print();
    } finally {
      document.body.classList.remove('lesson-print-handout');
      article.remove();
    }
  });
})();

(() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const button of document.querySelectorAll('[data-play-sequence]')) {
    const figure = button.closest('figure');
    if (figure.dataset.lessonStory !== 'abc') { button.remove(); continue; }
    const beats = [...figure.querySelectorAll('li')];
    let timer;
    function reset() {
      clearInterval(timer);
      for (const beat of beats) beat.classList.remove('is-playing');
      button.textContent = 'Spill av figuren';
      button.hidden = motion.matches;
    }
    button.addEventListener('click', () => {
      reset();
      let index = 0;
      button.textContent = 'Spill av igjen';
      beats[index].classList.add('is-playing');
      timer = setInterval(() => {
        beats[index].classList.remove('is-playing');
        index += 1;
        if (index === beats.length) { clearInterval(timer); return; }
        beats[index].classList.add('is-playing');
      }, 1100);
    });
    motion.addEventListener('change', reset);
    document.addEventListener('lesson:change', reset);
    reset();
  }
})();

(() => {
  const story = name => document.querySelector('[data-lesson-story="' + name + '"]');
  for (const figure of document.querySelectorAll('.lesson-story--choice, .lesson-story--compare, .lesson-story--weeks')) {
    if (['lesetid', 'hytta'].includes(figure.dataset.lessonStory)) continue;
    const rows = [...figure.querySelectorAll('li')];
    const controls = figure.querySelector('.lesson-story-controls');
    const label = document.createElement('label');
    label.textContent = figure.classList.contains('lesson-story--weeks') ? 'Velg trinn' : 'Velg hva du vil se nærmere på';
    const picker = label.appendChild(document.createElement('select'));
    picker.add(new Option('Vis alle', ''));
    rows.forEach((row, index) => picker.add(new Option(row.querySelector('strong, a').textContent, index)));
    controls.prepend(label);
    picker.addEventListener('change', () => {
      rows.forEach((row, index) => row.classList.toggle('is-selected', picker.value === String(index)));
      if (figure.classList.contains('lesson-story--choice')) {
        rows.forEach((row, index) => {
          row.querySelector('p').hidden = picker.value !== '' && picker.value !== String(index);
        });
      }
    });
  }
  const pitch = story('lesetid');
  if (pitch) {
    const host = pitch.querySelector('[data-story-pitch]');
    const cards = [...document.querySelectorAll('[data-pitch-case]')];
    const label = host.appendChild(document.createElement('label'));
    label.textContent = 'Velg et manus ';
    const select = label.appendChild(document.createElement('select'));
    cards.forEach((card, index) => select.add(new Option(card.querySelector('summary').textContent, index)));
    const open = host.appendChild(document.createElement('button'));
    open.type = 'button';
    open.className = 'action ghost';
    open.textContent = 'Åpne manuset i tidtakeren';
    open.addEventListener('click', () => cards[Number(select.value)].querySelector('[data-pitch-example]').click());
  }
  const relationship = story('introduksjonen')?.querySelector('[data-story-relationship]');
  const phrase = document.querySelector('#relasjon-setning');
  if (relationship && phrase) {
    const sync = () => { relationship.textContent = phrase.textContent; };
    new MutationObserver(sync).observe(phrase, { childList: true, subtree: true, characterData: true });
    sync();
  }
  const habit = story('min-vane')?.querySelector('[data-story-habit]');
  if (habit) {
    const field = key => document.querySelector('[data-save="uten-' + key + '"]');
    const when = field('habit-when');
    const cue = field('habit-cue');
    const tried = field('followup-tried');
    const outcome = ['followup-need', 'followup-permission', 'followup-intro'].map(field);
    const intro = document.createElement('p');
    const link = document.createElement('a');
    const result = document.createElement('p');
    habit.append(intro, link, result);
    const sync = () => {
      intro.textContent = [when.value, cue.value && 'Jeg lytter etter: ' + cue.value].filter(Boolean).join(' · ');
      const friday = /fredag/i.test(when.value);
      const meeting = /ukesmøte/i.test(when.value);
      link.hidden = !friday && !meeting;
      link.href = friday ? '#bonus4' : '#del3';
      link.textContent = friday ? 'Åpne Fredagskalenderen' : 'Se hva du kan notere under møtet';
      result.textContent = tried.checked ? 'Vanen ble prøvd.' : '';
      const milestones = ['Jeg la merke til et behov.', 'Jeg fikk ja til kontakt.', 'Jeg satte dem i kontakt.'];
      result.textContent = [result.textContent, ...milestones.filter((_, i) => outcome[i].checked)].filter(Boolean).join(' ');
    };
    [when, cue, tried, ...outcome].forEach(input => input.addEventListener('input', sync));
    window.addEventListener('DOMContentLoaded', sync);
  }
})();

for (const figure of document.querySelectorAll('.lesson-agreement')) {
  const branches = [...figure.querySelectorAll('details')];
  for (const [index, branch] of branches.entries()) {
    branch.querySelector('summary').addEventListener('click', () => {
      if (branch.open) {
        delete figure.dataset.outcome;
        return;
      }
      for (const other of branches) if (other !== branch) other.open = false;
      figure.dataset.outcome = index === 0 ? 'message' : 'wait';
    });
  }
}

for (const figure of document.querySelectorAll('.pitch-comparison')) {
  const group = figure.querySelector('.pitch-case-switch');
  const buttons = [...group.querySelectorAll('[data-case-column]')];
  figure.dataset.case = 'butikk';
  group.hidden = false;
  for (const button of buttons) {
    button.addEventListener('click', () => {
      figure.dataset.case = button.dataset.caseColumn;
      for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice === button));
    });
  }
}

(() => {
  const collections = [
    { items: [...document.querySelectorAll('[data-pitch-case]')], label: 'Velg et kundecase' },
    ...([...document.querySelectorAll('.quiz[data-exercise]')].reduce((groups, item) => {
      const siblings = groups.get(item.parentElement) || [];
      siblings.push(item);
      groups.set(item.parentElement, siblings);
      return groups;
    }, new Map()).values()).map(items => ({ items, label: 'Velg en øvingssituasjon' })),
  ];
  const library = document.querySelector('[data-need-library]');
  if (library) collections.push({
    items: [...library.querySelectorAll(':scope > details')],
    label: 'Velg et behovseksempel',
  });
  for (const { items, label } of collections) {
    if (items.length < 5) continue;
    const host = items[0].parentElement;
    // Keep separate collections in their original containers.
    const sameParent = items.filter(item => item.parentElement === host);
    if (sameParent.length < 5) continue;
    const nav = document.createElement('nav');
    nav.className = 'lesson-example-picker';
    nav.setAttribute('aria-label', label);
    const field = document.createElement('label');
    field.textContent = label;
    const select = field.appendChild(document.createElement('select'));
    sameParent.forEach((item, index) => {
      const summary = item.querySelector('summary');
      const text = summary?.textContent || item.querySelector('p')?.textContent || '';
      select.add(new Option((index + 1) + ' · ' + text.slice(0, 100), index));
    });
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.textContent = 'Forrige eksempel';
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = 'Neste eksempel';
    nav.append(field, previous, next);
    sameParent[0].before(nav);
    const show = () => {
      const index = Number(select.value);
      sameParent.forEach((item, i) => {
        item.hidden = i !== index;
        item.dataset.collectionItem = '';
        if (item instanceof HTMLDetailsElement) item.open = i === index;
      });
      previous.disabled = index === 0;
      next.disabled = index === sameParent.length - 1;
    };
    select.addEventListener('change', show);
    previous.addEventListener('click', () => { select.selectedIndex--; show(); });
    next.addEventListener('click', () => { select.selectedIndex++; show(); });
    // Filtering in the needs library remains responsible for which entries are visible.
    if (host === library) {
      nav.remove();
      continue;
    }
    show();
    window.addEventListener('beforeprint', () => sameParent.forEach(item => { item.hidden = false; }));
    window.addEventListener('afterprint', show);
  }
})();
