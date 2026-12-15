# ===== PARTIE 1 : SIMULATION DES DONNÉES =====
# Capteurs virtuels + "jumeau numérique" du sol
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

# ---------- HYPOTHÈSES DE SIMULATION ----------
JOURS = 14                 # durée de la simulation
H_INIT = 70.0              # humidité initiale du sol (%)
H_MIN, H_MAX = 5.0, 100.0  # bornes physiques (%)
SEUIL_PROVISOIRE = 35.0    # seuil d'arrosage (sera fixé par la partie 2)
K_EVAP = 0.35              # vitesse d'évaporation de base (% par heure à 25 °C)
BRUIT_CAPTEUR = 0.8        # imprécision du capteur (écart-type, en %)
DEBUT = "2026-06-01 00:00"

SCENARIOS = {
    "normal":             {"t_moy": 24, "amp": 6, "pannes": False},
    "limite":             {"t_moy": 30, "amp": 7, "pannes": False},
    "canicule":           {"t_moy": 38, "amp": 8, "pannes": False},
    "capteur_defaillant": {"t_moy": 24, "amp": 6, "pannes": True},
    "pluvieux":           {"t_moy": 24, "amp": 6, "pannes": False, "pluie": True},
}

# ---------- CAPTEUR VIRTUEL DE TEMPÉRATURE ----------
def generer_temperature(jours, t_moy, amp, rng):
    """Cycle jour/nuit (maximum vers 15h) + variation d'un jour à l'autre + bruit."""
    n = jours * 24
    heure = np.arange(n) % 24
    cycle = t_moy + amp * np.sin(2 * np.pi * (heure - 9) / 24)
    variation_jour = np.repeat(rng.normal(0, 1.5, jours), 24)
    bruit = rng.normal(0, 0.5, n)
    return cycle + variation_jour + bruit
# ---------- CAPTEUR VIRTUEL DE PLUIE ----------
JOURS_PLUIE = [4, 8, 11]
INTENSITE_PLUIE = 2.5  # mm par heure

def generer_pluie(jours, actif):
    pluie = np.zeros(jours * 24)

    if actif:
        for j in JOURS_PLUIE:
            if j <= jours:
                debut = (j - 1) * 24 + 14
                fin = debut + 4
                pluie[debut:fin] = INTENSITE_PLUIE

    return pluie
# ---------- JUMEAU NUMÉRIQUE DU SOL ----------
def perte_humidite(h, T):
    """Évaporation (% par heure) : plus il fait chaud, plus le sol sèche vite.
    Un sol déjà sec perd moins d'eau qu'un sol humide."""
    return K_EVAP * (max(T, 0) / 25) * (0.3 + 0.7 * h / 100)

def pas_sol(h, T, apport=0.0):
    """Evolution du sol sur 1 heure.
    apport = eau ajoutée par la pluie ou l'arrosage (%).
    """
    h_new = h - perte_humidite(h, T) + apport
    return float(np.clip(h_new, H_MIN, H_MAX))


def simuler_scenario(nom, jours=JOURS, graine=42):
    p = SCENARIOS[nom]
    rng = np.random.default_rng(graine)
    n = jours * 24

    # Température
    T = generer_temperature(jours, p["t_moy"], p["amp"], rng)

    # Pluie
    pluie = generer_pluie(jours, p.get("pluie", False))

    # Humidité réelle du sol avec évaporation et pluie
    h = np.empty(n)
    h[0] = H_INIT

    for i in range(1, n):
        h[i] = pas_sol(
            h[i - 1],
            T[i - 1],
            pluie[i - 1]
        )

    # Humidité mesurée par le capteur
    mesure = np.clip(
        h + rng.normal(0, BRUIT_CAPTEUR, n), 0, 100
    )

    anomalie = np.zeros(n, dtype=int)

    if p["pannes"]:
        idx = rng.choice(n, size=int(0.03 * n), replace=False)
        moitie = len(idx) // 2

        mesure[idx[:moitie]] = np.nan
        mesure[idx[moitie:]] = rng.choice(
            [0.0, 100.0], size=len(idx) - moitie
        )

        anomalie[idx] = 1

    temps = pd.date_range(DEBUT, periods=n, freq="h")

    return pd.DataFrame({
        "horodatage": temps,
        "jour": np.arange(n) // 24 + 1,
        "heure": temps.hour,
        "temperature_C": np.round(T, 2),
        "pluie_mm": pluie,
        "humidite_vraie_pct": np.round(h, 2),
        "humidite_sol_pct": np.round(mesure, 2),
        "anomalie": anomalie,
        "scenario": nom,
    })


