if (window.PVBoot) window.PVBoot.file(13);
/*
 * Wochenplanung: berufliche und private Projekte einer Woche erfassen, in zwei Durchläufen
 * (Wichtigkeit, Dringlichkeit) abgestuft paarweise vergleichen, am Median in vier Bereiche
 * einteilen und während der Woche nachhalten.
 *
 * Die Daten liegen getrennt vom Paarvergleich unter eigenem Schlüssel im Browser, damit
 * nicht erledigte Projekte und die Tracking-Liste von Woche zu Woche erhalten bleiben.
 */
(function () {
  'use strict';

  const KEY = 'wochenplanung-v1';
  const MAXP = 20;
  const MAXWEEKS = 156; // so viele abgeschlossene Wochen bleiben im Verlauf (3 Jahre)
  const ABC = 'abcdefghijklmnopqrstuvwxyz';
  const $ = id => document.getElementById(id);
  const App = () => window.PVApp;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const fmtH = v => v == null || !isFinite(v) ? '–' : fmt(v) + ' h';
  const shorten = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

  // Farben: Magenta, Blau, Grau, Grün
  const QUADS = {
    1: { rgb: [233, 70, 115], name: 'Relativ wichtige und dringliche Projekte', short: 'Fokus',
      field: 'Das Feld des Fokus', q: 'Wie mache ich das am effektivsten?',
      text: 'Was kann ich vielleicht mit erledigen, wen kann ich mit einbeziehen, um die positive Wirkung zu verstärken?' },
    2: { rgb: [90, 128, 239], name: 'Dringliche, relativ weniger wichtige Projekte', short: 'Notwendigkeit',
      field: 'Das Feld der Notwendigkeit', q: 'Wie mache ich das am effizientesten?',
      text: 'Wie kann ich meinen eigenen Aufwand minimieren und dabei das Notwendige erfüllen?' },
    3: { rgb: [140, 148, 158], name: 'Relativ weniger dringliche und weniger wichtige Projekte', short: 'Abwägung',
      field: 'Das Feld der Abwägung', q: 'Worum geht es dabei für mich „eigentlich“?',
      text: 'Was kann ich am ehesten weglassen? Kann ich anders auf das Projekt schauen, um ihm mehr Bedeutung zu geben?' },
    4: { rgb: [76, 177, 97], name: 'Wichtige, relativ weniger dringliche Projekte', short: 'Wert',
      field: 'Das Feld des Wertes', q: 'Zumindest etwas davon in dieser Woche!',
      text: 'Wenn Projekte zu lange in diesem Feld bleiben, tauchen sie irgendwann im roten Bereich auf.' },
  };
  const DIMS = {
    imp: { name: 'Wichtigkeit', run: 1, q: 'Welches Projekt hat die höhere Wichtigkeit – und wie viel wichtiger?',
      hint: 'Relativer Nutzen für meine beruflichen und privaten Werte (Gesundheit, Familie, Freunde, Erfolg, Entwicklung).',
      g: { 3: 'viel wichtiger', 2: 'wichtiger', 1: 'etwas wichtiger' } },
    urg: { name: 'Dringlichkeit', run: 2, q: 'Welches Projekt hat die höhere Dringlichkeit – und wie viel dringender?',
      hint: 'Relativer Schaden, wenn es nicht in dieser Woche geschieht.',
      g: { 3: 'viel dringender', 2: 'dringender', 1: 'etwas dringender' } },
  };
  // wait: aus der letzten Woche übrig, aber (noch) nicht in diese Woche übernommen; zählt nirgends mit.
  const STATUS = ['open', 'done', 'more', 'moved', 'dropped', 'wait'];
  const STLABEL = { open: 'offen', done: 'erledigt wie geplant', more: 'erledigt mit mehr Zeit', moved: 'verschoben', dropped: 'gestrichen', wait: 'nicht übernommen' };
  const ACT_ST = { done: 'done', more: 'more', move: 'moved', drop: 'dropped' };
  // Wertbereiche, auf die Projekte einzahlen. Ihre Gewichtung entsteht aus einem eigenen,
  // abgestuften Paarvergleich und bleibt über die Wochen gespeichert.
  const VALUES = [
    { k: 'ges', n: 'Gesundheit' }, { k: 'fam', n: 'Familie' }, { k: 'fre', n: 'Freunde' },
    { k: 'erf', n: 'Erfolg' }, { k: 'ent', n: 'Entwicklung' },
  ];
  const VKEYS = VALUES.map(v => v.k);
  const VNAME = Object.fromEntries(VALUES.map(v => [v.k, v.n]));

  // ---------- Daten ----------
  const blank = () => ({ cur: null, plan: [], sel: null, weeks: [], backlog: [], tracking: [], values: { answers: [] }, snooze: null });
  let W = null; // wird unten geladen, sobald alle Hilfsfunktionen definiert sind
  let editId = null;

  function load() {
    try { const raw = localStorage.getItem(KEY); return raw ? sanitize(JSON.parse(raw)) : blank(); } catch (e) { return blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(W)); } catch (e) { /* ohne Speicher weiterarbeiten */ }
    try { if (window.PVSync) window.PVSync.touch(); } catch (e) { console.error('Abgleich:', e); } // darf die Bedienung nie aufhalten; // bei Anmeldung: Änderung ins Konto übernehmen
  }
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const isIsoDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  function cleanProject(p) {
    if (!p || typeof p !== 'object' || !str(p.label, 60).trim()) return null;
    const h = Number(p.hours);
    return {
      id: str(p.id, 40) || newId(), label: str(p.label, 60).trim(), desc: str(p.desc, 200),
      hours: isFinite(h) && h >= 0 ? Math.round(h * 10) / 10 : 0,
      kind: p.kind === 'private' ? 'private' : 'work',
      shifts: Math.max(0, parseInt(p.shifts, 10) || 0),
      values: Array.isArray(p.values) ? VKEYS.filter(k => p.values.includes(k)) : [],
    };
  }
  function cleanAnswers(a) {
    return Array.isArray(a) ? a.filter(x => x && typeof x.a === 'string' && typeof x.b === 'string' && (x.x === 0 || x.x === 1))
      .map(x => ({ a: x.a, b: x.b, x: x.x, g: [1, 2, 3].includes(x.g) ? x.g : 1 })) : [];
  }
  function sanitize(o) {
    const w = blank();
    if (!o || typeof o !== 'object') return w;
    if (o.values && Array.isArray(o.values.answers)) {
      w.values.answers = cleanAnswers(o.values.answers).filter(a => VKEYS.includes(a.a) && VKEYS.includes(a.b));
    }
    if (Array.isArray(o.backlog)) w.backlog = o.backlog.map(cleanProject).filter(Boolean);
    if (Array.isArray(o.tracking)) w.tracking = o.tracking.map(t => {
      const p = cleanProject(t);
      return p && isIsoDate(t.week) ? { ...p, result: t.result === 'more' ? 'more' : 'done', week: t.week } : null;
    }).filter(Boolean);
    w.cur = cleanWeek(o.cur, false);
    // Im Voraus geplante Wochen: je Woche eine, nie dieselbe wie die laufende
    if (Array.isArray(o.plan)) {
      const seen = new Set(w.cur ? [mondayIso(w.cur.start)] : []);
      o.plan.forEach(x => {
        const q = x && isIsoDate(x.start) ? cleanWeek(x, false) : null;
        if (q && !seen.has(mondayIso(q.start))) { seen.add(mondayIso(q.start)); w.plan.push(q); }
      });
    }
    w.sel = isIsoDate(o.sel) ? o.sel : null;
    // Abgeschlossene Wochen (Verlauf), neueste zuerst
    if (Array.isArray(o.weeks)) {
      w.weeks = o.weeks.map(x => cleanWeek(x, true)).filter(Boolean)
        .sort((a, b) => b.start.localeCompare(a.start) || String(b.closedAt).localeCompare(String(a.closedAt))).slice(0, MAXWEEKS);
    }
    w.snooze = isIsoDate(o.snooze) ? o.snooze : null; // Erinnerung zum Abschließen heute zurückgestellt
    // In eine Planung gehört nur, was für diese Woche eingetragen oder übernommen wurde (taken).
    // Ältere Programmversionen kannten das nicht und mischten Projekte früherer Wochen unter.
    [w.cur, ...w.plan].filter(Boolean).forEach(x => {
      const start = mondayIso(x.start), past = new Set(w.weeks.filter(v => mondayIso(v.start) < start).flatMap(v => v.projects.map(p => p.id)));
      x.projects.forEach(p => {
        if (p.status !== 'open' || p.taken) return;
        if (p.carried || past.has(p.id) || (!p.ahead && madeOn(p.id) < start)) Object.assign(p, { status: 'wait', carried: true, ahead: false });
        else p.taken = true;
      });
    });
    return w;
  }
  // Die Kennung enthält den Zeitpunkt des Eintragens (siehe newId).
  function madeOn(id) { return /^p[0-9a-z]{9,13}$/.test(id) ? iso(new Date(parseInt(id.slice(1, 9), 36))) : '9999'; }
  function cleanWeek(c, closed) {
    if (!c || typeof c !== 'object') return null;
    if (closed && !isIsoDate(c.start)) return null;
    return {
      start: isIsoDate(c.start) ? c.start : defaultStart(),
      hours: isFinite(Number(c.hours)) && c.hours !== null && c.hours !== '' ? Math.max(0, Math.round(Number(c.hours) * 10) / 10) : null,
      projects: (Array.isArray(c.projects) ? c.projects : []).map(p => {
        const q = cleanProject(p);
        return q && { ...q, ahead: !!p.ahead, carried: !!p.carried, taken: !!p.taken, keep: !!p.keep, status: STATUS.includes(p.status) ? p.status : 'open' };
      }).filter(Boolean),
      imp: cleanAnswers(c.imp), urg: cleanAnswers(c.urg),
      log: Array.isArray(c.log) ? c.log.filter(d => d === 'imp' || d === 'urg') : [],
      ...(closed ? { closedAt: typeof c.closedAt === 'string' && !isNaN(Date.parse(c.closedAt)) ? c.closedAt : new Date().toISOString() } : {}),
    };
  }
  // Stammdaten eines Projekts (für Übernahme in die nächste Woche und Tracking).
  const base = p => ({ id: p.id, label: p.label, hours: p.hours, desc: p.desc, kind: p.kind, shifts: p.shifts, values: p.values.slice() });
  function newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- Datum ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
  // Freitag bis Sonntag wird in der Regel schon die kommende Woche geplant.
  function defaultStart() { const t = new Date(), m = mondayOf(t); if ((t.getDay() + 6) % 7 >= 4) m.setDate(m.getDate() + 7); return iso(m); }
  function isoWeek(d) {
    const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
    return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  }
  const dm = d => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
  function weekLabel(s) {
    const d = parseIso(mondayIso(s)), e = new Date(d); e.setDate(e.getDate() + 6);
    return `KW ${isoWeek(d)} · ${dm(d)}–${dm(e)}${e.getFullYear()}`;
  }
  const mondayIso = s => iso(mondayOf(parseIso(s)));

  function parseHours(v) {
    const t = String(v == null ? '' : v).trim().replace(',', '.');
    if (!t) return null;
    if (!/^\d*\.?\d*$/.test(t)) return NaN;
    const h = parseFloat(t);
    return isFinite(h) && h >= 0 && h <= 168 ? Math.round(h * 10) / 10 : NaN;
  }

  // Erst hier laden: load() braucht die oben als const definierten Helfer (Datum, Text).
  // Vorher aufgerufen, scheiterte es still und die gespeicherte Planung ging bei jedem Neuladen verloren.
  W = load();

  // ---------- Woche ----------
  // Abgeschlossene Woche, die gerade angesehen oder bearbeitet wird (wird nicht gespeichert).
  let viewing = null;
  // Jede Woche hat ihre eigenen Projekte: W.cur ist die laufende Planung (die als nächste
  // abzuschließende Woche), W.plan sind weitere, im Voraus geplante Wochen. W.sel ist die im
  // Wochenwähler gewählte Woche (null = W.cur). Die Auswahl verschiebt keine Projekte.
  const wk = w => mondayIso(w.start);
  const thisMonday = () => iso(mondayOf(new Date()));
  const blankWeek = start => ({ start, hours: null, imp: [], urg: [], log: [], projects: [] });
  const findOpen = key => [W.cur, ...W.plan].find(w => w && wk(w) === key) || null;
  function prunePlan() { W.plan = W.plan.filter(w => w.projects.length || (!isOver(w) && (w.hours != null || wk(w) === W.sel))); }
  function nextStart() {
    // Neue Woche: nie in oder vor einer bereits abgeschlossenen Woche beginnen.
    let st = defaultStart();
    const last = W.weeks.length ? mondayIso(W.weeks[0].start) : null;
    // Nach dem Abschluss einer abgelaufenen Woche geht es mit der heutigen weiter, auch freitags bis sonntags.
    if (last && last < thisMonday()) st = thisMonday();
    if (last && st <= last) st = iso(shiftDays(last, 7));
    return st;
  }
  const waiting = b => ({ ...base(b), shifts: b.shifts, carried: true, keep: false, status: 'wait' });
  function openWeek() {
    dropStaleEmpty();
    if (W.sel && W.sel < thisMonday() && !(W.cur && wk(W.cur) === W.sel)) W.sel = null;
    if (!W.cur) {
      // Nächste Woche: eine fällige Vorausplanung wird zur laufenden Woche, sonst eine neue.
      // Nicht erledigte Projekte der Vorwoche liegen zum Übernehmen bereit.
      const st = nextStart();
      const due = W.plan.filter(w => w.projects.length && wk(w) <= st).sort((a, b) => a.start.localeCompare(b.start))[0];
      const w = due || W.plan.find(x => wk(x) === st) || blankWeek(st);
      W.plan = W.plan.filter(x => x !== w);
      w.projects = W.backlog.map(waiting).concat(w.projects);
      W.backlog = []; W.cur = w;
      if (W.sel === wk(w)) W.sel = null;
      save();
    }
    return W.cur;
  }
  function cur() {
    if (viewing) return viewing;
    const base = openWeek();
    if (!W.sel || W.sel === wk(base)) return base;
    let w = findOpen(W.sel);
    if (!w) { w = blankWeek(W.sel); W.plan.push(w); }
    return w;
  }
  // „Laufende Woche“ heißt für die Person immer: die heutige Kalenderwoche. W.cur kann davon abweichen
  // (z. B. freitags schon die kommende Woche). Nur wenn die heutige Woche abgeschlossen ist, führt der
  // Weg zur nächsten offenen Woche; dann sagt das auch die Beschriftung.
  const liveClosed = () => W.weeks.some(w => wk(w) === thisMonday());
  const liveLabel = () => {
    if (!liveClosed()) return `Zur laufenden Woche (KW ${isoWeek(mondayOf(new Date()))})`;
    return W.cur ? `Zur nächsten offenen Woche (KW ${kwOf(W.cur)})` : 'Zur nächsten offenen Woche';
  };
  function goLive() {
    viewing = null; editId = null;
    const base = openWeek(), key = thisMonday();
    W.sel = liveClosed() || wk(base) === key ? null : key;
    prunePlan();
  }
  // Wird in eine Woche vor der laufenden etwas eingetragen, ist sie ab dann die laufende.
  function makeActive(w) {
    const old = W.cur;
    const carried = old.projects.filter(p => p.status === 'wait');
    old.projects = old.projects.filter(p => !carried.includes(p));
    old.projects.forEach(p => { if (!p.carried) p.ahead = true; });
    w.projects = carried.concat(w.projects);
    W.plan = W.plan.filter(x => x !== w);
    if (old.projects.length || old.hours != null) W.plan.push(old);
    W.cur = w; W.sel = null;
  }
  // wie cur(), legt aber keine neue Woche an
  const peek = () => viewing || (W.sel && findOpen(W.sel)) || W.cur;
  const active = () => cur().projects.filter(p => p.status === 'open');
  // Für Vergleiche, Median und Matrix zählt nur, was in dieser Woche ansteht oder in ihr erledigt wurde.
  // Gestrichenes, Verschobenes und nicht Übernommenes zählt nicht. (In abgeschlossenen Wochen steht
  // „moved“ mit keep für: war geplant, blieb offen.)
  const included = () => cur().projects.filter(p => p.status === 'open' || (p.keep && (p.status === 'done' || p.status === 'more' || (viewing && p.status === 'moved'))));
  const sumHours = list => Math.round(list.reduce((s, p) => s + (p.hours || 0), 0) * 10) / 10;
  // Projekte, die zur Planung einer (abgeschlossenen) Woche gehörten. Gestrichene,
  // verschobene und nicht übernommene Projekte zählen nicht dazu.
  const plannedOf = w => w.projects.filter(p => ['open', 'done', 'more'].includes(p.status) || (p.status === 'moved' && p.keep));
  const inShown = r => viewing ? true : r.p.status === 'open';

  // ---------- Wochenende, Erinnerung, Verlauf ----------
  const todayIso = () => iso(new Date());
  const kwOf = w => isoWeek(parseIso(mondayIso(w.start)));
  const isOver = w => todayIso() >= iso(shiftDays(mondayIso(w.start), 7)); // ab Montag der Folgewoche
  const notBegun = w => mondayIso(w.start) > thisMonday();
  const overdueWeek = () => (W.cur && W.cur.projects.length && isOver(W.cur)) ? W.cur : null;
  const dtx = s => new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  // Eine vergangene Woche ohne eigene Planung ist nichts zum Abschließen: beim nächsten Planen neu
  // beginnen. Nicht Übernommenes wartet weiter.
  function dropStaleEmpty() {
    if (!W.cur || !isOver(W.cur) || W.cur.projects.some(p => p.status !== 'wait')) return;
    W.cur.projects.forEach(p => W.backlog.push({ ...base(p), shifts: p.shifts + 1 }));
    W.cur = null;
  }

  // Wurde ein Projekt aus einer abgeschlossenen Woche weitergegeben (verschoben)? Dann bearbeitet man es
  // dort, wo es jetzt liegt. Sonst gäbe es zwei Kopien mit widersprüchlichem Stand.
  function laterInstance(p, c) {
    if (W.backlog.some(b => b.id === p.id)) return { kw: null };
    const later = W.weeks.filter(w => w !== c && w.start > c.start).concat([W.cur, ...W.plan].filter(w => w && w !== c && w.start > c.start));
    const w = later.filter(x => x.projects.some(q => q.id === p.id)).sort((a, b) => a.start.localeCompare(b.start))[0];
    return w ? { kw: kwOf(w) } : null;
  }
  function closedActs(p, c) {
    if (laterInstance(p, c)) return [];
    return Object.keys(ACT_ST).filter(a => ACT_ST[a] !== p.status);
  }
  function closedNote(p, c) {
    const li = laterInstance(p, c);
    return STLABEL[p.status] + (li ? (li.kw ? ` · in KW ${li.kw} übernommen` : ' · wartet auf die nächste Woche') : '');
  }
  // Ein Projekt in einer abgeschlossenen Woche auf einen neuen Stand setzen.
  function setClosedStatus(p, c, st) {
    const was = p.status;
    W.tracking = W.tracking.filter(t => !(t.id === p.id && t.week === c.start));
    p.status = st;
    if (st === 'done' || st === 'more') W.tracking.push({ ...base(p), result: st, week: c.start });
    if (st === 'moved' && was !== 'moved') {
      // wieder verschoben: in der aktuellen Woche bzw. der nächsten Planung wieder aufnehmen
      const copy = { ...base(p), shifts: p.shifts + 1 };
      if (W.cur) W.cur.projects.push(waiting(copy));
      else W.backlog.push(copy);
    }
  }

  // Erledigtes bleibt in der Auswertung, solange es mit allen verglichen ist (die übrigen Positionen
  // bleiben dann stabil). Kommt danach Neues dazu, wird nicht mehr nach Erledigtem gefragt.
  function analyses() {
    const all = included(), rest = all.filter(p => p.status !== 'done' && p.status !== 'more');
    const R = analyse(all);
    return R.complete || rest.length === all.length ? R : analyse(rest);
  }
  function analyse(inc) {
    const c = cur();
    const letter = {};
    inc.forEach((p, k) => { letter[p.id] = k < ABC.length ? ABC[k] : String(k + 1); });
    const items = inc.map(p => ({ letter: letter[p.id], label: p.label }));
    if (inc.length < 2) return { inc, letter, imp: null, urg: null, complete: false };
    // Antworten zu herausgenommenen Projekten: entfernen, die Schlüsse daraus behalten.
    const out = c.projects.filter(p => !inc.includes(p)).map(p => p.id);
    const conv = list => PV.without(list, out).map(a => ({ a: letter[a.a], b: letter[a.b], x: a.x, g: a.g, derived: a.derived })).filter(a => a.a && a.b);
    const imp = PV.analyze(items, conv(c.imp), 1, false, true);
    const urg = PV.analyze(items, conv(c.urg), 1, false, true);
    return { inc, letter, imp, urg, complete: imp.complete && urg.complete };
  }

  // Aufteilung am Median. Bei ungerader Anzahl kommt das mittlere Projekt in die Hälfte,
  // deren Nachbar ihm auf der Skala näher liegt (bei Gleichstand nach oben).
  function splitHalf(v) {
    const n = v.length, ord = [...v.keys()].sort((a, b) => v[b] - v[a] || a - b);
    const sorted = ord.map(i => v[i]);
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    let k = n >> 1;
    if (n % 2) { const up = sorted[k - 1] - sorted[k], dn = sorted[k] - sorted[k + 1]; if (up <= dn) k++; }
    const high = new Array(n).fill(false);
    ord.slice(0, k).forEach(i => { high[i] = true; });
    const t = (sorted[k - 1] + sorted[k]) / 2, max = sorted[0], min = sorted[n - 1];
    // Position 0…1 auf der Achse; die Grenze zwischen den Hälften liegt immer bei 0,5.
    const pos = x => x >= t ? 0.5 + 0.5 * (max > t ? (x - t) / (max - t) : 0) : 0.5 * (t > min ? (x - min) / (t - min) : 0);
    return { high, median, pos: v.map(pos) };
  }

  function classify(R) {
    const si = splitHalf(R.imp.points), su = splitHalf(R.urg.points);
    const rows = R.inc.map((p, k) => {
      const hi = si.high[k], hu = su.high[k];
      return { p, k, letter: R.letter[p.id], imp: R.imp.points[k], urg: R.urg.points[k],
        pi: si.pos[k], pu: su.pos[k], q: hi && hu ? 1 : hu ? 2 : hi ? 4 : 3 };
    });
    const sortKey = { 1: r => r.pi + r.pu, 2: r => r.pu * 2 + r.pi, 3: r => r.pi + r.pu, 4: r => r.pi * 2 + r.pu };
    const groups = {};
    [1, 2, 3, 4].forEach(q => { groups[q] = rows.filter(r => r.q === q).sort((a, b) => sortKey[q](b) - sortKey[q](a)); });
    return { rows, groups, medImp: si.median, medUrg: su.median };
  }

  // ---------- Wertbereiche ----------
  let valuesRun = false; // Gewichtung wird gerade abgefragt
  const valueAnalysis = () => PV.analyze(VALUES.map(v => ({ letter: v.k, label: v.n })), W.values.answers, 1, false, true);
  // Gewichte in Prozent (Summe 100). Skalenwert + 1, damit auch der niedrigste Bereich zählt.
  function weights() {
    if (!W.values.answers.length) return null;
    const A = valueAnalysis();
    if (!A.complete) return null;
    const raw = A.points.map(v => v + 1), sum = raw.reduce((a, b) => a + b, 0);
    const w = {};
    VALUES.forEach((v, i) => { w[v.k] = 100 * raw[i] / sum; });
    return w;
  }
  // Wertgewicht eines Projekts = Summe der Gewichte seiner Wertbereiche (0–100 %).
  function projWeight(p, w) {
    w = w === undefined ? weights() : w;
    return w && p.values.length ? p.values.reduce((s, k) => s + w[k], 0) : null;
  }
  const pctTxt = v => Math.round(v) + ' %';
  function valueChecks(name, sel) {
    return `<span class="vchecks" role="group" aria-label="Wertbereiche">${VALUES.map(v =>
      `<label><input type="checkbox" name="${name}" value="${v.k}" ${sel.includes(v.k) ? 'checked' : ''}> ${v.n}</label>`).join('')}</span>`;
  }
  const readChecks = (root, name) => [...root.querySelectorAll(`input[name=${name}]:checked`)].map(i => i.value);

  function renderValues() {
    const box = $('wValues'), w = weights();
    if (valuesRun) $('wValBox').open = true;
    $('wTags').hidden = isOver(cur()) || !(w || cur().projects.some(p => p.values.length)); // ohne Gewichtung nicht nötig
    if (valuesRun) {
      const A = valueAnalysis();
      if (A.complete) { valuesRun = false; save(); renderPlan(); return; }
      const q = A.next, a = VALUES[q.i], b = VALUES[q.j];
      const G = { 3: 'viel wichtiger', 2: 'wichtiger', 1: 'etwas wichtiger' };
      const side = (v, order) => `<div class="gcol"><div class="gitem small-item"><span class="pl">${v.n}</span></div><div class="gbtns">` +
        order.map(g => `<button class="gpick s${g}" data-vside="${v === a ? 1 : 0}" data-g="${g}"><span>${G[g]}</span></button>`).join('') + '</div></div>';
      box.innerHTML = `<p class="q-title">Welcher Wertbereich ist mir wichtiger – und wie viel wichtiger?</p>
        <p class="hint">Frage ${W.values.answers.length + 1} · ${A.counts.asked + A.counts.inferred} von ${A.counts.pairs} Paaren bestimmt</p>
        <div class="gduel">${side(a, [3, 2, 1])}${side(b, [1, 2, 3])}</div>
        <p class="center"><button class="mini" data-vact="undo" ${W.values.answers.length ? '' : 'disabled'}>Letzte Antwort zurücknehmen</button>
        <button class="mini" data-vact="cancel">Abbrechen</button></p>`;
      box.querySelectorAll('.gpick').forEach(btn => btn.addEventListener('click', () => {
        W.values.answers.push({ a: a.k, b: b.k, x: +btn.dataset.vside, g: +btn.dataset.g });
        save(); renderValues();
      }));
      return;
    }
    if (!w) {
      $('wValSum').textContent = 'gewichten (optional)';
      box.innerHTML = `<p class="muted small">Gewichten Sie einmalig die Wertbereiche ${VALUES.map(v => v.n).join(', ')} (höchstens 10 Vergleiche). Ordnen Sie danach jedem Projekt die Wertbereiche zu, auf die es einzahlt: Beim Vergleich der Wichtigkeit zeigt die App dann einen Vorschlag, und das Ergebnis vergleicht Gewichtung und geplante Zeit.</p>
        <button class="primary mini" data-vact="start">Wertbereiche gewichten</button>`;
      return;
    }
    $('wValSum').textContent = '· ' + VALUES.slice().sort((x, y) => w[y.k] - w[x.k]).map(v => `${v.n} ${pctTxt(w[v.k])}`).join(', ');
    box.innerHTML = valueBarsHtml(w) + `<p><button class="mini" data-vact="restart">Neu gewichten</button></p>`;
  }
  function valueBarsHtml(w) {
    const max = Math.max(...VKEYS.map(k => w[k]));
    return '<div class="vbars">' + VALUES.slice().sort((x, y) => w[y.k] - w[x.k]).map(v =>
      `<div class="vbar"><span class="vn">${v.n}</span><span class="vtrack"><span style="width:${100 * w[v.k] / max}%"></span></span><span class="vp">${pctTxt(w[v.k])}</span></div>`).join('') + '</div>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-vact]');
    if (!b) return;
    const act = b.dataset.vact;
    if (act === 'start') { valuesRun = true; }
    else if (act === 'restart') { if (!confirm('Wertbereiche neu gewichten? Die bisherige Gewichtung wird ersetzt.')) return; W.values.answers = []; valuesRun = true; }
    else if (act === 'undo') { W.values.answers.pop(); }
    else if (act === 'cancel') { valuesRun = false; }
    save(); renderValues();
  });

  // Bilanz: Gewicht der Wertbereiche vs. Anteil der geplanten Zeit (Stunden eines Projekts
  // werden gleichmäßig auf seine Wertbereiche verteilt).
  function valueBalance(list, w) {
    const hrs = Object.fromEntries(VKEYS.map(k => [k, 0]));
    let none = 0;
    list.forEach(p => { if (p.values.length) p.values.forEach(k => { hrs[k] += p.hours / p.values.length; }); else none += p.hours; });
    const tot = VKEYS.reduce((s, k) => s + hrs[k], 0);
    return { rows: VALUES.map(v => ({ ...v, w: w ? w[v.k] : null, h: hrs[v.k], share: tot ? 100 * hrs[v.k] / tot : 0 })), none, tot };
  }
  function balanceHtml(list) {
    const w = weights(), B = valueBalance(list, w);
    if (!w && !B.tot) return '<p class="muted small">Noch keine Wertbereiche gewichtet und keinem Projekt zugeordnet.</p>';
    const rows = B.rows.slice().sort((x, y) => (y.w || 0) - (x.w || 0) || y.share - x.share);
    return `<div class="scroll"><table class="rank vbal"><thead><tr><th>Wertbereich</th><th class="num">Gewicht</th><th class="num">geplante Zeit</th><th class="num">Zeitanteil</th><th>Gewicht <span class="lg lg-w"></span> · Zeitanteil <span class="lg lg-t"></span></th></tr></thead><tbody>` +
      rows.map(r => `<tr><td>${r.n}</td><td class="num">${r.w == null ? '–' : pctTxt(r.w)}</td><td class="num">${fmtH(r.h)}</td><td class="num">${B.tot ? pctTxt(r.share) : '–'}</td>
        <td class="barcell"><div class="bar bw" style="width:${r.w || 0}%"></div><div class="bar bt" style="width:${r.share}%"></div></td></tr>`).join('') +
      `</tbody></table></div><p class="muted small">Stunden eines Projekts werden gleichmäßig auf seine Wertbereiche verteilt.${B.none ? ` ${fmtH(B.none)} ohne Wertbereich sind nicht enthalten.` : ''}${w ? '' : ' Für den Vergleich mit der Gewichtung zuerst die Wertbereiche gewichten.'}</p>`;
  }

  // ---------- Bausteine ----------
  function totalHtml(planned, extra) {
    const c = cur(), avail = c.hours;
    const sum = Math.round((planned + (extra || 0)) * 10) / 10;
    if (!avail) return `<div class="tot none"><b>${fmtH(sum)}</b> geplant · Bitte die verfügbare Gesamtzeit eingeben.</div>`;
    const r = sum / avail, cls = r >= 1 ? 'red' : r >= 0.8 ? 'yellow' : 'green';
    return `<div class="tot ${cls}"><b>${fmtH(sum)}</b> von ${fmtH(avail)} geplant (${Math.round(100 * r)} %)` +
      (extra ? ' <small>inkl. aktueller Eingabe</small>' : '') +
      (cls === 'red' ? ' · Bitte Projekte anpassen, verschieben oder streichen.' : '') + '</div>';
  }
  const totalClass = sum => { const a = cur().hours; if (!a) return ''; const r = sum / a; return r >= 1 ? 'red' : r >= 0.8 ? 'yellow' : 'green'; };

  const ACTS = {
    take: 'übernehmen', edit: 'ändern', move: 'verschieben', drop: 'streichen', restore: 'zurückholen',
    done: 'erledigt wie geplant', more: 'erledigt mit mehr Zeit', reopen: 'zurücknehmen',
  };
  function valuesTag(p) {
    if (!p.values.length) return '';
    const pw = projWeight(p);
    return `<span class="pvals" title="Wertbereiche${pw == null ? '' : ' · Wertgewicht ' + pctTxt(pw)}">${p.values.map(k => VNAME[k]).join(' · ')}${pw == null ? '' : ` <b>${pctTxt(pw)}</b>`}</span>`;
  }
  function rowHtml(p, acts, o) {
    o = o || {};
    const priv = p.kind === 'private';
    if (editId === p.id) {
      return `<div class="prow editing" data-id="${p.id}">
        <div class="pedit">
          <input type="text" class="eLabel" maxlength="60" value="${esc(p.label)}" aria-label="Stichwort">
          <input type="text" class="eHours" inputmode="decimal" value="${fmt(p.hours)}" aria-label="Dauer in Stunden">
          <input type="text" class="eDesc" maxlength="200" value="${esc(p.desc)}" placeholder="Kurze Beschreibung" aria-label="Kurze Beschreibung">
          <span class="kind"><label><input type="radio" name="eKind" value="work" ${priv ? '' : 'checked'}> beruflich</label><label><input type="radio" name="eKind" value="private" ${priv ? 'checked' : ''}> <i>privat</i></label></span>
          ${valueChecks('eVal', p.values)}
        </div>
        <div class="pacts"><button class="mini primary" data-act="save">Speichern</button><button class="mini" data-act="cancel">Abbrechen</button></div>
        <p class="err left eErr"></p>
      </div>`;
    }
    return `<div class="prow${priv ? ' priv' : ''}${o.q ? ' q' + o.q : ''}${o.muted ? ' muted-row' : ''}" data-id="${p.id}">
      <div class="pmain">
        ${o.letter ? `<span class="pltr">${o.letter}</span>` : ''}<span class="pl">${esc(p.label)}</span>
        <span class="ptag">${priv ? 'privat' : 'beruflich'}</span>
        ${p.shifts ? `<span class="pshift" title="Anzahl der bisherigen Verschiebungen">${p.shifts}× verschoben</span>` : ''}
        ${o.note ? `<span class="ptag">${o.note}</span>` : ''}
        ${valuesTag(p)}
        ${p.desc ? `<div class="pdesc">${esc(p.desc)}</div>` : ''}
      </div>
      <div class="phours">${fmtH(p.hours)}</div>
      <div class="pacts">${acts.map(a => `<button class="mini${a === 'take' ? ' primary' : a === 'done' ? ' ok' : a === 'more' ? ' more' : ''}" data-act="${a}">${ACTS[a]}</button>`).join('')}</div>
    </div>`;
  }

  // acts: Liste von Aktionen oder Funktion (Projekt) -> Liste. opt.all: alle Projekte statt nur offener,
  // opt.note: Funktion (Projekt) -> Hinweistext.
  function groupsHtml(cls, acts, opt) {
    opt = opt || {};
    const actsOf = p => typeof acts === 'function' ? acts(p) : acts;
    const want = r => opt.all || r.p.status === 'open';
    const open = cls.rows.filter(r => r.p.status === 'open');
    return [1, 2, 3, 4].map(q => {
      const Q = QUADS[q], list = cls.groups[q].filter(want);
      return `<div class="qgroup q${q}">
        <div class="qhead"><span class="qnum">${q}</span><span class="qname">${Q.name}</span>
          <span class="qsum">${list.length} · ${fmtH(sumHours(list.map(r => r.p)))}</span>
          <button class="ibtn" data-info="${q}" aria-expanded="false" title="Hinweise zum weiteren Vorgehen">i</button></div>
        <div class="qinfo" hidden><b>${Q.q}</b> <span class="muted">(${Q.field})</span><br>${Q.text}</div>
        ${list.length ? list.map(r => rowHtml(r.p, actsOf(r.p), { q, letter: r.letter, note: opt.note ? opt.note(r.p) : undefined })).join('') : '<p class="muted small empty">Keine Projekte in diesem Bereich.</p>'}
      </div>`;
    }).join('') + (opt.all || open.length ? '' : '<p class="muted">Alle Projekte dieser Woche sind bearbeitet.</p>');
  }
  // Ohne Priorisierung (Vergleiche nicht abgeschlossen): eine schlichte Liste.
  function flatHtml(list, acts, noteFn, emptyMsg) {
    const actsOf = p => typeof acts === 'function' ? acts(p) : acts;
    return list.length ? list.map(p => rowHtml(p, actsOf(p), { note: noteFn ? noteFn(p) : undefined })).join('')
      : `<p class="muted">${emptyMsg || 'Keine Projekte.'}</p>`;
  }

  // Geplant, aber nicht mit allen übrigen verglichen (z. B. erledigt, bevor Neues dazukam)
  const restHtml = (list, R, acts, noteFn) => { const l = list.filter(p => !R.inc.includes(p)); return l.length ? `<div class="parked"><h4>Ohne Priorisierung</h4>${flatHtml(l, acts, noteFn)}</div>` : ''; };

  function parkedHtml(title, list, acts, noteFn) {
    if (!list.length) return '';
    const actsOf = p => typeof acts === 'function' ? acts(p) : acts;
    return `<div class="parked"><h4>${title}</h4>${list.map(p => rowHtml(p, actsOf(p), { muted: true,
      note: noteFn ? noteFn(p) : p.status === 'moved' ? 'auf nächste Woche verschoben' : p.status === 'dropped' ? 'gestrichen' : p.status === 'more' ? 'erledigt mit mehr Zeit' : 'erledigt wie geplant' })).join('')}</div>`;
  }

  function trackingHtml() {
    const ref = [iso(mondayOf(new Date())), W.cur ? mondayIso(W.cur.start) : ''].sort().pop();
    const cut = parseIso(ref); cut.setDate(cut.getDate() - 21);
    const list = W.tracking.filter(t => mondayIso(t.week) >= iso(cut));
    if (!list.length) return '<p class="muted small">Noch keine erledigten Projekte in den letzten vier Wochen.</p>';
    const weeks = [...new Set(list.map(t => mondayIso(t.week)))].sort().reverse();
    return weeks.map(wk => {
      const rows = list.filter(t => mondayIso(t.week) === wk);
      return `<div class="twk"><h4>${weekLabel(wk)} <span class="muted small">· ${rows.length} erledigt · ${fmtH(sumHours(rows))}</span></h4>
        <div class="scroll"><table class="rank track"><thead><tr><th>Projekt</th><th class="num">Dauer</th><th class="num">Verschiebungen</th><th>Ergebnis</th></tr></thead><tbody>` +
        rows.map(t => `<tr class="${t.result === 'more' ? 'tmore' : ''}${t.kind === 'private' ? ' priv' : ''}"><td class="kw"><span class="pl">${esc(t.label)}</span>${t.desc ? `<div class="pdesc">${esc(t.desc)}</div>` : ''}</td><td class="num">${fmtH(t.hours)}</td><td class="num">${t.shifts}</td><td>${t.result === 'more' ? 'mit mehr Zeit' : 'wie geplant'}</td></tr>`).join('') +
        '</tbody></table></div></div>';
    }).join('') + '<p class="muted small"><span class="swatch tmore-sw"></span>mit mehr Zeit erledigt</p>';
  }

  // ---------- Schritt W2: Projekte erfassen ----------
  function renderPlan() {
    const c = cur(), over = isOver(c), planned = !over; // in einer abgelaufenen Woche wird nichts Neues geplant
    $('wPlanTitle').textContent = over ? `Letzte Wochenplanung (KW ${kwOf(c)}, abgelaufen)` : 'Aktuelle Wochenplanung';
    updateNotices();
    renderWeekPick();
    if (!$('aValues').children.length) $('aValues').innerHTML = valueChecks('aVal', []);
    if (document.activeElement !== $('wHours')) $('wHours').value = c.hours == null ? '' : fmt(c.hours);
    const mine = c.projects.filter(p => p.status === 'open' && (p.ahead || p.carried));
    const left = c.projects.filter(p => p.status === 'wait');
    const fresh = c.projects.filter(p => p.status === 'open' && !p.ahead && !p.carried);
    const planActs = planned ? ['edit', 'move', 'drop'] : [];
    document.querySelectorAll('#wstep2 .w-new').forEach(el => { el.hidden = over; });
    renderValues();
    $('wAheadBox').hidden = !mine.length;
    $('wAhead').innerHTML = mine.map(p => rowHtml(p, planActs)).join('');
    $('wCarriedBox').hidden = !left.length;
    $('wTakeAll').hidden = !planned || left.length < 2;
    $('wCarried').innerHTML = left.map(p => rowHtml(p, planned ? ['take', 'edit', 'drop'] : [])).join('');
    $('wList').innerHTML = fresh.length ? fresh.map(p => rowHtml(p, planActs)).join('') : '';
    $('wParked').innerHTML = parkedHtml('Verschoben oder gestrichen', c.projects.filter(p => p.status === 'moved' || p.status === 'dropped'), planned ? ['restore'] : []);
    $('wTrack2').innerHTML = trackingHtml();
    planInfo();
  }
  function planInfo() {
    const n = active().length;
    const pending = parseHours($('aHours').value);
    const extra = $('aLabel').value.trim() && isFinite(pending) && pending ? pending : 0;
    $('wTotal').innerHTML = totalHtml(sumHours(active()), extra);
    const pairs = n * (n - 1) / 2;
    $('wInfo').textContent = n < 2 ? 'Mindestens zwei Projekte erfassen.'
      : n > MAXP ? `${n} Projekte – bitte auf höchstens ${MAXP} reduzieren (verschieben oder streichen).`
      : `${n} von maximal ${MAXP} Projekten · je Durchlauf ${pairs} mögliche Paare, durch Ableitung werden meist deutlich weniger abgefragt.`;
    App().block('wToCompare', n < 2 ? 'Bitte mindestens zwei Projekte für diese Woche eintragen oder übernehmen.' : n > MAXP ? `Bitte auf höchstens ${MAXP} Projekte reduzieren.` : '');
    App().block('aAdd', n >= MAXP ? `Höchstens ${MAXP} Projekte je Woche.` : '');
    App().startButtons('wToCompare', 'wAgain', !isOver(cur()) && n > 1 && analyses().complete);
  }
  function addProject() {
    const label = $('aLabel').value.trim(), h = parseHours($('aHours').value);
    let err = '';
    if (isOver(cur())) return;
    if (!label) err = 'Bitte ein Stichwort eingeben.';
    else if (h == null || !isFinite(h) || h <= 0) err = 'Bitte die Dauer in Stunden angeben (z. B. 1,5).';
    else if (active().length >= MAXP) err = `Höchstens ${MAXP} Projekte.`;
    $('aErr').textContent = err;
    if (err) return;
    const kind = document.querySelector('input[name=aKind]:checked').value;
    const values = readChecks(document, 'aVal');
    const c = cur(), ahead = c !== W.cur && wk(c) > wk(W.cur);
    c.projects.push({ id: newId(), label, hours: h, desc: $('aDesc').value.trim(), kind, values, shifts: 0, ahead, taken: true, carried: false, keep: false, status: 'open' });
    if (c !== W.cur && wk(c) < wk(W.cur)) makeActive(c);
    document.querySelectorAll('input[name=aVal]').forEach(i => { i.checked = false; });
    save();
    $('aLabel').value = ''; $('aHours').value = ''; $('aDesc').value = '';
    renderPlan();
    $('aLabel').focus();
  }
  $('wTakeAll').addEventListener('click', () => {
    const left = cur().projects.filter(p => p.status === 'wait'), room = MAXP - active().length;
    left.slice(0, room).forEach(p => { p.status = 'open'; p.taken = true; });
    if (left.length > room) App().toast(`Höchstens ${MAXP} Projekte. ${left.length - room} bleiben stehen.`);
    save(); App().go(2);
  });
  $('aAdd').addEventListener('click', addProject);
  ['aLabel', 'aHours', 'aDesc'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') addProject(); }));
  ['aLabel', 'aHours'].forEach(id => $(id).addEventListener('input', () => { $('aErr').textContent = ''; planInfo(); }));
  $('wHours').addEventListener('input', e => {
    const h = parseHours(e.target.value);
    if (h === null || isFinite(h)) { cur().hours = h; save(); planInfo(); }
  });
  // Nur das Feld neu formatieren; ein komplettes Neuzeichnen würde den gerade angeklickten Button ersetzen.
  $('wHours').addEventListener('blur', e => { const h = cur().hours; e.target.value = h == null ? '' : fmt(h); });
  // ---------- Wochenpicker ----------
  // Eigener Picker statt <input type="date"/"week">: Der Datums-Picker meldet die Auswahl je nach
  // Browser erst verspätet oder gar nicht, und type="week" gibt es in Safari und Firefox nicht.
  // Ein Klick wählt sofort die ganze Woche (Montag bis Sonntag).
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  let pickMonth = null; // erster Tag des angezeigten Monats
  // Wählt die Woche, die geplant wird. Es werden keine Projekte verschoben.
  function setStart(mon) {
    const key = iso(mondayOf(mon)), base = openWeek();
    if (key < thisMonday() && key !== wk(base)) return; // keine vergangenen Wochen
    const shut = W.weeks.find(w => wk(w) === key);
    if (shut && !isOver(shut)) {
      if (confirm(`KW ${isoWeek(parseIso(key))} wurde bereits abgeschlossen, ist aber noch nicht vorbei.\n\nWoche wieder öffnen und weiter planen? Weitergegebene Projekte kommen dabei zurück.`)) { reopenWeek(shut); App().go(2); }
      return;
    }
    if (shut) { alert(`KW ${isoWeek(parseIso(key))} ist bereits abgeschlossen. Sie finden sie im Verlauf.`); return; }
    W.sel = key === wk(base) ? null : key;
    editId = null; prunePlan(); cur(); save();
    $('aErr').textContent = '';
    App().go(2);
  }
  function shiftDays(s, n) { const d = parseIso(s); d.setDate(d.getDate() + n); return d; }
  function renderWeekPick() {
    const start = mondayIso(cur().start);
    const thisMon = iso(mondayOf(new Date()));
    $('wPickBtn').innerHTML = `<b>${weekLabel(start).replace(' · ', '</b> · ')}${start === thisMon ? ' <span class="wp-tag">diese Woche</span>' : start === iso(shiftDays(thisMon, 7)) ? ' <span class="wp-tag">nächste Woche</span>' : ''}`;
    const prev = iso(shiftDays(start, -7));
    $('wPrev').disabled = prev < thisMon && !(W.cur && prev === wk(W.cur));
    if (!$('wPop').hidden) renderWeekPop();
  }
  function renderWeekPop() {
    const start = mondayIso(cur().start), thisMon = iso(mondayOf(new Date()));
    const y = pickMonth.getFullYear(), m = pickMonth.getMonth();
    const last = new Date(y, m + 1, 0);
    let rows = '';
    for (let d = mondayOf(pickMonth); d <= last; d.setDate(d.getDate() + 7)) {
      const mon = iso(d), days = [];
      for (let k = 0; k < 7; k++) { const x = new Date(d); x.setDate(x.getDate() + k); days.push(x); }
      rows += `<button type="button" class="wp-row${mon === start ? ' sel' : ''}${mon === thisMon ? ' now' : ''}"${mon < thisMon && !(W.cur && mon === wk(W.cur)) ? ' disabled' : ''} data-mon="${mon}" aria-pressed="${mon === start}" aria-label="${weekLabel(mon)}">` +
        `<span class="wp-kw">${isoWeek(d)}</span>` + days.map(x => `<span class="${x.getMonth() === m ? '' : 'out'}">${x.getDate()}</span>`).join('') + '</button>';
    }
    $('wPop').innerHTML = `<div class="wp-head"><button type="button" class="wp-nav" data-mm="-1"${pickMonth <= parseIso([thisMon, W.cur ? wk(W.cur) : thisMon].sort()[0].slice(0, 8) + '01') ? ' disabled' : ''} aria-label="Vorheriger Monat">‹</button>
        <b>${MONTHS[m]} ${y}</b><button type="button" class="wp-nav" data-mm="1" aria-label="Nächster Monat">›</button></div>
      <div class="wp-row wp-dow" aria-hidden="true"><span class="wp-kw">KW</span><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span></div>
      ${rows}
      <div class="wp-quick"><button type="button" class="mini" data-quick="0">Diese Woche</button><button type="button" class="mini" data-quick="7">Nächste Woche</button></div>`;
  }
  function openPop(open) {
    const pop = $('wPop');
    if (open) {
      const s0 = parseIso(mondayIso(cur().start));
      pickMonth = new Date(s0.getFullYear(), s0.getMonth(), 1);
      pop.hidden = false; renderWeekPop();
      (pop.querySelector('.wp-row.sel') || pop.querySelector('.wp-row:not(.wp-dow)')).focus();
    } else pop.hidden = true;
    $('wPickBtn').setAttribute('aria-expanded', String(!!open));
  }
  $('wPickBtn').addEventListener('click', () => openPop($('wPop').hidden));
  $('wPrev').addEventListener('click', () => setStart(shiftDays(mondayIso(cur().start), -7)));
  $('wNext').addEventListener('click', () => setStart(shiftDays(mondayIso(cur().start), 7)));
  $('wPop').addEventListener('click', e => {
    e.stopPropagation();
    const mm = e.target.closest('[data-mm]'), row = e.target.closest('.wp-row[data-mon]'), q = e.target.closest('[data-quick]');
    if (mm) { pickMonth = new Date(pickMonth.getFullYear(), pickMonth.getMonth() + +mm.dataset.mm, 1); renderWeekPop(); }
    else if (row) { setStart(parseIso(row.dataset.mon)); openPop(false); $('wPickBtn').focus(); }
    else if (q) { setStart(shiftDays(iso(mondayOf(new Date())), +q.dataset.quick)); openPop(false); $('wPickBtn').focus(); }
  });
  document.addEventListener('click', e => { if (!$('wPop').hidden && !e.target.closest('#wPick')) openPop(false); });
  document.addEventListener('keydown', e => {
    if ($('wPop').hidden) return;
    if (e.key === 'Escape') { openPop(false); $('wPickBtn').focus(); return; }
    const rows = [...$('wPop').querySelectorAll('.wp-row[data-mon]')], i = rows.indexOf(document.activeElement);
    if (i >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); (rows[i + (e.key === 'ArrowDown' ? 1 : -1)] || rows[i]).focus(); }
  });
  $('wBack1').addEventListener('click', () => App().go(1));
  $('wAgain').addEventListener('click', () => { const c = cur(); if (App().askAgain(c.imp.length + c.urg.length)) { c.imp = []; c.urg = []; c.log = []; App().go(3); } });
  $('wToCompare').addEventListener('click', () => {
    App().go(analyses().complete ? 4 : 3);
  });

  // ---------- Schritt W3: Vergleiche ----------
  function renderCompare() {
    const c = cur(), R = analyses();
    if (R.inc.length < 2) { App().go(2); return; }
    if (R.complete) { App().go(4); return; }
    updateNotices();
    const dim = R.imp.complete ? 'urg' : 'imp', D = DIMS[dim], A = R[dim];
    const ci = R.imp.counts, cu = R.urg.counts;
    const settled = ci.asked + ci.inferred + cu.asked + cu.inferred;
    $('wProgBar').style.width = (100 * settled / (2 * ci.pairs)) + '%';
    $('wProgText').textContent = `Durchlauf ${D.run} von 2: ${D.name} · ${A.counts.asked + A.counts.inferred} von ${A.counts.pairs} Paaren bestimmt (${A.counts.asked} gefragt, ${A.counts.inferred} errechnet)`;
    $('wUndo').disabled = !(c.imp.length || c.urg.length);
    const q = A.next, pa = R.inc[q.i], pb = R.inc[q.j], la = R.letter[pa.id], lb = R.letter[pb.id];
    const card = (p, l) => `<div class="gitem${p.kind === 'private' ? ' priv' : ''}"><span class="ltr">${l}</span><span class="pl">${esc(p.label)}</span>
      <small class="muted">${fmtH(p.hours)} · ${p.kind === 'private' ? 'privat' : 'beruflich'}</small>${dim === 'imp' ? valuesTag(p) : ''}${p.desc ? `<small class="pdesc">${esc(p.desc)}</small>` : ''}</div>`;
    const side = (p, l, order, off) => `<div class="gcol">${card(p, l)}<div class="gbtns">` +
      order.map((g, k) => `<button class="gpick s${g}${sug && sug.side === (p === pa ? 1 : 0) && sug.g === g ? ' suggest' : ''}" data-side="${p === pa ? 1 : 0}" data-g="${g}"><span>${D.g[g]}</span><kbd>${off + k + 1}</kbd></button>`).join('') + '</div></div>';
    const fresh = dim === 'urg' && !cu.asked;
    // Vorschlag aus den Wertbereichen (nur Wichtigkeit, nur wenn beide Projekte zugeordnet sind).
    let sug = null;
    if (dim === 'imp') {
      const w = weights(), wa = projWeight(pa, w), wb = projWeight(pb, w);
      if (wa != null && wb != null && Math.abs(wa - wb) >= 5) {
        const d = Math.abs(wa - wb);
        sug = { side: wa > wb ? 1 : 0, g: d >= 30 ? 3 : d >= 15 ? 2 : 1, wa, wb };
      }
    }
    $('wQuestion').innerHTML = `
      <p class="runbadge run-${dim}">${D.run}. Durchlauf: ${D.name}</p>
      ${fresh ? '<p class="hint ok-note">Wichtigkeit abgeschlossen. Jetzt dieselben Projekte nach Dringlichkeit vergleichen.</p>' : ''}
      <p class="q-title">${D.q}</p>
      <p class="hint">${D.hint}</p>
      <div class="gduel">${side(pa, la, [3, 2, 1], 0)}${side(pb, lb, [1, 2, 3], 3)}</div>
      ${sug ? `<p class="hint sug-note">Vorschlag aus den Wertbereichen (markiert): <b>${sug.side ? la : lb}</b> ${D.g[sug.g]} – Wertgewicht ${pctTxt(sug.wa)} gegenüber ${pctTxt(sug.wb)}. Die Entscheidung bleibt bei Ihnen.</p>` : ''}
      <p class="hint">Ein Klick genügt (Tasten 1–6, Rücktaste = zurücknehmen).</p>`;
    $('wQuestion').querySelectorAll('.gpick').forEach(btn => btn.addEventListener('click', () => {
      c[dim].push({ a: pa.id, b: pb.id, x: +btn.dataset.side, g: +btn.dataset.g });
      c.log.push(dim);
      save(); App().go(3);
    }));
  }
  function undo() {
    const c = cur();
    // Letzte Antwort, deren beide Projekte noch mitzählen (sonst bliebe der Klick ohne Wirkung).
    const ids = new Set(analyses().inc.map(p => p.id)), at = { imp: c.imp.length, urg: c.urg.length };
    const order = c.log.length === at.imp + at.urg ? c.log.slice() : [...c.imp.map(() => 'imp'), ...c.urg.map(() => 'urg')];
    for (let k = order.length - 1; k >= 0; k--) {
      const dim = order[k], a = c[dim][--at[dim]];
      if (!a || !ids.has(a.a) || !ids.has(a.b)) continue;
      c[dim].splice(at[dim], 1);
      order.splice(k, 1); c.log = order.slice();
      if (!analyses().complete) break; // sonst folgte sie schon aus den übrigen: noch eine zurück
    }
    save(); App().go(3);
  }
  $('wUndo').addEventListener('click', undo);
  $('wBack2').addEventListener('click', () => App().go(2));
  document.addEventListener('keydown', e => {
    if (App().mode() !== 'week' || App().step() !== 3 || !App().keysFree(e)) return;
    const gb = document.querySelectorAll('#wQuestion .gpick');
    if (gb.length === 6 && /^[1-6]$/.test(e.key)) gb[+e.key - 1].click();
    if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); undo(); }
  });

  // ---------- Schritt W4: Ergebnis ----------
  const cnt = (c, st) => c.projects.filter(p => p.status === st).length;
  function renderResult() {
    const c = cur(), R = analyses(), v = !!viewing, full = R.complete;
    if (!v) {
      if (R.inc.length < 2) { App().go(2); return; }
      if (!full) { App().go(3); return; }
    }
    updateNotices();
    const cls = full ? classify(R) : null;
    const list = v ? plannedOf(c) : active(), planned = sumHours(list);
    $('wResTitle').innerHTML = v ? `Wochenplanung <span class="h-sub">(KW ${kwOf(c)}, abgeschlossen)</span>` : 'Aktuelle Wochenplanung <span class="h-sub">(berufliche und private Projekte)</span>';
    $('wResSub').textContent = weekLabel(c.start) + (v && c.closedAt ? ` · abgeschlossen am ${dtx(c.closedAt)}` : '');
    $('wEdit').hidden = v; $('wBack3').hidden = v;
    const kpi = (val, t, k) => `<div class="kpi${k ? ' ' + k : ''}"><b>${val}</b>${t}</div>`;
    let k = kpi(fmtH(c.hours), 'verfügbar') + kpi(fmtH(planned), 'geplant', 'tot-' + totalClass(planned)) +
      kpi(list.length, `Projekte (${list.filter(p => p.kind === 'private').length} privat)`);
    if (v) k += kpi(cnt(c, 'done') + cnt(c, 'more'), 'erledigt') + kpi(cnt(c, 'moved'), 'verschoben') + kpi(cnt(c, 'dropped'), 'gestrichen');
    if (full) {
      const asked = R.imp.counts.asked + R.urg.counts.asked, pairs = R.imp.counts.pairs;
      k += kpi(fmt(cls.medImp), 'Median Wichtigkeit') + kpi(fmt(cls.medUrg), 'Median Dringlichkeit') +
        `<div class="status ok">Beide Durchläufe vollständig: je ${pairs} Paare bewertet, ${asked} von ${2 * pairs} Vergleichen gefragt, der Rest errechnet.</div>`;
    } else {
      k += '<div class="status warn">Für diese Woche wurden die Vergleiche nicht abgeschlossen. Die Projekte stehen deshalb ohne Priorisierung.</div>';
    }
    $('wKpis').innerHTML = k;
    // Matrix, Bilanz und Details gibt es nur mit Priorisierung
    ['wMatrix', 'wBalance', 'wDetImp'].forEach(id => { $(id).closest('.card').hidden = !full; });
    if (full) {
      $('wGroups').innerHTML = v ? groupsHtml(cls, () => ['edit'], { all: true, note: p => closedNote(p, c) }) + restHtml(list, R, () => ['edit'], p => closedNote(p, c)) : groupsHtml(cls, ['edit', 'move', 'drop']);
      drawMatrix($('wMatrix'), cls);
      $('wBalance').innerHTML = balanceHtml(list);
      detail($('wDetImp'), R.imp);
      detail($('wDetUrg'), R.urg);
    } else {
      $('wGroups').innerHTML = flatHtml(list, () => ['edit'], p => closedNote(p, c));
    }
    $('wParked4').innerHTML = v
      ? parkedHtml('Gestrichen oder vorab aussortiert (nicht Teil der Planung)', c.projects.filter(p => !list.includes(p)), () => [], p => closedNote(p, c))
      : parkedHtml('Verschoben oder gestrichen', c.projects.filter(p => p.status === 'moved' || p.status === 'dropped'), ['restore']);
  }
  function detail(el, A) {
    const a = App(), rows = PV.ranking(A);
    el.innerHTML = `<h4>Rangliste</h4><div class="scroll"><table class="rank">${a.rankHtml(A, rows)}</table></div>
      <h4>Prioritätenskala</h4><p class="muted small">${a.scaleNote(A)}</p><div class="scroll scalebox">${a.scaleSvg(rows, Math.max(1, Math.ceil(A.maxPts)))}</div>
      <h4>Bewertungsmatrix</h4><p class="muted small">${a.legendHtml(A)}</p><div class="scroll"><table class="matrix">${a.matrixHtml(A)}</table></div>`;
  }
  $('wEdit').addEventListener('click', () => App().go(2));
  $('wBack3').addEventListener('click', () => { if (confirm('Letzte Antwort zurücknehmen, um sie zu korrigieren?')) undo(); });
  $('wToStatus').addEventListener('click', () => App().go(5));

  // ---------- Vier-Felder-Matrix ----------
  // Beschriftungen auseinanderschieben, ohne ihr Feld zu verlassen.
  function relax(boxes, gap) {
    const clamp = b => {
      b.x = Math.min(Math.max(b.x, b.bx0), b.bx1 - b.w);
      b.y = Math.min(Math.max(b.y, b.by0), b.by1 - b.h);
    };
    boxes.forEach(clamp);
    for (let it = 0; it < 300; it++) {
      let moved = false;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + gap;
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + gap;
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (oy <= ox * 1.5) {
          const d = (a.y + a.h / 2 <= b.y + b.h / 2 ? -1 : 1) * oy / 2;
          a.y += d; b.y -= d;
        } else {
          const d = (a.x + a.w / 2 <= b.x + b.w / 2 ? -1 : 1) * ox / 2;
          a.x += d; b.x -= d;
        }
        clamp(a); clamp(b);
      }
      if (!moved) break;
    }
    return boxes;
  }
  // Feldgrenzen: x = Dringlichkeit (rechts hoch), y = Wichtigkeit (oben hoch).
  function bounds(r, W0, H0, pad) {
    const right = r.pu >= 0.5, top = r.pi >= 0.5;
    return { bx0: right ? W0 / 2 + pad : pad, bx1: right ? W0 - pad : W0 / 2 - pad, by0: top ? pad : H0 / 2 + pad, by1: top ? H0 / 2 - pad : H0 - pad };
  }
  const axisPos = p => 0.5 + (p - 0.5) * 0.86;

  function drawMatrix(el, cls) {
    const list = cls.rows.filter(inShown);
    el.innerHTML = `<div class="qm-wrap"><div class="qm-y">Wichtigkeit →</div><div class="qm-area">
        <div class="qq q4"><span>4 · Wert</span></div><div class="qq q1"><span>1 · Fokus</span></div>
        <div class="qq q3"><span>3 · Abwägung</span></div><div class="qq q2"><span>2 · Notwendigkeit</span></div>
        ${list.map((r, i) => `<button class="chip q${r.q}${r.p.kind === 'private' ? ' priv' : ''}" style="--i:${i}" data-id="${r.p.id}" aria-label="${esc(r.p.label)}">${esc(shorten(r.p.label, 18))}</button>`).join('')}
        <div class="qtip" hidden></div></div></div><div class="qm-x">Dringlichkeit →</div>`;
    const area = el.querySelector('.qm-area');
    const layout = () => {
      const W0 = area.clientWidth, H0 = area.clientHeight;
      if (!W0) return;
      const boxes = list.map(r => {
        const ch = area.querySelector(`.chip[data-id="${r.p.id}"]`);
        const w = ch.offsetWidth, h = ch.offsetHeight;
        return { ch, w, h, x: axisPos(r.pu) * W0 - w / 2, y: (1 - axisPos(r.pi)) * H0 - h / 2, ...bounds(r, W0, H0, 4) };
      });
      relax(boxes, 3).forEach(b => { b.ch.style.left = b.x + 'px'; b.ch.style.top = b.y + 'px'; });
    };
    layout();
    el._layout = layout;
    const tip = area.querySelector('.qtip');
    let pinned = null;
    const show = ch => {
      const p = cur().projects.find(x => x.id === ch.dataset.id);
      if (!p) return;
      tip.innerHTML = `<b class="${p.kind === 'private' ? 'pl-i' : ''}">${esc(p.label)}</b> <span class="muted">· ${fmtH(p.hours)} · ${p.kind === 'private' ? 'privat' : 'beruflich'}</span>` +
        (p.desc ? `<div>${esc(p.desc)}</div>` : '<div class="muted">Keine Beschreibung.</div>');
      tip.hidden = false;
      const aw = area.clientWidth, tw = Math.min(260, aw - 8);
      tip.style.width = tw + 'px';
      let x = ch.offsetLeft + ch.offsetWidth / 2 - tw / 2;
      x = Math.max(4, Math.min(x, aw - tw - 4));
      let y = ch.offsetTop + ch.offsetHeight + 6;
      if (y + tip.offsetHeight > area.clientHeight - 4) y = ch.offsetTop - tip.offsetHeight - 6;
      tip.style.left = x + 'px'; tip.style.top = Math.max(4, y) + 'px';
    };
    area.querySelectorAll('.chip').forEach(ch => {
      ch.addEventListener('mouseenter', () => { if (!pinned) show(ch); });
      ch.addEventListener('mouseleave', () => { if (!pinned) tip.hidden = true; });
      ch.addEventListener('click', e => {
        e.stopPropagation();
        if (pinned === ch) { pinned = null; tip.hidden = true; return; }
        pinned = ch; show(ch);
      });
    });
    area.addEventListener('click', () => { pinned = null; tip.hidden = true; });
  }
  let resizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { const el = $('wMatrix'); if (el && el._layout && !el.closest('.step').hidden) el._layout(); }, 120);
  });

  // ---------- Schritt W5: Projektstand ----------
  function renderStatus() {
    const c = cur(), R = analyses(), v = !!viewing, full = R.complete;
    if (!c.projects.length) { App().go(2); return; }
    updateNotices();
    const cls = full ? classify(R) : null;
    $('wStTitle').textContent = v ? `Projektstand KW ${kwOf(c)} (abgeschlossen)` : 'Aktueller Projektstand';
    $('wStSub').textContent = weekLabel(c.start) + (v && c.closedAt ? ` · abgeschlossen am ${dtx(c.closedAt)}` : '');
    $('wAddMore').hidden = v || isOver(c);
    const kpi = (val, t, k) => `<div class="kpi${k ? ' ' + k : ''}"><b>${val}</b>${t}</div>`;
    let main, parked;
    if (v) {
      const pl = plannedOf(c), plH = sumHours(pl);
      const acts = p => ['edit'].concat(closedActs(p, c)), note = p => closedNote(p, c);
      $('wStKpis').innerHTML = kpi(cnt(c, 'done') + cnt(c, 'more'), 'erledigt') + kpi(cnt(c, 'moved'), 'verschoben') + kpi(cnt(c, 'dropped'), 'gestrichen') +
        kpi(fmtH(plH), 'geplant', 'tot-' + totalClass(plH)) + kpi(fmtH(c.hours), 'verfügbar');
      main = '<p class="muted small">Der Stand lässt sich weiter ändern. Projekte, die in eine spätere Woche übernommen wurden, bearbeiten Sie dort.</p>' +
        (full ? groupsHtml(cls, acts, { all: true, note }) + restHtml(pl, R, acts, note) : flatHtml(pl, acts, note));
      parked = parkedHtml('Gestrichen oder vorab aussortiert (nicht Teil der Planung)', c.projects.filter(p => !pl.includes(p)), acts, note);
    } else {
      const open = active(), openH = sumHours(open);
      const done = c.projects.filter(p => p.status === 'done' || p.status === 'more');
      $('wStKpis').innerHTML = kpi(open.length, 'offen') + kpi(fmtH(openH), 'offene Dauer', 'tot-' + totalClass(openH)) +
        kpi(done.length, 'erledigt') + kpi(cnt(c, 'moved'), 'verschoben') + kpi(fmtH(c.hours), 'verfügbar');
      const acts = ['done', 'more', 'move', 'drop'];
      main = full ? groupsHtml(cls, acts)
        : '<p class="muted small">Die Vergleiche sind nicht abgeschlossen; die Projekte stehen deshalb ohne Priorisierung.</p>' + flatHtml(open, acts, null, 'Alle Projekte dieser Woche sind bearbeitet.');
      parked = parkedHtml('In dieser Woche bereits bearbeitet', c.projects.filter(p => p.status !== 'open' && p.status !== 'wait'), ['reopen']) +
        parkedHtml('Aus der letzten Woche, nicht übernommen', c.projects.filter(p => p.status === 'wait'), ['take', 'done', 'more', 'drop'], () => 'zählt nicht mit');
    }
    $('wStGroups').innerHTML = main;
    $('wStDone').innerHTML = parked;
    $('wTrack').innerHTML = trackingHtml();
    // Abschluss
    const early = !v && c === W.cur && notBegun(c); // eine Woche, die noch nicht begonnen hat, ist nicht abschließbar
    const later = early || (!v && c !== W.cur);
    $('wCloseTitle').textContent = v ? 'Abgeschlossene Woche' : later ? 'Im Voraus geplante Woche' : 'Woche abschließen';
    $('wCloseText').textContent = early
      ? `Diese Woche beginnt erst am ${dm(parseIso(mondayIso(c.start)))} und lässt sich ab dann abschließen.`
      : later
      ? 'Abschließen lässt sich diese Woche, sobald die Wochen davor abgeschlossen sind.'
      : v
      ? `Abgeschlossen am ${c.closedAt ? dtx(c.closedAt) : '–'}. Änderungen werden direkt gespeichert. Die Woche lässt sich jederzeit weiter bearbeiten oder als PDF zeigen.`
      : 'Prüfen Sie oben den Stand und schließen Sie die Woche dann ab. Sie wird im Verlauf gespeichert und lässt sich danach weiter bearbeiten oder als PDF zeigen. Nicht erledigte Projekte liegen in der nächsten Woche zum Übernehmen bereit; ihre Verschiebungen zählen dabei um eins hoch.';
    $('wNewWeek').hidden = v || later; $('wPdf2').hidden = !v;
  }
  $('wToResult').addEventListener('click', () => App().go(4));
  $('wAddMore').addEventListener('click', () => App().go(2));

  let justClosed = null; // closedAt der gerade abgeschlossenen Woche (für den Hinweis im Verlauf)
  $('wNewWeek').addEventListener('click', () => {
    const c = W.cur;
    if (!c || viewing || cur() !== c || notBegun(c)) return;
    const carry = c.projects.filter(p => ['open', 'moved', 'wait'].includes(p.status)).length;
    if (!confirm(`${weekLabel(c.start)} abschließen?\n\n${isOver(c) ? '' : 'Die Woche ist noch nicht vorbei. '}Sie wird im Verlauf gespeichert und lässt sich danach weiter bearbeiten. ${carry} nicht erledigte Projekte liegen dann in der nächsten Woche zum Übernehmen bereit.`)) return;
    if (isOver(c)) { finishWeek(); return; }
    const snap = closeWeek();
    justClosed = snap ? snap.closedAt : null;
    App().go(6);
  });
  // Die Woche in den Verlauf legen. Noch offene Projekte gelten als verschoben und wandern in die
  // nächste Woche. Die abgeschlossene Woche bleibt vollständig erhalten (inkl. Vergleiche).
  function closeWeek() {
    const c = W.cur;
    if (!c) return null;
    // keep unterscheidet: war geplant und blieb offen (true) oder wurde vorher verschoben (false)
    c.projects.forEach(p => { if (p.status === 'moved') p.keep = false; else if (p.status === 'open') { p.status = 'moved'; p.keep = true; } });
    const snap = JSON.parse(JSON.stringify(c));
    snap.closedAt = new Date().toISOString();
    c.projects.filter(p => p.status === 'moved' || p.status === 'wait').forEach(p => { W.backlog.push({ ...base(p), shifts: p.shifts + 1 }); });
    W.weeks.unshift(snap);
    W.weeks.sort((a, b) => b.start.localeCompare(a.start) || b.closedAt.localeCompare(a.closedAt));
    W.weeks = W.weeks.slice(0, MAXWEEKS);
    // Tracking: ältere Einträge als zwölf Wochen werden nicht mehr benötigt.
    const cut = mondayOf(new Date()); cut.setDate(cut.getDate() - 84);
    W.tracking = W.tracking.filter(t => t.week >= iso(cut));
    W.cur = null; W.sel = null; W.snooze = null; viewing = null; editId = null;
    save();
    return snap;
  }

  // Abgelaufene Woche abschließen und direkt die Planung der heutigen Woche zeigen.
  const FINISH = 'Letzte Woche abschließen und aktuelle Wochenplanung anzeigen';
  function finishWeek() {
    if (!overdueWeek()) return;
    const kw = kwOf(W.cur);
    closeWeek(); goLive(); App().showWeek(2);
    App().toast(`KW ${kw} ist abgeschlossen und im Verlauf gespeichert.`);
  }

  // Zu früh abgeschlossen: Woche aus dem Verlauf zurückholen. Gegenstück zu closeWeek().
  function reopenWeek(w) {
    W.weeks = W.weeks.filter(x => x !== w);
    delete w.closedAt;
    const later = [W.cur, ...W.plan].filter(x => x && wk(x) > wk(w));
    w.projects.filter(p => p.status === 'moved' || p.status === 'wait').forEach(p => {
      const host = later.find(x => x.projects.some(q => q.id === p.id));
      const copy = W.backlog.find(q => q.id === p.id) || (host && host.projects.find(q => q.id === p.id));
      // In einer späteren Woche schon erledigt oder dort abgeschlossen: Das Projekt lebt dort weiter,
      // hier entfällt es. Sonst gäbe es zwei Kopien.
      if ((copy && (copy.status === 'done' || copy.status === 'more')) ||
        (!copy && W.weeks.some(x => wk(x) > wk(w) && x.projects.some(q => q.id === p.id)))) {
        w.projects = w.projects.filter(q => q !== p);
        return;
      }
      if (!copy) return;
      W.backlog = W.backlog.filter(q => q !== copy);
      if (host) host.projects = host.projects.filter(q => q !== copy);
      Object.assign(p, base(copy), { shifts: p.shifts }); // Änderungen an der Kopie behalten
      if (copy.status === 'dropped') p.status = 'dropped';
      else if (copy.status !== 'moved' && p.status === 'moved' && p.keep) p.status = 'open'; // ohne keep schon vor dem Abschluss aussortiert
    });
    const old = W.cur;
    if (old && wk(old) < wk(w)) W.plan.push(w);
    else {
      W.cur = w;
      if (old && (old.projects.length || old.hours != null)) {
        old.projects.forEach(p => { if (!p.carried) p.ahead = true; });
        W.plan.push(old);
      }
    }
    W.sel = W.cur === w ? null : wk(w);
    viewing = null; justClosed = null; editId = null;
    save();
  }

  // ---------- Aktionen an Projektzeilen ----------
  document.addEventListener('click', e => {
    const info = e.target.closest('.ibtn');
    if (info) {
      const box = info.closest('.qgroup').querySelector('.qinfo');
      box.hidden = !box.hidden;
      info.setAttribute('aria-expanded', String(!box.hidden));
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn || App().mode() !== 'week') return;
    const row = btn.closest('.prow'), c = cur();
    const p = row && c.projects.find(x => x.id === row.dataset.id);
    if (!p) return;
    const act = btn.dataset.act;
    const complete = () => { const R = analyses(); return R.complete && R.inc.length >= 2; };
    if (act === 'edit') { editId = p.id; }
    else if (act === 'cancel') { editId = null; }
    else if (act === 'save') {
      const label = row.querySelector('.eLabel').value.trim(), h = parseHours(row.querySelector('.eHours').value);
      const err = !label ? 'Bitte ein Stichwort eingeben.' : (h == null || !isFinite(h) || h <= 0) ? 'Bitte die Dauer in Stunden angeben (z. B. 1,5).' : '';
      if (err) { row.querySelector('.eErr').textContent = err; return; }
      Object.assign(p, { label, hours: h, desc: row.querySelector('.eDesc').value.trim(), kind: row.querySelector('input[name=eKind]:checked').value, values: readChecks(row, 'eVal') });
      editId = null;
    }
    else if (viewing && ACT_ST[act]) { setClosedStatus(p, c, ACT_ST[act]); }
    else if (act === 'move' || act === 'drop') {
      p.keep = false;
      p.status = act === 'move' ? 'moved' : 'dropped';
      if (editId === p.id) editId = null;
    }
    else if (act === 'restore' || act === 'take') {
      if (active().length >= MAXP) { alert(`Höchstens ${MAXP} Projekte.`); return; }
      p.status = 'open'; p.taken = true;
    }
    else if (act === 'done' || act === 'more') {
      if (p.status === 'open' && complete()) p.keep = true;
      p.status = act;
      W.tracking = W.tracking.filter(t => !(t.id === p.id && t.week === c.start));
      W.tracking.push({ ...base(p), result: act, week: c.start });
    }
    else if (act === 'reopen') {
      W.tracking = W.tracking.filter(t => !(t.id === p.id && t.week === c.start));
      p.status = 'open'; p.taken = true;
    }
    save();
    App().go(App().step());
  });

  // ---------- PDF ----------
  // w: abgeschlossene Woche aus dem Verlauf; ohne Angabe die gerade angezeigte Woche.
  function pdfFor(w) {
    if (!window.jspdf) { alert('Die PDF-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen.'); return; }
    if (w) { const prev = viewing; viewing = w; try { makePdf(); } finally { viewing = prev; } } else makePdf();
  }
  $('wPdf').addEventListener('click', () => pdfFor());
  $('wPdf2').addEventListener('click', () => pdfFor());
  function makePdf() {
    const a = App(), c = cur(), R = analyses();
    const full = R.complete, cls = full ? classify(R) : null; // ohne abgeschlossene Vergleiche nur die Projektliste
    const closed = !!viewing;
    const P = a.pdfNew(closed ? 'Wochenplanung (berufliche und private Projekte)' : 'Aktuelle Wochenplanung (berufliche und private Projekte)');
    const { doc, PW, PH, M } = P, T = a.pdfText;
    const date = new Date().toLocaleDateString('de-DE');
    const open = closed ? plannedOf(c) : active(), planned = sumHours(open);
    const info = `${weekLabel(c.start)}${closed ? ' (abgeschlossen)' : ''}  ·  ${open.length} Projekte  ·  ${date}`;
    const foot = `Verfügbar: ${fmtH(c.hours)} · geplant: ${fmtH(planned)}${c.hours ? ` (${Math.round(100 * planned / c.hours)} %)` : ''}` +
      (closed ? ` · erledigt: ${cnt(c, 'done') + cnt(c, 'more')} · verschoben: ${cnt(c, 'moved')} · gestrichen: ${cnt(c, 'dropped')}` : '') +
      (full ? ` · Median Wichtigkeit ${fmt(cls.medImp)} · Median Dringlichkeit ${fmt(cls.medUrg)}` : '');
    const font = (p, bold) => doc.setFont('helvetica', p.kind === 'private' ? (bold ? 'bolditalic' : 'italic') : (bold ? 'bold' : 'normal'));
    const fit = (s, w) => { s = T(s); while (doc.getTextWidth(s) > w && s.length > 3) s = s.slice(0, -4) + '...'; return s; };

    // Seite 1: Projektliste (nach Priorität, sonst schlicht)
    const blocks = full
      ? [1, 2, 3, 4].map(q => ({ head: `${q}  ${QUADS[q].name}`, sub: `${QUADS[q].field}: ${QUADS[q].q}`, rgb: QUADS[q].rgb, rows: cls.groups[q].filter(inShown) }))
      : [{ head: 'Projekte', sub: 'ohne Priorisierung', rgb: [140, 148, 158], rows: open.map((p, k) => ({ p, letter: String(k + 1) })) }];
    if (full && closed) {
      const rest = open.filter(p => !cls.rows.some(r => r.p === p));
      if (rest.length) blocks.push({ head: 'Weitere Projekte', sub: 'nicht priorisiert', rgb: [140, 148, 158], rows: rest.map((p, k) => ({ p, letter: '-' })) });
    }
    const title1 = full ? 'Projektliste nach Priorität' : 'Projektliste';
    P.header(title1, info, foot);
    let y = 27;
    const rh = 5.6;
    blocks.forEach(B0 => {
      const list = B0.rows;
      if (y > PH - 24) { P.header(title1 + ' (Fortsetzung)', info, foot); y = 27; }
      doc.setFillColor(...B0.rgb); doc.rect(M, y, PW - 2 * M, 6.5, 'F');
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
      doc.text(T(B0.head), M + 2, y + 4.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
      doc.text(T(`${B0.sub}   ·   ${list.length} Projekte, ${fmtH(sumHours(list.map(r => r.p)))}`), PW - M - 2, y + 4.5, { align: 'right' });
      y += 6.5 + 1;
      doc.setTextColor(28, 36, 48);
      if (!list.length) { doc.setFontSize(9); doc.setTextColor(93, 104, 119); doc.text('Keine Projekte in diesem Bereich.', M + 2, y + 3.8); y += rh; }
      list.forEach(r => {
        if (y > PH - 18) { P.header(title1 + ' (Fortsetzung)', info, foot); y = 27; }
        const p = r.p;
        doc.setFillColor(...B0.rgb); doc.rect(M, y, 1.2, rh - 0.8, 'F');
        doc.setFontSize(9.5); doc.setTextColor(28, 36, 48);
        doc.setFont('helvetica', 'bold'); doc.text(r.letter, M + 3, y + 3.8);
        font(p, true); doc.text(fit(p.label, 62), M + 9, y + 3.8);
        font(p); doc.setFontSize(8.5); doc.setTextColor(93, 104, 119);
        doc.text(fit([p.desc, p.values.map(k => VNAME[k]).join('/')].filter(Boolean).join('  ·  '), 105), M + 74, y + 3.8);
        doc.setFont('helvetica', 'normal');
        doc.text(p.kind === 'private' ? 'privat' : 'beruflich', M + 182, y + 3.8);
        doc.text(p.shifts ? `${p.shifts}x verschoben` : '', M + 200, y + 3.8);
        if (closed) doc.text(T(STLABEL[p.status]), M + 224, y + 3.8);
        doc.setTextColor(28, 36, 48); doc.setFontSize(9.5);
        doc.text(T(fmtH(p.hours)), PW - M - 2, y + 3.8, { align: 'right' });
        y += rh;
      });
      y += 2.5;
    });
    doc.setFontSize(8); doc.setTextColor(93, 104, 119); doc.setFont('helvetica', 'italic');
    doc.text('Kursiv = private Projekte.', M, Math.min(y + 2, PH - 11));

    if (full) {
    // Seite 2: Vier-Felder-Matrix
    P.header('Vier-Felder-Matrix', info, foot);
    const ax = M + 14, ay = 26, aw = PW - 2 * M - 14, ah = PH - 26 - 20;
    const tint = (rgb, k) => rgb.map(v => Math.round(255 - (255 - v) * k));
    [[4, 0, 0], [1, 1, 0], [3, 0, 1], [2, 1, 1]].forEach(([q, cx, cy]) => {
      doc.setFillColor(...tint(QUADS[q].rgb, 0.14));
      doc.rect(ax + cx * aw / 2, ay + cy * ah / 2, aw / 2, ah / 2, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...QUADS[q].rgb);
      const lx = cx ? ax + aw - 2 : ax + 2, ly = cy ? ay + ah - 2 : ay + 5;
      doc.text(T(`${q} · ${QUADS[q].short}`), lx, ly, { align: cx ? 'right' : 'left' });
    });
    doc.setDrawColor(150, 156, 165); doc.setLineWidth(0.3);
    doc.line(ax + aw / 2, ay, ax + aw / 2, ay + ah); doc.line(ax, ay + ah / 2, ax + aw, ay + ah / 2);
    doc.rect(ax, ay, aw, ah);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(93, 104, 119);
    doc.text('Dringlichkeit ->', ax + aw, ay + ah + 5, { align: 'right' });
    doc.text('Wichtigkeit ->', ax - 3, ay + ah, { angle: 90 });
    doc.setFontSize(8.5);
    const list = cls.rows.filter(inShown);
    const boxes = list.map(r => {
      font(r.p, false);
      const t = fit(shorten(r.p.label, 22), 60), w = doc.getTextWidth(t) + 3, h = 5;
      const b = bounds(r, aw, ah, 1.5);
      return { r, t, w, h, x: axisPos(r.pu) * aw - w / 2, y: (1 - axisPos(r.pi)) * ah - h / 2, ...b };
    });
    relax(boxes, 1);
    boxes.forEach(b => {
      const rgb = QUADS[b.r.q].rgb;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...rgb); doc.setLineWidth(0.35);
      doc.roundedRect(ax + b.x, ay + b.y, b.w, b.h, 1.2, 1.2, 'FD');
      font(b.r.p, false); doc.setTextColor(28, 36, 48);
      doc.text(b.t, ax + b.x + 1.5, ay + b.y + 3.5);
    });

    }

    // Wertbereiche: Gewicht und Zeitanteil
    const wv = weights(), B = valueBalance(open, wv);
    if (wv || B.tot) {
      P.header('Wertbereiche: Gewichtung und geplante Zeit', info, foot);
      let yy = 32;
      const cx = { n: M, w: M + 50, h: M + 75, s: M + 102, bar: M + 115 }, bw = PW - M - cx.bar;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(93, 104, 119);
      doc.text('Wertbereich', cx.n, yy); doc.text('Gewicht', cx.w + 18, yy, { align: 'right' });
      doc.text('Zeit', cx.h + 18, yy, { align: 'right' }); doc.text('Zeitanteil', cx.s + 10, yy, { align: 'right' });
      doc.text(T('Gewicht (blau) · Zeitanteil (grün), Skala 0–100 %'), cx.bar, yy);
      yy += 4;
      B.rows.slice().sort((x, y2) => (y2.w || 0) - (x.w || 0) || y2.share - x.share).forEach(r => {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(28, 36, 48);
        doc.text(r.n, cx.n, yy + 6);
        doc.text(r.w == null ? '-' : pctTxt(r.w), cx.w + 18, yy + 6, { align: 'right' });
        doc.text(T(fmtH(r.h)), cx.h + 18, yy + 6, { align: 'right' });
        doc.text(B.tot ? pctTxt(r.share) : '-', cx.s + 10, yy + 6, { align: 'right' });
        doc.setFillColor(90, 128, 239); if (r.w) doc.rect(cx.bar, yy + 2, bw * r.w / 100, 2.6, 'F');
        doc.setFillColor(76, 177, 97); if (r.share) doc.rect(cx.bar, yy + 5.2, bw * r.share / 100, 2.6, 'F');
        yy += 10;
      });
      doc.setFontSize(8.5); doc.setTextColor(93, 104, 119);
      doc.text(T(`Stunden eines Projekts werden gleichmäßig auf seine Wertbereiche verteilt.${B.none ? ` ${fmtH(B.none)} ohne Wertbereich sind nicht enthalten.` : ''}${wv ? ' Gewicht aus dem Paarvergleich der Wertbereiche (Skalenwert + 1, normiert auf 100 %).' : ''}`), M, yy + 6, { maxWidth: PW - 2 * M });
    }

    // Danach die Details beider Durchläufe
    if (full) {
      a.pdfAnalysisPages(P, R.imp, info, 'Wichtigkeit: ');
      a.pdfAnalysisPages(P, R.urg, info, 'Dringlichkeit: ');
    }
    doc.save(`wochenplanung-kw${isoWeek(parseIso(mondayIso(c.start)))}-${c.start.slice(0, 4)}.pdf`);
  }

  // ---------- Hinweisleiste (Woche vorbei / abgeschlossene Woche) ----------
  function noteHtml() {
    if (viewing) return `<span><b>KW ${kwOf(viewing)}</b> ist abgeschlossen und lässt sich weiter bearbeiten. Änderungen werden direkt gespeichert.</span>${isOver(viewing) ? '' : '<button type="button" class="mini" data-wnote="reopen">Woche wieder öffnen</button>'}<button type="button" class="mini" data-wnote="live">${liveLabel()}</button>`;
    const o = overdueWeek();
    if (o) return `<span><b>KW ${kwOf(o)}</b> ist vorbei. Bitte schließen Sie die Woche ab, bevor Sie die aktuelle planen. Offenes liegt danach zum Übernehmen bereit.</span><button type="button" class="mini primary go" data-wnote="finish">${FINISH}</button><button type="button" class="mini" data-wnote="close">Stand prüfen</button>`;
    const c = peek();
    if (c && notBegun(c)) return `<span>Sie planen <b>KW ${kwOf(c)}</b> im Voraus.</span>${liveClosed() && c === W.cur ? '' : `<button type="button" class="mini" data-wnote="live">${liveLabel()}</button>`}`;
    return '';
  }
  function updateNotices() {
    const h = noteHtml();
    document.querySelectorAll('.wnote').forEach(el => { el.innerHTML = h; el.hidden = !h; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-wnote]');
    if (!b) return;
    if (b.dataset.wnote === 'reopen') { if (viewing) { reopenWeek(viewing); App().go(2); } return; }
    if (b.dataset.wnote === 'finish') { finishWeek(); return; }
    if (b.dataset.wnote === 'live') {
      goLive();
      const st = App().step();
      App().go(st === 4 || st === 5 ? st : 2);
    } else {
      viewing = null; W.sel = null; App().go(5);
      setTimeout(() => { const el = $('wCloseCard'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
    }
  });

  // ---------- Schritt W6: Verlauf ----------
  function weekStats(w) {
    const n = st => w.projects.filter(p => p.status === st).length, pl = plannedOf(w);
    return { done: n('done'), more: n('more'), moved: n('moved'), dropped: n('dropped'), open: n('open'), left: n('open') + n('moved') + n('wait'), count: pl.length,
      planned: sumHours(pl), doneH: sumHours(w.projects.filter(p => p.status === 'done' || p.status === 'more')) };
  }
  function renderHistory() {
    updateNotices();
    let note = '';
    const jw = justClosed && W.weeks.find(x => x.closedAt === justClosed);
    if (jw) {
      note = `<div class="status ok">KW ${kwOf(jw)} ist abgeschlossen und im Verlauf gespeichert. Nicht erledigte Projekte liegen in der nächsten Woche zum Übernehmen bereit.</div>
        <p class="ac-row"><button type="button" class="mini dl" data-hist="pdf" data-key="${esc(jw.closedAt)}">Als PDF zeigen</button>
        <button type="button" class="mini primary go" data-hist="open">Neue Woche planen</button></p>`;
    }
    $('wHistNote').innerHTML = note;
    $('wHistLive').textContent = liveLabel();
    let html = '';
    const live = W.cur && W.cur.projects.length ? W.cur : null;
    if (live) {
      const st = weekStats(live), over = isOver(live);
      html += `<div class="hweek live">
        <div class="hw-main"><div class="hw-title"><b>KW ${kwOf(live)}</b> <span class="muted">· ${weekLabel(live.start).split(' · ')[1]}</span>
          <span class="ptag${over ? ' warn' : ''}">${over ? 'vorbei – noch nicht abgeschlossen' : notBegun(live) ? 'im Voraus geplant' : 'aktuelle Woche'}</span></div>
          <div class="muted small">${st.count} Projekte · ${st.done + st.more} erledigt · ${st.open} offen · ${st.moved} verschoben</div></div>
        <div class="pacts"><button type="button" class="mini${over ? ' primary go' : ''}" data-hist="${over ? 'close' : 'open'}">${over ? 'Woche abschließen' : 'Öffnen'}</button></div></div>`;
    }
    html += W.weeks.map(w => {
      const st = weekStats(w), on = viewing === w;
      return `<div class="hweek${on ? ' on' : ''}" data-key="${esc(w.closedAt)}">
        <div class="hw-main">
          <div class="hw-title"><b>KW ${kwOf(w)}</b> <span class="muted">· ${weekLabel(w.start).split(' · ')[1]}</span>${on ? ' <span class="ptag">wird bearbeitet</span>' : ''}</div>
          <div class="hw-stats">${st.done + st.more} von ${st.count} erledigt${st.more ? ` (${st.more} mit mehr Zeit)` : ''} · ${st.moved} verschoben · ${st.dropped} gestrichen</div>
          <div class="muted small">${fmtH(st.doneH)} erledigt von ${fmtH(st.planned)} geplant${w.hours ? ` (verfügbar ${fmtH(w.hours)})` : ''} · abgeschlossen am ${dtx(w.closedAt)}</div>
        </div>
        <div class="pacts"><button type="button" class="mini" data-hist="view">Ansehen</button><button type="button" class="mini" data-hist="status">Projektstand bearbeiten</button><button type="button" class="mini dl" data-hist="pdf">PDF</button></div>
      </div>`;
    }).join('');
    if (!W.weeks.length) html += '<p class="muted small">Noch keine abgeschlossenen Wochen. Unter „Projektstand“ schließen Sie eine Woche ab; sie bleibt dann hier gespeichert und lässt sich später ansehen, weiter bearbeiten und als PDF zeigen.</p>';
    $('wHistList').innerHTML = html;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hist]');
    if (!b) return;
    const a = b.dataset.hist, host = b.closest('.hweek');
    const key = b.dataset.key || (host && host.dataset.key);
    const w = key ? W.weeks.find(x => x.closedAt === key) : null;
    if (a === 'view' && w) { viewing = w; justClosed = null; App().go(4); }
    else if (a === 'status' && w) { viewing = w; justClosed = null; App().go(5); }
    else if (a === 'pdf' && w) pdfFor(w);
    else if (a === 'live') { justClosed = null; goLive(); App().go(2); }
    else if (a === 'open') { viewing = null; justClosed = null; W.sel = null; App().go(2); }
    else if (a === 'close') { viewing = null; W.sel = null; App().go(5); }
  });

  // ---------- Erinnerung: Woche abschließen ----------
  const cd = $('closeDlg');
  function snoozeToday() { W.snooze = todayIso(); save(); }
  function showClosePrompt(w) {
    const st = weekStats(w);
    $('cdBody').innerHTML = `
      <p><b>${weekLabel(w.start)}</b> ist vorbei.</p>
      <p>${st.done + st.more} von ${st.count} Projekten sind erledigt. ${st.left ? `${st.left} nicht erledigte liegen danach in der aktuellen Woche zum Übernehmen bereit.` : 'Es ist nichts mehr offen.'}</p>
      <p class="muted small">Ist noch etwas erledigt, das hier fehlt? Dann zuerst den Stand prüfen.</p>
      <div class="ac-choice"><button type="button" class="primary go" data-cd="finish">${FINISH}</button><button type="button" data-cd="go">Stand prüfen</button></div>`;
    cd.showModal();
  }
  function checkClose() {
    if (W.plan.some(x => x.projects.length && isOver(x))) openWeek(); // fällige Vorausplanung nachrücken
    const w = overdueWeek();
    if (!w || W.snooze === todayIso() || document.querySelector('dialog[open]')) return;
    showClosePrompt(w);
  }
  cd.addEventListener('click', e => {
    if (e.target === cd) { snoozeToday(); cd.close(); return; }
    const b = e.target.closest('[data-cd]');
    if (!b) return;
    snoozeToday(); cd.close(); // heute nicht erneut fragen, auch wenn der Abschluss noch ansteht
    if (b.dataset.cd === 'finish') finishWeek();
    if (b.dataset.cd === 'go') { viewing = null; W.sel = null; App().showWeek(5); }
  });
  $('cdX').addEventListener('click', () => { snoozeToday(); cd.close(); });
  cd.addEventListener('cancel', () => snoozeToday());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkClose(); });
  document.addEventListener('close', () => setTimeout(checkClose, 250), true); // z. B. nach dem Schließen des Konto-Dialogs

  // ---------- Kennzahlen für den Coach ----------
  // Nur Zahlen, keine Projektnamen oder Beschreibungen. Wird nur übertragen, wenn die Person
  // einem Kurs mit Freigabe beigetreten ist.
  function stats() {
    const c = W.cur, r1 = v => Math.round(v * 10) / 10;
    const ps = c ? c.projects.filter(p => p.status !== 'dropped' && p.status !== 'wait') : []; // Projekte dieser Woche
    const planned = sumHours(ps), priv = sumHours(ps.filter(p => p.kind === 'private'));
    const cnt = st => ps.filter(p => p.status === st).length;
    const ref = [iso(mondayOf(new Date())), c ? mondayIso(c.start) : ''].sort().pop();
    const cut = parseIso(ref); cut.setDate(cut.getDate() - 21);
    const tr = W.tracking.filter(t => mondayIso(t.week) >= iso(cut));
    const weeks = [...new Set(tr.map(t => mondayIso(t.week)))].sort().map(wk => {
      const l = tr.filter(t => mondayIso(t.week) === wk);
      return { week: wk, kw: isoWeek(parseIso(wk)), done: l.length, more: l.filter(t => t.result === 'more').length, hours: sumHours(l) };
    });
    const w = weights(), B = valueBalance(ps, w);
    return {
      v: 1,
      week: c ? mondayIso(c.start) : null,
      kw: c ? isoWeek(parseIso(mondayIso(c.start))) : null,
      available: c && c.hours != null ? c.hours : null,
      planned,
      projects: ps.length,
      private_share: planned ? Math.round(100 * priv / planned) : null,
      open: cnt('open'), done: cnt('done'), more: cnt('more'), moved: cnt('moved'),
      comparisons: c ? c.imp.length + c.urg.length : 0,
      backlog: W.backlog.length,
      backlog_avg_shifts: W.backlog.length ? r1(W.backlog.reduce((s, p) => s + p.shifts, 0) / W.backlog.length) : null,
      done_4w: tr.length,
      more_4w: tr.filter(t => t.result === 'more').length,
      avg_shifts_done_4w: tr.length ? r1(tr.reduce((s, t) => s + t.shifts, 0) / tr.length) : null,
      weeks,
      values: w ? B.rows.map(r => ({ k: r.k, weight: Math.round(r.w), share: Math.round(r.share) })) : null,
      pv: App().pvCounts(),
    };
  }

  // ---------- Schnittstelle ----------
  window.PVWeek = {
    render(step) {
      if (step !== 6) justClosed = null;
      if (step === 2) renderPlan();
      else if (step === 3) renderCompare();
      else if (step === 4) renderResult();
      else if (step === 5) renderStatus();
      else if (step === 6) renderHistory();
    },
    // Für die Schritt-Tabs: null = erreichbar, sonst der Hinweis, was zuerst fehlt.
    block(n) {
      if (n === 6) return null;
      if (viewing) return n === 2 || n === 3 ? 'Abgeschlossene Wochen bearbeiten Sie unter „Ergebnis“ und „Projektstand“. Neue Projekte gehören in die aktuelle Woche.' : null;
      if (n === 2) return null;
      const c = peek();
      if (n === 3 && c && isOver(c)) return 'Diese Woche ist vorbei. Bitte zuerst abschließen, dann die aktuelle Woche planen.';
      if (n === 5) return c && c.projects.length ? null : 'Bitte zuerst unter „Projekte“ Projekte erfassen.';
      const k = c ? c.projects.filter(p => p.status === 'open').length : 0;
      if (k < 2) return 'Bitte zuerst unter „Projekte“ mindestens zwei Projekte erfassen.';
      if (k > MAXP) return `Bitte zuerst unter „Projekte“ auf höchstens ${MAXP} Projekte reduzieren.`;
      if (n === 3) return null;
      if (!analyses().complete) return 'Bitte zuerst alle Vergleiche beantworten (Wichtigkeit und Dringlichkeit).';
      return null;
    },
    complete: () => analyses().complete,
    data: () => W,
    // silent: aus dem Konto geladen, nicht erneut hochladen
    setData(o, silent) {
      W = sanitize(o); editId = null; valuesRun = false; viewing = null; dropStaleEmpty();
      setTimeout(checkClose, 300);
      if (silent) { try { localStorage.setItem(KEY, JSON.stringify(W)); } catch (e) { /* ohne Speicher */ } } else save();
    },
    isEmpty: () => !W.backlog.length && !W.tracking.length && !W.weeks.length && !W.values.answers.length && !(W.cur && W.cur.projects.length) && !W.plan.some(w => w.projects.length),
    stats,
    reset() {
      const sel = !viewing && W.sel && findOpen(W.sel);
      if (sel && sel !== W.cur) {
        if (!confirm(`Vorausplanung für KW ${kwOf(sel)} verwerfen? Alle anderen Wochen bleiben erhalten.`)) return false;
        W.plan = W.plan.filter(w => w !== sel); W.sel = null; editId = null; save();
        return true;
      }
      if (!confirm('Aktuelle Wochenplanung verwerfen?\n\nÜbernommene Projekte der Vorwoche gehen zurück in die Liste der nicht erledigten Projekte; die Tracking-Liste und die abgeschlossenen Wochen im Verlauf bleiben erhalten.')) return false;
      if (W.cur) {
        W.cur.projects.filter(p => p.carried && p.status !== 'dropped').forEach(p => {
          W.backlog.push(base(p));
        });
        W.tracking = W.tracking.filter(t => t.week !== W.cur.start);
      }
      W.cur = null; W.sel = null; editId = null; viewing = null; save();
      return true;
    },
  };

  dropStaleEmpty();
  setTimeout(checkClose, 700);
  setInterval(checkClose, 30 * 60 * 1000); // auch wenn die Seite über Mitternacht geöffnet bleibt
})();
