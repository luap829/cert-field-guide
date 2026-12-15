/* CERT Field Guide app. No network calls except same-origin data files; no analytics; no personal data. */
'use strict';
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {   // settings + tally counts only; never personal or patient data
    get(k, d) { try { const v = localStorage.getItem('certfg.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('certfg.' + k, JSON.stringify(v)); } catch (e) { /* storage full/blocked */ } },
    del(k) { try { localStorage.removeItem('certfg.' + k); } catch (e) {} },
  };

  const S = { c: null, lp: null, topics: {}, sectionOf: {}, index: [], walkCache: {} };

  // ---------- Quick tools (from app-structure.md) ----------
  const TOOLS = [
    { id: 'sizeup', n: 1, wide: true, title: '9-step size-up', sub: 'Step-through checklist',
      walk: ['organization.size-up'], main: ['organization.size-up'], related: ['organization.size-up-worksheet', 'organization.team-structure'] },
    { id: 'safe', n: 2, title: 'Is it safe?', sub: 'Damage level: rescue or not', hot: true,
      main: ['safety.rescue-by-damage'], related: ['safety.damage-task-matrix', 'safety.sar-safety', 'safety.ppe'] },
    { id: 'triage', n: 3, title: 'START triage', sub: '30-2-Can Do: R / Y / G / B', hot: true, after: 'tags',
      main: ['triage.start-flow', 'triage.categories'], related: ['triage.rpm', 'triage.airway', 'triage.bleeding', 'triage.shock', 'triage.scene'] },
    { id: 'bleeding', n: 4, title: 'Stop the bleeding', sub: 'Pressure, tourniquet, shock, warmth', hot: true,
      walk: ['lifesaving.direct-pressure', 'lifesaving.tourniquet', 'lifesaving.shock', 'lifesaving.body-temp'],
      main: ['lifesaving.direct-pressure', 'lifesaving.tourniquet', 'lifesaving.shock', 'lifesaving.body-temp'], related: ['lifesaving.bleeding-signs', 'firstaid.wounds'] },
    { id: 'airway', n: 5, title: 'Airway', sub: 'Conscious? Breathing?', hot: true,
      main: ['lifesaving.airway', 'lifesaving.recovery-position', 'lifesaving.jaw-thrust'], related: ['lifesaving.approach'] },
    { id: 'h2t', n: 6, title: 'Head-to-toe', sub: 'DCAP-BTLS + PMS (nothing saved)',
      walk: ['medops.head-to-toe'], main: ['medops.head-to-toe'], related: ['medops.spine'] },
    { id: 'fire', n: 7, title: 'Fire: go / no-go', sub: 'Decision, 5-second timer, P.A.S.S.', hot: true, timer: true,
      walk: ['fire.pass', 'fire.buddy-suppression'], main: ['fire.extinguisher-decision', 'fire.pass', 'fire.buddy-suppression'], related: ['fire.five-second', 'fire.fire-classes', 'fire.fire-rules'] },
    { id: 'utilities', n: 8, title: 'Gas & electric shutoff', sub: 'Outside vs inside meter',
      walk: ['utilities.gas', 'utilities.electric'], main: ['utilities.gas', 'utilities.electric'], related: ['utilities.co-gas-facts', 'utilities.water-shutoff-gap'] },
    { id: 'marking', n: 9, title: 'Search marking', sub: 'Build the X mark', builder: 'marking',
      main: ['sar.search-marking'], related: ['sar.interior-search', 'sar.voids'] },
    { id: 'crib', n: 10, title: 'Lift & crib', sub: 'Lift an inch, crib an inch',
      walk: ['sar.crib'], main: ['sar.crib'], related: ['sar.carries', 'sar.rescue-precautions'] },
    { id: 'tally', n: 11, title: 'Tally: tags & team report', sub: 'Counts only, for the IC', builder: 'tally',
      main: [], related: ['triage.categories', 'organization.team-report', 'organization.documentation'] },
  ];
  const TOOL = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
  const SECTION_ICON = { safety: '\u26A0\uFE0F', organization: '\uD83E\uDDED', communications: '\uD83D\uDCFB', triage: '\uD83C\uDFF7\uFE0F', lifesaving: '\u2764\uFE0F', firstaid: '\uD83E\uDE79', medops: '\u2695\uFE0F',
    psych: '\uD83E\uDD1D', fire: '\uD83D\uDD25', utilities: '\uD83D\uDD27', hazmat: '\u2623\uFE0F', sar: '\uD83D\uDD26', terrorism: '\uD83D\uDEA8', prep: '\uD83C\uDF92' };
  const REVIEW_LBL = { conflict: 'Manual conflict: instructor review', gap: 'Source gap: instructor review', verify: 'Instructor review: verify', transcription: 'Instructor review: verify' };
  const PRI_LABEL = { critical: 'Critical', field: 'Field', reference: 'Reference', background: 'Background' };

  // ---------- helpers ----------
  // 'U-N' = FEMA 2019 manual page; 'T-N' = FEMA CERT Triage & MCI unit page N
  // 'C-cover' / 'C-N' = Milton Township CERT Code of Conduct cover / printed page N
  const FEMA_CITE = 'FEMA CERT Basic PM (2019)', TRIAGE_CITE = 'FEMA CERT Triage & MCI unit', COC_CITE = 'Milton Twp. CERT Code of Conduct';
  const RADIO_CITE = 'FEMA CERT Radio Communications';
  function citeParts(c) {
    const isT = (x) => /^T-\d+$/.test(x), isC = (x) => /^C-(cover|\d+)$/.test(x), isMT = (x) => x === 'MT';
    const isPoster = (x) => x === 'POSTER', isRC = (x) => /^RC-\d+$/.test(x);
    const f = (c || []).filter((x) => !isT(x) && !isC(x) && !isMT(x) && !isPoster(x) && !isRC(x)), t = (c || []).filter(isT).map((x) => x.slice(2));
    const cc = (c || []).filter(isC).map((x) => x.slice(2));
    const rc = (c || []).filter(isRC);
    const out = [];
    if (f.length) out.push(FEMA_CITE + ', p. ' + f.join(', '));
    if (t.length) out.push(TRIAGE_CITE + ', p. ' + t.join(', '));
    if (rc.length) out.push(RADIO_CITE + ', p. ' + rc.join(', '));
    if ((c || []).some(isMT)) out.push('Local protocol \u00B7 MTLT');
    if ((c || []).some(isPoster)) out.push('Triage Poster: Diane Lehrman, used with permission');
    if (cc.length) {
      const pg = cc.filter((x) => x !== 'cover');
      out.push(COC_CITE + ', ' + [cc.includes('cover') ? 'cover' : '', pg.length ? 'p. ' + pg.join(', ') : ''].filter(Boolean).join(', '));
    }
    return out;
  }
  // citeHtml: wraps at ', ' / '; ' only, so a label or page number never splits and long source names never overflow a phone screen
  const citeHtml = (c) => citeParts(c).map((p) => p.split(', ').map((x) => `<span class="nw">${esc(x)}</span>`).join(', ')).join('; ');
  const citeSpan = (c) => (c && c.length ? ` <span class="cite">(${citeHtml(c)})</span>` : '');
  const T = (id) => S.topics[id];
  const href = { topic: (id) => '#/t/' + id, section: (id) => '#/s/' + id, tool: (id) => '#/tool/' + id, walk: (k) => '#/walk/' + k + '/0' };
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const APP_NAME = 'CERT Field Guide - Milton Township';
  const LOGO_ALT = 'CERT: Community Emergency Response Team logo';
  // Welcome splash only. Not the Home draft box. Exact wording from the Nov 7, 2026 review.
  const SELF_DEPLOY = 'Do Not Self-Deploy - Wait to be contacted by CERT first. Wear CERT gear only for official CERT deployment or events.';
  function setHeader(title, back) {
    const tb = $('#topbar');
    $('#topTitle').textContent = title || '';
    tb.classList.toggle('sub', !!title);
    $('#backBtn').hidden = !back;
    $('#backBtn').dataset.to = back || '';
    document.title = title ? title + ' \u2013 ' + APP_NAME : APP_NAME;
  }
  function setTab(name) { $$('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name)); }

  // ---------- theme & size ----------
  const THEMES = ['auto', 'light', 'dark'];
  function applyTheme() {
    const t = store.get('theme', 'auto');
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.size = store.get('size', 'normal');
    const dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    $('meta[name="theme-color"]').setAttribute('content', dark ? '#0d1b2e' : '#0b2545');
    $('#themeBtn').setAttribute('aria-label', 'Theme: ' + t + ' (tap to change)');
    $('#themeBtn').title = 'Theme: ' + t;
  }

  // ---------- content renderers ----------
  function warningsHTML(ws) {
    if (!ws || !ws.length) return '';
    const sorted = ws.slice().sort((a, b) => (a.level === 'danger' ? -1 : 0) - (b.level === 'danger' ? -1 : 0));
    return sorted.map((w) => `<div class="box ${w.level === 'danger' ? 'danger' : 'caution'}" role="note"><span class="lbl">${w.level === 'danger' ? '\u26D4 Danger' : '\u26A0 Caution'}</span>${esc(w.text)}${citeSpan(w.cite)}</div>`).join('');
  }
  function reviewHTML(t) {
    let h = '';
    (t.corrections || []).forEach((r) => { h += `<div class="box correction"><span class="lbl">\u2714 Corrected misprint</span>${esc(r.text)}${citeSpan(r.cite)} <a href="#/about">Details</a></div>`; });
    (t.review || []).forEach((r) => { h += `<div class="box review"><span class="lbl">\u2691 ${REVIEW_LBL[r.kind] || 'Instructor review: verify'}</span>${esc(r.text)}${citeSpan(r.cite)}</div>`; });
    return h;
  }
  function localHTML(t) {
    if (!t.localProtocol) return '';
    return `<div class="box local"><span class="lbl">\uD83D\uDCCD Follow local protocol</span>${esc(t.localProtocol)} <a href="#/local">Local Protocols</a></div>`;
  }
  function stepsHTML(steps) {
    return `<ol class="steps">${steps.map((s) => `<li>${esc(s.text)}${citeSpan(s.cite)}</li>`).join('')}</ol>`;
  }
  function itemsHTML(items) {
    return `<ul class="check">${items.map((s) => `<li><button type="button" class="ck" aria-pressed="false"><span class="box2" aria-hidden="true"></span><span class="txt">${esc(s.text)}${citeSpan(s.cite)}</span></button></li>`).join('')}</ul>`;
  }
  function tablesHTML(tables) {
    return (tables || []).map((tb) => {
      const head = `<h3>${esc(tb.title)}${citeSpan(tb.cite)}</h3>`;
      if (tb.columns.length <= 2) {
        return head + `<table class="kv"><thead><tr>${tb.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${tb.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      }
      return head + tb.rows.map((r) => `<div class="tcard"><div class="th">${esc(r[0])}</div><dl>${r.slice(1).map((v, i) => `<dt>${esc(tb.columns[i + 1])}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`).join('');
    }).join('');
  }
  function notesHTML(notes) {
    if (!notes || !notes.length) return '';
    return `<div class="box info"><span class="lbl">Notes</span><ul class="plain">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
  }
  function priChip(p) { return `<span class="chip ${esc(p)}">${esc(PRI_LABEL[p] || p)}</span>`; }
  function medicalPending(sectionId) {
    if (!sectionId || S.c.app.reviewed || S.c.app.medicalReviewed) return false;
    return S.c.app.medicalSections.includes(sectionId);
  }
  function startChartHTML() {
    const row = (cls, word, mark, body) => `<div class="sc-row ${cls}"><div class="sc-tag"><b>${mark}</b><span>${word}</span></div><div class="sc-copy">${body}</div></div>`;
    return `<figure class="startchart">
      <figcaption class="sc-head"><strong>START Triage</strong><span>Assess, treat (use bystanders)</span><span>When you have a color: STOP \u00B7 TAG \u00B7 MOVE ON</span></figcaption>
      ${row('minor', 'MINOR', 'G', '<p>Move walking wounded</p>')}
      ${row('black', 'BLACK', 'B', '<p>No respirations after 2 attempts to open the airway</p>')}
      ${row('immediate', 'IMMEDIATE', 'R', '<ul><li>Respirations \u2265 30/min</li><li>Capillary refill \u2265 2 seconds. Control bleeding.</li><li>Unable to follow simple commands</li></ul>')}
      ${row('delayed', 'DELAYED', 'Y', '<p>Otherwise (follows simple commands, not mobile)</p>')}
      <div class="sc-remember"><strong>REMEMBER</strong><span>Respirations \u2265 30</span><span>Perfusion \u2265 2 seconds</span><span>Mental status: Can Do</span></div>
      <p class="sc-note">Child triage: 8 years old or less, use mental status.</p>
      <p class="sc-note sc-emph">Triage is based on RPM and not the injury. Two people can have the exact injury, but are different categories of triage.</p>
      <p class="cite">Triage Poster: Diane Lehrman, used with permission.</p>
    </figure>`;
  }

  // full topic body (used by topic pages and tool pages)
  function topicBlock(id, opts) {
    opts = opts || {};
    const t = T(id); if (!t) return '';
    const wrap = document.createElement('section');
    wrap.className = 'topic';
    const flags = (t.review && t.review.length) ? '<span class="chip review">Review</span>' : '';
    let h = '';
    if (opts.heading !== false) h += `<h2>${esc(t.title)}</h2>`;
    h += `<div class="metarow">${priChip(t.fieldPriority)}${flags}<span class="cite">${citeHtml(t.cite)}</span></div>`;
    if (id === 'triage.rpm' || id === 'triage.start-flow') h += startChartHTML();
    if (t.summary) h += `<p class="summary">${esc(t.summary)}</p>`;
    h += warningsHTML(t.warnings);
    h += reviewHTML(t);
    h += localHTML(t);
    h += '<div class="dmount"></div>';
    if (t.steps && t.steps.length) {
      h += `<div class="btnrow"><a class="btn primary big" href="${href.walk(id)}">\u25B6 Step-by-step (${t.steps.length} steps)</a></div>`;
      h += stepsHTML(t.steps);
    }
    if (t.items && t.items.length) {
      const also = (id === 'triage.airway' || id === 'lifesaving.airway') ? 'Also available' : 'Also check';
      h += (t.steps && t.steps.length ? `<h3>${also}</h3>` : '') + itemsHTML(t.items);
    }
    h += tablesHTML(t.tables);
    h += notesHTML(t.notes);
    if (opts.link) h += `<p><a href="${href.topic(id)}">Open this topic on its own page</a></p>`;
    wrap.innerHTML = h;
    if (t.decision) mountDecision($('.dmount', wrap), t.decision, opts);
    return wrap;
  }

  // checklist toggles (ephemeral, in-memory only)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button.ck');
    if (!b) return;
    const li = b.parentElement; li.classList.toggle('done');
    b.setAttribute('aria-pressed', li.classList.contains('done') ? 'true' : 'false');
  });

  // ---------- decision widgets ----------
  function verdictClass(text) {
    const u = text.trim().toUpperCase();
    if (u.startsWith('NO') || u.startsWith('LEAVE')) return 'stop';
    if (u.startsWith('YES')) return 'go';
    return 'neutral';
  }
  const CAT = { immediate: ['IMMEDIATE', 'R', 'RED'], delayed: ['DELAYED', 'Y', 'YELLOW'], minor: ['MINOR', 'G', 'GREEN'], black: ['BLACK', 'B', 'BLACK'] };
  function verdictHTML(a) {
    if (a.category && CAT[a.category]) {
      const [name, mark, color] = CAT[a.category];
      const meta = a.category === 'black' ? 'Status: Black \u00B7 Tag B' : `Tag ${esc(mark)} \u00B7 ${color}`;
      return `<div class="verdict tag tag-${a.category}" role="status" data-category="${a.category}"><span class="vh">${name}</span><span class="tagmeta">${meta}</span><p>${esc(a.text)}${citeSpan(a.cite)}</p>` +
        `<button type="button" class="btn big counttag" data-cat="${a.category}">+1 ${name} to tag tally</button>${a.category === 'immediate' ? `<a class="btn big" href="${href.topic('triage.shock')}">Treat for shock: steps</a>` : ''}</div>`;
    }
    const k = verdictClass(a.text);
    const head = k === 'stop' ? '\u26D4 STOP' : k === 'go' ? '\u2714 GO' : '\u27A1 DO THIS';
    return `<div class="verdict ${k}" role="status"><span class="vh">${head}</span>${esc(a.text)}${citeSpan(a.cite)}</div>`;
  }
  function mountDecision(el, d, opts) {
    if (d.options) mountTree(el, d); else if (d.sequence) mountSequence(el, d, opts);
  }
  function mountTree(el, root) {
    const path = [];
    function render() {
      let h = '<div class="decision">';
      let node = root, depth = 0;
      while (node) {
        const chosen = path[depth];
        h += `<p class="q">${esc(node.question)}${node.cite && chosen == null ? citeSpan(node.cite) : ''}</p>`;
        if (node.detail && chosen == null) h += `<ul class="qdetail">${node.detail.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`;
        node.options.forEach((o, i) => {
          if (chosen != null && chosen !== i) return;
          const lvl = 'lvl-' + o.label.toLowerCase().replace(/[^a-z]/g, '');
          const ind = o.indicators && chosen == null ? `<ul>${o.indicators.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>` : '';
          h += `<button type="button" class="opt ${lvl}${chosen === i ? ' sel' : ''}" data-depth="${depth}" data-i="${i}"><span class="ol">${esc(o.label)}${chosen === i ? ' \u2714' : ''}</span>${ind}</button>`;
        });
        if (chosen == null) break;
        const o = node.options[chosen];
        if (o.action) { h += verdictHTML(o.action); node = null; }
        else { node = o.next; depth++; }
      }
      if (path.length) h += `<div class="btnrow"><button type="button" class="btn reset">\u21BA ${node ? 'Start over' : 'Next survivor / start over'}</button></div>`;
      h += '</div>';
      el.innerHTML = h;
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('reset')) { path.length = 0; render(); return; }
      if (b.classList.contains('counttag')) {
        const t = store.get('tags', {}); t[b.dataset.cat] = (t[b.dataset.cat] || 0) + 1; store.set('tags', t); store.set('tagsUpdated', new Date().toISOString());
        b.disabled = true; b.textContent = 'Counted \u2714 (total ' + t[b.dataset.cat] + ')';
        document.dispatchEvent(new CustomEvent('tags-changed'));
        return;
      }
      if (b.classList.contains('opt')) {
        const depth = +b.dataset.depth, i = +b.dataset.i;
        if (path[depth] === i) path.length = depth; else { path.length = depth; path[depth] = i; }
        render();
        const v = $('.verdict', el); if (v) v.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    render();
  }
  function mountSequence(el, d, opts) {
    let idx = 0, result = null;
    function render() {
      let h = '<div class="decision">';
      h += `<p class="seqprog">Question ${Math.min(idx + 1, d.sequence.length)} of ${d.sequence.length}. Any NO means leave.</p>`;
      d.sequence.forEach((q, i) => { if (i < idx) h += `<p>\u2714 ${esc(q.text)}</p>`; });
      if (result === 'no') h += verdictHTML(d.onNo);
      else if (result === 'yes') h += verdictHTML(d.onAllYes);
      else {
        const q = d.sequence[idx];
        h += `<p class="q">${esc(q.text)}${citeSpan(q.cite)}</p>`;
        if (/5 seconds/i.test(q.text)) h += '<div class="tmount"></div>';
        h += '<div class="yn"><button type="button" class="btn yes" data-a="y">YES</button><button type="button" class="btn no" data-a="n">NO</button></div>';
      }
      if (idx > 0 || result) h += '<div class="btnrow"><button type="button" class="btn reset">\u21BA Start over</button></div>';
      h += '</div>';
      el.innerHTML = h;
      const tm = $('.tmount', el); if (tm) mountTimer(tm);
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.closest('.timer')) return;
      if (b.classList.contains('reset')) { idx = 0; result = null; render(); return; }
      if (b.dataset.a === 'n') result = 'no';
      else if (b.dataset.a === 'y') { idx++; if (idx >= d.sequence.length) { result = 'yes'; idx = d.sequence.length; } }
      render();
    });
    render();
  }
  function mountTimer(el) {
    let timer = null;
    el.innerHTML = '<div class="timer"><div class="count" aria-live="assertive">5</div><p class="tmsg muted">5-second rule: if it is not out in 5 seconds, it is too big. Leave.</p><button type="button" class="btn primary big tstart">Start 5-second count</button></div>';
    const box = $('.timer', el), cnt = $('.count', el), msg = $('.tmsg', el), btn = $('.tstart', el);
    btn.addEventListener('click', () => {
      clearInterval(timer); let n = 5; cnt.textContent = n; box.classList.remove('done'); btn.textContent = 'Restart';
      msg.textContent = 'Counting\u2026';
      timer = setInterval(() => {
        n--; cnt.textContent = n;
        if (n <= 0) { clearInterval(timer); box.classList.add('done'); msg.textContent = 'Not out? LEAVE NOW. Shut doors behind you. (FEMA CERT Basic PM (2019), p. 6-1, 6-9)'; if (navigator.vibrate) navigator.vibrate([300, 100, 300]); }
      }, 1000);
    });
    window.addEventListener('hashchange', () => clearInterval(timer), { once: true });
  }

  // ---------- views ----------
  function vHome(v) {
    setHeader('', null); setTab('home');
    const c = S.c;
    let h = '';
    if (!c.app.reviewed) h += `<a class="notice draft compact" href="#/about"><strong>DRAFT: not for field use yet.</strong> Medical review is complete. Pending full leadership sign-off. Not a FEMA product. \u203A</a>`;
    if (!isStandalone() && !store.get('installHintDismissed', false)) {
      h += `<div class="notice install compact"><a href="#/install" class="grow"><strong>Use it offline:</strong> ${isIOS() ? 'Safari <span class="kbd">Share \u2191</span> \u2192 <span class="kbd">Add to Home Screen</span>' : 'browser menu \u2192 Install app'} \u203A</a><button type="button" class="iconbtn x" id="hideInstall" aria-label="Hide install tip">\u2715</button></div>`;
    }
    h += `<a class="stopbar" href="${href.tool('safe')}"><span class="big" aria-hidden="true">\u270B</span><span>STOP: Is it safe?<small>Rescuer safety first. Check the damage level before you go in.</small></span></a>`;
    h += '<h2>Quick tools</h2><div class="grid">' + TOOLS.map((t) => `<a class="tile${t.hot ? ' hot' : ''}${t.wide ? ' wide' : ''}" href="${href.tool(t.id)}"><span class="num">${t.n}</span><span class="tt">${esc(t.title)}</span><span class="ts">${esc(t.sub)}</span></a>`).join('') + '</div>';
    h += '<h2>Sections</h2><ul class="list sections">' + c.sections.map((s) => `<li><a class="listlink" href="${href.section(s.id)}"><span aria-hidden="true">${SECTION_ICON[s.id] || '\u2022'}</span><span class="grow">${esc(s.title)}<span class="sub">${s.topics.length} topics \u00B7 Units ${esc(s.units.join(', '))}</span></span></a></li>`).join('') + '</ul>';
    h += `<div class="footlinks"><a class="btn" href="#/local">\uD83D\uDCCD Local protocols</a><a class="btn" href="#/search">Search</a><a class="btn" href="#/about">About &amp; sources</a><a class="btn" href="#/install">Add to Home Screen</a></div>`;
    h += `<p class="small muted" id="homeFoot">${esc(APP_NAME)}. Condensed from the FEMA CERT Basic Training Participant Manual (2019) and the FEMA CERT Triage &amp; MCI unit. Not a FEMA product; not endorsed by FEMA. Citations like (FEMA CERT Basic PM (2019), p. 3-4) mean Unit 3, page 4.</p>`;
    v.innerHTML = h;
    const hb = $('#hideInstall'); if (hb) hb.addEventListener('click', () => { store.set('installHintDismissed', true); route(); });
  }

  function vSection(v, id) {
    const s = S.c.sections.find((x) => x.id === id);
    if (!s) return vNotFound(v);
    setHeader(s.title, '#/'); setTab('home');
    const med = medicalPending(s.id);
    let h = `<p class="summary">${esc(s.summary)}</p>`;
    if (med) h += `<div class="box review"><span class="lbl">\u2691 Pending instructor review</span>${esc(S.c.app.reviewNote)}</div>`;
    h += '<ul class="list">' + s.topics.map((t) => `<li><a class="listlink" href="${href.topic(s.id + '.' + t.id)}"><span class="grow">${esc(t.title)}<span class="sub">${esc(PRI_LABEL[t.fieldPriority])} \u00B7 ${esc(t.type)}${t.review ? ' \u00B7 \u2691 review' : ''}${t.localProtocol ? ' \u00B7 \uD83D\uDCCD local' : ''}</span></span></a></li>`).join('') + '</ul>';
    v.innerHTML = h;
  }

  function vTopic(v, id) {
    const t = T(id); if (!t) return vNotFound(v);
    const sid = S.sectionOf[id];
    setHeader(t.title, href.section(sid)); setTab('home');
    v.innerHTML = '';
    if (medicalPending(sid)) {
      const n = document.createElement('div'); n.className = 'box review';
      n.innerHTML = `<span class="lbl">\u2691 Pending instructor review</span>Medical content has not yet been reviewed by a CERT instructor.`;
      v.appendChild(n);
    }
    v.appendChild(topicBlock(id, { heading: false }));
    const sec = S.c.sections.find((x) => x.id === sid);
    const p = document.createElement('p');
    p.innerHTML = `<a class="btn" href="${href.section(sid)}">\u2190 All ${esc(sec.title)} topics</a>`;
    v.appendChild(p);
  }

  function vTool(v, id) {
    const tool = TOOL[id]; if (!tool) return vNotFound(v);
    setHeader(tool.title, '#/'); setTab(id === 'tally' ? 'tally' : 'home');
    v.innerHTML = '';
    const top = document.createElement('div');
    let h = '';
    if (tool.walk) {
      const n = flatten(tool.walk).length;
      h += `<div class="btnrow"><a class="btn primary big" href="${href.walk(tool.id)}">\u25B6 Step-by-step (${n} cards)</a></div>`;
    }
    const med = tool.main.some((tid) => medicalPending(S.sectionOf[tid]));
    if (med) h = `<div class="box review"><span class="lbl">\u2691 Pending instructor review</span>Medical content has not yet been reviewed by a CERT instructor.</div>` + h;
    top.innerHTML = h; v.appendChild(top);
    if (tool.builder === 'tally') { mountTagTally(v); mountTally(v); }
    if (tool.builder === 'marking') mountMarking(v);
    tool.main.forEach((tid) => v.appendChild(topicBlock(tid, { link: true })));
    if (tool.after === 'tags') mountTagTally(v);
    if (tool.related && tool.related.length) {
      const r = document.createElement('div');
      r.innerHTML = '<h2>Related</h2><ul class="list">' + tool.related.map((tid) => T(tid) ? `<li><a class="listlink" href="${href.topic(tid)}"><span class="grow">${esc(T(tid).title)}<span class="sub">${citeHtml(T(tid).cite)}</span></span></a></li>` : '').join('') + '</ul>';
      v.appendChild(r);
    }
  }

  // ---------- step-by-step walkthrough ----------
  function flatten(ids) {
    const out = [];
    ids.forEach((id) => {
      const t = T(id); if (!t) return;
      const warn = t.warnings || [];
      if (t.steps && t.steps.length) t.steps.forEach((s, i) => out.push({ topic: id, title: t.title, kind: `Step ${i + 1} of ${t.steps.length}`, text: s.text, cite: s.cite, warn, first: i === 0, review: t.review }));
      else if (t.items) t.items.forEach((s, i) => out.push({ topic: id, title: t.title, kind: `Check ${i + 1} of ${t.items.length}`, text: s.text, cite: s.cite, warn, first: i === 0, review: t.review }));
    });
    return out;
  }
  function vWalk(v, key, i) {
    const tool = TOOL[key];
    const ids = tool ? tool.walk : (T(key) ? [key] : null);
    if (!ids) return vNotFound(v);
    const cards = flatten(ids);
    i = Math.max(0, Math.min(cards.length - 1, i | 0));
    const c = cards[i];
    const back = tool ? href.tool(key) : href.topic(key);
    setHeader(tool ? tool.title : T(key).title, back); setTab('');
    document.body.classList.add('walking');
    const pct = Math.round(((i + 1) / cards.length) * 100);
    let h = `<div class="walk"><div class="wtop"><span class="prog">${i + 1} / ${cards.length}</span><a class="btn" href="${back}">Exit</a></div><div class="bar"><i class="w${pct}"></i></div>`;
    h += '<div class="wstep">';
    if (ids.length > 1) h += `<div class="wtopic">${esc(c.title)}</div>`;
    h += `<div class="wkind">${esc(c.kind)}</div><p class="wtext">${esc(c.text)}</p><p class="cite">${citeHtml(c.cite)}</p></div>`;
    if (c.first && c.review && c.review.length) h += c.review.map((r) => `<div class="box review"><span class="lbl">\u2691 Instructor review</span>${esc(r.text)}</div>`).join('');
    if (c.warn.length) h += `<details class="pinned"${c.first ? ' open' : ''}><summary>\u26D4 ${c.warn.length} warning${c.warn.length > 1 ? 's' : ''} for ${esc(c.title)}</summary>${warningsHTML(c.warn)}</details>`;
    h += '</div>';
    const last = i === cards.length - 1;
    h += `<nav class="walknav"><a class="btn" href="#/walk/${key}/${Math.max(0, i - 1)}"${i === 0 ? ' aria-disabled="true"' : ''}>\u2190 Back</a>${last ? `<a class="btn primary" href="${back}">\u2714 Done</a>` : `<a class="btn primary" href="#/walk/${key}/${i + 1}" id="nextBtn">Next \u2192</a>`}</nav>`;
    v.innerHTML = h;
    const bar = $('.bar > i', v); bar.style.width = pct + '%';   // CSSOM is allowed under CSP
    // swipe
    let x0 = null, y0 = null;
    v.ontouchstart = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
    v.ontouchend = (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0 && !last) location.replace(`#/walk/${key}/${i + 1}`);
        else if (dx > 0 && i > 0) location.replace(`#/walk/${key}/${i - 1}`);
      }
    };
  }
  document.addEventListener('keydown', (e) => {
    const m = location.hash.match(/^#\/walk\/([^/]+)\/(\d+)/);
    if (!m) return;
    if (e.key === 'ArrowRight') { const n = $('#nextBtn'); if (n) location.replace(n.getAttribute('href')); }
    if (e.key === 'ArrowLeft' && +m[2] > 0) location.replace(`#/walk/${m[1]}/${+m[2] - 1}`);
  });

  // ---------- team report tally (counts only, localStorage) ----------
  function tallyGroups() {
    const t = T('organization.team-report');
    return t.tables[0].rows.map((r) => ({ cat: r[0], fields: r[1].split(',').map((x) => x.trim()) }));
  }
  function mountTally(v) {
    const el = document.createElement('div');
    v.appendChild(el);
    const groups = tallyGroups();
    function counts() { return store.get('tally', {}); }
    function readout() {
      const c = counts();
      return groups.map((g) => {
        const parts = g.fields.map((f) => [f, c[g.cat + '|' + f] || 0]).filter((p) => p[1] > 0).map((p) => `${p[0]} ${p[1]}`);
        return `${g.cat}: ${parts.length ? parts.join(', ') : 'none'}`;
      }).join('\n');
    }
    function render() {
      const c = counts();
      let h = `<div class="box info"><span class="lbl">Counts only</span>Based on the "Report from Response Team" block of the Briefing Assignment Form (FEMA CERT Basic PM (2019), p. 2-17). No names, conditions, or locations. Counts stay on this device until you reset them.</div>`;
      h += groups.map((g) => `<div class="tgroup"><h3>${esc(g.cat)}</h3>${g.fields.map((f) => {
        const k = g.cat + '|' + f;
        return `<div class="trow"><span class="tl">${esc(f)}</span><button type="button" class="minus" data-k="${esc(k)}" aria-label="${esc(g.cat + ' ' + f)} minus one">\u2212</button><span class="tv" aria-live="polite">${c[k] || 0}</span><button type="button" class="plus" data-k="${esc(k)}" aria-label="${esc(g.cat + ' ' + f)} plus one">+</button></div>`;
      }).join('')}</div>`).join('');
      h += `<h3>Read-out for the IC</h3><pre class="readout">${esc(readout())}</pre>`;
      h += '<div class="btnrow"><button type="button" class="btn" id="tCopy">Copy read-out</button><button type="button" class="btn warn" id="tReset">Reset all counts</button></div>';
      h += '<p class="small muted">Write the official numbers on the paper form. This counter is only a memory aid.</p>';
      el.innerHTML = h;
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const c = counts();
      if (b.dataset.k) {
        const k = b.dataset.k; c[k] = Math.max(0, (c[k] || 0) + (b.classList.contains('plus') ? 1 : -1));
        store.set('tally', c); render();
        const nb = el.querySelector(`button.${b.classList.contains('plus') ? 'plus' : 'minus'}[data-k="${CSS.escape(k)}"]`); if (nb) nb.focus();
      } else if (b.id === 'tReset') {
        if (confirm('Reset all team report counts to zero?')) { store.del('tally'); render(); }
      } else if (b.id === 'tCopy') {
        const txt = readout();
        if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => { b.textContent = 'Copied \u2714'; }, () => { b.textContent = 'Copy failed'; });
      }
    });
    render();
  }

  // ---------- triage tag tally (counts only; categories from the FEMA CERT Triage & MCI unit, T-16 / T-20) ----------
  function mountTagTally(v) {
    const el = document.createElement('div');
    el.className = 'tagtally';
    v.appendChild(el);
    const cats = ['immediate', 'delayed', 'minor', 'black'];
    const readout = () => {
      const t = store.get('tags', {}), up = store.get('tagsUpdated', null);
      const total = cats.reduce((n, k) => n + (t[k] || 0), 0);
      const when = up ? new Date(up).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '\u2013';
      return `Triage tags, status as of ${when}\n` + cats.map((k) => {
        const name = k === 'black' ? 'Status: Black' : (CAT[k][0][0] + CAT[k][0].slice(1).toLowerCase());
        return `${name} (${CAT[k][1]}, ${CAT[k][2].toLowerCase()}): ${t[k] || 0}`;
      }).join('\n') + `\nTotal: ${total}`;
    };
    function render() {
      const t = store.get('tags', {});
      let h = `<h2>Triage tag tally</h2><div class="box info"><span class="lbl">Counts only</span>A quick count of casualties by category (FEMA CERT Triage &amp; MCI unit, p. 19, 20). No names, conditions, or locations. Counts stay on this device until you reset them.</div>`;
      h += '<div class="tgroup">' + cats.map((k) => `<div class="trow tagrow tag-${k}"><span class="tl"><span class="tagdot tag-${k}" aria-hidden="true"></span>${CAT[k][0]} <small>${esc(CAT[k][1])}</small></span><button type="button" class="minus" data-tag="${k}" aria-label="${CAT[k][0]} minus one">\u2212</button><span class="tv" aria-live="polite" data-tv="${k}">${t[k] || 0}</span><button type="button" class="plus" data-tag="${k}" aria-label="${CAT[k][0]} plus one">+</button></div>`).join('') + '</div>';
      h += `<pre class="readout tagreadout">${esc(readout())}</pre><div class="btnrow"><button type="button" class="btn" id="tagCopy">Copy tag read-out</button><button type="button" class="btn warn" id="tagReset">Reset tag counts</button></div>`;
      h += '<p class="small muted">Record official numbers on your program\u2019s documentation form. Mark Status: Black with B, never D (FEMA CERT Triage &amp; MCI unit, p. 16). Illinois rule: use only \u201CStatus: Black\u201D for this category. <a href="#/about">Why</a></p>';
      el.innerHTML = h;
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tag) {
        const t = store.get('tags', {}), k = b.dataset.tag;
        t[k] = Math.max(0, (t[k] || 0) + (b.classList.contains('plus') ? 1 : -1));
        store.set('tags', t); store.set('tagsUpdated', new Date().toISOString()); render();
        const nb = el.querySelector(`button.${b.classList.contains('plus') ? 'plus' : 'minus'}[data-tag="${k}"]`); if (nb) nb.focus();
      } else if (b.id === 'tagReset') {
        if (confirm('Reset all triage tag counts to zero?')) { store.del('tags'); store.del('tagsUpdated'); render(); }
      } else if (b.id === 'tagCopy' && navigator.clipboard) {
        navigator.clipboard.writeText(readout()).then(() => { b.textContent = 'Copied \u2714'; }, () => { b.textContent = 'Copy failed'; });
      }
    });
    const onChange = () => { if (el.isConnected) render(); else document.removeEventListener('tags-changed', onChange); };
    document.addEventListener('tags-changed', onChange);
    render();
  }

  // ---------- search marking builder (in memory only) ----------
  function mountMarking(v) {
    const el = document.createElement('div');
    v.appendChild(el);
    const st = { mode: 'entry', id: '', tin: '', tout: '', right: '', g: '', y: '', r: '', b: '', taken: '' };
    const wrapT = (s, n) => {   // word-aware wrap, max 3 lines
      const out = []; let line = '';
      String(s || '').split(/\s+/).filter(Boolean).forEach((w) => {
        while (w.length > n) { if (line) { out.push(line); line = ''; } out.push(w.slice(0, n)); w = w.slice(n); }
        if (!line) line = w; else if ((line + ' ' + w).length <= n) line += ' ' + w; else { out.push(line); line = w; }
      });
      if (line) out.push(line);
      return out.slice(0, 3);
    };
    function svg() {
      const tx = (x, y, lines, anchor) => lines.map((l, i) => {
        const size = /^G:/.test(l) ? 15 : 19;
        return `<text x="${x}" y="${y + i * 22}" text-anchor="${anchor || 'middle'}" font-size="${size}" font-weight="700" fill="#111" font-family="-apple-system, Helvetica, Arial, sans-serif">${esc(l)}</text>`;
      }).join('');
      let s = '<svg viewBox="0 0 400 400" role="img" aria-label="Search marking preview">';
      s += '<line x1="40" y1="40" x2="360" y2="360" stroke="#d1001c" stroke-width="12" stroke-linecap="round"/>';
      if (st.mode === 'exit') s += '<line x1="360" y1="40" x2="40" y2="360" stroke="#d1001c" stroke-width="12" stroke-linecap="round"/>';
      s += tx(95, 195, wrapT(st.id || 'ID', 8));
      const top = [st.tin ? 'IN ' + st.tin : 'date/time in'];
      if (st.mode === 'exit') top.push(st.tout ? 'OUT ' + st.tout : 'time out');
      s += tx(200, 60, top.flatMap((t) => wrapT(t, 16)));
      if (st.mode === 'exit') {
        s += tx(305, 185, wrapT(st.right || 'areas / hazards', 9));
        const b = [];
        const n = (k) => String(st[k] === '' ? 0 : st[k]);
        b.push(`G:${n('g')} Y:${n('y')} R:${n('r')} B:${n('b')}`);
        if (st.taken) b.push(...wrapT('to ' + st.taken, 16));
        s += tx(200, 300, b);
      }
      return s + '</svg>';
    }
    function render() {
      const f = (k, label, ph, type) => `<div class="field"><label for="m_${k}">${label}</label><input id="m_${k}" data-k="${k}" ${type === 'num' ? 'inputmode="numeric" pattern="[0-9]*"' : ''} autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${esc(ph)}" value="${esc(st[k])}"></div>`;
      let h = `<div class="box info"><span class="lbl">Not saved</span>This builder shows what to write. Nothing you type is stored. On entry draw \\ from top-left to bottom-right. On exit add / to complete the X. Bottom quadrant: G:n Y:n R:n B:n. Mark next to the door, not on it or where it swings (FEMA CERT Basic PM (2019), p. 7-15).</div>`;
      h += `<div class="seg" role="group" aria-label="Entry or exit"><button type="button" data-mode="entry" class="${st.mode === 'entry' ? 'on' : ''}">Entering (\\)</button><button type="button" data-mode="exit" class="${st.mode === 'exit' ? 'on' : ''}">Exiting (X)</button></div>`;
      h += `<div class="marking"><div class="svgwrap">${svg()}</div><div class="fields">`;
      h += f('id', 'Left (9 o\u2019clock): agency / group ID', 'e.g. CERT 3');
      h += `<div class="two">${f('tin', 'Top: date & time IN', 'MM/DD HH:MM')}${st.mode === 'exit' ? f('tout', 'Top: time OUT', 'HH:MM') : '<div></div>'}</div>`;
      h += '<div class="btnrow"><button type="button" class="btn" id="mNow">Fill \u201Cnow\u201D</button></div>';
      if (st.mode === 'exit') {
        h += f('right', 'Right: areas searched, hazards', 'e.g. 1st fl, gas');
        h += `<div class="two">${f('g', 'Bottom: Minor (G)', '0', 'num')}${f('y', 'Bottom: Delayed (Y)', '0', 'num')}</div>`;
        h += `<div class="two">${f('r', 'Bottom: Immediate (R)', '0', 'num')}${f('b', 'Bottom: Status: Black (B)', '0', 'num')}</div>`;
        h += f('taken', 'Bottom: where survivors were taken', 'e.g. treatment area');
      }
      h += '</div></div>';
      el.innerHTML = h;
    }
    el.addEventListener('input', (e) => {
      const k = e.target.dataset.k; if (!k) return;
      let val = e.target.value.slice(0, 40);
      if (k === 'g' || k === 'y' || k === 'r' || k === 'b') val = val.replace(/\D/g, '').slice(0, 3);
      st[k] = val; $('.svgwrap', el).innerHTML = svg();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mode) { st.mode = b.dataset.mode; render(); }
      if (b.id === 'mNow') {
        const d = new Date(), p = (n) => String(n).padStart(2, '0');
        const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
        if (st.mode === 'entry' || !st.tin) st.tin = `${p(d.getMonth() + 1)}/${p(d.getDate())} ${hm}`; else st.tout = hm;
        render();
      }
    });
    render();
  }

  // ---------- offline search ----------
  const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%\u00b0.]+/g, ' ');
  function collectText(o, out) {
    if (o == null) return out;
    if (typeof o === 'string') { out.push(o); return out; }
    if (Array.isArray(o)) { o.forEach((x) => collectText(x, out)); return out; }
    if (typeof o === 'object') Object.keys(o).forEach((k) => { if (k !== 'cite' && k !== 'id' && k !== 'type' && k !== 'fieldPriority' && k !== 'level' && k !== 'kind') collectText(o[k], out); });
    return out;
  }
  function buildIndex() {
    S.index = [];
    S.c.sections.forEach((s) => s.topics.forEach((t) => {
      const id = s.id + '.' + t.id;
      const body = collectText(t, []).join(' \u00B7 ');
      S.index.push({ href: href.topic(id), title: t.title, where: s.title, body, nt: norm(t.title), nb: norm(body + ' ' + s.title) });
    }));
    TOOLS.forEach((t) => S.index.push({ href: href.tool(t.id), title: 'Quick tool: ' + t.title, where: 'Quick tools', body: t.sub, nt: norm(t.title), nb: norm(t.sub) }));
    [
      ['#/team', 'Team', 'Incident Command, Search, Transport, Medical, Team Lead, CERTCOMM'],
      ['#/team/ic', 'Team: Incident Command (IC)', 'IC and Deputy IC manage the overall incident. Size-up, safety, command, team report.'],
      ['#/team/search', 'Team: Search', 'No CPR during Search. 6 Steps of Search, START triage, search marking.'],
      ['#/team/transport', 'Team: Transport', 'Milton Township Transport Priorities. No CPR during Transport. Medical treatment area.'],
      ['#/team/medical', 'Team: Medical', 'Medical Team triage priority Immediate, Delayed, then Minor. CPR only in the Medical Treatment Area.'],
    ].forEach(([hrefTo, title, body]) => S.index.push({ href: hrefTo, title, where: 'Team', body, nt: norm(title), nb: norm(body + ' team milton township') }));
    const coc = S.c.codeOfConduct;
    if (coc) {
      const flat = (items) => (items || []).map((i) => i.text + ' ' + flat(i.items)).join(' ');
      const coverBody = coc.intro.text + ' ' + (coc.cover.paragraphs || []).join(' ');
      S.index.push({ href: '#/coc', title: coc.title, where: 'Local Protocols', body: coverBody, nt: norm(coc.title), nb: norm(coverBody + ' ' + coc.cover.mission + ' code of conduct rules milton township') });
      coc.articles.forEach((a) => {
        const body = (a.text ? a.text + ' ' : '') + flat(a.items);
        S.index.push({ href: '#/coc/' + a.num, title: 'Code of Conduct ' + a.num + '. ' + a.title, where: 'Code of Conduct (Milton Township CERT)', body, nt: norm('code of conduct ' + a.title), nb: norm(body + ' code of conduct milton township') });
      });
    }
    S.index.push({ href: '#/welcome', title: 'Welcome: Mission Statement & Motto', where: 'Welcome', body: S.c.app.welcome.mission + ' ' + SELF_DEPLOY, nt: norm('welcome mission statement motto do not self-deploy'), nb: norm(S.c.app.welcome.mission + ' ' + S.c.app.welcome.motto + ' ' + S.c.app.welcome.safety + ' ' + SELF_DEPLOY) });
    S.lp.items.forEach((it) => {
      const body = [it.why, it.value].filter(Boolean).join(' ');
      S.index.push({ href: it.page || '#/local', title: 'Local protocol: ' + it.title, where: 'Local Protocols', body, nt: norm(it.title), nb: norm(body + ' local protocol milton township') });
    });
    S.index.push({ href: '#/about', title: 'About & sources', where: 'About', body: 'FEMA credit, corrections, review flags, privacy', nt: 'about sources', nb: norm('fema credit copyright corrections review privacy version offline') });
    S.index.push({ href: '#/install', title: 'Add to Home Screen', where: 'Help', body: 'Install on iPhone, iPad, Android for offline use', nt: 'add to home screen install', nb: 'install iphone ipad android offline home screen' });
  }
  function search(q) {
    const terms = norm(q).split(' ').filter((x) => x.length > 1 || /\d/.test(x));
    if (!terms.length) return [];
    const res = [];
    S.index.forEach((e) => {
      let score = 0;
      for (const w of terms) {
        const inT = e.nt.includes(w), inB = e.nb.includes(w);
        if (!inT && !inB) return;
        score += (inT ? 10 : 0) + (inB ? 2 : 0) + (new RegExp('(^| )' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(e.nt) ? 5 : 0);
      }
      res.push({ e, score });
    });
    return res.sort((a, b) => b.score - a.score).slice(0, 40).map((r) => r.e);
  }
  function highlight(text, q) {
    const terms = norm(q).split(' ').filter((x) => x.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let s = esc(text);
    if (terms.length) s = s.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<mark>$1</mark>');
    return s;
  }
  function snippet(body, q) {
    const terms = norm(q).split(' ').filter((x) => x.length > 1);
    const low = body.toLowerCase();
    let pos = -1;
    for (const w of terms) { pos = low.indexOf(w); if (pos >= 0) break; }
    const start = Math.max(0, pos - 50);
    return (start > 0 ? '\u2026' : '') + body.slice(start, start + 150) + (body.length > start + 150 ? '\u2026' : '');
  }
  function vSearch(v, q) {
    setHeader('Search', '#/'); setTab('search');
    v.innerHTML = `<div class="searchbox"><label class="small muted" for="q">Search all topics (works offline)</label><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="e.g. tourniquet, gas, shock" value="${esc(q || '')}"></div><div id="results"></div>`;
    const inp = $('#q', v), out = $('#results', v);
    function run() {
      const qq = inp.value.trim();
      history.replaceState(null, '', '#/search' + (qq ? '/' + encodeURIComponent(qq) : ''));
      if (!qq) { out.innerHTML = '<p class="muted">Try: bleeding, airway, P.A.S.S., gas, crib, decon, shelter in place, hypothermia.</p>'; return; }
      const r = search(qq);
      out.innerHTML = r.length ? `<p class="small muted">${r.length} result${r.length > 1 ? 's' : ''}</p><ul class="list res">` + r.map((e) => `<li><a class="listlink" href="${e.href}"><span class="grow">${highlight(e.title, qq)}<span class="sub">${esc(e.where)}</span><span class="snip">${highlight(snippet(e.body, qq), qq)}</span></span></a></li>`).join('') + '</ul>' : '<p>No matches. Try a shorter word.</p>';
    }
    inp.addEventListener('input', run);
    run();
    if (!q) setTimeout(() => inp.focus(), 50);
  }

  // ---------- local protocols ----------
  // Phone and email become links after escaping. Tests must not activate tel: or mailto:.
  function contactHtml(text) {
    let s = esc(text);
    s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => `<a href="mailto:${m}">${m}</a>`);
    s = s.replace(/\((\d{3})\) (\d{3})-(\d{4})/g, (m, a, b, c) => `<a href="tel:+1${a}${b}${c}">${m}</a>`);
    s = s.replace(/(^|[\s])911(?=[\s.,]|$)/g, (m, pre) => `${pre}<a href="tel:911">911</a>`);
    return s;
  }
  function protocolValueHtml(it) {
    if (it.page) {
      return `<div class="box ok"><p>${contactHtml(it.value)}</p><p><a class="btn primary" href="${esc(it.page)}">Open the Code of Conduct</a></p></div>`;
    }
    if (it.placeholder || !it.value) {
      return `<div class="box local"><span class="lbl">Placeholder: Milton Township CERT program to fill in</span><span class="muted">Not yet provided.</span></div>`;
    }
    const paras = String(it.value).split(/\n{2,}/).map((p) => `<p>${contactHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
    return `<div class="box ok">${paras}</div>`;
  }
  function vLocal(v, focusId) {
    setHeader('Local Protocols', '#/'); setTab('local');
    const lp = S.lp;
    const pending = lp.items.filter((it) => it.placeholder || !it.value);
    let h = `<div class="notice draft"><strong>${esc(lp.status)}</strong></div>`;
    h += pending.length
      ? `<p>${pending.length} item${pending.length === 1 ? '' : 's'} still need program text. Follow your team leader and your training for those.</p>`
      : '<p>These are the Milton Township CERT local protocols for this draft. The field guide stays DRAFT until full leadership sign-off. Follow your team leader and your training.</p>';
    h += lp.items.map((it) => {
      const linked = it.topic && T(it.topic) ? ` <a href="${href.topic(it.topic)}">Related topic</a>` : '';
      return `<section id="lp-${esc(it.id)}"><h3>${esc(it.title)}</h3><p class="small">${esc(it.why)}${citeSpan(it.cite)}${linked}</p>${protocolValueHtml(it)}</section>`;
    }).join('');
    h += `<p class="small muted">For maintainers: ${esc(lp.howToEdit)}</p>`;
    v.innerHTML = h;
    if (focusId) {
      const el = document.getElementById('lp-' + focusId);
      if (el) setTimeout(() => el.scrollIntoView(), 0);
    }
  }

  // ---------- code of conduct (program document, verbatim) ----------
  function cocItems(items) {
    if (!items || !items.length) return '';
    return '<ul class="coc">' + items.map((i) => `<li><span class="cl">${esc(i.label)}.</span><span class="ct">${esc(i.text)}${cocItems(i.items)}</span></li>`).join('') + '</ul>';
  }
  function vCoc(v, art) {
    const coc = S.c.codeOfConduct;
    setHeader('Code of Conduct', '#/local'); setTab('local');
    if (!coc) return vNotFound(v);
    let h = `<h2 class="coctitle">${esc(coc.title)}</h2>`;
    h += `<p class="small">Source: ${esc(coc.source)} The program\u2019s wording is kept as written.</p>`;
    h += '<nav class="cocjump" aria-label="Sections">' + coc.articles.map((a) => `<a class="cocj" href="#/coc/${a.num}">${esc(a.num)}. ${esc(a.title)}</a>`).join('') + '</nav>';
    h += `<section id="coc-cover"><h3>${esc(coc.cover.heading)}</h3><p>${esc(coc.cover.mission)}${citeSpan(coc.cover.cite)}</p>${coc.cover.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`;
    h += `<p class="cocintro">${esc(coc.intro.text)}${citeSpan(coc.intro.cite)}</p>`;
    h += coc.articles.map((a) => `<section class="cocart" id="coc-${a.num}"><h3>${esc(a.num)}. ${esc(a.title)}${citeSpan(a.cite)}</h3>${a.text ? `<p>${esc(a.text)}</p>` : ''}${cocItems(a.items)}</section>`).join('');
    h += '<p><a class="btn" href="#/local">Back to Local Protocols</a></p>';
    v.innerHTML = h;
    if (art) { const el = document.getElementById('coc-' + art); if (el) setTimeout(() => el.scrollIntoView(), 0); }
  }

  // ---------- welcome: its own route (#/welcome), shown once at app launch (official CERT logo, name, motto, safety, mission) ----------
  let welcomeNext = '#/';   // where Continue goes (the launch target, else home)
  function vWelcome(v) {
    const w = S.c.app.welcome;
    setHeader('Welcome', null); setTab('');
    document.body.classList.add('welcoming');
    v.innerHTML = `<div class="wcard" id="welcome">
      <div class="logowrap" id="wLogo"><div class="logoplate"><img class="certlogo" src="icons/CERT_LOGO_RGB.svg" alt="${LOGO_ALT}" width="230" height="130"></div></div>
      <h2 class="wtitle" id="wTitle">${esc(APP_NAME)}</h2>
      <h3 id="wMottoH">${esc(w.mottoHeading)}</h3><p class="wmotto" id="wMotto">${esc(w.motto)}</p>
      <p class="wsafety" id="wSafety">${esc(w.safety)}</p>
      <p class="wselfdeploy" id="wSelfDeploy">${esc(SELF_DEPLOY)}</p>
      <div class="wgo"><button type="button" class="btn primary wcontinue" id="wContinue">Continue to main menu <span aria-hidden="true">\u2192</span></button></div>
      <h3 id="wMissionH">${esc(w.missionHeading)}</h3><p id="wMission">${esc(w.mission)}</p>
    </div>`;
    const next = welcomeNext; welcomeNext = '#/';
    $('#wContinue').onclick = () => location.replace(next);
    setTimeout(() => { const b = $('#wContinue'); if (b) b.focus({ preventScroll: true }); }, 0);
  }

  // ---------- about & sources ----------
  async function offlineStatus() {
    try {
      if (!('serviceWorker' in navigator) || !('caches' in window)) return [false, 'This browser does not support offline mode.'];
      const keys = (await caches.keys()).filter((k) => k.startsWith('cert-fg-'));
      if (!keys.length) return [false, 'Not cached yet. Keep the app open for a moment while online.'];
      const n = (await (await caches.open(keys[keys.length - 1])).keys()).length;
      return [!!navigator.serviceWorker.controller || n > 0, `Saved for offline use (${n} files, version ${keys[keys.length - 1].replace('cert-fg-', '')}).`];
    } catch (e) { return [false, 'Could not check offline status.']; }
  }
  function vAbout(v) {
    setHeader('About & Sources', '#/'); setTab('about');
    const c = S.c, src = c.source;
    let h = '';
    h += `<div class="notice draft"><strong>${c.app.reviewed ? 'Reviewed.' : 'DRAFT: not for field use yet.'}</strong> ${esc(c.app.reviewNote)}</div>`;
    h += '<p><a class="btn" href="#/welcome" id="aboutWelcome">Show welcome page (mission &amp; motto)</a></p>';
    h += `<div class="logowrap" id="aboutLogo"><div class="logoplate"><img class="certlogo" src="icons/CERT_LOGO_RGB.svg" alt="${LOGO_ALT}" width="230" height="130"></div></div>`;
    h += '<h2 class="apptitle" id="aboutName">CERT Field Guide\u2122 \u2013 Milton Township</h2>';
    h += '<div id="aboutCopy">';
    h += '<h2 id="ackH">Acknowledgments</h2><p id="ack">Designed and built by Paul Lindner with AI assistance, for use by the Milton Township CERT program.</p>';
    h += '<p id="posterCredit">Triage Poster: Diane Lehrman, used with permission.</p>';
    h += '<h2 id="mtltH">Milton Township Leadership Review Team (MTLT)</h2><ul class="plain" id="mtlt">';
    h += '<li>David Sezonov, CERT Director</li>';
    h += '<li>Debbie Mrozinski, CERT Deputy Director</li>';
    h += '<li>Tony Carter, Radio &amp; Communications</li>';
    h += '<li>Diane Lehrman, Medical &amp; Triage</li>';
    h += '<li>Melissa Kita</li>';
    h += '<li>Dottie Hemrick</li>';
    h += '<li>Janice Gerzevske, Registration Coordinator CERT Training</li>';
    h += '<li>Rob Sessner, President CERT Association of Illinois</li>';
    h += '</ul>';
    h += '<h2 id="brandH">Copyright and branding</h2>';
    h += '<p id="copyright">\u00a9 2026 Paul Lindner. All rights reserved in the original human-authored portions of this app, including eligible original text, code, artwork, and creative arrangement. No copyright is claimed in purely AI-generated material, public-domain works, or materials owned by others.</p>';
    h += '<p>CERT Field Guide\u2122 is used as an unregistered trademark identifying this app. No ownership of FEMA\u2019s name or branding is claimed.</p>';
    h += '<p class="small" id="logoCredit">The CERT logo is owned by the Federal Emergency Management Agency (FEMA).</p>';
    h += '<h2>Important</h2>';
    h += '<p>This app is a condensed field reference for the Milton Township CERT program. It is not a FEMA or Department of Homeland Security (DHS) product and is not endorsed by either agency. Local program adoption and display of the CERT logo do not imply federal endorsement.</p>';
    h += '<p>The app does not replace the source manuals, your training, your team leader\u2019s instructions, or local protocols. Consult the original sources for complete information and exact wording. Medical review is complete for Triage, Life-Threatening Conditions, Basic First Aid, and Disaster Medical Operations. This guide remains a draft until full leadership sign-off.</p>';
    h += '<h2>FEMA participant manual</h2>';
    h += '<p>Content is condensed and adapted from the <em>CERT Basic Training Participant Manual, 2019 Update (August 2019)</em>, published by FEMA\u2019s National CERT Program. Source credit: FEMA / Emergency Management Institute.</p>';
    h += '<p>Works prepared by federal employees as part of their official duties are public domain in the United States under 17 U.S.C. \u00a7105. This does not automatically include third-party photographs, illustrations, or other separately owned material appearing in the manual.</p>';
    h += `<p><a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">Open the full manual (PDF; internet required)</a></p>`;
    h += '<p>Citations use printed page labels: \u201cFEMA CERT Basic PM (2019), p. 3-4\u201d means Unit 3, page 4; \u201cIntro-N\u201d means Introduction page N.</p>';
    h += '<h2>Triage source</h2>';
    h += '<p>The Triage section and START triage tool draw from <em>CERT Triage &amp; Mass Casualty Incidents (Optional Unit)</em>, a 22-page manual used in the University of Utah Hybrid CERT course. A copy was provided by Milton Township CERT. The source PDF is not bundled with this app.</p>';
    h += '<p>The manual contains no author, publisher, date, or reuse statement. Its authorship and reuse permissions have not been established.</p>';
    h += '<p>The course acknowledges Listos California/Cal OES, the National CERT Association, the University of Utah, Utah Division of Emergency Management, and Merit. These course-level credits do not establish authorship of the downloadable manual.</p>';
    h += '<p>Existing citations labeled \u201cFEMA CERT Triage &amp; MCI unit\u201d refer to this manual\u2019s printed pages; that label does not establish FEMA authorship.</p>';
    h += '<h2>Local Code of Conduct</h2>';
    h += '<p>The <a href="#/coc">Code of Conduct under Local Protocols</a> draws from the <em>Milton Township, DuPage County Community Emergency Response Team (CERT) Code of Conduct</em>, provided by the program: cover and printed pages 1\u20134.</p>';
    h += '<p>Citations refer to the document\u2019s printed page numbers. No ownership of this source document is claimed.</p>';
    h += '</div>';
    if (c.app.illinoisRule) {
      h += '<h2>Illinois: \u201CBlack\u201D is a triage category</h2>';
      h += `<div class="box review" id="illinoisNote"><span class="lbl">Status: Black</span>${esc(c.app.illinoisRule)}${(c.app.illinoisRuleCite || []).length ? ' (' + c.app.illinoisRuleCite.map((x) => `<span class="cite">${esc(x)}</span>`).join('; ') + ')' : ''} The FEMA team report\u2019s third \u201CPeople\u201D field is relabeled \u201CBlack (per triage)\u201D. Guidance on handling people in the Black category is listed only under <a href="#/local">Local Protocols</a>.</div>`;
    }
    h += '<h2>Corrections</h2><p>Misprints in the manual that this app corrects:</p>';
    h += c.corrections.map((r) => `<div class="box correction"><span class="lbl">${esc(r.title)}</span>${esc(r.text)}${citeSpan(r.cite)} <a href="${href.topic(r.topic)}">View topic</a></div>`).join('');
    h += '<h2>Flagged for instructor review</h2><p>Where the manual contradicts itself, both versions are shown and flagged. Figures transcribed from images are flagged for verification.</p><ul class="list">';
    h += c.reviewFlags.map((r) => `<li><a class="listlink" href="${href.topic(r.topic)}"><span class="grow">${esc(r.title)}<span class="sub">${esc(r.text)}</span></span></a></li>`).join('') + '</ul>';
    h += '<p class="small">Not included: CPR (neither source teaches it: FEMA CERT Basic PM (2019), p. 3-1; FEMA CERT Triage &amp; MCI unit, p. 5). The FEMA 2019 manual names triage only as a function (FEMA CERT Basic PM (2019), p. 4-4); triage comes from the FEMA CERT Triage &amp; MCI unit above.</p>';
    h += '<h2>Privacy and security</h2><ul class="plain">' + c.privacy.rules.map((r) => `<li>${esc(r)}</li>`).join('') + '<li>No cookies, trackers, ads, fonts, or scripts from other sites. Everything ships with the app.</li></ul>';
    h += '<h2>Offline</h2><p id="offStat">Checking\u2026</p><p><a class="btn" href="#/install">How to add to Home Screen</a></p>';
    h += '<h2>Settings</h2><div class="btnrow"><button type="button" class="btn" id="sTheme"></button><button type="button" class="btn" id="sSize"></button></div>';
    h += '<div class="btnrow"><button type="button" class="btn warn" id="sReset">Reset counts &amp; settings</button></div>';
    h += `<p class="small muted">Content schema ${esc(c.schemaVersion)} \u00B7 built ${esc(c.app.built)} \u00B7 source generated ${esc(c.generated)}</p>`;
    v.innerHTML = h;
    const paint = () => { $('#sTheme').textContent = 'Theme: ' + store.get('theme', 'auto'); $('#sSize').textContent = 'Text: ' + store.get('size', 'normal'); };
    paint();
    $('#sTheme').onclick = () => { cycleTheme(); paint(); };
    $('#sSize').onclick = () => { store.set('size', store.get('size', 'normal') === 'normal' ? 'large' : 'normal'); applyTheme(); paint(); };
    $('#sReset').onclick = () => { if (confirm('Reset tally counts and settings on this device?')) { ['tally', 'tags', 'tagsUpdated', 'theme', 'size', 'installHintDismissed'].forEach(store.del); applyTheme(); route(); } };
    offlineStatus().then(([ok, msg]) => { const e = $('#offStat'); if (e) { e.className = ok ? 'status-ok' : 'status-no'; e.textContent = (ok ? '\u2714 ' : '') + msg; } });
  }

  function vInstall(v) {
    setHeader('Add to Home Screen', '#/'); setTab('about');
    v.innerHTML = `
      <h2>iPhone (Safari)</h2>
      <ol class="howto"><li>Open this page in <strong>Safari</strong>. Other iPhone browsers may not offer this.</li>
      <li>Tap the <span class="kbd">Share \u2191</span> button (bottom of screen).</li>
      <li>Scroll down and tap <span class="kbd">Add to Home Screen</span>, then <span class="kbd">Add</span>.</li>
      <li><strong>Open it once from the new Home Screen icon while you have signal</strong>, and wait a few seconds. The Home Screen app saves its own offline copy.</li>
      <li>Test it: turn on Airplane Mode and open the icon.</li></ol>
      <h2>iPad</h2><p>Same steps. The <span class="kbd">Share \u2191</span> button is at the top right of Safari.</p>
      <h2>Android (Chrome)</h2><ol class="howto"><li>Tap the <span class="kbd">\u22EE</span> menu.</li><li>Tap <span class="kbd">Install app</span> or <span class="kbd">Add to Home screen</span>.</li><li>Open it once while online, then test in Airplane Mode.</li></ol>
      <div class="box info"><span class="lbl">Status</span><span id="offStat2">Checking\u2026</span><br>${isStandalone() ? 'Running as an installed app.' : 'Running in the browser.'}</div>
      <p class="small muted">Updates download in the background when you are online. Tap \u201CUpdate\u201D when asked.</p>`;
    offlineStatus().then(([ok, msg]) => { const e = $('#offStat2'); if (e) e.textContent = (ok ? '\u2714 ' : '') + msg; });
  }
  function vNotFound(v) { setHeader('Not found', '#/'); v.innerHTML = '<p>That page does not exist.</p><p><a class="btn" href="#/">Home</a></p>'; }

  // ---------- team roles (links only; topic bodies stay on their own pages) ----------
  function lpItem(id) { return (S.lp.items || []).find((it) => it.id === id); }
  function topicLinks(ids) {
    return '<ul class="list">' + ids.map((tid) => {
      const t = T(tid); if (!t) return '';
      const sec = S.c.sections.find((s) => s.id === S.sectionOf[tid]);
      return `<li><a class="listlink" href="${href.topic(tid)}"><span class="grow">${esc(t.title)}<span class="sub">${esc(sec ? sec.title : '')}</span></span></a></li>`;
    }).join('') + '</ul>';
  }
  function toolLinks(ids) {
    return '<div class="grid">' + ids.map((id) => {
      const t = TOOL[id]; if (!t) return '';
      return `<a class="tile" href="${href.tool(id)}"><span class="num">${t.n}</span><span class="tt">${esc(t.title)}</span><span class="ts">${esc(t.sub)}</span></a>`;
    }).join('') + '</div>';
  }
  function protoLinks(ids) {
    return '<ul class="list">' + ids.map((id) => {
      const it = lpItem(id); if (!it) return '';
      return `<li><a class="listlink" href="#/local/${id}"><span class="grow">${esc(it.title)}<span class="sub">Local Protocols</span></span></a></li>`;
    }).join('') + '</ul>';
  }
  function protoCallout(label, id, cls) {
    const it = lpItem(id); if (!it || !it.value) return '';
    return `<div class="box ${cls}"><span class="lbl">${esc(label)}</span><p>${esc(it.value).replace(/\n/g, '<br>')}</p><p><a href="#/local/${id}">Open in Local Protocols</a></p></div>`;
  }
  const ROLES = {
    ic: {
      title: 'Incident Command (IC)',
      lead: 'IC and Deputy IC manage the overall incident. Search, Transport, and Medical each have a Team Lead. CERTCOMM is the Comms Leader.',
      tools: ['sizeup', 'safe', 'tally'],
      groups: [
        ['Size-up and command', ['organization.mobilization', 'organization.size-up-worksheet', 'organization.ics-roles', 'organization.team-structure', 'organization.documentation', 'organization.team-report', 'organization.media']],
        ['Safety', ['safety.priorities', 'safety.rescue-by-damage', 'safety.damage-task-matrix', 'safety.protective-actions']],
        ['Scene and medical setup', ['triage.mci-actions', 'triage.scene', 'triage.categories', 'medops.treatment-areas', 'terrorism.no-activate', 'hazmat.hazmat-action']],
        ['Communications', ['communications.channels', 'communications.relay', 'communications.backup', 'communications.check-in', 'communications.runners', 'communications.etiquette']],
      ],
      local: ['activation', 'staging', 'leadership', 'comms', 'numbers', 'media'],
      also: [{ href: '#/local/transport', title: 'Transport Priorities', sub: 'Milton Township order for the Transport Team' }],
    },
    search: {
      title: 'Search',
      callouts: [{ label: 'No CPR during Search', id: 'cpr', cls: 'danger' }],
      tools: ['safe', 'triage', 'marking', 'tally', 'crib'],
      groups: [
        ['Search steps', ['sar.six-steps']],
        ['Triage', ['triage.start-flow', 'triage.rpm', 'triage.categories', 'triage.airway', 'triage.bleeding', 'triage.shock']],
        ['Safety', ['safety.ppe', 'safety.sar-safety', 'safety.damage-task-matrix']],
        ['Search and rescue', ['sar.sar-decide', 'sar.sar-sizeup', 'sar.abcd', 'sar.construction-damage', 'sar.voids', 'sar.search-marking', 'sar.interior-search', 'sar.exterior-search', 'sar.rescue-precautions', 'sar.carries']],
        ['Utilities', ['utilities.gas']],
        ['Communications', ['communications.check-in', 'communications.relay']],
      ],
      local: ['exterior', 'black-handling', 'comms', 'tags'],
    },
    transport: {
      title: 'Transport',
      callouts: [
        { label: 'Milton Township Transport Priorities', id: 'transport', cls: 'caution' },
        { label: 'No CPR during Transport', id: 'cpr', cls: 'danger' },
      ],
      tools: ['safe', 'tally'],
      groups: [
        ['Move and carry', ['sar.carries', 'sar.rescue-precautions', 'sar.crib']],
        ['Medical treatment area', ['medops.spine', 'medops.treatment-areas', 'triage.categories', 'triage.scene']],
        ['On the way', ['lifesaving.shock', 'lifesaving.body-temp', 'lifesaving.comfort', 'safety.ppe']],
        ['Communications', ['communications.channels', 'communications.relay', 'communications.runners']],
      ],
      local: ['black-handling', 'comms', 'staging'],
    },
    medical: {
      title: 'Medical',
      callouts: [{ label: 'CPR only in the Medical Treatment Area', id: 'cpr', cls: 'danger' }],
      priority: 'Medical Team triage priority: Immediate (Red / R), Delayed (Yellow / Y), then Minor (Green / G). CPR is permitted only in the Medical Treatment Area.',
      tools: ['triage', 'bleeding', 'airway', 'h2t', 'tally'],
      groups: [
        ['Triage', ['triage.rpm', 'triage.categories', 'triage.airway', 'triage.bleeding', 'triage.shock', 'triage.gloves', 'triage.good-samaritan']],
        ['Life-threatening conditions', ['lifesaving.approach', 'lifesaving.bleeding-signs', 'lifesaving.direct-pressure', 'lifesaving.tourniquet', 'lifesaving.shock', 'lifesaving.body-temp', 'lifesaving.airway', 'lifesaving.recovery-position', 'lifesaving.jaw-thrust', 'lifesaving.comfort', 'lifesaving.bleeding-stages']],
        ['First aid', ['firstaid.burns-heat', 'firstaid.burns-chemical', 'firstaid.burn-classes', 'firstaid.wounds', 'firstaid.amputation', 'firstaid.impaled', 'firstaid.fractures', 'firstaid.splinting', 'firstaid.hypothermia', 'firstaid.frostbite', 'firstaid.heat', 'firstaid.stings']],
        ['Medical operations', ['medops.mci-role', 'medops.functions', 'medops.treatment-areas', 'medops.head-to-toe', 'medops.spine', 'medops.hygiene']],
        ['Disaster psychology', ['psych.stabilize', 'psych.lpc', 'psych.words', 'psych.reactions']],
      ],
      local: ['triage', 'tags', 'medops', 'black-handling', 'comms'],
    },
  };
  function vTeam(v) {
    setHeader('Team', '#/'); setTab('team');
    const cards = [
      ['ic', 'Incident Command (IC)', 'IC and Deputy IC run the incident. Size-up, safety, and the team report.'],
      ['search', 'Search', '6 Steps of Search, marking, and field triage. No CPR during Search.'],
      ['transport', 'Transport', 'Milton Township transport priorities. No CPR during Transport.'],
      ['medical', 'Medical', 'Immediate, then Delayed, then Minor. CPR only in the treatment area.'],
    ];
    v.innerHTML = '<p class="summary">IC and Deputy IC manage the overall incident. Search, Transport, and Medical each have a Team Lead. CERTCOMM is the Comms Leader.</p><div class="rolegrid">' +
      cards.map(([id, title, sub]) => `<a class="rolecard" href="#/team/${id}"><span class="rt">${title}</span><span class="rs">${sub}</span></a>`).join('') + '</div>';
  }
  function vTeamRole(v, id) {
    const role = ROLES[id];
    if (!role) return vNotFound(v);
    setHeader(role.title, '#/team'); setTab('team');
    let h = '';
    if (role.lead) h += `<div class="box info"><span class="lbl">Command</span>${esc(role.lead)}</div>`;
    if (role.priority) h += `<div class="box caution"><span class="lbl">Triage priority</span>${esc(role.priority)}</div>`;
    (role.callouts || []).forEach((c) => { h += protoCallout(c.label, c.id, c.cls); });
    h += '<h2>Quick Tools</h2>' + toolLinks(role.tools);
    h += '<h2>Core Topics</h2>';
    role.groups.forEach(([title, ids]) => { h += `<h3>${esc(title)}</h3>` + topicLinks(ids); });
    if (role.also && role.also.length) {
      h += '<ul class="list">' + role.also.map((a) => `<li><a class="listlink" href="${a.href}"><span class="grow">${esc(a.title)}<span class="sub">${esc(a.sub)}</span></span></a></li>`).join('') + '</ul>';
    }
    h += '<h2>Local Protocols</h2>' + protoLinks(role.local);
    v.innerHTML = h;
  }

  // ---------- router ----------
  function route() {
    const v = $('#view');
    document.body.classList.remove('walking', 'welcoming');
    v.ontouchstart = v.ontouchend = null;
    const parts = (location.hash || '#/').slice(2).split('/').map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    const [a, b, c2] = parts;
    try {
      if (a === 't' && b === 'triage.six-steps') { location.replace('#/t/sar.six-steps'); return; }
      if (a === 't' && b === 'triage.pitfalls') { location.replace('#/s/triage'); return; }
      if (!a) vHome(v);
      else if (a === 's') vSection(v, b);
      else if (a === 't') vTopic(v, b);
      else if (a === 'tool') vTool(v, b);
      else if (a === 'walk') vWalk(v, b, parseInt(c2 || '0', 10));
      else if (a === 'search') vSearch(v, b || '');
      else if (a === 'team') { if (b) vTeamRole(v, b); else vTeam(v); }
      else if (a === 'local') vLocal(v, b);
      else if (a === 'about') vAbout(v);
      else if (a === 'install') vInstall(v);
      else if (a === 'coc') vCoc(v, b);
      else if (a === 'welcome') vWelcome(v);
      else vNotFound(v);
    } catch (err) {
      v.innerHTML = '<p>Something went wrong showing this page.</p><p><a class="btn" href="#/">Home</a></p>';
      console.error(err);
    }
    if (!((a === 'coc' && b) || (a === 'local' && b))) window.scrollTo(0, 0);
  }
  // walkthrough Next/Back replace history so the header Back returns to the tool
  document.addEventListener('click', (e) => {
    const a = e.target.closest('.walknav a');
    if (!a) return;
    e.preventDefault();
    if (a.getAttribute('aria-disabled') === 'true') return;
    location.replace(a.getAttribute('href'));
  });

  function cycleTheme() {
    const cur = store.get('theme', 'auto');
    store.set('theme', THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length]);
    applyTheme();
  }

  function draftNotice() {
    const reviewed = S.c.app.reviewed;
    $('#draftChip').hidden = reviewed;
    store.del('draftAck');   // old separate draft gate is merged into the welcome page
  }

  // ---------- service worker ----------
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
      const showUpdate = (w) => {
        $('#updateBar').hidden = false;
        $('#updateBtn').onclick = () => { w.postMessage('SKIP_WAITING'); };
      };
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w); });
      });
      // check for updates when the app comes back to the foreground (no-op when offline)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    let reloading = false;
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) { hadController = true; return; }   // first install: no reload needed
      if (reloading) return; reloading = true; location.reload();
    });
  }

  // ---------- init ----------
  async function init() {
    applyTheme();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    $('#themeBtn').addEventListener('click', cycleTheme);
    $('#backBtn').addEventListener('click', () => { const to = $('#backBtn').dataset.to; location.hash = to || '#/'; });
    try {
      const [c, lp] = await Promise.all([
        fetch('data/content.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        fetch('data/local-protocols.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      ]);
      S.c = c; S.lp = lp;
    } catch (e) {
      $('#view').innerHTML = '<div class="box danger"><span class="lbl">Could not load content</span>Open the app once while online so it can save an offline copy.</div>';
      registerSW();
      return;
    }
    S.c.sections.forEach((s) => s.topics.forEach((t) => { const id = s.id + '.' + t.id; S.topics[id] = t; S.sectionOf[id] = s.id; }));
    buildIndex();
    window.addEventListener('hashchange', route);
    // App launch: show the welcome route first, then Continue goes to where the app was opened (default home).
    // In-app navigation (Home button, brand, links) never passes through here, so it always goes straight to its screen.
    const startHash = location.hash || '#/';
    if (startHash !== '#/welcome') { welcomeNext = startHash; history.replaceState(null, '', '#/welcome'); }
    route();
    draftNotice();
    registerSW();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
