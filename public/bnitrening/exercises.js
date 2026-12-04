(() => {
  const byId = (id) => document.getElementById(id);
  const prefix = 'bni-trening-';
  const load = (key) => {
    try { return localStorage.getItem(prefix + key); } catch { return null; }
  };
  function clockValue(value) {
    const match = value.trim().match(/^(?:kl\.?\s*)?([01]?\d|2[0-3])(?:[:. ]([0-5]\d))?$/i);
    return match ? match[1].padStart(2, '0') + ':' + (match[2] || '00') : '';
  }
  const save = (key, value) => {
    try { localStorage.setItem(prefix + key, value); return true; } catch { return false; }
  };
  const output = (parent) => {
    const element = document.createElement('p');
    element.setAttribute('role', 'status');
    parent.append(element);
    return element;
  };
  const button = (parent, label, action) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'action';
    element.textContent = label;
    element.addEventListener('click', action);
    parent.append(element);
    return element;
  };
  async function copy(text, status) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const selected = document.activeElement;
        const field = document.createElement('textarea');
        field.value = text;
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.append(field);
        field.select();
        try {
          if (!document.execCommand('copy')) throw Error('Copy failed');
        } finally {
          field.remove();
          selected?.focus();
        }
      }
      status.textContent = 'Kopiert';
    } catch {
      status.textContent = 'Kunne ikke kopiere';
    }
  }

  const savedFields = [...document.querySelectorAll('[data-save]')];
  for (const field of savedFields) {
    const stored = load(field.dataset.save);
    if (stored !== null) {
      if (field.type === 'checkbox') field.checked = stored === '1';
      else field.value = field.type === 'time' ? clockValue(stored) : stored;
    }
    field.addEventListener('input', () => {
      if (field.hasAttribute('data-temporary')) return;
      const value = field.type === 'checkbox' ? String(Number(field.checked)) : field.value;
      const saved = save(field.dataset.save, value);
      for (const equivalent of savedFields) {
        if (equivalent === field || equivalent.dataset.save !== field.dataset.save) continue;
        if (equivalent.type === 'checkbox') equivalent.checked = field.checked;
        else equivalent.value = value;
      }
      const status = field.closest('.builder, .sheet, [data-exercise]')?.querySelector('[data-saved-status]');
      if (status) status.textContent = saved ? 'Lagret i denne nettleseren' : 'Kunne ikke lagre i nettleseren';
    });
  }

  const builder = byId('builder');
  if (builder) {
    const fields = ['b1', 'b2', 'b3', 'b4'].map(byId);
    const labels = ['Fang oppmerksomheten', 'Problemet', 'Løsning og effekt', 'Be om referansen'];
    const controls = document.createElement('div');
    controls.className = 'pitch-practice';
    builder.append(controls);
    const steps = document.createElement('div');
    steps.className = 'pitch-timeline';
    const preview = document.createElement('div');
    preview.className = 'pitch-preview';
    controls.append(steps, preview);
    const paragraphs = fields.map(() => preview.appendChild(document.createElement('p')));
    const spoken = preview.appendChild(document.createElement('p'));
    spoken.hidden = true;
    const readMode = button(controls, 'Vis sammenhengende manus', () => {
      spoken.hidden = !spoken.hidden;
      readMode.textContent = spoken.hidden ? 'Vis sammenhengende manus' : 'Vis fire steg';
      update();
    });
    preview.prepend(document.createElement('p'));
    const exampleName = preview.firstElementChild;
    exampleName.hidden = true;
    const empty = preview.appendChild(document.createElement('p'));
    empty.textContent = 'Presentasjonen vises her mens du skriver.';
    empty.className = 'hint';
    const time = controls.appendChild(document.createElement('p'));
    const status = output(controls);
    status.dataset.savedStatus = '';
    let temporaryExample = null;
    function highlight(index) {
      paragraphs.forEach((part, i) => part.classList.toggle('active', i === index));
      stepButtons.forEach((step, i) => step.setAttribute('aria-pressed', String(i === index)));
    }
    const stepButtons = fields.map((field, i) => {
      const step = button(steps, labels[i] + ' · ' + field.dataset.target + ' s', () => field.focus());
      step.setAttribute('aria-pressed', 'false');
      field.addEventListener('focus', () => highlight(i));
      return step;
    });
    let interval;
    let rehearsalStart;
    function stop() {
      clearInterval(interval);
      interval = undefined;
      pause.hidden = true;
    }
    button(controls, 'Øv i 30 sekunder', () => {
      stop();
      rehearsalStart = performance.now();
      function tick() {
        const elapsed = (performance.now() - rehearsalStart) / 1000;
        if (elapsed >= 30) {
          highlight(-1);
          time.textContent = Math.floor(elapsed) + ' s brukt · over 30 sekunder';
          return;
        }
        highlight(elapsed < 3 ? 0 : elapsed < 13 ? 1 : elapsed < 18 ? 2 : 3);
        time.textContent = Math.ceil(30 - elapsed) + ' s igjen';
      }
      tick();
      pause.hidden = false;
      interval = setInterval(tick, 100);
    });
    const pause = button(controls, 'Stopp', () => {
      const elapsed = (performance.now() - rehearsalStart) / 1000;
      stop();
      time.textContent = elapsed.toFixed(1).replace('.', ',') + ' s brukt';
      highlight(-1);
    });
    pause.hidden = true;
    document.addEventListener('lesson:change', () => {
      if (interval !== undefined) pause.click();
    });
    function update() {
      let total = 0;
      fields.forEach((field, i) => {
        const value = field.value.trim();
        const seconds = Math.round((value.match(/\S+/g) || []).length / 2.5);
        total += seconds;
        paragraphs[i].textContent = value;
        paragraphs[i].hidden = !value || !spoken.hidden;
        const estimate = builder.querySelector('[data-for="' + field.id + '"]');
        if (estimate) {
          estimate.textContent = value ? '≈ ' + seconds + ' s' : '';
          estimate.classList.toggle('over', seconds > Number(field.dataset.target));
        }
      });
      spoken.textContent = fields.map(field => field.value.trim()).filter(Boolean).join(" ");
      empty.hidden = fields.some((field) => field.value.trim());
      byId('btotal').textContent = total + ' s';
      builder.querySelector('.btotal').classList.toggle('over', total > 30);
    }
    fields.forEach((field) => field.addEventListener('input', update));
    update();
    byId('bcopy').addEventListener('click', () => {
      const script = fields.map((field) => field.value.trim()).filter(Boolean).join('\n\n');
      if (script) copy(script, status);
      else status.textContent = 'Skriv presentasjonen først.';
    });
    byId('bclear').addEventListener('click', () => {
      if (!confirm('Tømme presentasjonen?')) return;
      fields.forEach((field) => {
        field.value = '';
        if (!temporaryExample) save(field.dataset.save, '');
      });
      update();
      status.textContent = 'Presentasjonen er tømt.';
    });
    const caseLabel = document.createElement('label');
    caseLabel.textContent = 'Kundecase ';
    const cases = caseLabel.appendChild(document.createElement('select'));
    for (let number = 1; number <= 4; number++) cases.add(new Option(String(number), String(number)));
    const caseTitleLabel = document.createElement('label');
    caseTitleLabel.textContent = 'Tittel ';
    const caseTitle = caseTitleLabel.appendChild(document.createElement('input'));
    const caseWeekLabel = document.createElement('label');
    caseWeekLabel.textContent = 'Uke ';
    const caseWeek = caseWeekLabel.appendChild(document.createElement('input'));
    caseWeek.type = 'week';
    controls.append(caseLabel, caseTitleLabel, caseWeekLabel);
    function caseData(number) {
      try {
        const data = JSON.parse(load('refererbar-case-' + number));
        return Array.isArray(data) ? { values: data } : data;
      } catch { return null; }
    }
    function updateCases() {
      for (const option of cases.options) {
        const data = caseData(option.value);
        option.textContent = [option.value, data?.title, data?.week].filter(Boolean).join(' · ');
      }
      const data = caseData(cases.value);
      caseTitle.value = data?.title ?? '';
      caseWeek.value = data?.week ?? '';
    }
    cases.addEventListener('change', updateCases);
    updateCases();
    button(controls, 'Lagre kundecase', () => {
      if (temporaryExample) {
        status.textContent = 'Gå tilbake til din egen presentasjon for å lagre et kundecase.';
        return;
      }
      const key = 'refererbar-case-' + cases.value;
      if (load(key) !== null && !confirm('Erstatte dette kundecaset?')) return;
      status.textContent = save(key, JSON.stringify({ title: caseTitle.value.trim(), week: caseWeek.value, values: fields.map(field => field.value) })) ?
        'Kundecaset er lagret.' : 'Kunne ikke lagre i nettleseren.';
      updateCases();
    });
    button(controls, 'Hent kundecase', () => {
      const values = caseData(cases.value)?.values;
      if (!values) { status.textContent = 'Her er det ikke lagret noe kundecase ennå.'; return; }
      if (!Array.isArray(values) || values.length !== fields.length || values.some((value) => typeof value !== 'string')) return;
      if (fields.some((field) => field.value.trim()) && !confirm('Bytte teksten i presentasjonen?')) return;
      if (temporaryExample) restore.click();
      fields.forEach((field, i) => { field.value = values[i]; save(field.dataset.save, field.value); });
      update();
      status.textContent = 'Kundecaset er hentet.';
    });
    const exampleButtons = document.querySelectorAll('[data-pitch-example]');
    const restore = exampleButtons.length && button(preview, 'Tilbake til min presentasjon', () => {
      fields.forEach((field, i) => { field.value = temporaryExample[i]; delete field.dataset.temporary; });
      temporaryExample = null;
      restore.hidden = true;
      exampleName.hidden = true;
      update();
      status.textContent = 'Din egen presentasjon er hentet.';
    });
    if (restore) restore.hidden = true;
    for (const example of exampleButtons) {
      example.addEventListener('click', () => {
        const lines = example.closest('[data-pitch-case]')?.querySelectorAll('[data-example-step]') ?? [];
        if (lines.length !== fields.length) return;
        temporaryExample ||= fields.map((field) => field.value);
        fields.forEach((field, i) => {
          field.dataset.temporary = '';
          field.value = lines[i].textContent.trim();
        });
        exampleName.textContent = 'Fiktivt øvingscase · ' + example.closest("[data-pitch-case]").querySelector("summary").textContent;
        exampleName.hidden = false;
        restore.hidden = false;
        update();
        status.textContent = 'Fiktivt øvingscase. Bruk en egen, reell kundehistorie i ukesmøtet.';
        const screenId = builder.closest('section[id]')?.id;
        if (screenId) location.hash = screenId;
      });
    }
  }

  const sheetClear = byId('sheetclear');
  if (sheetClear) {
    const sheet = sheetClear.closest('.sheet') || document.querySelector('.weekly-worksheet, .sheet:not(.habit-plan)');
    if (sheet) sheetClear.addEventListener('click', () => {
      if (!confirm('Tømme arbeidsarket?')) return;
      for (const field of sheet.querySelectorAll('[data-save]')) {
        if (field.type === 'checkbox') field.checked = false;
        else field.value = field.defaultValue;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  }

  const calendar = byId('ics');
  const googleCalendar = byId('google-calendar');
  function fridayEvent() {
    const field = document.querySelector('[data-save="uten-5b"]');
    const selected = clockValue(field?.value || '') || '14:00';
    const pad = (value) => String(value).padStart(2, '0');
    const [hours, minutes] = selected.split(':').map(Number);
    const now = new Date();
    const date = new Date(now);
    date.setDate(date.getDate() + (5 - date.getDay() + 7) % 7);
    date.setHours(hours, minutes, 0, 0);
    if (date <= now) date.setDate(date.getDate() + 7);
    const day = date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate());
    return { date, day, now, hours: pad(hours), minutes: pad(minutes) };
  }
  googleCalendar?.addEventListener('click', () => {
    const { date, day, hours, minutes } = fridayEvent();
    const end = new Date(date.getTime() + 10 * 60000);
    const local = end.getFullYear() + String(end.getMonth() + 1).padStart(2,'0') + String(end.getDate()).padStart(2,'0') + 'T' + String(end.getHours()).padStart(2,'0') + String(end.getMinutes()).padStart(2,'0') + '00';
    const url = new URL('https://calendar.google.com/calendar/render');
    url.search = new URLSearchParams({
      action: 'TEMPLATE',
      text: 'Fredagskalenderen (10 min)',
      dates: day + 'T' + hours + minutes + '00/' + local,
      ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      recur: 'RRULE:FREQ=WEEKLY;BYDAY=FR',
      details: 'Se tilbake på ukas samtaler. Hvem trenger hjelp, og hvem kan hjelpe?',
    });
    window.open(url.href, '_blank', 'noopener');
  });
  calendar?.addEventListener('click', () => {
    const { now, day, hours, minutes } = fridayEvent();
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BNI Norge//Fredagskalenderen//NO', 'BEGIN:VEVENT',
      'UID:fredagskalenderen-' + now.getTime() + '@bni-norge', 'DTSTAMP:' + stamp,
      'DTSTART:' + day + 'T' + hours + minutes + '00', 'DURATION:PT10M',
      'RRULE:FREQ=WEEKLY;BYDAY=FR', 'SUMMARY:Fredagskalenderen (10 min)',
      'DESCRIPTION:Bla gjennom uka. Hvem snakket du med? Hvilket problem?\\n',
      ' «Hvem kjenner jeg som kan hjelpe denne personen?»',
      'END:VEVENT', 'END:VCALENDAR', '',
    ];
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
    anchor.download = 'fredagskalenderen.ics';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 500);
  });

  const pickTrigger = document.querySelector('[data-habit-trigger]');
  const trigger = document.querySelector('[data-save="uten-habit-when"]');
  const habitStep = byId('vane-neste-steg');
  function showHabitStep() {
    if (!habitStep || !trigger) return;
    const friday = /fredag/i.test(trigger.value);
    const meeting = /ukesmøte/i.test(trigger.value);
    habitStep.replaceChildren();
    if (!friday && !meeting) return;
    const link = document.createElement('a');
    link.href = friday ? '#bonus4' : '#del3';
    link.textContent = friday ? 'Velg fredagstid og legg den i kalenderen' : 'Velg hva du skal notere i møtet';
    habitStep.append(link);
  }
  if (pickTrigger && trigger) {
    pickTrigger.value = [...pickTrigger.options].some(option => option.value === trigger.value) ? trigger.value : '';
    pickTrigger.addEventListener('change', () => {
      if (!pickTrigger.value) return;
      trigger.value = pickTrigger.value;
      trigger.dispatchEvent(new Event('input', { bubbles: true }));
    });
    trigger.addEventListener('input', showHabitStep);
    showHabitStep();
  }
  const fridaySummary = byId('fredag-oppsummering');
  if (fridaySummary) {
    const field = fridaySummary.parentElement.querySelector('input[type="time"]');
    const updateFriday = () => {
      fridaySummary.textContent = 'Fredag kl. ' + (field.value || '14:00').replace(':', '.') + ' · 10 minutter · gjentas ukentlig.';
    };
    field.addEventListener('input', updateFriday);
    updateFriday();
  }
  const library = document.querySelector('[data-need-library]');
  if (library) {
    const choose = library.querySelectorAll('[data-need-filter]');
    const area = library.querySelector('[data-need-area]');
    const items = [...library.querySelectorAll('details')].map(item => {
      const [kind, label] = item.querySelector('p').textContent.split(/ · |\. Spør:/);
      return { item, kind, label };
    });
    for (const { label } of items) area.add(new Option(label, label));
    let filter = 'all';
    function applyFilter() {
      for (const { item, kind, label } of items) {
        item.hidden = (filter !== 'all' && kind !== filter) || (area.value && label !== area.value);
      }
      for (const control of choose) control.setAttribute('aria-pressed', String(control.dataset.needFilter === filter));
    }
    for (const control of choose) {
      control.addEventListener('click', () => {
        filter = control.dataset.needFilter;
        area.value = '';
        applyFilter();
      });
    }
    area.addEventListener('change', () => { filter = 'all'; applyFilter(); });
    applyFilter();
  }

  const strategy = document.querySelector('[data-strategy-picker]');
  const strategyIntro = document.querySelector('[data-strategy-intro]');
  if (strategy && strategyIntro) {
    const starts = {
      del3: 'Noter én kundesetning under ukens partnerpresentasjoner.',
      del5: 'Ta en kort prat med partneren om behovet du hørte.',
      strategi3: 'Åpne 1-til-1-malen, og velg ett behov du vil lære å kjenne igjen.',
      del6: 'Still ett spørsmål om det personen allerede har fortalt.',
      del7: 'Velg én utgift privat eller i bedriften der du har et konkret behov.',
    };
    strategy.addEventListener('change', () => { strategyIntro.textContent = starts[strategy.value] || ''; });
  }

  const relationship = byId('relasjon');
  if (relationship) {
    const statements = [
      'Jeg vet om en partner som jobber med dette. Vil du at jeg undersøker om saken passer for dem? Hvis den gjør det, avklarer vi om du vil ha nummeret eller ønsker å bli oppringt.',
      'Jeg kjenner en som jobber med dette. Vil du at jeg setter dere i kontakt?',
      'Jeg jobber sammen med en som kan se på dette. Vil du at jeg introduserer dere?',
      'Jeg har brukt en partner til dette selv og var godt fornøyd. Vil du snakke med dem?',
      'Jeg har samarbeidet med en partner om dette i flere år og kunne ikke tenkt meg noen bedre. Vil du at jeg setter dere i kontakt?',
    ];
    const update = () => { byId('relasjon-setning').textContent = statements[relationship.selectedIndex]; };
    relationship.addEventListener('change', update);
    update();
  }

  for (const exercise of document.querySelectorAll('[data-exercise]')) {
    const status = exercise.querySelector('[data-exercise-feedback]') || output(exercise);
    status.setAttribute('role', 'status');
    for (const choice of exercise.querySelectorAll('button[data-feedback]')) {
      choice.setAttribute('aria-pressed', 'false');
      choice.addEventListener('click', () => {
        exercise.querySelectorAll('button[data-feedback]').forEach((option) => {
          option.setAttribute('aria-pressed', String(option === choice));
        });
        status.textContent = choice.dataset.feedback;
      });
    }
    exercise.querySelector('[data-copy-exercise]')?.addEventListener('click', () => {
      const url = new URL(location.href);
      const id = exercise.closest('section[id]')?.id;
      if (id) url.hash = id;
      copy(url.href, status);
    });
    const fields = [...exercise.querySelectorAll('[data-output-label]')];
    const preview = exercise.querySelector('[data-fields-preview]');
    function fieldSummary() {
      return fields
        .filter((field) => field.value.trim())
        .map((field) => field.dataset.outputLabel + ': ' + field.value.trim()).join('\n');
    }
    if (preview) {
      const update = () => {
        const summary = fieldSummary();
        preview.hidden = !summary;
        preview.querySelector('pre').textContent = summary;
      };
      fields.forEach((field) => field.addEventListener('input', update));
      update();
    }
    exercise.querySelector('[data-copy-fields]')?.addEventListener('click', () => {
      const summary = fieldSummary();
      const additional = exercise.querySelector('[data-copy-include]')?.textContent.trim();
      if (summary) copy(additional ? summary + '\n\n' + additional : summary, status);
      else status.textContent = 'Fyll inn planen først.';
    });
    exercise.querySelector('[data-open-strategy]')?.addEventListener('click', () => {
      const target = exercise.querySelector('[data-strategy-picker]').value;
      if (byId(target)) location.hash = target;
    });
    exercise.querySelector('[data-fill-question]')?.addEventListener('click', () => {
      const field = exercise.querySelector('[data-output-label]');
      field.value = exercise.querySelector('[data-question-picker]').value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      status.textContent = 'Spørsmålet er klart til bruk.';
    });
  }

  for (const control of document.querySelectorAll('button[data-reveal-target]')) {
    const target = byId(control.dataset.revealTarget);
    if (!target) continue;
    control.setAttribute('aria-controls', target.id);
    control.setAttribute('aria-expanded', String(!target.hidden));
    control.addEventListener('click', () => {
      target.hidden = !target.hidden;
      control.setAttribute('aria-expanded', String(!target.hidden));
    });
  }

  for (const control of document.querySelectorAll('button[data-focus-field]')) {
    const field = byId(control.dataset.focusField);
    if (!field) continue;
    control.addEventListener('click', () => {
      const screen = field.closest('section[id]');
      if (screen?.hidden) {
        document.addEventListener('lesson:change', () => field.focus(), { once: true });
        location.hash = screen.id;
      } else {
        field.focus();
      }
    });
  }

  for (const timer of document.querySelectorAll('[data-stage-timer]')) {
    const stages = [...timer.querySelectorAll('[data-timer-stage]')];
    const display = timer.querySelector('[data-timer-display]') || timer.appendChild(document.createElement('p'));
    const status = output(timer);
    let index = 0;
    let remaining = 0;
    let deadline;
    let interval;
    function pause() {
      if (interval === undefined) return;
      clearInterval(interval);
      interval = undefined;
      remaining = Math.max(0, deadline - performance.now());
    }
    function show() {
      display.textContent = Math.ceil(remaining / 1000) + ' s';
      stages.forEach((stage, i) => stage.classList.toggle('active', i === index));
    }
    function choose(next) {
      index = next;
      const stage = stages[index];
      remaining = stage ? Number(stage.dataset.timerStage) * 1000 : 0;
      status.textContent = stage ? stage.dataset.timerLabel || stage.textContent.trim() : 'Ferdig';
      show();
    }
    function tick() {
      remaining = Math.max(0, deadline - performance.now());
      if (!remaining) {
        pause();
        choose(index + 1);
        if (stages[index]) start();
      } else {
        show();
      }
    }
    function start() {
      if (interval !== undefined || !remaining) return;
      deadline = performance.now() + remaining;
      interval = setInterval(tick, 100);
    }
    button(timer, 'Start / fortsett', () => { if (!stages[index]) choose(0); start(); });
    button(timer, 'Pause', pause);
    button(timer, 'Neste steg', () => {
      const running = interval !== undefined;
      pause();
      choose(Math.min(index + 1, stages.length));
      if (running) start();
    });
    button(timer, 'Start på nytt', () => { pause(); choose(0); });
    document.addEventListener('lesson:change', pause);
    timer.closest('dialog')?.addEventListener('close', pause);
    choose(0);
  }
})();