# ---------- NETTOYAGE DES DONNÉES ----------
def nettoyer(df):
    """Supprime les valeurs aberrantes (écart > 15 points avec la médiane locale)
    puis comble les trous par interpolation."""
    df = df.copy()
    s = df["humidite_sol_pct"].copy()
    med = s.rolling(5, center=True, min_periods=1).median()
    s[(s - med).abs() > 15] = np.nan
    df["humidite_propre_pct"] = s.interpolate(limit_direction="both").round(2)
    return df

# ---------- INDICATEUR ORIGINAL : AUTONOMIE HYDRIQUE ----------
def autonomie_heures(df, seuil=SEUIL_PROVISOIRE):
    """Nombre d'heures avant que le sol passe sous le seuil (sans arrosage)."""
    sous = df.loc[df["humidite_vraie_pct"] < seuil, "horodatage"]
    if sous.empty:
        return None
    return int((sous.iloc[0] - df["horodatage"].iloc[0]).total_seconds() // 3600)

print("Fonctions chargées")

# ===== GÉNÉRATION DES 4 SCÉNARIOS =====
donnees = {nom: nettoyer(simuler_scenario(nom)) for nom in SCENARIOS}
df_all = pd.concat(donnees.values(), ignore_index=True)

print("Aperçu du jeu de données :")
display(donnees["normal"].head(8))

# ===== TABLEAU RÉCAPITULATIF =====
lignes = []
for nom, d in donnees.items():
    lignes.append({
        "Scénario": nom,
        "T moyenne (°C)": round(d["temperature_C"].mean(), 1),
        "T max (°C)": round(d["temperature_C"].max(), 1),
        "Humidité finale (%)": round(d["humidite_vraie_pct"].iloc[-1], 1),
        "Autonomie hydrique (h)": autonomie_heures(d),
        "Valeurs manquantes (%)": round(d["humidite_sol_pct"].isna().mean() * 100, 1),
        "Anomalies capteur": int(d["anomalie"].sum()),
        "Pluie totale (mm)": round(d["pluie_mm"].sum(), 1),
    })
resume = pd.DataFrame(lignes)
display(resume)

# ===== GRAPHIQUE 1 : comparaison des scénarios =====
plt.figure(figsize=(10, 5))
for nom in ["normal", "limite", "canicule", "pluvieux"]:
    d = donnees[nom]
    plt.plot(d["horodatage"], d["humidite_propre_pct"], label=f"{nom}")
plt.axhline(SEUIL_PROVISOIRE, color="red", linestyle="--", label="Seuil d'arrosage")
plt.title("Évolution de l'humidité du sol sans arrosage selon la température")
plt.xlabel("Date")
plt.ylabel("Humidité du sol (%)")
plt.legend()
plt.grid(alpha=0.3)
plt.xticks(rotation=30)
plt.savefig("fig1_scenarios.png", dpi=150, bbox_inches="tight")
plt.show()

# ===== GRAPHIQUE 2 : effet du nettoyage sur un capteur défaillant =====
d = donnees["capteur_defaillant"]
fig, ax = plt.subplots(2, 1, figsize=(10, 7), sharex=True)
ax[0].plot(d["horodatage"], d["humidite_sol_pct"], ".", markersize=3, color="gray",
           label="Mesure brute (avec pannes)")
ax[0].set_ylabel("Humidité (%)")
ax[0].set_title("Capteur défaillant : données brutes")
ax[0].legend(); ax[0].grid(alpha=0.3)

ax[1].plot(d["horodatage"], d["humidite_propre_pct"], color="green",
           label="Après nettoyage")
ax[1].plot(d["horodatage"], d["humidite_vraie_pct"], "--", color="black",
           label="Valeur réelle du sol")
ax[1].set_xlabel("Date")
ax[1].set_ylabel("Humidité (%)")
ax[1].set_title("Données nettoyées vs réalité")
ax[1].legend(); ax[1].grid(alpha=0.3)
plt.tight_layout()
plt.savefig("fig2_nettoyage.png", dpi=150, bbox_inches="tight")
plt.show()
