/* Révision par fiches (fiches Bristol d'Anaïs).
   Chaque fiche photographiée devient, dans un pack, une entrée `fiches[]` : un noyau fixe (définitions, règles, avec leurs mots clés)
   et un vivier d'exercices d'application (exercices écrits, ou générateurs de js/gen.js, toujours nouveaux).
   Séance : quatre fiches minimum ; pour chaque fiche, trois questions du noyau et un exercice ; réponses sur papier ;
   « su » seulement si tous les mots clés sont là et l'exercice est juste.
   Répétition espacée par boîtes : 1 jour, 3 jours, 1 semaine, 2 semaines, 1 mois, puis tous les 2 mois.
   « Su » fait monter d'une boîte, « pas su » renvoie en boîte 1. État sur le téléphone : S.fiches. */
(function () {
  const BOXES = [1, 3, 7, 14, 30, 60];
  const PER_SESSION = 4, CORE_PER_FICHE = 3, XP_PER_POINT = 10;
  const S = () => STORE.S;
  const today = () => STORE.today();
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

  // Inventaire : fiches des packs du dépôt (déjà filtrés en édition libre) et des packs importés, dans l'ordre d'arrivée
  function list() {
    const packs = (window.REPO_PACKS || []).filter((p) => !STORE.isLibre() || p.audience === "tous").concat(S().packs || []);
    const seen = new Map();
    packs.forEach((p) => (p.fiches || []).forEach((f, i) => {
      if (!f || !f.id) return;
      const prev = seen.get(f.id);
      // Une fiche reprise dans un pack plus récent (vivier complété) remplace l'ancienne, à la même place
      seen.set(f.id, Object.assign({ added: f.added || p.created || "", order: prev ? prev.order : seen.size }, f, { core: f.core || [], exos: f.exos || [] }));
    }));
    return Array.from(seen.values()).sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : a.order - b.order));
  }
  const byId = (id) => list().find((f) => f.id === id);
  function st(id) { const F = (S().fiches = S().fiches || {}); return F[id]; }
  function ensure(id) { const F = (S().fiches = S().fiches || {}); return (F[id] = F[id] || { b: 0, due: null, ok: 0, ko: 0, hist: [], cq: {}, ex: [] }); }

  const isNew = (f) => { const s = st(f.id); return !s || !s.hist.length; };
  const isDue = (f, t = today()) => { const s = st(f.id); return !!(s && s.due && s.due <= t); };
  // Fiches à revoir d'abord (les plus en retard en premier), puis les fiches neuves dans l'ordre de l'inventaire
  function queue(exclude = []) {
    const t = today(), all = list().filter((f) => !exclude.includes(f.id));
    const due = all.filter((f) => isDue(f, t)).sort((a, b) => (st(a.id).due < st(b.id).due ? -1 : st(a.id).due > st(b.id).due ? 1 : a.order - b.order));
    const fresh = all.filter(isNew);
    return { due, fresh };
  }
  // Séance du jour : quatre fiches ; les places que les fiches à revoir laissent libres vont aux fiches neuves.
  // S'il y a plus de quatre fiches à revoir, les autres attendent le lendemain.
  function todayPlan() { const { due, fresh } = queue(); return due.concat(fresh).slice(0, Math.max(0, PER_SESSION - doneToday().length)); }
  // « Encore une fiche » : la suivante dans le même ordre, hors fiches déjà faites aujourd'hui
  function nextExtra(doneIds) { const { due, fresh } = queue(doneIds); return due.concat(fresh)[0] || null; }
  function doneToday() { const t = today(); return list().filter((f) => { const s = st(f.id); return s && s.last === t; }); }

  // Questions d'une fiche pour cette séance : trois du noyau (les moins récemment posées), un exercice
  function build(f) {
    const s = st(f.id) || { cq: {}, ex: [], ko: 0 };
    const core = f.core.map((q, i) => ({ q, i, last: (s.cq || {})[i] || "" }))
      .sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : a.i - b.i)).slice(0, CORE_PER_FICHE)
      .sort((a, b) => a.i - b.i).map((x) => ({ kind: "core", i: x.i, q: x.q.q, a: x.q.a, kw: x.q.kw && x.q.kw.length ? x.q.kw : null, fig: x.q.fig }));
    return { fiche: f, core, exo: pickExo(f, s) };
  }
  // Plus une fiche résiste, plus la difficulté visée monte (niveaux 1 à 3)
  function targetLevel(s) { const ko = (s && s.ko) || 0; return ko >= 4 ? 3 : ko >= 2 ? 2 : 1; }
  function pickExo(f, s) {
    const used = new Set((s && s.ex) || []), lvl = targetLevel(s);
    const cand = f.exos.map((e, i) => ({ e, i })).filter((x) => !x.e.g && !used.has(x.i));
    const gens = f.exos.map((e, i) => ({ e, i })).filter((x) => x.e.g && window.GEN && GEN.list.includes(x.e.g));
    const dist = (x) => Math.abs((x.e.lvl || 1) - lvl);
    if (cand.length) { const best = Math.min(...cand.map(dist)); const pool = cand.filter((x) => dist(x) === best); const x = pool[0]; return { kind: "exo", i: x.i, q: x.e.q, a: x.e.a, x: x.e.x, fig: x.e.fig, lvl: x.e.lvl || 1 }; }
    if (gens.length) { const x = gens[Math.floor(Math.random() * gens.length)]; const c = GEN.run(x.e.g, x.e) || {}; return { kind: "exo", i: x.i, gen: x.e.g, q: c.q, a: genAnswer(c), x: c.x, svg: c.svg, lvl: x.e.lvl || 1 }; }
    // Vivier épuisé : on repose le plus ancien exercice, et le suivi parent le signale
    if (f.exos.length) { const i = (s.ex || [])[0] || 0, e = f.exos[i]; return { kind: "exo", i, q: e.q, a: e.a, x: e.x, fig: e.fig, lvl: e.lvl || 1, reused: true }; }
    return null;
  }
  function genAnswer(c) {
    if (!c) return "";
    if (c.k === "q") return c.c ? c.c[c.a] : "";
    if (c.k === "i") return Array.isArray(c.a) ? c.a[0] : c.a;
    if (c.k === "o") return (c.items || []).join(" → ");
    if (c.k === "p") return (c.pairs || []).map((p) => p.join(" = ")).join(" ; ");
    if (c.k === "s") return (c.items || []).map(([t, b]) => `${t} : ${(c.bins || [])[b]}`).join(" ; ");
    return c.a != null ? String(c.a) : "";
  }
  // Exercices écrits pas encore donnés (hors générateurs), pour savoir quand compléter le vivier
  function stock(f) { const s = st(f.id), used = new Set((s && s.ex) || []); return { left: f.exos.filter((e, i) => !e.g && !used.has(i)).length, gen: f.exos.some((e) => e.g) }; }

  // Résultat d'une fiche. marks : { core: [nombre de mots clés cochés / total, …], exo: true|false } ; su = tout est juste.
  // L'élève peut toujours dire « pas su » ; elle ne peut pas dire « su » s'il manque quelque chose.
  function record(plan, su, points) {
    const f = plan.fiche, s = ensure(f.id), t = today();
    const first = !s.hist.length;
    // Une fiche vue pour la première fois entre en boîte 1 (revue le lendemain), quel que soit le résultat
    s.b = first ? 1 : su ? Math.min(s.b + 1, BOXES.length) : 1;
    s.due = addDays(t, BOXES[s.b - 1]);
    if (su) s.ok++; else s.ko++;
    s.hist.push([t, su ? 1 : 0]); if (s.hist.length > 60) s.hist = s.hist.slice(-60);
    s.last = t; s.first = s.first || t;
    plan.core.forEach((q) => { s.cq[q.i] = t; });
    if (plan.exo && !plan.exo.gen) { s.ex = (s.ex || []).filter((i) => i !== plan.exo.i); s.ex.push(plan.exo.i); }
    // XP : 10 par question juste ; chaque question compte comme une révision (Ki du jour, flamme)
    let up = 0, flame = false;
    for (let k = 0; k < points.total; k++) { if (STORE.countReview()) flame = true; }
    if (points.ok) up = STORE.addXP(points.ok * XP_PER_POINT);
    STORE.save();
    return { box: s.b, due: s.due, up, flame, xp: points.ok * XP_PER_POINT };
  }

  // Suivi parent : fiches qui résistent (au moins deux « pas su », ou retombée en boîte 1 après un échec), viviers à compléter
  function resisting() {
    return list().map((f) => ({ f, s: st(f.id) })).filter(({ s }) => s && s.hist.length && (s.ko >= 2 || (s.b === 1 && s.ko >= 1 && s.hist.length > 1)))
      .sort((a, b) => b.s.ko - a.s.ko || (a.s.due < b.s.due ? -1 : 1));
  }
  function lowStock() { return list().filter((f) => { const k = stock(f); return !k.gen && k.left <= 2 && !isNew(f); }); }
  function summary() {
    const L = list(), t = today();
    const boxes = BOXES.map(() => 0); let fresh = 0;
    L.forEach((f) => { const s = st(f.id); if (!s || !s.hist.length) fresh++; else boxes[s.b - 1]++; });
    return { total: L.length, fresh, boxes, due: L.filter((f) => isDue(f, t)).length, plan: todayPlan().length, done: doneToday().length };
  }
  const boxLabel = (b) => ["", "demain", "dans 3 jours", "dans 1 semaine", "dans 2 semaines", "dans 1 mois", "dans 2 mois"][b] || "";

  window.FICHES = { BOXES, PER_SESSION, CORE_PER_FICHE, XP_PER_POINT, list, byId, st, isNew, isDue, queue, todayPlan, nextExtra, doneToday, build, record, stock, resisting, lowStock, summary, boxLabel, targetLevel, genAnswer, daysBetween, addDays };
})();
