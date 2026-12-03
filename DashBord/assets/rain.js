/* Simulation de pluie + Code & exemples — module ajouté (n'altère aucun module existant).
 * Portage du notebook : capteur de pluie, simuler_pompe (pluie), simuler_reguliere, simuler_intelligente_avec_pluie. */
(function () {
  const M = window.IrrigationModel, R = window.RAIN_DATA, CD = window.CODE_DATA;
  if (!M || !R) return;
  const $ = id => document.getElementById(id), N = R.T.length, fmt = (v, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const COL = { reg: '#E07C24', int: '#9fb4ad', lock: '#1FB394', rain: '#7bc9ed' };
  const PRESETS = {
    notebook: { days: R.jours_pluie, start: 14, dur: 4, int: R.intensite, seuil: 35 },
    humide: { days: [2, 3, 5, 7, 9, 12, 13, 14], start: 5, dur: 4, int: 2, seuil: 30 },
    orage: { days: [6], start: 5, dur: 3, int: 8, seuil: 30 },
    aucune: { days: [], start: 14, dur: 4, int: R.intensite, seuil: 30 },
  };
  const st = { days: new Set(PRESETS.notebook.days), start: 14, dur: 4, int: R.intensite, seuil: M.DEFAULTS.SEUIL_HUMIDITE, lock: true, hour: 0, timer: null, tab: 'p1' };

  function rainArray(P) {
    const a = new Array(N).fill(0);
    P.days.forEach(d => { for (let k = 0; k < P.dur; k++) { const i = (d - 1) * 24 + P.start + k; if (i >= 0 && i < N) a[i] = P.int; } });
    return a;
  }
  /** mode : 'reg' (horaire fixe) · 'int' (decider_arrosage seul) · 'lock' (verrou capteur de pluie) */
  function run(mode, P, pluie) {
    const p = Object.assign({}, M.DEFAULTS, { SEUIL_HUMIDITE: P.seuil, DUREE_REG: 1 });
    let h = R.propre[0], act = false; const H = [], A = [], B = [];
    for (let i = 0; i < N; i++) {
      const T = R.T[i], r = pluie[i], hr = i % 24;
      if (mode === 'reg') act = hr >= p.HEURE_REG && hr < p.HEURE_REG + p.DUREE_REG;
      else if (mode === 'lock' && r > 0) act = false;
      else act = M.deciderArrosage(h, T, act, p);
      B.push(h);
      h = M.pasSol(h, T, (act ? p.APPORT_ARROSAGE : 0) + r, p);
      H.push(h); A.push(act ? 1 : 0);
    }
    let cyc = A[0], heures = 0, sousPluie = 0, sec = 0;
    for (let i = 0; i < N; i++) { heures += A[i]; if (i && A[i] && !A[i - 1]) cyc++; if (A[i] && pluie[i] > 0) sousPluie++; if (B[i] < p.SEUIL_HUMIDITE) sec++; }
    return { h: H, avant: B, pump: A, cycles: cyc, heures, eau: heures * p.DEBIT_EAU_L_H, sousPluie, sec: sec / N * 100 };
  }
  function simulate(P) {
    const pluie = rainArray(P);
    return { pluie, reg: run('reg', P, pluie), int: run('int', P, pluie), lock: run('lock', P, pluie), mmTotal: pluie.reduce((s, v) => s + v, 0), hPluie: pluie.filter(v => v > 0).length };
  }
  window.TerraRain = { simulate, rainArray };

  /* ---------- tracé canvas commun ---------- */
  function draw(cv, cfg) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const L = 34, Rr = 8, Tt = cfg.rain ? 38 : 8, Bb = 22, pw = w - L - Rr, ph = h - Tt - Bb;
    const X = i => L + i / (N - 1) * pw, Y = v => Tt + ph * (1 - (v - cfg.min) / (cfg.max - cfg.min));
    g.font = '9px DM Mono,monospace'; g.fillStyle = '#7f9c90'; g.strokeStyle = 'rgba(202,235,218,.10)'; g.lineWidth = 1;
    for (let v = cfg.min; v <= cfg.max; v += cfg.step) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - Rr, Y(v)); g.stroke(); g.fillText(v, 4, Y(v) + 3); }
    for (let d = 0; d < 14; d += 2) g.fillText('J' + (d + 1), X(d * 24) + 2, h - 6);
    if (cfg.rain) { const mx = Math.max(...cfg.rain, 1); g.fillStyle = 'rgba(123,201,237,.75)'; cfg.rain.forEach((r, i) => { if (r > 0) g.fillRect(X(i) - 1, 6, Math.max(pw / N, 2), 4 + 26 * r / mx); }); g.fillStyle = '#7bc9ed'; g.fillText('PLUIE', L + 2, 34); }
    (cfg.hlines || []).forEach(l => { g.setLineDash([5, 4]); g.strokeStyle = l.c; g.beginPath(); g.moveTo(L, Y(l.v)); g.lineTo(w - Rr, Y(l.v)); g.stroke(); g.setLineDash([]); });
    (cfg.bands || []).forEach((b, k) => { g.fillStyle = b.c; b.v.forEach((a, i) => { if (a) g.fillRect(X(i), h - Bb - 5 - k * 6, Math.max(pw / N, 1.5), 4); }); });
    cfg.series.forEach(s => { g.strokeStyle = s.c; g.lineWidth = s.w || 1.8; g.beginPath(); s.v.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke(); });
    if (cfg.cursor != null) { g.strokeStyle = '#edf8ef'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(cfg.cursor), Tt - 4); g.lineTo(X(cfg.cursor), h - Bb); g.stroke(); }
    cv._X = { L, pw };
  }

  /* ---------- rendu principal ---------- */
  let S;
  function render() {
    S = simulate(st);
    const sel = st.lock ? S.lock : S.int, hr = st.hour;
    $('rainChart').dataset.ready = 1;
    draw($('rainChart'), { min: 0, max: 100, step: 20, rain: S.pluie, cursor: hr,
      hlines: [{ v: st.seuil, c: '#e15759' }, { v: M.DEFAULTS.SEUIL_ARRET, c: 'rgba(164,242,188,.5)' }],
      bands: [{ v: S.reg.pump, c: COL.reg }, { v: S.int.pump, c: COL.int }, { v: S.lock.pump, c: COL.lock }],
      series: [{ v: S.reg.h, c: COL.reg }, { v: S.int.h, c: COL.int, w: 1.4 }, { v: S.lock.h, c: COL.lock, w: 2.2 }] });
    const sav = S.reg.eau ? (1 - S.lock.eau / S.reg.eau) * 100 : 0;
    $('rainKpis').innerHTML = [
      ['Pluie totale', fmt(S.mmTotal, 1) + ' mm', S.hPluie + ' h de pluie'],
      ['Régulière', fmt(S.reg.eau) + ' L', S.reg.heures + ' h · ' + S.reg.sousPluie + ' h sous la pluie'],
      ['Intelligente', fmt(S.int.eau) + ' L', 'sans capteur · ' + S.int.sousPluie + ' h sous la pluie'],
      ['Intelligente + pluie', fmt(S.lock.eau) + ' L', S.lock.heures + ' h · ' + S.lock.sousPluie + ' h sous la pluie'],
      ['Économie vs régulière', fmt(sav, 0) + ' %', fmt(S.reg.eau - S.lock.eau) + ' L évités'],
      ['Temps sous seuil', fmt(S.lock.sec, 1) + ' %', 'régulière : ' + fmt(S.reg.sec, 1) + ' %'],
    ].map(k => `<div class="rain-kpi"><small>${k[0]}</small><strong>${k[1]}</strong><span>${k[2]}</span></div>`).join('');
    scene(); code();
  }
  function scene() {
    const i = st.hour, raining = S.pluie[i] > 0, pump = (st.lock ? S.lock : S.int).pump[i] === 1, hum = (st.lock ? S.lock : S.int).avant[i];
    const sc = $('rainScene'); sc.classList.toggle('raining', raining); sc.classList.toggle('pump', pump); sc.classList.toggle('lockon', raining && st.lock);
    $('rsHeure').textContent = `J${Math.floor(i / 24) + 1} · ${String(i % 24).padStart(2, '0')}h`;
    $('rsPluie').textContent = fmt(S.pluie[i], 1) + ' mm/h'; $('rsPluieChip').classList.toggle('rainy', raining);
    $('rsHum').textContent = fmt(hum, 1) + ' %'; $('rsTemp').textContent = fmt(R.T[i], 1) + ' °C';
    $('rsPompe').textContent = pump ? 'ON' : (raining && st.lock ? 'VERROUILLÉE (PLUIE)' : 'OFF'); $('rsPompeChip').classList.toggle('off', !pump);
    $('rsGauge').setAttribute('height', Math.max(2, hum * 0.9)); $('rsGauge').setAttribute('y', 215 - Math.max(2, hum * 0.9));
    $('rsReg').textContent = S.reg.pump[i] ? 'ON' : 'OFF'; $('rainTime').textContent = `${i + 1}/${N} h`; $('rainScrub').value = i;
    $('rsVerdict').innerHTML = raining ? (st.lock ? '<b>Pluie détectée</b> → la pompe est coupée, le sol se recharge gratuitement.' : '<b>Il pleut</b>, mais sans capteur la pompe peut continuer à arroser (gaspillage).') : pump ? '<b>Sol sec</b> sous le seuil ajusté → arrosage en cours.' : 'Ciel dégagé, sol suffisant → surveillance.';
  }
  function bind() {
    const chips = $('rainDays'); chips.innerHTML = Array.from({ length: 14 }, (_, k) => `<button data-d="${k + 1}">J${k + 1}</button>`).join('');
    chips.addEventListener('click', e => { const d = +e.target.dataset.d; if (!d) return; st.days.has(d) ? st.days.delete(d) : st.days.add(d); sync(); });
    [['rInt', 'int', 1], ['rDur', 'dur', 0], ['rStart', 'start', 0], ['rSeuil', 'seuil', 0]].forEach(([id, k]) => $(id).addEventListener('input', e => { st[k] = +e.target.value; sync(); }));
    $('rLock').addEventListener('change', e => { st.lock = e.target.checked; sync(); });
    document.querySelectorAll('#rainPresets button').forEach(b => b.addEventListener('click', () => { const p = PRESETS[b.dataset.p]; st.days = new Set(p.days); st.start = p.start; st.dur = p.dur; st.int = p.int; st.seuil = p.seuil; sync(); }));
    $('rainScrub').addEventListener('input', e => { st.hour = +e.target.value; render(); });
    $('rainChart').addEventListener('click', e => { const c = e.currentTarget, x = e.clientX - c.getBoundingClientRect().left, { L, pw } = c._X; st.hour = Math.max(0, Math.min(N - 1, Math.round((x - L) / pw * (N - 1)))); render(); });
    $('rainPlay').addEventListener('click', () => {
      if (st.timer) { clearInterval(st.timer); st.timer = null; $('rainPlay').textContent = '▶ Rejouer'; return; }
      if (st.hour >= N - 1) st.hour = 0; $('rainPlay').textContent = 'Ⅱ Pause';
      st.timer = setInterval(() => { if (st.hour >= N - 1) { clearInterval(st.timer); st.timer = null; $('rainPlay').textContent = '▶ Rejouer'; return; } st.hour++; render(); }, 70);
    });
    $('rainJump').addEventListener('click', () => { const f = S.pluie.findIndex(v => v > 0); if (f >= 0) { st.hour = Math.max(0, f - 2); render(); } });
    document.querySelectorAll('#codeTabs button').forEach(b => b.addEventListener('click', () => { st.tab = b.dataset.t; code(); }));
    window.addEventListener('resize', render); sync();
  }
  function sync() {
    $('rInt').value = st.int; $('rDur').value = st.dur; $('rStart').value = st.start; $('rSeuil').value = st.seuil; $('rLock').checked = st.lock;
    $('rIntO').textContent = fmt(st.int, 1) + ' mm/h'; $('rDurO').textContent = st.dur + ' h'; $('rStartO').textContent = String(st.start).padStart(2, '0') + 'h'; $('rSeuilO').textContent = st.seuil + ' %';
    document.querySelectorAll('#rainDays button').forEach(b => b.classList.toggle('on', st.days.has(+b.dataset.d)));
    render();
  }

  /* ---------- Code & exemples ---------- */
  const WHY = {
    p1: 'Le <b>capteur de pluie</b> génère des averses (jours 4, 8 et 11 à 14 h, 4 h × 2,5 mm/h). La pluie s’ajoute à l’humidité via <code>pas_sol(h, T, apport)</code> : 1 mm de pluie = 1 point d’humidité. Le notebook ajoute ainsi le scénario <b>pluvieux</b> aux quatre autres.',
    p2: '<code>seuil_ajuste</code> relève le seuil quand il fait chaud et l’abaisse quand il fait froid. <code>decider_arrosage</code> ajoute une <b>hystérésis</b> : démarrage sous le seuil, arrêt seulement à 60 %. Les 6 exemples ci-contre sont évalués en direct.',
    p3: '<code>simuler_pompe</code> rejoue chaque heure : décision, apport d’arrosage <b>+ apport de la pluie</b>, nouvelle humidité. Sans capteur, la pompe ne « sait » pas qu’il pleut : l’exemple montre les cycles produits avec la pluie réglée plus haut.',
    p4: 'Trois stratégies sur la même météo : <b>régulière</b> (6 h chaque jour, même sous la pluie), <b>intelligente</b> et <b>intelligente + capteur de pluie</b> (si pluie &gt; 0 → pompe OFF). Les barres comparent l’eau consommée.',
  };
  function hl(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(#[^\n]*)/g, '<span class="cm">$1</span>')
      .replace(/\b(def|return|if|elif|else|for|in|import|from|as|and|not|True|False|None)\b(?![^<]*<\/span>)/g, '<span class="kw">$1</span>')
      .replace(/\b(seuil_ajuste|decider_arrosage|simuler_pompe|simuler_reguliere|simuler_intelligente_avec_pluie|indicateurs|generer_pluie|pas_sol|perte_humidite)\b(?![^<]*<\/span>)/g, '<span class="fn">$1</span>');
  }
  function code() {
    const t = st.tab; document.querySelectorAll('#codeTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $('codePre').innerHTML = hl(CD[t].f); $('codeWhy').innerHTML = WHY[t];
    const D = window.SIM_DATA; let ex = '';
    if (t === 'p1') ex = '<h5>ILLUSTRATION · HUMIDITÉ SANS ARROSAGE</h5><canvas class="ex-canvas" id="exCv"></canvas><div class="ex-row"><span>Normal</span><b>' + fmt(D.scenarios.normal.vraie[N - 1], 1) + ' % à J14</b></div><div class="ex-row"><span>Pluvieux (30 mm)</span><b class="t">' + fmt(R.vraie[N - 1], 1) + ' % à J14</b></div>';
    if (t === 'p2') { const q = [[25, 20, false], [36, 20, false], [38, 35, false], [34, 20, false], [45, 20, true], [60, 20, true]], p = Object.assign({}, M.DEFAULTS, { SEUIL_HUMIDITE: 35 }); ex = '<h5>EXEMPLES EN DIRECT (seuil de base 35 %)</h5>' + q.map(a => { const r = M.deciderArrosage(a[0], a[1], a[2], p); return `<div class="ex-row"><span>decider_arrosage(${a[0]}, ${a[1]}${a[2] ? ', True' : ''})</span><b class="${r ? 't' : 'f'}">${r ? 'True' : 'False'}</b></div>`; }).join(''); }
    if (t === 'p3') { const A = S.int.pump, hist = []; for (let i = 0; i < N; i++) if (A[i] && !A[i - 1]) { let k = i; while (k < N && A[k]) k++; hist.push([i, k - i]); } ex = '<h5>HISTORIQUE (SANS CAPTEUR DE PLUIE)</h5><canvas class="ex-canvas" id="exCv"></canvas>' + (hist.slice(0, 5).map(x => `<div class="ex-row"><span>J${Math.floor(x[0] / 24) + 1} · ${String(x[0] % 24).padStart(2, '0')}h</span><b>${x[1]} h</b></div>`).join('') || '<div class="ex-row"><span>Aucun arrosage</span><b>0</b></div>'); }
    if (t === 'p4') { const mx = Math.max(S.reg.eau, S.int.eau, S.lock.eau, 1); ex = '<h5>EAU CONSOMMÉE · 14 JOURS</h5><div class="ex-bars">' + [['Régulière', S.reg.eau, COL.reg], ['Intelligente', S.int.eau, COL.int], ['+ capteur pluie', S.lock.eau, COL.lock]].map(b => `<div class="ex-bar"><span>${b[0]}</span><i style="width:${Math.max(3, b[1] / mx * 100)}%;background:${b[2]}"></i><b>${fmt(b[1])} L</b></div>`).join('') + '</div>'; }
    $('codeEx').innerHTML = ex;
    const cv = $('exCv'); if (cv && t === 'p1') draw(cv, { min: 0, max: 100, step: 25, rain: R.pluie, series: [{ v: D.scenarios.normal.vraie, c: '#9fb4ad' }, { v: R.vraie, c: COL.rain, w: 2 }] });
    if (cv && t === 'p3') draw(cv, { min: 0, max: 100, step: 25, rain: S.pluie, hlines: [{ v: st.seuil, c: '#e15759' }], bands: [{ v: S.int.pump, c: COL.lock }], series: [{ v: S.int.h, c: COL.rain, w: 2 }] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
