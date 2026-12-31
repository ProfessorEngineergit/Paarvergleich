/*
 * Entscheidungen mit mehreren Kriterien.
 *
 * 1. Kriterien abgestuft paarweise nach Wichtigkeit vergleichen -> Gewichte (zusammen 100 %).
 * 2. Optionen je Kriterium abgestuft paarweise vergleichen -> Werte (je Kriterium zusammen 100 %).
 * 3. Gesamtwert einer Option = Summe aus Gewicht x Wert.
 * Anteil = (Skalenwert + 1) / Summe, wie bei den Wertbereichen der Wochenplanung: Auch das
 * niedrigste zählt, und deutliche Unterschiede wirken stärker als kleine.
 * Die Daten liegen im App-Zustand (app.js) und werden mit ihm gespeichert und synchronisiert.
 */
(function () {
  'use strict';

  const OPT = 'abcdefghij'.split(''), CRIT = 'ABCDEFGH'.split('');
  const $ = id => document.getElementById(id);
  const App = () => window.PVApp;
  const M = () => App().multi();
  const GI = { 3: 'viel wichtiger', 2: 'wichtiger', 1: 'etwas wichtiger' };
  const GO = { 3: 'viel besser', 2: 'besser', 1: 'etwas besser' };
  const pct = v => App().fmt(v) + ' %';

  // log: Reihenfolge der Antworten ('*' = Kriterien, sonst Buchstabe des Kriteriums) fürs Zurücknehmen
  const blank = () => ({ title: '', options: OPT.map(() => ''), criteria: CRIT.map(() => ''), crit: [], opt: {}, log: [] });
  function sanitize(o) {
    const m = blank();
    if (!o || typeof o !== 'object') return m;
    const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    const answers = (list, ids) => Array.isArray(list) ? list.filter(a => a && ids.includes(a.a) && ids.includes(a.b) && a.a !== a.b && (a.x === 0 || a.x === 1))
      .map(a => ({ a: a.a, b: a.b, x: a.x, g: [1, 2, 3].includes(a.g) ? a.g : 1 })) : [];
    m.title = text(o.title, 120);
    if (Array.isArray(o.options)) m.options = OPT.map((_, i) => text(o.options[i], 80));
    if (Array.isArray(o.criteria)) m.criteria = CRIT.map((_, i) => text(o.criteria[i], 80));
    m.crit = answers(o.crit, CRIT);
    CRIT.forEach(c => { const l = answers(o.opt && o.opt[c], OPT); if (l.length) m.opt[c] = l; });
    if (Array.isArray(o.log)) m.log = o.log.filter(d => d === '*' || CRIT.includes(d));
    return m;
  }
  const isEmpty = m => !m || !(m.title || m.options.some(l => l.trim()) || m.criteria.some(l => l.trim()) || m.crit.length || Object.keys(m.opt).length);

  const named = (labels, ids) => labels.map((l, i) => ({ letter: ids[i], label: l.trim() })).filter(x => x.label);
  const ready = () => named(M().options, OPT).length >= 2 && named(M().criteria, CRIT).length >= 2;
  const shares = A => { const raw = A.points.map(p => p + 1), s = raw.reduce((a, b) => a + b, 0); return raw.map(v => v / s); };

  function analyses() {
    const m = M(), options = named(m.options, OPT), criteria = named(m.criteria, CRIT);
    if (options.length < 2 || criteria.length < 2) return { options, criteria, complete: false };
    const crit = PV.analyze(criteria, m.crit, 1, false, true);
    const per = criteria.map(c => PV.analyze(options, m.opt[c.letter] || [], 1, false, true));
    return { options, criteria, crit, per, complete: crit.complete && per.every(a => a.complete) };
  }
  function totals(R, w) { return R.options.map((_, i) => R.per.reduce((s, _a, k) => s + w[k] * R.val[k][i], 0)); }
  function evaluate(R) {
    R.w = shares(R.crit);
    R.val = R.per.map(shares);
    const t = totals(R, R.w);
    const rows = R.options.map((o, i) => ({ ...o, i, total: t[i] })).sort((a, b) => b.total - a.total || a.i - b.i);
    const same = (a, b) => Math.abs(a - b) < 1e-9;
    rows.forEach((r, k) => { r.rank = k && same(r.total, rows[k - 1].total) ? rows[k - 1].rank : k + 1; });
    R.rows = rows;
    R.winners = rows.filter(r => r.rank === 1);
    // Wie stabil ist das Ergebnis? Jedes Kriterium einmal weglassen.
    R.flips = R.criteria.map((c, k) => {
      const w = R.w.map((v, j) => j === k ? 0 : v), u = totals(R, w), max = Math.max(...u);
      const lead = R.options.filter((_, i) => same(u[i], max));
      return lead.some(o => o.letter === rows[0].letter) ? null : { c, lead };
    }).filter(Boolean);
    return R;
  }

  // ---------- Schritt 2: Optionen und Kriterien ----------
  function rowsHtml(box, ids, ph) {
    if (box.children.length) return;
    box.innerHTML = ids.map((l, i) => `<label class="item-row"><span class="ltr">${l}</span><input type="text" maxlength="80" data-i="${i}" placeholder="${ph}"></label>`).join('');
  }
  function renderInput() {
    const m = M();
    rowsHtml($('mOptions'), OPT, 'Option'); rowsHtml($('mCriteria'), CRIT, 'Kriterium');
    $('mTitle').value = m.title;
    $('mOptions').querySelectorAll('input').forEach((el, i) => { el.value = m.options[i]; });
    $('mCriteria').querySelectorAll('input').forEach((el, i) => { el.value = m.criteria[i]; });
    info();
  }
  function info() {
    const n = named(M().options, OPT).length, k = named(M().criteria, CRIT).length;
    const pairs = k * (k - 1) / 2 + k * n * (n - 1) / 2;
    $('mInfo').textContent = n < 2 || k < 2 ? 'Mindestens zwei Optionen und zwei Kriterien erfassen.'
      : `${n} Optionen · ${k} Kriterien · höchstens ${pairs} Vergleiche, durch Ableitung oft weniger.`;
    $('mStart').disabled = !ready();
  }
  $('mTitle').addEventListener('input', e => { M().title = e.target.value; App().save(); });
  [['mOptions', 'options'], ['mCriteria', 'criteria']].forEach(([id, key]) => $(id).addEventListener('input', e => {
    if (e.target.dataset.i == null) return;
    M()[key][+e.target.dataset.i] = e.target.value; App().save(); info();
  }));
  $('mBack1').addEventListener('click', () => App().go(1));
  $('mStart').addEventListener('click', () => {
    // Antworten zu entfernten Zeilen verwerfen, sonst tauchten sie bei einer neuen Zeile wieder auf.
    const m = M(), o = new Set(named(m.options, OPT).map(x => x.letter)), c = new Set(named(m.criteria, CRIT).map(x => x.letter));
    m.crit = m.crit.filter(a => c.has(a.a) && c.has(a.b));
    Object.keys(m.opt).forEach(k => { m.opt[k] = m.opt[k].filter(a => o.has(a.a) && o.has(a.b)); if (!c.has(k) || !m.opt[k].length) delete m.opt[k]; });
    App().go(analyses().complete ? 4 : 3);
  });

  // ---------- Schritt 3: Vergleiche ----------
  function renderCompare() {
    const R = analyses();
    if (!R.crit) { App().go(2); return; }
    if (R.complete) { App().go(4); return; }
    const all = [R.crit, ...R.per], done = all.reduce((s, a) => s + a.counts.asked + a.counts.inferred, 0), pairs = all.reduce((s, a) => s + a.counts.pairs, 0);
    const k = R.crit.complete ? R.per.findIndex(a => !a.complete) : -1;
    const A = k < 0 ? R.crit : R.per[k], G = k < 0 ? GI : GO, dim = k < 0 ? '*' : R.criteria[k].letter, esc = App().esc;
    $('mProgBar').style.width = 100 * done / pairs + '%';
    $('mProgText').textContent = `Durchlauf ${k + 2} von ${all.length} · ${done} von ${pairs} Paaren bestimmt`;
    $('mUndo').disabled = !hasAnswers();
    const q = A.next, a = A.items[q.i], b = A.items[q.j];
    const side = (it, order, off) => `<div class="gcol"><div class="gitem"><span class="ltr">${it.letter}</span>${esc(it.label)}</div><div class="gbtns">` +
      order.map((g, n) => `<button class="gpick s${g}" data-x="${it === a ? 1 : 0}" data-g="${g}"><span>${G[g]}</span><kbd>${off + n + 1}</kbd></button>`).join('') + '</div></div>';
    $('mQuestion').innerHTML = `
      <p class="runbadge">${k < 0 ? 'Gewichtung der Kriterien' : `Kriterium ${dim}: ${esc(R.criteria[k].label)}`}</p>
      <p class="q-title">${k < 0 ? 'Welches Kriterium ist wichtiger – und wie viel wichtiger?' : `Welche Option ist bei „${esc(R.criteria[k].label)}“ besser – und wie viel besser?`}</p>
      <div class="gduel">${side(a, [3, 2, 1], 0)}${side(b, [1, 2, 3], 3)}</div>
      <p class="hint">Ein Klick genügt (Tasten 1–6, Rücktaste = zurücknehmen).${k < 0 ? '' : ' Nur dieses Kriterium zählt hier, alles andere ausblenden.'}</p>`;
    $('mQuestion').querySelectorAll('.gpick').forEach(btn => btn.addEventListener('click', () => {
      const m = M(), list = dim === '*' ? m.crit : (m.opt[dim] = m.opt[dim] || []);
      list.push({ a: a.letter, b: b.letter, x: +btn.dataset.x, g: +btn.dataset.g });
      m.log.push(dim); App().go(3);
    }));
  }
  const hasAnswers = () => M().crit.length > 0 || Object.keys(M().opt).length > 0;
  function undo() {
    const m = M(), listOf = d => d === '*' ? m.crit : m.opt[d];
    let d = m.log.pop();
    while (d && !(listOf(d) || []).length) d = m.log.pop();
    if (!d) d = Object.keys(m.opt).sort().pop() || (m.crit.length ? '*' : null);
    if (!d) return;
    listOf(d).pop();
    if (d !== '*' && !m.opt[d].length) delete m.opt[d];
    App().go(3);
  }
  $('mUndo').addEventListener('click', undo);
  $('mBack2').addEventListener('click', () => App().go(2));
  document.addEventListener('keydown', e => {
    if (App().mode() !== 'multi' || App().step() !== 3 || /INPUT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    const b = document.querySelectorAll('#mQuestion .gpick');
    if (b.length === 6 && /^[1-6]$/.test(e.key)) b[+e.key - 1].click();
    else if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); undo(); }
  });

  // ---------- Schritt 4: Ergebnis ----------
  const list = xs => xs.map(o => `„${o.label}“`).join(' und ');
  function summary(R) {
    const [first] = R.rows, next = R.rows.find(r => r.rank > 1), gap = next ? 100 * (first.total - next.total) : 0;
    const head = R.winners.length > 1 ? `Gleichauf vorn: ${list(R.winners)} mit je ${pct(100 * first.total)}.`
      : `${list(R.winners)} liegt mit ${pct(100 * first.total)} vorn, ${App().fmt(gap)} Prozentpunkte vor ${list(R.rows.filter(r => r.rank === next.rank))}.`;
    const close = R.winners.length === 1 && gap < 3 ? 'Der Abstand ist knapp. Es lohnt sich, die Gewichtung noch einmal zu prüfen.' : '';
    const flips = R.winners.length > 1 ? [] : R.flips.map(f => `Ohne das Kriterium „${f.c.label}“ läge ${list(f.lead)} vorn.`);
    return { head, notes: [close, ...flips].filter(Boolean), stable: R.winners.length === 1 && !flips.length && !close };
  }
  function renderResult() {
    const R = analyses();
    if (!R.crit) { App().go(2); return; }
    if (!R.complete) { App().go(3); return; }
    evaluate(R);
    const esc = App().esc, s = summary(R), max = R.rows[0].total;
    $('mResTitle').textContent = M().title.trim() || 'Ergebnis';
    $('mSummary').innerHTML = `<p class="status ${s.stable ? 'ok' : ''}"><b>${esc(s.head)}</b></p>` +
      (s.notes.length ? `<ul class="muted small">${s.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : s.stable ? '<p class="muted small">Das Ergebnis ist stabil: Es bleibt gleich, wenn man ein beliebiges Kriterium weglässt.</p>' : '');
    $('mRank').innerHTML = '<thead><tr><th>Rang</th><th></th><th>Option</th><th class="num">Gesamtwert</th><th></th></tr></thead><tbody>' +
      R.rows.map(r => `<tr><td>${r.rank}.</td><td><b>${r.letter}</b></td><td class="kw">${esc(r.label)}</td><td class="num">${pct(100 * r.total)}</td><td class="barcell"><div class="bar" style="width:${100 * r.total / max}%"></div></td></tr>`).join('') + '</tbody>';
    $('mTable').innerHTML = '<thead><tr><th>Kriterium</th><th class="num">Gewicht</th>' + R.rows.map(r => `<th class="num">${r.letter} · ${esc(r.label)}</th>`).join('') + '</tr></thead><tbody>' +
      R.criteria.map((c, k) => ({ c, k })).sort((x, y) => R.w[y.k] - R.w[x.k] || x.k - y.k).map(({ c, k }) => {
        const top = Math.max(...R.val[k]);
        return `<tr><td class="kw"><b>${c.letter}</b> · ${esc(c.label)}</td><td class="num">${pct(100 * R.w[k])}</td>` +
          R.rows.map(r => `<td class="num${R.val[k][r.i] === top ? ' best' : ''}">${pct(100 * R.val[k][r.i])}</td>`).join('') + '</tr>';
      }).join('') + `<tr class="mtotal"><td>Gesamtwert</td><td class="num">100 %</td>${R.rows.map(r => `<td class="num">${pct(100 * r.total)}</td>`).join('')}</tr></tbody>`;
  }
  $('mEdit').addEventListener('click', () => App().go(2));
  $('mBack3').addEventListener('click', () => { if (confirm('Letzte Antwort zurücknehmen, um sie zu korrigieren?')) undo(); });

  // ---------- PDF ----------
  $('mPdf').addEventListener('click', () => {
    if (!window.jspdf) { alert('Die PDF-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen.'); return; }
    makePdf(evaluate(analyses()));
  });
  function makePdf(R) {
    const a = App(), T = a.pdfText, title = M().title.trim();
    const P = a.pdfNew(title || 'Entscheidung mit mehreren Kriterien'), { doc, PW, M: X } = P;
    const info = `${R.options.length} Optionen  ·  ${R.criteria.length} Kriterien  ·  ${new Date().toLocaleDateString('de-DE')}`;
    const fit = (s, w) => { s = T(s); while (doc.getTextWidth(s) > w && s.length > 3) s = s.slice(0, -4) + '...'; return s; };
    const s = summary(R);
    P.header('Rangliste', info);
    let y = 30;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    const para = t => { const l = doc.splitTextToSize(T(t), PW - 2 * X); doc.text(l, X, y); y += l.length * 5 + 1; };
    para(s.head);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    s.notes.forEach(para);
    y += 5;
    R.rows.forEach(r => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
      doc.text(`${r.rank}.  ${r.letter}`, X, y);
      doc.setFont('helvetica', 'normal'); doc.text(fit(r.label, 100), X + 16, y);
      doc.text(T(pct(100 * r.total)), X + 138, y, { align: 'right' });
      doc.setFillColor(...P.accent); doc.rect(X + 144, y - 3.6, (PW - 2 * X - 144) * r.total / R.rows[0].total, 4.6, 'F');
      y += 8;
    });
    P.header('Beitrag der Kriterien', info);
    const lw = 72, cw = (PW - 2 * X - lw - 20) / R.rows.length;
    y = 30; doc.setFontSize(9); doc.setFont('helvetica', 'bold');
    doc.text('Kriterium', X, y); doc.text('Gewicht', X + lw + 16, y, { align: 'right' });
    R.rows.forEach((r, j) => doc.text(fit(`${r.letter} · ${r.label}`, cw - 3), X + lw + 20 + (j + 1) * cw, y, { align: 'right' }));
    doc.setDrawColor(200, 206, 214); doc.line(X, y + 2.5, PW - X, y + 2.5); y += 9;
    R.criteria.map((c, k) => ({ c, k })).sort((p, q) => R.w[q.k] - R.w[p.k] || p.k - q.k).forEach(({ c, k }) => {
      const top = Math.max(...R.val[k]);
      doc.setFont('helvetica', 'normal'); doc.text(fit(`${c.letter} · ${c.label}`, lw - 4), X, y);
      doc.text(T(pct(100 * R.w[k])), X + lw + 16, y, { align: 'right' });
      R.rows.forEach((r, j) => { doc.setFont('helvetica', R.val[k][r.i] === top ? 'bold' : 'normal'); doc.text(T(pct(100 * R.val[k][r.i])), X + lw + 20 + (j + 1) * cw, y, { align: 'right' }); });
      y += 8;
    });
    doc.line(X, y - 5, PW - X, y - 5); doc.setFont('helvetica', 'bold');
    doc.text('Gesamtwert', X, y); doc.text('100 %', X + lw + 16, y, { align: 'right' });
    R.rows.forEach((r, j) => doc.text(T(pct(100 * r.total)), X + lw + 20 + (j + 1) * cw, y, { align: 'right' }));
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(93, 104, 119);
    doc.text(T('Zelle = Wert der Option bei diesem Kriterium (je Kriterium zusammen 100 %), fett = beste Option. Gesamtwert = Summe aus Gewicht × Wert.'), X, y + 9);
    doc.save((title ? a.fileSlug(title) + '-' : '') + 'entscheidung.pdf');
  }

  // ---------- Schnittstelle ----------
  window.PVMulti = {
    blank, sanitize, isEmpty,
    render(step) { if (step === 2) renderInput(); else if (step === 3) renderCompare(); else renderResult(); },
    block(n) {
      if (n > 4) return 'Diesen Schritt gibt es nur in der Wochenplanung.';
      if (n === 2) return null;
      if (!ready()) return 'Bitte zuerst unter „Optionen“ mindestens zwei Optionen und zwei Kriterien erfassen.';
      if (n === 3) return null;
      return analyses().complete ? null : 'Bitte zuerst alle Vergleiche beantworten.';
    },
    complete: () => analyses().complete,
  };
})();
