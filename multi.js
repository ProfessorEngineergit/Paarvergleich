if (window.PVBoot) window.PVBoot.file(13);
/*
 * Entscheidungen mit mehreren Kriterien.
 *
 * 1. Bis zu 7 Kriterien erfassen und abgestuft paarweise vergleichen -> Rangfolge der Kriterien.
 * 2. Items erfassen und je Kriterium (in der Reihenfolge ihres Rangs) paarweise vergleichen.
 * 3. Gesamtergebnis aus den Rangplätzen, gewichtet nach dem Rangplatz des Kriteriums:
 *    Gewicht = Anzahl Kriterien + 1 - Rang, Punkte = Anzahl Items + 1 - Rang, Summe aus Gewicht x Punkte.
 * Die Stufen („viel besser“ usw.) bestimmen die Abstände auf dem Strahl je Kriterium, nicht den Rang.
 * Die Daten liegen im App-Zustand (app.js) und werden mit ihm gespeichert und synchronisiert.
 */
(function () {
  'use strict';

  const ITEM = 'abcdefghij'.split(''), CRIT = 'ABCDEFG'.split('');
  // Farben nach Rang im Gesamtergebnis; ein Item behält seine Farbe in allen Spalten.
  const COLORS = [['#E94874', '#fff'], ['#FA9C00', '#1c2430'], ['#4CB161', '#1c2430'], ['#5A80EF', '#fff'], ['#9A1FF0', '#fff']];
  const REST = ['#8d96a3', '#1c2430'];
  const colorOf = rank => COLORS[rank - 1] || REST;
  const dotOf = rank => rank > COLORS.length ? '#8d96a3' : colorOf(rank)[0]; // auf dem Strahl kräftigeres Grau
  const $ = id => document.getElementById(id);
  const App = () => window.PVApp;
  const M = () => App().multi();
  const GI = { 3: 'viel wichtiger', 2: 'wichtiger', 1: 'etwas wichtiger' };
  const GO = { 3: 'viel besser', 2: 'besser', 1: 'etwas besser' };

  // log: Reihenfolge der Antworten je Kriterium (Buchstabe) fürs Zurücknehmen
  const blank = () => ({ title: '', items: ITEM.map(() => ''), criteria: CRIT.map(() => ''), crit: [], per: {}, log: [] });
  function sanitize(o) {
    const m = blank();
    if (!o || typeof o !== 'object') return m;
    const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    const answers = (list, ids) => Array.isArray(list) ? list.filter(a => a && ids.includes(a.a) && ids.includes(a.b) && a.a !== a.b && (a.x === 0 || a.x === 1))
      .map(a => ({ a: a.a, b: a.b, x: a.x, g: [1, 2, 3].includes(a.g) ? a.g : 1 })) : [];
    m.title = text(o.title, 120);
    if (Array.isArray(o.items)) m.items = ITEM.map((_, i) => text(o.items[i], 80));
    if (Array.isArray(o.criteria)) m.criteria = CRIT.map((_, i) => text(o.criteria[i], 80));
    m.crit = answers(o.crit, CRIT);
    CRIT.forEach(c => { const l = answers(o.per && o.per[c], ITEM); if (l.length) m.per[c] = l; });
    if (Array.isArray(o.log)) m.log = o.log.filter(d => CRIT.includes(d));
    return m;
  }
  const isEmpty = m => !m || !(m.title || m.items.some(l => l.trim()) || m.criteria.some(l => l.trim()) || m.crit.length || Object.keys(m.per).length);

  const named = (labels, ids) => labels.map((l, i) => ({ letter: ids[i], label: l.trim() })).filter(x => x.label);
  const criteria = () => named(M().criteria, CRIT);
  const items = () => named(M().items, ITEM);

  // Rang aus den Antworten selbst (wer gewinnt wie oft). Auf der Skala können zwei Items gleichauf liegen,
  // obwohl eines vorgezogen wurde; für den Rangplatz zählt die Entscheidung.
  const ranks = A => A.L.map(row => A.n - row.reduce((s, v) => s + v, 0));
  function critAnalysis() {
    const c = criteria();
    if (c.length < 2) return null;
    const A = PV.analyze(c, M().crit, 1, false, true);
    if (A.complete) {
      const r = ranks(A), sum = A.n * (A.n + 1) / 2;
      A.order = c.map((x, i) => ({ ...x, rank: r[i], weight: A.n + 1 - r[i], share: (A.n + 1 - r[i]) / sum })).sort((p, q) => p.rank - q.rank);
    }
    return A;
  }
  function analyses() {
    const C = critAnalysis(), it = items();
    if (!C || !C.complete || it.length < 2) return { C, items: it, complete: false };
    const per = C.order.map(c => ({ c, A: PV.analyze(it, M().per[c.letter] || [], 1, false, true) }));
    return { C, items: it, per, complete: per.every(p => p.A.complete) };
  }
  function evaluate(R) {
    const n = R.items.length;
    R.per.forEach(p => { p.rank = ranks(p.A); p.list = R.items.map((_, i) => i).sort((a, b) => p.rank[a] - p.rank[b]); });
    R.max = n * R.per.reduce((s, p) => s + p.c.weight, 0);
    const pts = R.items.map((_, i) => R.per.reduce((s, p) => s + p.c.weight * (n + 1 - p.rank[i]), 0));
    R.rows = R.items.map((o, i) => ({ ...o, i, points: pts[i], rank: 1 + pts.filter(v => v > pts[i]).length }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i);
    R.of = i => R.rows.find(r => r.i === i);
    return R;
  }
  // Zeilen für den Strahl: Gesamtergebnis ('*') oder ein Kriterium
  function scale(R, key) {
    const p = R.per.find(x => x.c.letter === key);
    if (!p) return { rows: R.rows.map(r => ({ ...r, color: dotOf(r.rank) })), max: R.max };
    return { rows: p.list.map(i => ({ ...R.items[i], points: p.A.points[i], color: dotOf(R.of(i).rank) })), max: Math.max(1, Math.ceil(p.A.maxPts)) };
  }

  // ---------- Schritte 2 und 4: Kriterien und Items erfassen ----------
  // Beim ersten Fokus einrichten: app.js wird erst nach dieser Datei geladen.
  const once = (id, drop) => e => { e.target.dataset.was = e.target.value; App().watchLabels($(id), drop); };
  function fill(id, ids, values, ph) {
    const box = $(id);
    if (!box.children.length) box.innerHTML = ids.map((l, i) => `<label class="item-row"><span class="ltr">${l}</span><input type="text" maxlength="80" data-i="${i}" placeholder="${ph}"></label>`).join('');
    box.querySelectorAll('input').forEach((el, i) => { el.value = values[i]; });
  }
  function info() {
    const k = criteria().length, n = items().length;
    $('mCritInfo').textContent = k < 2 ? 'Mindestens zwei Kriterien erfassen.' : `${k} Kriterien · höchstens ${k * (k - 1) / 2} Vergleiche.`;
    const C = critAnalysis(), done = !!C && C.complete;
    App().block('mToWeights', k < 2 ? 'Bitte mindestens zwei Kriterien eingeben.' : '');
    $('mToWeights').textContent = done ? 'Neu gewichten' : 'Kriterien gewichten';
    $('mToWeights').classList.toggle('primary', !done); $('mKeepWeights').hidden = !done;
    $('mItemInfo').textContent = n < 2 ? 'Mindestens zwei Items erfassen.' : `${n} Items · ${k} Kriterien · höchstens ${k * n * (n - 1) / 2} Vergleiche, durch Ableitung oft weniger.`;
    App().block('mToCompare', n < 2 ? 'Bitte mindestens zwei Items eingeben.' : '');
    App().startButtons('mToCompare', 'mAgain', analyses().complete);
  }
  $('mTitle').addEventListener('input', e => { M().title = e.target.value; App().save(); });
  [['mCriteria', 'criteria'], ['mItems', 'items']].forEach(([id, key]) => $(id).addEventListener('input', e => {
    if (e.target.dataset.i == null) return;
    M()[key][+e.target.dataset.i] = e.target.value; App().save(); info();
  }));
  $('mCriteria').addEventListener('focusin', once('mCriteria', i => {
    const m = M(), n = m.crit.length, c = CRIT[i], had = !!m.per[c];
    m.crit = m.crit.filter(a => a.a !== c && a.b !== c); delete m.per[c]; m.log = m.log.filter(d => d !== c);
    return had || m.crit.length < n;
  }), { once: true });
  $('mItems').addEventListener('focusin', once('mItems', i => {
    const m = M(), l = ITEM[i]; let hit = false;
    Object.keys(m.per).forEach(k => {
      const rest = m.per[k].filter(a => a.a !== l && a.b !== l);
      if (rest.length === m.per[k].length) return;
      hit = true; if (rest.length) m.per[k] = rest; else delete m.per[k];
    });
    if (hit) m.log = []; // Reihenfolge passt nicht mehr; Zurücknehmen geht dann kriterienweise
    return hit;
  }), { once: true });
  // Antworten zu entfernten Zeilen verwerfen, sonst tauchten sie bei einer neuen Zeile wieder auf.
  function cleanup() {
    const m = M(), c = new Set(criteria().map(x => x.letter)), it = new Set(items().map(x => x.letter));
    m.crit = m.crit.filter(a => c.has(a.a) && c.has(a.b));
    Object.keys(m.per).forEach(k => { m.per[k] = m.per[k].filter(a => it.has(a.a) && it.has(a.b)); if (!c.has(k) || !m.per[k].length) delete m.per[k]; });
  }
  $('mBack1').addEventListener('click', () => App().go(1));
  // Führt immer in die Abfrage; eine fertige Gewichtung wird dabei neu erfragt.
  function weigh() { cleanup(); const C = critAnalysis(); if (C && C.complete) M().crit = []; App().go(3); }
  $('mToWeights').addEventListener('click', weigh);
  $('mReweigh').addEventListener('click', weigh);
  $('mKeepWeights').addEventListener('click', () => { cleanup(); const C = critAnalysis(); App().go(!C || !C.complete ? 3 : items().length > 1 && analyses().complete ? 6 : 4); });
  $('mAgain').addEventListener('click', () => { const m = M(); if (App().askAgain(Object.values(m.per).reduce((s, l) => s + l.length, 0))) { m.per = {}; m.log = []; App().go(5); } });
  $('mBack3').addEventListener('click', () => App().go(3));
  $('mToCompare').addEventListener('click', () => { cleanup(); App().go(analyses().complete ? 6 : 5); });

  // ---------- Schritte 3 und 5: Vergleiche ----------
  function question(box, A, G, badge, title, hint, answer) {
    const q = A.next, a = A.items[q.i], b = A.items[q.j], esc = App().esc;
    const side = (it, order, off) => `<div class="gcol"><div class="gitem"><span class="ltr">${it.letter}</span>${esc(it.label)}</div><div class="gbtns">` +
      order.map((g, n) => `<button class="gpick s${g}" data-x="${it === a ? 1 : 0}" data-g="${g}"><span>${G[g]}</span><kbd>${off + n + 1}</kbd></button>`).join('') + '</div></div>';
    $(box).innerHTML = `<p class="runbadge">${badge}</p><p class="q-title">${title}</p>
      <div class="gduel">${side(a, [3, 2, 1], 0)}${side(b, [1, 2, 3], 3)}</div>
      <p class="hint">Ein Klick genügt (Tasten 1–6, Rücktaste = zurücknehmen).${hint}</p>`;
    $(box).querySelectorAll('.gpick').forEach(btn => btn.addEventListener('click', () => answer({ a: a.letter, b: b.letter, x: +btn.dataset.x, g: +btn.dataset.g })));
  }
  function renderWeights() {
    const A = critAnalysis(), esc = App().esc;
    if (!A) { App().go(2); return; }
    const done = A.counts.asked + A.counts.inferred;
    $('mWBar').style.width = 100 * done / A.counts.pairs + '%';
    $('mWText').textContent = `${done} von ${A.counts.pairs} Paaren bestimmt`;
    $('mWUndo').disabled = !M().crit.length;
    $('mToItems').hidden = $('mReweigh').hidden = !A.complete;
    if (A.complete) {
      $('mWQuestion').innerHTML = `<h3>Rangfolge der Kriterien</h3><table class="rank"><thead><tr><th>Rang</th><th>Kriterium</th><th class="num">Gewicht</th><th></th></tr></thead><tbody>` +
        A.order.map(c => `<tr><td>${c.rank}.</td><td class="kw"><b>${c.letter}</b> · ${esc(c.label)}</td><td class="num">${c.weight} (${Math.round(100 * c.share)} %)</td><td class="barcell"><div class="bar" style="width:${100 * c.weight / A.n}%"></div></td></tr>`).join('') +
        '</tbody></table><p class="muted small">Das Gewicht folgt aus dem Rangplatz: Bei ' + A.n + ' Kriterien zählt das wichtigste ' + A.n + '-fach, das letzte einfach.</p>';
      return;
    }
    question('mWQuestion', A, GI, 'Gewichtung der Kriterien', 'Welches Kriterium ist wichtiger – und wie viel wichtiger?', '', a => { M().crit.push(a); App().go(3); });
  }
  function renderCompare() {
    const R = analyses(), esc = App().esc;
    if (!R.per) { App().go(R.C && R.C.complete ? 4 : R.C ? 3 : 2); return; }
    if (R.complete) { App().go(6); return; }
    const done = R.per.reduce((s, p) => s + p.A.counts.asked + p.A.counts.inferred, 0), pairs = R.per.reduce((s, p) => s + p.A.counts.pairs, 0);
    const k = R.per.findIndex(p => !p.A.complete), { c, A } = R.per[k];
    $('mProgBar').style.width = 100 * done / pairs + '%';
    $('mProgText').textContent = `Kriterium ${k + 1} von ${R.per.length} · ${done} von ${pairs} Paaren bestimmt`;
    $('mUndo').disabled = !Object.keys(M().per).length;
    question('mQuestion', A, GO, `Kriterium ${c.letter}: ${esc(c.label)}`, `Welches Item ist bei „${esc(c.label)}“ besser – und wie viel besser?`, ' Nur dieses Kriterium zählt hier.', a => {
      const m = M(); (m.per[c.letter] = m.per[c.letter] || []).push(a); m.log.push(c.letter); App().go(5);
    });
  }
  function undoWeight() { if (M().crit.pop()) App().go(3); }
  function undo() {
    const m = M();
    let d = m.log.pop();
    while (d && !(m.per[d] || []).length) d = m.log.pop();
    d = d || Object.keys(m.per).sort().pop();
    if (!d) return;
    m.per[d].pop();
    if (!m.per[d].length) delete m.per[d];
    App().go(5);
  }
  $('mWUndo').addEventListener('click', undoWeight);
  $('mUndo').addEventListener('click', undo);
  $('mBack2').addEventListener('click', () => App().go(2));
  $('mToItems').addEventListener('click', () => App().go(4));
  $('mBack4').addEventListener('click', () => App().go(4));
  document.addEventListener('keydown', e => {
    const st = App().step();
    if (App().mode() !== 'multi' || (st !== 3 && st !== 5) || !App().keysFree(e)) return;
    const b = document.querySelectorAll(`#mstep${st} .gpick`);
    if (b.length === 6 && /^[1-6]$/.test(e.key)) b[+e.key - 1].click();
    else if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); if (st === 3) undoWeight(); else undo(); }
  });

  // ---------- Schritt 6: Ergebnis ----------
  let scaleKey = '*'; // welcher Strahl gezeigt wird
  function headline(R) {
    const win = R.rows.filter(r => r.rank === 1).map(r => `„${r.label}“`).join(' und ');
    return `Rang 1: ${win} mit ${R.rows[0].points} von ${R.max} Punkten${win.includes('“ und „') ? ' (gleichauf)' : ''}.`;
  }
  function renderResult() {
    const R = analyses(), esc = App().esc;
    if (!R.complete) { App().go(5); return; }
    evaluate(R);
    $('mResTitle').textContent = M().title.trim() || 'Ergebnis';
    $('mSummary').innerHTML = `<p class="status ok">${esc(headline(R))}</p>`;
    const cell = (i, extra) => { const r = R.of(i), [bg] = colorOf(r.rank); return `<td><div class="mcell" style="background:${bg}80"><b>${r.letter}</b> · ${esc(r.label)}${extra ? `<small>${extra}</small>` : ''}</div></td>`; };
    $('mMatrix').innerHTML = '<thead><tr><th>Rang</th><th>Gesamtergebnis</th>' +
      R.per.map(p => `<th>${esc(p.c.label)}<small>Gewicht ${p.c.weight} (${Math.round(100 * p.c.share)} %)</small></th>`).join('') + '</tr></thead><tbody>' +
      R.rows.map((r, k) => `<tr><th>${k + 1}.</th>${cell(r.i, `${r.points} Punkte${r.rank !== k + 1 ? ` · Rang ${r.rank}` : ''}`)}${R.per.map(p => cell(p.list[k])).join('')}</tr>`).join('') + '</tbody>';
    if (!R.per.some(p => p.c.letter === scaleKey)) scaleKey = '*';
    $('mScalePick').innerHTML = [{ letter: '*', label: 'Gesamtergebnis' }, ...R.per.map(p => p.c)]
      .map(c => `<button type="button" class="mini${c.letter === scaleKey ? ' primary' : ''}" aria-pressed="${c.letter === scaleKey}" data-scale="${c.letter}">${esc(c.label)}</button>`).join('');
    const s = scale(R, scaleKey);
    $('mScale').innerHTML = App().scaleSvg(s.rows, s.max);
    $('mScaleNote').textContent = scaleKey === '*' ? 'Position = Punkte im Gesamtergebnis.' : 'Position = Skalenwert bei diesem Kriterium, aus den Stufen „etwas besser“ bis „viel besser“. Die Farben zeigen den Rang im Gesamtergebnis.';
  }
  $('mScalePick').addEventListener('click', e => { const b = e.target.closest('[data-scale]'); if (b) { scaleKey = b.dataset.scale; renderResult(); } });
  $('mEditCrit').addEventListener('click', () => App().go(2));
  $('mEditItems').addEventListener('click', () => App().go(4));
  $('mBack5').addEventListener('click', () => { if (confirm('Letzte Antwort zurücknehmen, um sie zu korrigieren?')) undo(); });

  // ---------- PDF ----------
  $('mPdf').addEventListener('click', () => {
    if (!window.jspdf) { alert('Die PDF-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen.'); return; }
    makePdf(evaluate(analyses()));
  });
  function makePdf(R) {
    const a = App(), T = a.pdfText, title = M().title.trim();
    const P = a.pdfNew(title || 'Entscheidung mit mehreren Kriterien'), { doc, PW, M: X } = P;
    const inf = `${R.items.length} Items  ·  ${R.per.length} Kriterien  ·  ${new Date().toLocaleDateString('de-DE')}`;
    const fit = (s, w) => { s = T(s); if (doc.getTextWidth(s) <= w) return s; while (doc.getTextWidth(s + '...') > w && s.length > 1) s = s.slice(0, -1); return s + '...'; };
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    P.header('Ergebnis', inf);
    const x0 = X + 10, cw = (PW - X - x0) / (R.per.length + 1), rh = 11;
    let y = 30;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(T(headline(R)), X, y); y += 10;
    doc.setFontSize(9);
    ['Gesamtergebnis', ...R.per.map(p => p.c.label)].forEach((h, j) => doc.text(fit(h, cw - 3), x0 + j * cw, y));
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(93, 104, 119);
    R.per.forEach((p, j) => doc.text(T(`Gewicht ${p.c.weight} (${Math.round(100 * p.c.share)} %)`), x0 + (j + 1) * cw, y + 4));
    y += 7;
    R.rows.forEach((r, k) => {
      doc.setTextColor(28, 36, 48); doc.setFontSize(9); doc.text(`${k + 1}.`, X, y + 6);
      [r.i, ...R.per.map(p => p.list[k])].forEach((i, j) => {
        const o = R.of(i), [bg] = colorOf(o.rank);
        doc.setFillColor(...rgb(bg).map(v => Math.round((v + 255) / 2))); // 50 % Deckkraft wie auf der Seite
        doc.rect(x0 + j * cw, y, cw - 1.5, rh - 1.5, 'F');
        doc.setTextColor(28, 36, 48);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        doc.text(fit(`${o.letter} · ${o.label}`, cw - 5), x0 + j * cw + 1.8, y + (j ? 6 : 4.4));
        doc.setFont('helvetica', 'normal');
        if (!j) { doc.setFontSize(7); doc.text(T(`${o.points} Punkte${o.rank !== k + 1 ? ` · Rang ${o.rank}` : ''}`), x0 + 1.8, y + 7.9); }
      });
      y += rh;
    });
    doc.setFontSize(8.5); doc.setTextColor(93, 104, 119);
    doc.text(T('Farbe = Rang im Gesamtergebnis. Punkte = Summe aus Gewicht des Kriteriums × Rangpunkte des Items (letzter Rang = 1 Punkt).'), X, y + 5);
    ['*', ...R.per.map(p => p.c.letter)].forEach(key => {
      const s = scale(R, key), p = R.per.find(q => q.c.letter === key);
      P.header(p ? `Strahl: ${p.c.label}` : 'Strahl: Gesamtergebnis', inf);
      a.pdfScale(P, s.rows, s.max, 34);
    });
    doc.save((title ? a.fileSlug(title) + '-' : '') + 'entscheidung.pdf');
  }

  // ---------- Schnittstelle ----------
  window.PVMulti = {
    blank, sanitize, isEmpty,
    render(step) {
      if (step === 2) { $('mTitle').value = M().title; fill('mCriteria', CRIT, M().criteria, 'Kriterium'); info(); }
      else if (step === 3) renderWeights();
      else if (step === 4) { fill('mItems', ITEM, M().items, 'Item'); info(); }
      else if (step === 5) renderCompare();
      else renderResult();
    },
    block(n) {
      if (n === 2) return null;
      const C = critAnalysis();
      if (!C) return 'Bitte zuerst mindestens zwei Kriterien erfassen.';
      if (n === 3) return null;
      if (!C.complete) return 'Bitte zuerst alle Kriterien vergleichen.';
      if (n === 4) return null;
      if (items().length < 2) return 'Bitte zuerst mindestens zwei Items erfassen.';
      return n === 5 || analyses().complete ? null : 'Bitte zuerst alle Vergleiche beantworten.';
    },
    complete: () => analyses().complete,
  };
})();
