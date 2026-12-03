/*
 * Modèle de simulation — portage fidèle du notebook `irregation_intelligente.ipynb`.
 *  - Partie 1 : jumeau numérique du sol (perte_humidite, pas_sol) + indicateurs
 *  - Partie 2 : algorithme intelligent (seuil_ajuste, decider_arrosage)
 *  - Partie 3 : pompe virtuelle (simuler_pompe)
 *  - Partie 4 : irrigation régulière vs intelligente (simuler_strategie, indicateurs)
 * Les données capteurs (température, humidité brute/nettoyée) viennent de
 * public/assets/simulation-data.js, généré par le code Python du notebook (graine 42).
 * Fonctions pures : aucun accès au DOM, utilisable dans le navigateur comme dans Node.
 */
(function (root) {
  const DEFAULTS = Object.freeze({
    // Partie 1
    K_EVAP: 0.35, H_MIN: 5, H_MAX: 100, H_INIT: 70, SEUIL_PROVISOIRE: 35,
    // Partie 2
    SEUIL_HUMIDITE: 30, SEUIL_ARRET: 60, TEMP_CHAUDE: 30, TEMP_FROIDE: 15, AJUST_CHAUD: 5, AJUST_FROID: 5,
    // Partie 3
    APPORT_ARROSAGE: 10, DEBIT_EAU_L_H: 100,
    // Partie 4
    DEBIT_POMPE: 6, SEUIL: 35, H_CIBLE: 55, DUREE_MAX: 6, T_CHAUD: 32, BONUS_CHALEUR: 5, HEURE_REG: 6, DUREE_REG: 2,
  });

  const SCENARIO_ORDER = ['normal', 'limite', 'canicule', 'capteur_defaillant'];
  const SCENARIOS_ANALYSE = ['normal', 'limite', 'canicule'];

  // ---------- Partie 1 : jumeau numérique du sol ----------
  function perteHumidite(h, T, p = DEFAULTS) {
    return p.K_EVAP * (Math.max(T, 0) / 25) * (0.3 + 0.7 * h / 100);
  }
  function pasSol(h, T, apport = 0, p = DEFAULTS) {
    const hNew = h - perteHumidite(h, T, p) + apport;
    return Math.min(Math.max(hNew, p.H_MIN), p.H_MAX);
  }
  function autonomieHeures(vraie, seuil) {
    const i = vraie.findIndex(v => v < seuil);
    return i < 0 ? null : i; // pas horaire : index = heures écoulées
  }
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

  function resumeScenario(sc, p = DEFAULTS) {
    const n = sc.T.length;
    return {
      tMoy: mean(sc.T),
      tMax: Math.max(...sc.T),
      humiditeFinale: sc.vraie[n - 1],
      autonomie: autonomieHeures(sc.vraie, p.SEUIL_PROVISOIRE),
      manquantesPct: sc.brute.filter(v => v === null).length / n * 100,
      anomalies: sc.anomalies.length,
    };
  }

  // ---------- Partie 2 : algorithme intelligent ----------
  function seuilAjuste(T, p = DEFAULTS) {
    let seuil = p.SEUIL_HUMIDITE;
    if (T > p.TEMP_CHAUDE) seuil += p.AJUST_CHAUD;
    else if (T < p.TEMP_FROIDE) seuil -= p.AJUST_FROID;
    return seuil;
  }
  function deciderArrosage(h, T, pompeActive = false, p = DEFAULTS) {
    if (pompeActive) return h < p.SEUIL_ARRET;
    return h < seuilAjuste(T, p);
  }
  /** Applique la décision ligne par ligne sur les mesures nettoyées (cellule « appliquer l'algorithme »). */
  function appliquerDecision(sc, p = DEFAULTS) {
    let etat = false;
    return sc.propre.map((h, i) => (etat = deciderArrosage(h, sc.T[i], etat, p)) ? 1 : 0);
  }

  // ---------- Partie 3 : pompe virtuelle ----------
  function simulerPompe(sc, p = DEFAULTS) {
    let humidite = sc.propre[0];
    let pompeActive = false, debut = null, duree = 0;
    const rows = [], historique = [];
    for (let i = 0; i < sc.T.length; i++) {
      const T = sc.T[i];
      const avant = humidite;
      const decision = deciderArrosage(humidite, T, pompeActive, p);
      let evenement = null;
      if (decision && !pompeActive) { pompeActive = true; debut = i; duree = 0; evenement = 'on'; }
      else if (!decision && pompeActive) {
        pompeActive = false; historique.push({ debut, fin: i, duree }); debut = null; evenement = 'off';
      }
      const apport = pompeActive ? p.APPORT_ARROSAGE : 0;
      humidite = pasSol(humidite, T, apport, p);
      if (pompeActive) duree += 1;
      rows.push({ i, T, avant, apres: humidite, pompe: pompeActive ? 1 : 0, apport, seuil: pompeActive ? p.SEUIL_ARRET : seuilAjuste(T, p), evenement });
    }
    if (pompeActive) historique.push({ debut, fin: sc.T.length - 1, duree, enCours: true });
    // cumuls pour l'affichage en direct
    let h = 0, c = 0;
    rows.forEach(r => { if (r.evenement === 'on') c++; h += r.pompe; r.heuresPompe = h; r.cycles = c; r.eauL = h * p.DEBIT_EAU_L_H; });
    const heures = h;
    return { rows, historique, heures, arrosages: historique.length, eauL: heures * p.DEBIT_EAU_L_H };
  }

  // ---------- Partie 4 : régulière vs intelligente ----------
  function simulerStrategie(sc, strategie, p = DEFAULTS) {
    const T = sc.T, n = T.length;
    const h = new Array(n), pompe = new Array(n).fill(0);
    h[0] = p.H_INIT;
    let enCours = false, duree = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) h[i] = pasSol(h[i - 1], T[i - 1], p.DEBIT_POMPE * pompe[i - 1], p);
      const heure = i % 24;
      if (strategie === 'reguliere') {
        pompe[i] = (p.HEURE_REG <= heure && heure < p.HEURE_REG + p.DUREE_REG) ? 1 : 0;
      } else {
        const seuilEff = p.SEUIL + (T[i] > p.T_CHAUD ? p.BONUS_CHALEUR : 0);
        if (!enCours && h[i] < seuilEff) { enCours = true; duree = 0; }
        if (enCours) {
          if (h[i] >= p.H_CIBLE || duree >= p.DUREE_MAX) enCours = false;
          else duree += 1;
        }
        pompe[i] = enCours ? 1 : 0;
      }
    }
    return { T, humidite: h, pompe, strategie };
  }
  function indicateurs(sim, p = DEFAULTS) {
    const pp = sim.pompe;
    let nb = pp[0] === 1 ? 1 : 0;
    for (let i = 1; i < pp.length; i++) if (pp[i] === 1 && pp[i - 1] === 0) nb++;
    const heures = pp.reduce((s, v) => s + v, 0);
    return {
      arrosages: nb,
      pompe_h: heures,
      eau_L: heures * p.DEBIT_EAU_L_H,
      pct_sous_seuil: sim.humidite.filter(v => v < p.SEUIL).length / sim.humidite.length * 100,
    };
  }
  function comparer(data, p = DEFAULTS) {
    const out = {};
    SCENARIOS_ANALYSE.forEach(nom => {
      const sc = data.scenarios[nom];
      const reg = simulerStrategie(sc, 'reguliere', p), int = simulerStrategie(sc, 'intelligente', p);
      const iReg = indicateurs(reg, p), iInt = indicateurs(int, p);
      out[nom] = { reguliere: { sim: reg, ind: iReg }, intelligente: { sim: int, ind: iInt },
        gainPct: iReg.eau_L > 0 ? (1 - iInt.eau_L / iReg.eau_L) * 100 : 0 };
    });
    return out;
  }

  const api = { DEFAULTS, SCENARIO_ORDER, SCENARIOS_ANALYSE, perteHumidite, pasSol, autonomieHeures, resumeScenario,
    seuilAjuste, deciderArrosage, appliquerDecision, simulerPompe, simulerStrategie, indicateurs, comparer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IrrigationModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
