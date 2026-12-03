/* TerraPulse — hose-reel simulation + read-only bridge to the soil controller. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ids = ['reel-flow', 'reel-hose', 'reel-speed', 'reel-width', 'reel-pressure'];
  const defaults = { flow: 18, hose: 300, speed: 30, width: 60, pressure: 5 };
  const state = {
    running: false, progress: 0, elapsed: 0, water: 0, timer: null,
    auto: false, lastSoilStep: -1, soil: null, completed: false,
  };
  const number = (n, d = 1) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  const params = () => ({ flow: +$('reel-flow').value, hose: +$('reel-hose').value, speed: +$('reel-speed').value, width: +$('reel-width').value, pressure: +$('reel-pressure').value });
  const calc = () => {
    const p = params();
    const duration = p.hose / p.speed;
    const area = p.hose * p.width / 10000;
    const volume = p.flow * duration;
    const depth = area > 0 ? volume / (area * 10) : 0;
    return { ...p, duration, area, volume, depth };
  };
  function setText(id, value) { const el = $(id); if (el) el.textContent = value; }
  function outputs() {
    const c = calc();
    setText('reel-flowOut', `${c.flow} m³/h`);
    setText('reel-hoseOut', `${c.hose} m`);
    setText('reel-speedOut', `${c.speed} m/h`);
    setText('reel-widthOut', `${c.width} m`);
    setText('reel-pressureOut', `${number(c.pressure)} bar`);
    setText('reelCartSpeed', `${c.speed} m/h`);
    setText('reelDurationText', `${number(c.duration)} h`);
    setText('reelVolumeText', `${number(c.volume, 0)} m³`);
    setText('reelDepthText', `${number(c.depth)} mm`);
    setText('reelAreaText', `${number(c.area, 2)} ha`);
    const bars = [
      ['reelDurationBar', c.duration / 100 * 100],
      ['reelVolumeBar', c.volume / 2000 * 100],
      ['reelDepthBar', c.depth / 50 * 100],
      ['reelAreaBar', c.area / 5 * 100],
    ];
    bars.forEach(([id, value]) => $(id).style.width = `${Math.max(0, Math.min(100, value))}%`);
    renderCycle();
  }
  function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }
  function status(active, modeLabel) {
    $('tp-fieldModel').classList.toggle('running', !!active);
    const p = $('reelPumpStatus'), s = $('reelSprinklerStatus');
    p.textContent = active ? 'EN MARCHE' : 'À L’ARRÊT';
    s.textContent = active ? 'EN ASPERSION' : 'INACTIF';
    p.className = active ? 'on' : 'off'; s.className = active ? 'on' : 'off';
    const label = $('reelMachineState');
    label.innerHTML = `<i></i>${modeLabel || (active ? 'EN FONCTIONNEMENT' : state.completed ? 'PASSAGE TERMINÉ' : 'EN ATTENTE')}`;
    label.classList.toggle('active', !!active);
  }
  function renderCycle() {
    const c = calc(), pct = Math.max(0, Math.min(100, state.progress));
    $('reelProgressFill').style.width = `${pct}%`;
    setText('reelProgressLabel', `${Math.round(pct)} %`);
    setText('reelCartPosition', `${Math.max(0, 100 - pct).toFixed(0)} %`);
    setText('reelElapsed', `${number(state.elapsed)} h`);
    setText('reelUsedWater', `${number(state.water)} m³`);
    // SVG coordinate: the traveller moves along the laid-out PE pipe toward the reel.
    $('tp-traveller').setAttribute('transform', `translate(${pct * 4.65} 0)`);
    drawChart(c);
  }
  function drawChart(c) {
    const canvas = $('reelPassChart');
    if (!canvas) return;
    const w = Math.max(260, canvas.clientWidth || 500), h = 205, dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const L = 42, R = 14, T = 12, B = 29, pw = w - L - R, ph = h - T - B;
    const max = Math.max(10, c.volume), pct = Math.max(0, Math.min(100, state.progress));
    ctx.font = '9px "DM Mono", monospace'; ctx.fillStyle = '#779788'; ctx.strokeStyle = 'rgba(220,240,225,.10)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = T + ph * i / 4;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(w - R, y); ctx.stroke();
      ctx.fillText(number(max * (1 - i / 4), 0), 4, y + 3);
    }
    ctx.fillText('0 h', L, h - 8); ctx.fillText(`${number(c.duration)} h`, Math.max(L, w - R - 44), h - 8);
    const x = pct => L + pw * pct / 100, y = val => T + ph * (1 - val / max);
    const grad = ctx.createLinearGradient(0, T, 0, T + ph); grad.addColorStop(0, 'rgba(117,200,237,.25)'); grad.addColorStop(1, 'rgba(117,200,237,0)');
    ctx.beginPath(); ctx.moveTo(x(0), y(0));
    for (let i = 0; i <= 48; i++) { const px = i / 48 * 100; ctx.lineTo(x(px), y(c.volume * px / 100)); }
    ctx.lineTo(x(100), T + ph); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) { const px = i / 48 * 100; const xx = x(px), yy = y(c.volume * px / 100); i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
    ctx.strokeStyle = '#75c8ed'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x(pct), y(c.volume * pct / 100), 4, 0, Math.PI * 2); ctx.fillStyle = '#c7ec83'; ctx.fill();
    ctx.fillStyle = '#c7ec83'; ctx.font = '9px "DM Mono", monospace';
    const labelX = Math.min(w - 60, Math.max(L, x(pct) - 15));
    ctx.fillText(`${number(state.water)} m³`, labelX, Math.max(10, y(state.water) - 10));
  }
  function explain(html) { $('reelDecision').innerHTML = html; }
  function finishPass() {
    stopTimer(); state.running = false; state.completed = true; state.progress = 100;
    const c = calc(); state.elapsed = c.duration; state.water = c.volume;
    status(false, 'PASSAGE TERMINÉ'); renderCycle();
    explain(`<b>Passage terminé.</b> Le chariot est arrivé près de l'enrouleur. Volume théorique : ${number(c.volume)} m³ · dose brute estimée : ${number(c.depth)} mm.`);
  }
  function startManual() {
    if (state.auto) {
      const btn = $('runBtn');
      if (btn && !btn.disabled) btn.click();
      explain('<b>Pilotage intelligent actif.</b> La chronologie des capteurs du sol vient d’être sollicitée. L’enrouleur suivra ses décisions ON/OFF.');
      return;
    }
    stopTimer();
    if (state.completed || state.progress >= 100) { state.progress = 0; state.elapsed = 0; state.water = 0; state.completed = false; }
    state.running = true; status(true, 'DÉMONSTRATION');
    explain('<b>Passage en cours.</b> La pompe alimente le canon pendant que le chariot revient et que le tambour rembobine le tuyau.');
    renderCycle();
    // A short, controllable visual demonstration; calculations retain real model units.
    const durationTicks = 36;
    state.timer = setInterval(() => {
      const c = calc(); state.progress = Math.min(100, state.progress + 100 / durationTicks);
      state.elapsed = c.duration * state.progress / 100;
      state.water = c.volume * state.progress / 100;
      renderCycle();
      if (state.progress >= 100) finishPass();
    }, 170);
  }
  function stopManual() {
    if (state.auto) {
      const pause = $('pauseBtn');
      if (pause && !pause.disabled) pause.click();
      explain('<b>Chronologie du sol mise en pause.</b> Le pilotage intelligent ne reçoit plus de nouvelles heures de simulation.');
      return;
    }
    stopTimer(); state.running = false; status(false, 'ARRÊTÉ');
    explain(`<b>Passage arrêté.</b> Le volume distribué avant l'arrêt est de ${number(state.water)} m³. Le chariot reste à sa position actuelle.`);
  }
  function advanceHour() {
    if (state.auto) { explain('<b>Mode intelligent actif.</b> Une heure est avancée depuis le rejeu « Pompe virtuelle » en haut de page.'); return; }
    stopTimer(); const c = calc();
    if (state.completed || state.progress >= 100) { state.progress = 0; state.elapsed = 0; state.water = 0; state.completed = false; }
    state.running = true; status(true, 'PAS À PAS');
    state.progress = Math.min(100, state.progress + 100 / c.duration);
    state.elapsed = c.duration * state.progress / 100; state.water = c.volume * state.progress / 100;
    renderCycle();
    if (state.progress >= 100) finishPass();
    else explain(`<b>Une heure ajoutée.</b> Vitesse : ${c.speed} m/h · volume cumulé : ${number(state.water)} m³.`);
  }
  function reset() {
    stopTimer(); state.running = false; state.progress = 0; state.elapsed = 0; state.water = 0; state.completed = false;
    ids.forEach(id => $(id).value = defaults[id.replace('reel-', '')]);
    outputs(); status(false, 'EN ATTENTE');
    explain('<b>Paramètres réinitialisés.</b> La machine est prête pour un nouveau passage.');
  }
  function renderSoil(snapshot) {
    if (!snapshot) return;
    state.soil = snapshot;
    setText('reelSensorScenario', `SCÉNARIO ${String(snapshot.scenarioLabel || snapshot.scenario || '—').toUpperCase()}`);
    setText('reelSoilHumidity', `${number(snapshot.humidity)} %`);
    setText('reelSoilTemp', `${number(snapshot.temperature)} °C`);
    setText('reelSoilThreshold', `${number(snapshot.threshold, 0)} %`);
    const decision = $('reelSoilDecision');
    decision.textContent = snapshot.pump ? 'POMPE ON · BESOIN D’EAU' : 'POMPE OFF · SURVEILLANCE';
    decision.classList.toggle('need', !snapshot.pump);
    if (state.auto && snapshot.step !== state.lastSoilStep) {
      state.lastSoilStep = snapshot.step;
      if (snapshot.pump && !state.completed) {
        const c = calc(); state.running = true;
        state.progress = Math.min(100, state.progress + 100 * c.speed / c.hose);
        state.elapsed += 1; state.water = Math.min(c.volume, state.water + c.flow);
        status(true, 'AUTO · COMMANDE SOL');
        explain(`<b>Autorisation du sol : ON.</b> Humidité ${number(snapshot.humidity)} % · seuil ${number(snapshot.threshold, 0)} % · ${number(c.flow, 0)} m³ distribués sur cette heure simulée.`);
        if (state.progress >= 100) finishPass();
      } else {
        const hadRun = state.running;
        state.running = false; status(false, snapshot.pump ? 'AUTO · CYCLE PRÊT' : 'AUTO · SOL SATISFAIT');
        if (hadRun) explain(`<b>Commande sol : OFF.</b> L'apport est suspendu ; progression conservée à ${Math.round(state.progress)} %.`);
      }
      renderCycle();
    }
  }
  function toggleAuto() {
    state.auto = !state.auto; state.lastSoilStep = -1;
    $('reelAutoToggle').setAttribute('aria-pressed', String(state.auto));
    $('reelAutoToggle').textContent = state.auto ? 'Désactiver' : 'Activer';
    $('reelRun').textContent = state.auto ? '▶ Lancer le rejeu sol' : '▶ Démonstration';
    $('reelStop').textContent = state.auto ? 'Ⅱ Pause système' : '■ Arrêter';
    if (state.auto) {
      stopTimer(); state.running = false;
      explain('<b>Pilotage intelligent activé.</b> Lancez le rejeu « Pompe virtuelle » dans la section supérieure : chaque décision ON autorisera une heure de passage simulé, chaque OFF suspendra l’arrosage.');
      const snap = window.TerraPulseControl?.getSnapshot?.();
      renderSoil(snap);
    } else {
      state.running = false; status(false, 'MODE MANUEL');
      explain('<b>Mode manuel restauré.</b> Vous pouvez lancer une démonstration indépendante des capteurs.');
    }
  }
  ids.forEach(id => $(id).addEventListener('input', () => { if (state.running && !state.auto) stopManual(); outputs(); }));
  $('reelRun').addEventListener('click', startManual);
  $('reelStop').addEventListener('click', stopManual);
  $('reelStep').addEventListener('click', advanceHour);
  $('reelComplete').addEventListener('click', () => { if (state.auto) { explain('<b>Mode intelligent actif.</b> La fin du passage dépend des heures ON calculées par le contrôleur du sol.'); return; } finishPass(); });
  $('reelReset').addEventListener('click', reset);
  $('reelAutoToggle').addEventListener('click', toggleAuto);
  window.addEventListener('terrapulse:soil-update', event => renderSoil(event.detail));
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => drawChart(calc()), 120); });
  outputs(); status(false, 'EN ATTENTE');
  renderSoil(window.TerraPulseControl?.getSnapshot?.());
})();
