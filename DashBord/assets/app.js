/* TerraPulse — tableau de bord d'irrigation intelligente.
 * Données : window.SIM_DATA (assets/simulation-data.js, généré depuis le notebook).
 * Modèle  : window.IrrigationModel (assets/model.js, portage des parties 1 à 4).
 */
(() => {
  'use strict';
  const D = window.SIM_DATA, M = window.IrrigationModel;
  const $ = id => document.getElementById(id);
  const N = D.scenarios.normal.T.length; // 336 heures
  const JOURS = N / 24;

  const C = {
    reg: '#E07C24', int: '#1FB394', normal: '#3E9BE0', limite: '#B98714', canicule: '#E0507A', capteur_defaillant: '#9aa9a4',
    drought: '#E15759', lime: '#d5ef88', amber: '#f4c56a', cold: '#7bc9ed', text: '#d5ebdd', muted: '#6d8e80',
    grid: 'rgba(191,225,206,.08)', surface: '#10302d', white: '#e8f2ec',
  };
  const NAMES = { normal: 'Normal', limite: 'Limite', canicule: 'Canicule', capteur_defaillant: 'Capteur défaillant' };
  const MONO = '"DM Mono", ui-monospace, monospace';

  // ---------- formatage ----------
  const nf = {};
  const fmt = (n, d = 1) => {
    if (n === null || n === undefined || Number.isNaN(n)) return '—';
    nf[d] ??= new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    return nf[d].format(n);
  };
  const pad2 = n => String(n).padStart(2, '0');
  const dayOf = i => Math.floor(i / 24) + 1;
  const dateLabel = i => `${pad2(dayOf(i))} juin · ${pad2(i % 24)}:00`;
  const iso = i => `2026-06-${pad2(dayOf(i))} ${pad2(i % 24)}:00:00`;
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- état ----------
  const state = {
    sc: 'normal', params: { ...M.DEFAULTS }, index: N, running: false, paused: false, timer: null,
    heatSc: 'canicule', previewMode: '0', pump: null, cmp: null, resumes: null, decisions: null,
  };

  function compute() {
    const p = state.params;
    state.pump = M.simulerPompe(D.scenarios[state.sc], p);
    state.cmp = M.comparer(D, p);
    state.resumes = Object.fromEntries(M.SCENARIO_ORDER.map(n => [n, M.resumeScenario(D.scenarios[n], p)]));
    state.decisions = Object.fromEntries(M.SCENARIO_ORDER.map(n => [n, M.appliquerDecision(D.scenarios[n], p)]));
  }

  // =====================================================================
  //  Moteur de graphiques canvas (lignes, barres, carte de chaleur) + survol
  // =====================================================================
  const tip = $('tooltip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.classList.add('show');
    const r = tip.getBoundingClientRect();
    let left = x + 14, top = y + 14;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > innerHeight - 8) top = y - r.height - 14;
    tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, top) + 'px';
  }
  const hideTip = () => tip.classList.remove('show');
  const tipHTML = (title, rows) => `<div class="tt-title">${esc(title)}</div>` + rows.map(r =>
    `<div class="tt-row"><span>${r.color ? `<i style="background:${r.color}"></i>` : ''}${esc(r.label)}</span><b>${esc(r.value)}</b></div>`).join('');

  function setup(canvas) {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }
  function bindHover(canvas) {
    if (canvas._bound) return; canvas._bound = true;
    canvas.addEventListener('pointermove', e => canvas._hover && canvas._hover(e));
    canvas.addEventListener('pointerleave', () => { canvas._leave && canvas._leave(); hideTip(); });
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, Math.abs(h) / 2);
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h); ctx.closePath();
  }

  /** Graphique en lignes, domaine x = indices horaires [from, to]. */
  function lineChart(canvas, cfg) {
    canvas._cfg = cfg; bindHover(canvas);
    const draw = hoverI => {
      const { ctx, w, h } = setup(canvas);
      const P = { l: 36, r: cfg.endLabels ? 70 : 12, t: 10, b: 22 };
      const pw = w - P.l - P.r, ph = h - P.t - P.b;
      const { from, to, yMin, yMax } = cfg;
      const span = Math.max(1, to - from);
      const X = i => P.l + (i - from) / span * pw;
      const Y = v => P.t + (1 - (v - yMin) / (yMax - yMin)) * ph;
      ctx.clearRect(0, 0, w, h);
      // zones horizontales
      (cfg.bands || []).forEach(b => { ctx.fillStyle = b.color; ctx.fillRect(P.l, Y(b.y1), pw, Y(b.y0) - Y(b.y1)); });
      // grille + axe y
      ctx.font = `9.5px ${MONO}`; ctx.textBaseline = 'middle';
      (cfg.yTicks || []).forEach(v => {
        const y = Math.round(Y(v)) + .5;
        ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(P.l + pw, y); ctx.stroke();
        ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.fillText(v + (cfg.ySuffix || ''), P.l - 6, y);
      });
      // axe x : pas adaptatif
      const pxPerH = pw / span, steps = [1, 2, 3, 6, 12, 24, 48, 72, 168];
      const step = steps.find(s => s * pxPerH >= 58) || 168;
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = C.muted;
      for (let i = Math.ceil(from / step) * step; i <= to; i += step) {
        const x = X(i);
        ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(Math.round(x) + .5, P.t); ctx.lineTo(Math.round(x) + .5, P.t + ph); ctx.stroke();
        const lbl = step >= 24 ? `${pad2(dayOf(i))} juin` : `${pad2(dayOf(i))}/06 ${pad2(i % 24)}h`;
        ctx.fillText(lbl, Math.min(Math.max(x, P.l + 22), P.l + pw - 22), h - 6);
      }
      // bandes « pompe active » (unités de données)
      (cfg.pumps || []).forEach(pb => {
        ctx.fillStyle = pb.color; const y0 = Y(pb.y1), hh = Y(pb.y0) - Y(pb.y1);
        const lim = Math.min(to, pb.upto ?? to);
        for (let i = from; i <= lim; i++) if (pb.values[i]) ctx.fillRect(X(i), y0, Math.max(1.5, pxPerH), hh);
      });
      // lignes horizontales
      (cfg.hlines || []).forEach(l => {
        const y = Y(l.y); ctx.strokeStyle = l.color; ctx.lineWidth = 1.5; ctx.setLineDash(l.dash || [5, 4]);
        ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(P.l + pw, y); ctx.stroke(); ctx.setLineDash([]);
        if (l.label) { ctx.font = `9.5px ${MONO}`; ctx.fillStyle = l.textColor || C.text; ctx.textAlign = 'left'; ctx.fillText(l.label, P.l + 6, y + (l.below ? 13 : -5)); }
      });
      // séries
      const ends = [];
      (cfg.series || []).forEach(s => {
        const lim = Math.min(to, s.upto ?? to);
        if (s.dots) {
          for (let i = from; i <= lim; i++) {
            const v = s.values[i]; if (v === null) continue;
            ctx.fillStyle = (s.dotColorAt && s.dotColorAt(i)) || s.color;
            ctx.beginPath(); ctx.arc(X(i), Y(v), s.r || 1.8, 0, Math.PI * 2); ctx.fill();
          }
          return;
        }
        ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2; ctx.setLineDash(s.dash || []);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = s.alpha ?? 1;
        ctx.beginPath(); let pen = false, stepPrev = null;
        for (let i = from; i <= lim; i++) {
          const v = s.values[i]; if (v === null) { pen = false; continue; }
          const x = X(i), y = Y(v);
          if (!pen) { ctx.moveTo(x, y); pen = true; }
          else if (s.step) { ctx.lineTo(x, Y(stepPrev)); ctx.lineTo(x, y); }
          else ctx.lineTo(x, y);
          stepPrev = v;
        }
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        if (cfg.endLabels && s.label && lim >= from) ends.push({ y: Y(s.values[lim]), x: X(lim), s });
      });
      // étiquettes directes en bout de courbe (anti-collision)
      if (ends.length) {
        ends.sort((a, b) => a.y - b.y);
        for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 13) ends[k].y = ends[k - 1].y + 13;
        const over = ends[ends.length - 1].y - (P.t + ph); if (over > 0) ends.forEach(e => e.y -= over);
        ctx.font = `600 10.5px "DM Sans", sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ends.forEach(e => { ctx.fillStyle = e.s.color; ctx.fillRect(e.x + 6, e.y - 1, 8, 2); ctx.fillStyle = C.text; ctx.fillText(e.s.label, e.x + 18, e.y); });
      }
      // marqueurs
      (cfg.markers || []).forEach(m => {
        if (m.i < from || m.i > to) return;
        ctx.fillStyle = C.surface; ctx.beginPath(); ctx.arc(X(m.i), Y(m.y), 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = m.color; ctx.beginPath(); ctx.arc(X(m.i), Y(m.y), 4, 0, Math.PI * 2); ctx.fill();
      });
      // survol
      if (hoverI !== null && hoverI !== undefined) {
        const x = X(hoverI);
        ctx.strokeStyle = 'rgba(232,242,236,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, P.t); ctx.lineTo(x, P.t + ph); ctx.stroke();
        (cfg.series || []).forEach(s => {
          if (s.dots || s.noHover) return; const v = s.values[hoverI]; if (v === null || hoverI > (s.upto ?? to)) return;
          ctx.fillStyle = C.surface; ctx.beginPath(); ctx.arc(x, Y(v), 5.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x, Y(v), 4, 0, Math.PI * 2); ctx.fill();
        });
      }
      canvas._geom = { P, pw, from, to, span };
    };
    canvas._draw = draw;
    canvas._hover = e => {
      const g = canvas._geom; if (!g) return;
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left;
      if (mx < g.P.l - 6 || mx > g.P.l + g.pw + 6) { draw(null); hideTip(); return; }
      let i = Math.round(g.from + (mx - g.P.l) / g.pw * g.span);
      i = Math.max(g.from, Math.min(Math.min(g.to, cfg.hoverMax ?? g.to), i));
      draw(i);
      const t = cfg.tooltip && cfg.tooltip(i); if (t) showTip(tipHTML(t.title, t.rows), e.clientX, e.clientY);
    };
    canvas._leave = () => draw(null);
    draw(null);
  }

  /** Barres groupées : catégories × (régulière, intelligente). */
  function barChart(canvas, cfg) {
    bindHover(canvas);
    const draw = hover => {
      const { ctx, w, h } = setup(canvas);
      const P = { l: 38, r: 8, t: cfg.badges ? 34 : 18, b: 24 };
      const pw = w - P.l - P.r, ph = h - P.t - P.b;
      const Y = v => P.t + (1 - v / cfg.yMax) * ph;
      ctx.clearRect(0, 0, w, h); ctx.font = `9.5px ${MONO}`;
      cfg.yTicks.forEach(v => {
        const y = Math.round(Y(v)) + .5; ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(P.l + pw, y); ctx.stroke();
        ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(fmt(v, 0), P.l - 6, y);
      });
      const gw = pw / cfg.cats.length, bw = Math.min(36, gw * .3), rects = [];
      cfg.cats.forEach((cat, ci) => {
        const cx = P.l + gw * (ci + .5);
        cfg.groups.forEach((g, gi) => {
          const v = cfg.values[ci][gi], x = cx + (gi === 0 ? -bw - 1 : 1), y = Y(Math.min(v, cfg.yMax)), bh = P.t + ph - y;
          ctx.fillStyle = g.color; ctx.globalAlpha = hover && (hover.ci !== ci || hover.gi !== gi) ? .55 : 1;
          if (bh > 0.5) { roundRect(ctx, x, y, bw, bh, 4); ctx.fill(); } else { ctx.fillRect(x, P.t + ph - 1.5, bw, 1.5); }
          ctx.globalAlpha = 1;
          ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `600 10px ${MONO}`;
          ctx.fillText(cfg.fmt(v), x + bw / 2, y - 5);
          rects.push({ x: x - 3, y: Math.min(y, P.t + ph - 12), w: bw + 6, h: Math.max(bh, 12), ci, gi, v });
        });
        ctx.fillStyle = C.muted; ctx.font = `10px "DM Sans", sans-serif`; ctx.textAlign = 'center'; ctx.fillText(cat, cx, h - 6);
        if (cfg.badges) {
          const txt = cfg.badges[ci]; ctx.font = `700 10.5px ${MONO}`; const tw = ctx.measureText(txt).width + 12;
          const by = Math.max(4, Y(Math.max(...cfg.values[ci])) - 34);
          ctx.fillStyle = C.int; roundRect(ctx, cx - tw / 2, by, tw, 18, 5); ctx.fill();
          ctx.fillStyle = '#06261d'; ctx.textBaseline = 'middle'; ctx.fillText(txt, cx, by + 9.5);
        }
      });
      canvas._rects = rects;
    };
    canvas._hover = e => {
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const hit = (canvas._rects || []).find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y - 16 && my <= b.y + b.h);
      draw(hit || null);
      if (hit) showTip(tipHTML(`${cfg.cats[hit.ci]} · ${cfg.groups[hit.gi].label}`, [{ color: cfg.groups[hit.gi].color, label: cfg.title, value: cfg.fmt(hit.v) + (cfg.unit || '') }]), e.clientX, e.clientY);
      else hideTip();
    };
    canvas._leave = () => draw(null);
    draw(null);
  }

  // Carte de couleurs RdYlBu (matplotlib), vmin 20, vmax 100 — identique au notebook
  const RDYLBU = ['#a50026', '#d73027', '#f46d43', '#fdae61', '#fee090', '#ffffbf', '#e0f3f8', '#abd9e9', '#74add1', '#4575b4', '#313695'].map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));
  function rdylbu(v, vmin = 20, vmax = 100) {
    const t = Math.min(1, Math.max(0, (v - vmin) / (vmax - vmin))) * (RDYLBU.length - 1);
    const i = Math.min(RDYLBU.length - 2, Math.floor(t)), f = t - i, a = RDYLBU[i], b = RDYLBU[i + 1];
    return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * f)).join(',')})`;
  }
  function heatmap(canvas, sim, label) {
    bindHover(canvas);
    const draw = hover => {
      const { ctx, w, h } = setup(canvas);
      const P = { l: 26, r: 4, t: 4, b: 20 }, pw = w - P.l - P.r, ph = h - P.t - P.b;
      const cw = pw / 24, chh = ph / JOURS;
      ctx.clearRect(0, 0, w, h);
      for (let d = 0; d < JOURS; d++) for (let hr = 0; hr < 24; hr++) {
        const i = d * 24 + hr, x = P.l + hr * cw, y = P.t + d * chh;
        ctx.fillStyle = rdylbu(sim.humidite[i]); ctx.fillRect(x, y, cw - (cw > 6 ? 1 : 0), chh - 1);
        if (sim.pompe[i]) { ctx.fillStyle = 'rgba(6,24,23,.75)'; ctx.beginPath(); ctx.arc(x + cw / 2, y + chh / 2, Math.min(2.4, cw / 4), 0, Math.PI * 2); ctx.fill(); }
      }
      if (hover) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.strokeRect(P.l + hover.hr * cw, P.t + hover.d * chh, cw - 1, chh - 1); }
      ctx.font = `9px ${MONO}`; ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let d = 0; d < JOURS; d += 2) ctx.fillText(d + 1, P.l - 6, P.t + d * chh + chh / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      for (let hr = 0; hr < 24; hr += 3) ctx.fillText(hr + 'h', P.l + hr * cw + cw / 2, h - 5);
      canvas._g = { P, cw, chh };
    };
    canvas._hover = e => {
      const g = canvas._g; if (!g) return; const r = canvas.getBoundingClientRect();
      const hr = Math.floor((e.clientX - r.left - g.P.l) / g.cw), d = Math.floor((e.clientY - r.top - g.P.t) / g.chh);
      if (hr < 0 || hr > 23 || d < 0 || d >= JOURS) { draw(null); hideTip(); return; }
      const i = d * 24 + hr; draw({ hr, d });
      showTip(tipHTML(`${label} · jour ${d + 1} · ${pad2(hr)}:00`, [
        { color: rdylbu(sim.humidite[i]), label: 'Humidité du sol', value: fmt(sim.humidite[i], 1) + ' %' },
        { label: 'Température', value: fmt(sim.T[i], 1) + ' °C' },
        { label: 'Pompe', value: sim.pompe[i] ? 'ON' : 'OFF' }]), e.clientX, e.clientY);
    };
    canvas._leave = () => draw(null);
    draw(null);
  }

  // =====================================================================
  //  En-tête : scénario + KPI + partie 3 (temps réel)
  // =====================================================================
  function renderScenarioBar() {
    document.querySelectorAll('#scenarioSeg button').forEach(b => b.classList.toggle('on', b.dataset.sc === state.sc));
    const p = D.scenarios[state.sc].params;
    $('scenarioDesc').innerHTML = `<span>T moyenne <b>${p.t_moy} °C</b></span><span>Amplitude jour/nuit <b>±${p.amp} °C</b></span><span>Pannes capteur <b>${p.pannes ? '3 % des mesures' : 'aucune'}</b></span>`;
  }

  function currentRow() { return state.index > 0 ? state.pump.rows[state.index - 1] : null; }

  function renderLive() {
    const p = state.params, sc = D.scenarios[state.sc], row = currentRow();
    const m = row ? row.apres : sc.propre[0], t = row ? row.T : sc.T[0], on = row ? !!row.pompe : false;
    const seuil = on ? p.SEUIL_ARRET : M.seuilAjuste(t, p);
    $('moistureValue').innerHTML = fmt(m, 1) + '<span class="kpi-unit">%</span>';
    $('heroMoisture').innerHTML = fmt(m, 0) + '<span>%</span>';
    $('temperatureValue').innerHTML = fmt(t, 1) + '<span class="kpi-unit">°C</span>';
    $('waterValue').innerHTML = fmt(row ? row.eauL : 0, 0) + '<span class="kpi-unit">L</span>';
    $('pumpValue').textContent = on ? 'ON' : 'OFF';
    const below = m < M.seuilAjuste(t, p);
    $('moistureStatus').textContent = on ? `Arrosage jusqu'à ${p.SEUIL_ARRET} %` : below ? 'Sous le seuil · arrosage requis' : m < M.seuilAjuste(t, p) + 10 ? 'Niveau à surveiller' : 'Niveau satisfaisant';
    $('moistureDot').style.color = below && !on ? 'var(--amber)' : 'var(--green)';
    const hot = t > p.TEMP_CHAUDE, cold = t < p.TEMP_FROIDE;
    $('temperatureStatus').textContent = hot ? `Chaleur · seuil relevé à ${p.SEUIL_HUMIDITE + p.AJUST_CHAUD} %` : cold ? `Frais · seuil abaissé à ${p.SEUIL_HUMIDITE - p.AJUST_FROID} %` : 'Conditions modérées';
    $('tempCondition').textContent = hot ? 'CHALEUR' : cold ? 'FRAIS' : 'MODÉRÉE';
    $('pumpStatusText').textContent = on ? 'Arrosage en cours' : 'En attente';
    $('pumpStatusDot').style.color = on ? 'var(--green)' : '#6b9480';
    $('pumpVisualStatus').textContent = on ? '● POMPE EN FONCTIONNEMENT' : '● POMPE À L’ARRÊT';
    $('pumpIcon').classList.toggle('active', on);
    $('decisionText').textContent = row?.evenement === 'on' ? 'Activation : sol sous le seuil' : on ? `Irrigation en cours → ${p.SEUIL_ARRET} %` : row?.evenement === 'off' ? 'Seuil d’arrêt atteint' : below ? 'Humidité à corriger' : 'Surveillance active';
    $('decisionDot').style.background = on ? 'var(--green)' : below ? 'var(--amber)' : 'var(--green)';
    $('logicNow').textContent = seuil + ' %';
    $('logicDuration').textContent = (row ? row.heuresPompe : 0) + ' h';
    $('logicCycles').textContent = row ? row.cycles : 0;
    $('dateChip').textContent = `SIMULATION · ${row ? dateLabel(row.i).toUpperCase() : '01 JUIN · 00:00'} 2026`;
    $('progressBar').style.width = (state.index / N * 100) + '%';
    const res = state.resumes[state.sc];
    $('autonomyValue').innerHTML = res.autonomie === null ? '&gt; 336<span class="kpi-unit">h</span>' : res.autonomie + '<span class="kpi-unit">h</span>';
    $('autonomyFoot').textContent = res.autonomie === null ? `Jamais sous ${p.SEUIL_PROVISOIRE} % sans arrosage` : `≈ ${fmt(res.autonomie / 24, 1)} j sans arrosage avant ${p.SEUIL_PROVISOIRE} %`;
    updateCircuit(on);
    drawLiveCharts();
    renderHistory();
    // Public read-only telemetry bridge for the hose-reel digital twin.
    const soilSnapshot = getSoilSnapshot();
    window.dispatchEvent(new CustomEvent('terrapulse:soil-update', { detail: soilSnapshot }));
  }

  function getSoilSnapshot() {
    const row = currentRow(), sc = D.scenarios[state.sc];
    const humidity = row ? row.apres : sc.propre[0];
    const temperature = row ? row.T : sc.T[0];
    const active = row ? !!row.pompe : false;
    return {
      scenario: state.sc,
      scenarioLabel: NAMES[state.sc],
      index: row ? row.i : 0,
      step: state.index,
      humidity,
      temperature,
      pump: active,
      threshold: row ? row.seuil : M.seuilAjuste(temperature, state.params),
      running: state.running,
      paused: state.paused,
      date: row ? dateLabel(row.i) : '01 juin · 00:00',
    };
  }
  window.TerraPulseControl = Object.freeze({ getSnapshot: getSoilSnapshot });

  function liveWindow() {
    const r = $('chartRange').value, end = Math.max(state.index, 1) - 1;
    if (r === 'all') return [0, N - 1];
    const w = +r, from = Math.max(0, Math.min(end - w + 1, N - w));
    return [from, from + w - 1];
  }

  function drawLiveCharts() {
    const p = state.params, rows = state.pump.rows, upto = state.index - 1;
    const [from, to] = liveWindow();
    const hum = rows.map(r => r.apres), seuil = rows.map(r => r.seuil), pompe = rows.map(r => r.pompe);
    const markers = rows.filter(r => r.evenement === 'on' && r.i <= upto).map(r => ({ i: r.i, y: r.apres, color: C.lime }));
    $('liveSub').textContent = `Scénario ${NAMES[state.sc].toLowerCase()} · ${state.pump.arrosages} arrosage(s) · ${state.pump.heures} h de pompe · ${fmt(state.pump.eauL, 0)} L sur 14 jours`;
    lineChart($('liveChart'), {
      from, to, yMin: 0, yMax: 100, yTicks: [0, 20, 40, 60, 80, 100], ySuffix: '%', hoverMax: upto,
      pumps: [{ values: pompe, y0: 0, y1: 6, color: 'rgba(31,179,148,.85)', upto }],
      series: [
        { values: seuil, color: 'rgba(200,222,210,.55)', width: 1.4, dash: [4, 4], step: true, upto, noHover: true },
        { values: hum, color: C.int, width: 2.4, upto },
      ],
      markers,
      tooltip: i => ({ title: dateLabel(i), rows: [
        { color: C.int, label: 'Humidité du sol', value: fmt(hum[i], 2) + ' %' },
        { label: 'Seuil de décision', value: seuil[i] + ' %' },
        { color: C.amber, label: 'Température', value: fmt(rows[i].T, 1) + ' °C' },
        { label: 'Pompe', value: pompe[i] ? `ON · +${p.APPORT_ARROSAGE} %/h` : 'OFF' }] }),
    });
    const T = D.scenarios[state.sc].T;
    lineChart($('tempChart'), {
      from, to, yMin: 0, yMax: 50, yTicks: [0, 15, 30, 45], ySuffix: '°', hoverMax: upto,
      bands: [{ y0: p.TEMP_CHAUDE, y1: 50, color: 'rgba(244,197,106,.06)' }, { y0: 0, y1: p.TEMP_FROIDE, color: 'rgba(123,201,237,.06)' }],
      hlines: [{ y: p.TEMP_CHAUDE, color: 'rgba(244,197,106,.45)', label: `> ${p.TEMP_CHAUDE} °C : seuil +${p.AJUST_CHAUD}`, textColor: '#cdb680' },
               { y: p.TEMP_FROIDE, color: 'rgba(123,201,237,.4)', label: `< ${p.TEMP_FROIDE} °C : seuil −${p.AJUST_FROID}`, textColor: '#93bfd3', below: true }],
      series: [{ values: T, color: C.amber, width: 2, upto }],
      tooltip: i => ({ title: dateLabel(i), rows: [{ color: C.amber, label: 'Température', value: fmt(T[i], 2) + ' °C' }, { label: 'Seuil ajusté', value: M.seuilAjuste(T[i], p) + ' %' }] }),
    });
  }

  function renderHistory() {
    const p = state.params, played = state.pump.historique.filter(hh => hh.debut < state.index);
    $('histCount').textContent = `${played.length} CYCLE${played.length > 1 ? 'S' : ''}`;
    if (!played.length) { $('historyBox').innerHTML = `<div class="history-empty">Aucun arrosage pour l'instant — le sol reste au-dessus du seuil ajusté.</div>`; return; }
    $('historyBox').innerHTML = `<div class="table-wrap"><table class="dt" style="min-width:0"><thead><tr><th>Début</th><th>Fin</th><th>Durée</th><th>Eau</th></tr></thead><tbody>${
      played.map(hh => {
        const live = hh.fin >= state.index || (hh.enCours && state.index <= hh.fin);
        const dur = live ? Math.max(0, state.index - hh.debut) : hh.duree;
        return `<tr><td>${dateLabel(hh.debut)}</td><td>${live ? '<span class="pill on">EN COURS</span>' : dateLabel(hh.fin)}</td><td>${dur} h</td><td>${fmt(dur * p.DEBIT_EAU_L_H, 0)} L</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function updateCircuit(active) {
    const status = $('circuitPumpStatus');
    if (status) { status.classList.toggle('on', active); status.querySelector('span').textContent = active ? 'POMPE VIRTUELLE · EN MARCHE' : 'POMPE VIRTUELLE · À L’ARRÊT'; }
    $('circuitRelayGlow')?.classList.toggle('on', active);
    $('circuitPumpMotor')?.classList.toggle('on', active);
    $('circuitWaterFlow')?.classList.toggle('on', active);
    if ($('circuitPumpText')) $('circuitPumpText').textContent = active ? 'POMPE ON' : 'POMPE OFF';
    $('circuitRedLed')?.setAttribute('opacity', active ? '1' : '.25');
    $('circuitGreenLed')?.setAttribute('opacity', active ? '.22' : '.85');
  }

  // ---------- lecture ----------
  const playIcon = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m8 5 12 7-12 7z"/></svg>';
  function setRunUI(mode) {
    const running = mode === 'running' || mode === 'paused';
    $('pauseBtn').disabled = !running;
    $('pauseBtn').textContent = mode === 'paused' ? '▶ Reprendre' : 'Ⅱ Pause';
    $('runBtn').disabled = mode === 'running'; $('runBtn').style.opacity = mode === 'running' ? '.55' : '1';
    $('runBtn').innerHTML = playIcon + (state.index >= N ? 'Rejouer' : 'Démarrer');
    $('connectionText').textContent = { running: 'SIMULATION EN COURS', paused: 'SIMULATION EN PAUSE', done: 'SIMULATION TERMINÉE', ready: 'SYSTÈME PRÊT' }[mode];
  }
  function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }
  function start() {
    if (state.running && !state.paused) return;
    if (state.index >= N) state.index = 0;
    state.running = true; state.paused = false; setRunUI('running');
    stopTimer(); state.timer = setInterval(tick, +$('speed').value);
  }
  function tick() {
    if (!state.running || state.paused) return;
    state.index = Math.min(N, state.index + 1);
    const r = currentRow();
    $('runMessage').textContent = `Jour ${dayOf(r.i)} / ${JOURS} · ${pad2(r.i % 24)}:00 · humidité ${fmt(r.apres, 1)} % · pompe ${r.pompe ? 'ON' : 'OFF'}`;
    renderLive();
    if (state.index >= N) finish();
  }
  function finish() {
    stopTimer(); state.running = false; state.paused = false; setRunUI('done');
    $('runMessage').textContent = `Simulation terminée · ${state.pump.arrosages} arrosage(s), ${state.pump.heures} h de pompe, ${fmt(state.pump.eauL, 0)} L consommés.`;
    toast('Simulation terminée — résultats actualisés.');
  }
  function pause() {
    if (!state.running) return; state.paused = !state.paused; setRunUI(state.paused ? 'paused' : 'running');
    $('runMessage').textContent = state.paused ? 'Simulation en pause · reprenez pour continuer.' : 'Simulation reprise.';
  }
  function reset() {
    stopTimer(); state.running = false; state.paused = false; state.index = 0; setRunUI('ready');
    $('runMessage').textContent = `Prêt · ${N} mesures horaires du scénario ${NAMES[state.sc].toLowerCase()}.`;
    renderLive();
  }

  // =====================================================================
  //  Partie 1 — données
  // =====================================================================
  function renderPart1() {
    const meta = D.meta, p = state.params;
    $('hypoChips').innerHTML = [
      ['Graine', meta.graine], ['Durée', `${meta.jours} j · ${N} h`], ['Humidité initiale', `${fmt(meta.h_init, 0)} %`],
      ['Bornes du sol', `${fmt(meta.h_min, 0)}–${fmt(meta.h_max, 0)} %`], ['Évaporation K', `${fmt(meta.k_evap, 2)} %/h à 25 °C`],
      ['Bruit capteur σ', `${fmt(meta.bruit_capteur, 1)} %`], ['Pannes', '3 % (capteur défaillant)'], ['Début', '01/06/2026 00:00'],
    ].map(([k, v]) => `<span class="chip">${k} <b>${v}</b></span>`).join('');

    const maxAut = Math.max(...M.SCENARIO_ORDER.map(n => state.resumes[n].autonomie || 0), 1);
    $('summaryTable').innerHTML = `<thead><tr><th>Scénario</th><th>T moyenne (°C)</th><th>T max (°C)</th><th>Humidité finale (%)</th><th>Autonomie hydrique (h)</th><th>Valeurs manquantes (%)</th><th>Anomalies capteur</th></tr></thead><tbody>${
      M.SCENARIO_ORDER.map(n => {
        const r = state.resumes[n];
        return `<tr data-sc="${n}" class="${n === state.sc ? 'sel' : ''}" style="cursor:pointer"><td><span class="name"><i style="background:${C[n]}"></i>${NAMES[n]}</span></td><td>${fmt(r.tMoy, 1)}</td><td>${fmt(r.tMax, 1)}</td><td>${fmt(r.humiditeFinale, 1)}</td>
          <td><div class="cell-bar">${r.autonomie ?? '—'}<span class="tr"><span style="width:${(r.autonomie || 0) / maxAut * 100}%;background:${C.lime}"></span></span></div></td>
          <td class="${r.manquantesPct > 0 ? 'warn' : 'muted'}">${fmt(r.manquantesPct, 1)}</td><td class="${r.anomalies ? 'bad' : 'muted'}">${r.anomalies}</td></tr>`;
      }).join('')}</tbody>`;
    $('summaryTable').querySelectorAll('tr[data-sc]').forEach(tr => tr.addEventListener('click', () => selectScenario(tr.dataset.sc)));

    const three = ['normal', 'limite', 'canicule'];
    lineChart($('scenarioChart'), {
      from: 0, to: N - 1, yMin: 0, yMax: 100, yTicks: [0, 20, 40, 60, 80, 100], ySuffix: '%', endLabels: true,
      hlines: [{ y: p.SEUIL_PROVISOIRE, color: C.drought, label: `Seuil d'arrosage ${p.SEUIL_PROVISOIRE} %`, textColor: '#f0a3a0' }],
      series: three.map(n => ({ values: D.scenarios[n].propre, color: C[n], width: 2, label: NAMES[n] })),
      tooltip: i => ({ title: dateLabel(i), rows: three.map(n => ({ color: C[n], label: NAMES[n], value: `${fmt(D.scenarios[n].propre[i], 1)} % · ${fmt(D.scenarios[n].T[i], 1)} °C` })) }),
    });

    const cd = D.scenarios.capteur_defaillant, anom = new Set(cd.anomalies);
    const nanMarks = cd.brute.map((v, i) => (v === null ? 1 : 0));
    lineChart($('cleanChart'), {
      from: 0, to: N - 1, yMin: 0, yMax: 100, yTicks: [0, 20, 40, 60, 80, 100], ySuffix: '%',
      pumps: [{ values: nanMarks, y0: 0, y1: 3, color: 'rgba(250,136,123,.85)' }],
      series: [
        { values: cd.brute, dots: true, color: '#7f918b', r: 1.6, dotColorAt: i => (anom.has(i) ? '#fa887b' : null) },
        { values: cd.vraie, color: C.white, width: 1.5, dash: [5, 4] },
        { values: cd.propre, color: C.int, width: 2 },
      ],
      tooltip: i => ({ title: dateLabel(i) + (anom.has(i) ? ' · PANNE' : ''), rows: [
        { color: '#7f918b', label: 'Mesure brute', value: cd.brute[i] === null ? 'NaN (manquante)' : fmt(cd.brute[i], 2) + ' %' },
        { color: C.int, label: 'Après nettoyage', value: fmt(cd.propre[i], 2) + ' %' },
        { color: C.white, label: 'Valeur réelle', value: fmt(cd.vraie[i], 2) + ' %' }] }),
    });
    renderPreview();
  }

  function renderPreview() {
    const sc = D.scenarios[state.sc], mode = state.previewMode;
    document.querySelectorAll('#previewSeg button').forEach(b => b.classList.toggle('on', b.dataset.off === mode));
    let idx, sub;
    if (mode === 'end') { idx = Array.from({ length: 8 }, (_, k) => N - 8 + k); sub = '8 dernières lignes'; }
    else if (mode === 'anom') { idx = sc.anomalies.slice(0, 8); sub = sc.anomalies.length ? `${sc.anomalies.length} mesures en panne · 8 premières` : 'aucune panne dans ce scénario'; }
    else { idx = Array.from({ length: 8 }, (_, k) => k); sub = '8 premières lignes'; }
    $('previewSub').textContent = `Scénario ${NAMES[state.sc].toLowerCase()} · ${sub}`;
    const head = '<thead><tr><th>horodatage</th><th>jour</th><th>heure</th><th>temperature_C</th><th>humidite_vraie_pct</th><th>humidite_sol_pct</th><th>anomalie</th><th>humidite_propre_pct</th></tr></thead>';
    const anom = new Set(sc.anomalies);
    const body = idx.length ? idx.map(i => `<tr><td>${iso(i)}</td><td>${dayOf(i)}</td><td>${i % 24}</td><td>${sc.T[i].toFixed(2)}</td><td>${sc.vraie[i].toFixed(2)}</td><td class="${sc.brute[i] === null || anom.has(i) ? 'bad' : ''}">${sc.brute[i] === null ? 'NaN' : sc.brute[i].toFixed(2)}</td><td class="${anom.has(i) ? 'bad' : 'muted'}">${anom.has(i) ? 1 : 0}</td><td>${sc.propre[i].toFixed(2)}</td></tr>`).join('')
      : `<tr><td colspan="8" class="muted" style="font-family:var(--sans);text-align:left">Aucune panne simulée ici — choisissez le scénario « Capteur défaillant ».</td></tr>`;
    $('previewTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  // =====================================================================
  //  Partie 2 — algorithme
  // =====================================================================
  const TESTS = [[25, 20, false, true], [45, 20, false, false], [33, 35, false, true], [33, 20, false, false], [45, 20, true, true], [61, 20, true, false]];
  function renderPart2() {
    const p = state.params, h = +$('tH').value, t = +$('tT').value, on = $('tP').checked;
    $('tHOut').textContent = h + ' %'; $('tTOut').textContent = t + ' °C';
    const rungs = [
      { cond: `T < ${p.TEMP_FROIDE} °C`, desc: 'Temps frais : le sol sèche lentement', val: p.SEUIL_HUMIDITE - p.AJUST_FROID, act: t < p.TEMP_FROIDE },
      { cond: `${p.TEMP_FROIDE} ≤ T ≤ ${p.TEMP_CHAUDE} °C`, desc: 'Seuil de base', val: p.SEUIL_HUMIDITE, act: t >= p.TEMP_FROIDE && t <= p.TEMP_CHAUDE },
      { cond: `T > ${p.TEMP_CHAUDE} °C`, desc: 'Chaleur : on anticipe l’arrosage', val: p.SEUIL_HUMIDITE + p.AJUST_CHAUD, act: t > p.TEMP_CHAUDE },
    ];
    $('ladder').innerHTML = rungs.map(r => `<div class="rung ${r.act ? 'active' : ''}"><span class="cond">${r.cond}</span><span class="desc">${r.desc}</span><span class="val">${r.val} %</span></div>`).join('');
    $('hystText').innerHTML = `<b>Hystérésis :</b> une fois démarrée, la pompe reste active tant que l'humidité est inférieure au <b>seuil d'arrêt de ${p.SEUIL_ARRET} %</b>, ce qui évite les marche/arrêt successifs autour du seuil.`;
    const res = M.deciderArrosage(h, t, on, p), s = M.seuilAjuste(t, p);
    $('verdict').className = 'verdict ' + (res ? 'on' : 'off');
    $('verdictVal').textContent = res ? 'POMPE ON' : 'POMPE OFF';
    $('verdictWhy').textContent = on ? `Pompe active : ${h} % ${res ? '<' : '≥'} seuil d'arrêt ${p.SEUIL_ARRET} %` : `${h} % ${res ? '<' : '≥'} seuil ajusté ${s} % (à ${t} °C)`;
    let ok = 0;
    $('tests').innerHTML = TESTS.map(([hh, tt, pp, exp]) => {
      const got = M.deciderArrosage(hh, tt, pp, p); if (got === exp) ok++;
      return `<div class="test"><span class="${got === exp ? 'ok' : 'ko'}">${got === exp ? '✓' : '✗'}</span><span>decider_arrosage(${hh}, ${tt}${pp ? ', True' : ''}) <em>→ ${got ? 'True' : 'False'}</em></span><span class="pill ${got ? 'on' : 'off'}">${got ? 'ON' : 'OFF'}</span></div>`;
    }).join('');
    $('testScore').textContent = `${ok}/${TESTS.length} ${ok === TESTS.length ? 'RÉUSSIS' : 'CONFORMES AU NOTEBOOK'}`;
    let onN = 0, offN = 0; Object.values(state.decisions).forEach(a => a.forEach(v => (v ? onN++ : offN++)));
    $('decOn').textContent = fmt(onN, 0); $('decOff').textContent = fmt(offN, 0);
    $('decSplit').innerHTML = `<span style="width:${onN / (onN + offN) * 100}%;background:${C.int}"></span><span style="flex:1;background:#46625a"></span>`;
  }

  // =====================================================================
  //  Partie 4 — analyse
  // =====================================================================
  function renderPart4() {
    const p = state.params, cmp = state.cmp, S = M.SCENARIOS_ANALYSE;
    $('analyseSub').textContent = `Irrigation régulière (tous les jours à ${p.HEURE_REG} h pendant ${p.DUREE_REG} h) contre irrigation intelligente (seuil ${p.SEUIL} %, relevé de ${p.BONUS_CHALEUR} points au-dessus de ${p.T_CHAUD} °C, arrêt à ${p.H_CIBLE} % ou après ${p.DUREE_MAX} h) sur les mêmes conditions météo.`;
    const maxW = Math.max(...S.flatMap(n => [cmp[n].reguliere.ind.eau_L, cmp[n].intelligente.ind.eau_L]), 1);
    $('compareTable').innerHTML = `<thead><tr><th>Scénario</th><th>Stratégie</th><th>Arrosages</th><th>Pompe (h)</th><th>Eau (L)</th><th>% temps sous seuil</th><th>Économie d'eau</th></tr></thead><tbody>${
      S.map(n => ['reguliere', 'intelligente'].map(st => {
        const ind = cmp[n][st].ind, col = st === 'reguliere' ? C.reg : C.int;
        return `<tr><td>${st === 'reguliere' ? `<span class="name"><i style="background:${C[n]}"></i>${NAMES[n]}</span>` : ''}</td><td style="text-align:right"><span class="pill ${st === 'reguliere' ? 'reg' : 'int'}">${st === 'reguliere' ? 'Régulière' : 'Intelligente'}</span></td><td>${ind.arrosages}</td><td>${ind.pompe_h}</td>
          <td><div class="cell-bar">${fmt(ind.eau_L, 0)}<span class="tr"><span style="width:${ind.eau_L / maxW * 100}%;background:${col}"></span></span></div></td><td class="${ind.pct_sous_seuil > 0 ? 'warn' : ''}">${fmt(ind.pct_sous_seuil, 1)}</td>
          <td>${st === 'intelligente' ? `<span class="pill int">−${fmt(cmp[n].gainPct, 0)} %</span>` : '<span class="muted">référence</span>'}</td></tr>`;
      }).join('')).join('')}</tbody>`;

    const best = Math.max(...S.map(n => cmp[n].gainPct));
    $('heroSaving').textContent = `jusqu'à −${fmt(best, 0)} % d'eau`;

    // petits multiples (figure 3)
    const box = $('multiples');
    if (!box.children.length) box.innerHTML = S.map(n => `<div><div class="multiple-title"><strong id="mt-${n}"></strong><span class="gain" id="mg-${n}"></span></div><canvas class="chart md" id="mc-${n}" aria-label="Graphique : ${NAMES[n]}, régulière vs intelligente"></canvas></div>`).join('');
    S.forEach(n => {
      const r = cmp[n].reguliere, s = cmp[n].intelligente;
      $('mt-' + n).innerHTML = `${NAMES[n]} <span style="font:400 10.5px var(--mono);color:#8fb0a1">· ${fmt(r.ind.eau_L, 0)} L vs ${fmt(s.ind.eau_L, 0)} L</span>`;
      $('mg-' + n).textContent = `−${fmt(cmp[n].gainPct, 0)} %`;
      lineChart($('mc-' + n), {
        from: 0, to: N - 1, yMin: 0, yMax: 100, yTicks: [0, 25, 50, 75, 100], ySuffix: '%',
        bands: [{ y0: 0, y1: p.SEUIL, color: 'rgba(225,87,89,.10)' }],
        hlines: [{ y: p.SEUIL, color: C.drought, label: 'Zone de sécheresse', textColor: '#f0a3a0', below: true }],
        pumps: [{ values: r.sim.pompe, y0: 0, y1: 4, color: C.reg }, { values: s.sim.pompe, y0: 5, y1: 9, color: C.int }],
        series: [{ values: r.sim.humidite, color: C.reg, width: 2 }, { values: s.sim.humidite, color: C.int, width: 2.2 }],
        tooltip: i => ({ title: `${NAMES[n]} · ${dateLabel(i)}`, rows: [
          { color: C.reg, label: 'Régulière', value: `${fmt(r.sim.humidite[i], 1)} %${r.sim.pompe[i] ? ' · pompe' : ''}` },
          { color: C.int, label: 'Intelligente', value: `${fmt(s.sim.humidite[i], 1)} %${s.sim.pompe[i] ? ' · pompe' : ''}` },
          { label: 'Température', value: fmt(r.sim.T[i], 1) + ' °C' }] }),
      });
    });

    // barres (figure 4)
    const cats = S.map(n => NAMES[n]), groups = [{ label: 'Régulière', color: C.reg }, { label: 'Intelligente', color: C.int }];
    const vals = key => S.map(n => [cmp[n].reguliere.ind[key], cmp[n].intelligente.ind[key]]);
    const niceMax = (m, steps) => { const raw = m / steps, mag = 10 ** Math.floor(Math.log10(raw || 1)), st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw); return { max: st * steps, ticks: Array.from({ length: steps + 1 }, (_, k) => k * st) }; };
    const w = niceMax(Math.max(...vals('eau_L').flat()) * 1.12, 4);
    barChart($('barWater'), { title: 'Eau consommée', unit: ' L', cats, groups, values: vals('eau_L'), yMax: w.max, yTicks: w.ticks, fmt: v => fmt(v, 0), badges: S.map(n => `−${fmt(cmp[n].gainPct, 0)} %`) });
    const c = niceMax(Math.max(...vals('arrosages').flat()) * 1.1, 4);
    barChart($('barCycles'), { title: 'Arrosages', cats, groups, values: vals('arrosages'), yMax: c.max, yTicks: c.ticks, fmt: v => fmt(v, 0) });
    const bmax = Math.max(5, Math.ceil(Math.max(...vals('pct_sous_seuil').flat()) * 1.15));
    const b = bmax === 5 ? { max: 5, ticks: [0, 1, 2, 3, 4, 5] } : niceMax(bmax, 4);
    barChart($('barBelow'), { title: 'Temps sous le seuil', unit: ' %', cats, groups, values: vals('pct_sous_seuil'), yMax: b.max, yTicks: b.ticks, fmt: v => fmt(v, 1) });
    renderHeat();
  }

  function renderHeat() {
    document.querySelectorAll('#heatSeg button').forEach(bt => bt.classList.toggle('on', bt.dataset.sc === state.heatSc));
    const c = state.cmp[state.heatSc];
    $('heatRegL').textContent = `${fmt(c.reguliere.ind.eau_L, 0)} L · ${NAMES[state.heatSc]}`;
    $('heatIntL').textContent = `${fmt(c.intelligente.ind.eau_L, 0)} L · • = pompe active`;
    heatmap($('heatReg'), c.reguliere.sim, 'Régulière');
    heatmap($('heatInt'), c.intelligente.sim, 'Intelligente');
  }

  // =====================================================================
  //  Paramètres
  // =====================================================================
  const PARAMS_A = [
    ['SEUIL_HUMIDITE', 'Seuil d’humidité de base', 10, 60, 1, '%'], ['SEUIL_ARRET', 'Seuil d’arrêt', 30, 95, 1, '%'],
    ['TEMP_CHAUDE', 'Température chaude', 20, 42, 1, '°C'], ['TEMP_FROIDE', 'Température froide', 0, 25, 1, '°C'],
    ['AJUST_CHAUD', 'Ajustement si chaud', 0, 15, 1, '%'], ['AJUST_FROID', 'Ajustement si froid', 0, 15, 1, '%'],
    ['APPORT_ARROSAGE', 'Apport de la pompe', 1, 25, 1, '%/h'], ['DEBIT_EAU_L_H', 'Débit d’eau (parties 3 et 4)', 10, 300, 10, 'L/h'],
  ];
  const PARAMS_B = [
    ['SEUIL', 'Seuil critique', 15, 60, 1, '%'], ['H_CIBLE', 'Humidité cible (arrêt)', 30, 95, 1, '%'],
    ['DUREE_MAX', 'Durée max d’un arrosage', 1, 24, 1, 'h'], ['DEBIT_POMPE', 'Apport de la pompe', 1, 20, 1, '%/h'],
    ['T_CHAUD', 'Anticipation au-delà de', 20, 45, 1, '°C'], ['BONUS_CHALEUR', 'Bonus de chaleur', 0, 15, 1, '%'],
    ['HEURE_REG', 'Régulière · heure de départ', 0, 23, 1, 'h'], ['DUREE_REG', 'Régulière · durée', 1, 12, 1, 'h'],
  ];
  function buildParams() {
    const mk = ([k, label, min, max, step, unit]) => `<div class="setting"><label for="p-${k}">${label} <output id="o-${k}"></output></label><input type="range" id="p-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${state.params[k]}"><small>Notebook : ${fmt(M.DEFAULTS[k], 0)} ${unit} · <code>${k}</code></small></div>`;
    $('paramsA').innerHTML = PARAMS_A.map(mk).join(''); $('paramsB').innerHTML = PARAMS_B.map(mk).join('');
    const units = Object.fromEntries([...PARAMS_A, ...PARAMS_B].map(d => [d[0], d[5]]));
    const sync = () => {
      Object.keys(units).forEach(k => { $('p-' + k).value = state.params[k]; $('o-' + k).textContent = `${fmt(state.params[k], 0)} ${units[k]}`; });
      const mod = Object.keys(units).some(k => state.params[k] !== M.DEFAULTS[k]);
      $('modifiedTag').classList.toggle('on', mod); $('modifiedTag').textContent = mod ? 'PARAMÈTRES MODIFIÉS' : 'VALEURS DU NOTEBOOK';
    };
    let raf = null;
    document.querySelectorAll('#paramsA input, #paramsB input').forEach(inp => inp.addEventListener('input', () => {
      state.params[inp.dataset.k] = +inp.value; sync();
      cancelAnimationFrame(raf); raf = requestAnimationFrame(renderAll);
    }));
    $('restoreBtn').addEventListener('click', () => { state.params = { ...M.DEFAULTS }; sync(); renderAll(); toast('Valeurs du notebook rétablies.'); });
    sync();
  }
  function renderStaticLabels() {
    const p = state.params;
    $('lblApport').textContent = `${p.APPORT_ARROSAGE} %`;
    $('pumpDesc').textContent = `Apport ${p.APPORT_ARROSAGE} %/h · débit ${p.DEBIT_EAU_L_H} L/h`;
    $('waterFoot').textContent = `${p.DEBIT_EAU_L_H} L par heure de pompe`;
    $('logicBase').textContent = p.SEUIL_HUMIDITE + ' %';
    $('logicHotCold').textContent = `${p.SEUIL_HUMIDITE + p.AJUST_CHAUD} % / ${p.SEUIL_HUMIDITE - p.AJUST_FROID} %`;
    $('logicStop').textContent = p.SEUIL_ARRET + ' %';
  }

  // =====================================================================
  //  Export CSV (mêmes colonnes que le notebook)
  // =====================================================================
  function download(name, lines) {
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast(`${name} exporté.`);
  }
  const num = v => (v === null ? '' : String(Math.round(v * 100) / 100));
  function exportCSV(kind) {
    if (kind === 'donnees') {
      const L = ['horodatage,jour,heure,temperature_C,humidite_vraie_pct,humidite_sol_pct,anomalie,scenario,humidite_propre_pct,decision_arrosage'];
      M.SCENARIO_ORDER.forEach(n => { const s = D.scenarios[n], a = new Set(s.anomalies), dec = state.decisions[n];
        for (let i = 0; i < N; i++) L.push([iso(i), dayOf(i), i % 24, num(s.T[i]), num(s.vraie[i]), num(s.brute[i]), a.has(i) ? 1 : 0, n, num(s.propre[i]), dec[i]].join(',')); });
      download('donnees_irrigation.csv', L);
    } else if (kind === 'pompe') {
      const L = ['horodatage,temperature_C,humidite_avant_pct,humidite_apres_pct,pompe_active,apport_eau_pct,scenario'];
      state.pump.rows.forEach(r => L.push([iso(r.i), num(r.T), num(r.avant), num(r.apres), r.pompe, r.apport, state.sc].join(',')));
      download(`pompe_virtuelle_${state.sc}.csv`, L);
    } else {
      const L = ['scenario,strategie,arrosages,pompe_h,eau_L,pct_temps_sous_seuil'];
      M.SCENARIOS_ANALYSE.forEach(n => ['reguliere', 'intelligente'].forEach(st => { const i = state.cmp[n][st].ind; L.push([n, st, i.arrosages, i.pompe_h, i.eau_L, i.pct_sous_seuil.toFixed(1)].join(',')); }));
      download('resultats_comparaison.csv', L);
    }
  }

  // =====================================================================
  //  Orchestration
  // =====================================================================
  function renderAll() { compute(); renderStaticLabels(); renderScenarioBar(); renderLive(); renderPart1(); renderPart2(); renderPart4(); }
  function selectScenario(n) {
    state.sc = n; compute(); renderScenarioBar(); renderLive(); renderPart1();
    if (!state.running) $('runMessage').textContent = `Scénario ${NAMES[n].toLowerCase()} · ${state.pump.arrosages} arrosage(s) sur 14 jours. Lancez le rejeu pour suivre heure par heure.`;
  }
  function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => $('toast').classList.remove('show'), 2600); }

  document.querySelectorAll('#scenarioSeg button').forEach(b => b.addEventListener('click', () => selectScenario(b.dataset.sc)));
  document.querySelectorAll('#heatSeg button').forEach(b => b.addEventListener('click', () => { state.heatSc = b.dataset.sc; renderHeat(); }));
  document.querySelectorAll('#previewSeg button').forEach(b => b.addEventListener('click', () => { state.previewMode = b.dataset.off; renderPreview(); }));
  ['tH', 'tT', 'tP'].forEach(id => $(id).addEventListener('input', renderPart2));
  $('runBtn').addEventListener('click', start);
  $('heroRun').addEventListener('click', () => { $('pompe').scrollIntoView({ behavior: 'smooth' }); if (state.index >= N) state.index = 0; start(); });
  $('pauseBtn').addEventListener('click', pause);
  $('resetBtn').addEventListener('click', reset);
  $('speed').addEventListener('change', () => { if (state.running) { stopTimer(); state.timer = setInterval(tick, +$('speed').value); } });
  $('chartRange').addEventListener('change', drawLiveCharts);
  $('exportBtn').addEventListener('click', e => { e.stopPropagation(); const m = $('exportMenu'); m.classList.toggle('show'); $('exportBtn').setAttribute('aria-expanded', m.classList.contains('show')); });
  document.querySelectorAll('#exportMenu button').forEach(b => b.addEventListener('click', () => { $('exportMenu').classList.remove('show'); exportCSV(b.dataset.export); }));
  document.addEventListener('click', e => { if (!e.target.closest('#exportMenu')) $('exportMenu').classList.remove('show'); if (document.body.classList.contains('nav-open') && !e.target.closest('#sidebar') && !e.target.closest('#menuBtn')) document.body.classList.remove('nav-open'); });
  $('menuBtn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  document.querySelectorAll('#nav a').forEach(a => a.addEventListener('click', () => document.body.classList.remove('nav-open')));

  // navigation active selon la section visible
  const links = [...document.querySelectorAll('#nav a')];
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    const id = en.target.id === 'sensors' ? 'overview' : en.target.id;
    links.forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + id));
  }), { rootMargin: '-35% 0px -60% 0px' });
  ['sensors', 'machine', 'reelSimulation', 'pompe', 'donnees', 'algorithme', 'analyse', 'circuit', 'parametres'].forEach(id => $(id) && io.observe($(id)));

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { drawLiveCharts(); renderPart1(); renderPart4(); }, 120); });

  $('heatRamp').style.background = `linear-gradient(90deg, ${Array.from({ length: 11 }, (_, k) => rdylbu(20 + k * 8)).join(',')})`;
  buildParams();
  renderAll();
  setRunUI('ready');
  $('runMessage').textContent = `Résultat complet du scénario normal · ${state.pump.arrosages} arrosage(s), ${state.pump.heures} h de pompe, ${fmt(state.pump.eauL, 0)} L. Lancez le rejeu pour suivre heure par heure.`;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { drawLiveCharts(); renderPart1(); renderPart4(); });
})();
