# ============================================================
# PARTIE 4 : ANALYSE ET VISUALISATION
# Irrigation régulière vs intelligente avec intégration de la pluie
# ============================================================

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.dates as mdates

from IPython.display import display

# ============================================================
# 1. PARAMÈTRES
# ============================================================

HEURE_REG = 6
DUREE_REG = 1

C_REG = "#F28E2B"
C_INT = "#14A98C"
C_PLUIE = "#3498DB"
C_ROUGE = "#E15759"
C_TEXTE = "#2B2D42"

# Tous les scénarios météorologiques, y compris le scénario pluvieux
SCENARIOS_ANALYSE = [
    "normal",
    "limite",
    "canicule",
    "pluvieux"
]

# Scénario utilisé pour la carte de chaleur
SCENARIO_CARTE = "pluvieux"

plt.rcParams.update({
    "figure.facecolor": "white",
    "axes.facecolor": "#FAFBFC",
    "axes.edgecolor": "#CBD0D8",
    "axes.labelcolor": C_TEXTE,
    "xtick.color": C_TEXTE,
    "ytick.color": C_TEXTE,
    "font.size": 10,
    "axes.titleweight": "bold",
    "axes.grid": True,
    "grid.alpha": 0.25
})

print("PARTIE 4 : Paramètres chargés")
print("Scénarios :", SCENARIOS_ANALYSE)

# ============================================================
# 2. IRRIGATION REGULIERE AVEC PLUIE
# ============================================================

def simuler_reguliere(df):

    """
    Irrigation à horaire fixe.

    La pluie augmente l'humidité du sol.
    Cependant, la pompe fonctionne selon un horaire fixe,
    même lorsqu'il pleut.
    """

    humidite = float(df["humidite_propre_pct"].iloc[0])

    resultats = []

    for _, ligne in df.iterrows():

        temperature = float(ligne["temperature_C"])
        heure = ligne["horodatage"].hour

        # Données du capteur de pluie
        pluie = float(ligne["pluie_mm"])

        humidite_avant = humidite

        # Irrigation à heure fixe
        pompe_active = (
            HEURE_REG <= heure < HEURE_REG + DUREE_REG
        )

        apport_arrosage = (
            APPORT_ARROSAGE if pompe_active else 0.0
        )

        # Hypothèse : 1 mm de pluie = 1 point d'humidité
        apport_pluie = pluie

        # Evolution du sol avec pluie ET irrigation
        humidite = pas_sol(
            humidite,
            temperature,
            apport_arrosage + apport_pluie
        )

        resultats.append({

            "horodatage": ligne["horodatage"],
            "temperature_C": temperature,

            "pluie_mm": pluie,

            "humidite_avant_pct": round(humidite_avant, 2),
            "humidite_apres_pct": round(humidite, 2),

            "pompe_active": int(pompe_active),

            "apport_pluie_pct": apport_pluie,
            "apport_arrosage_pct": apport_arrosage

        })

    return pd.DataFrame(resultats)
    
# ============================================================
# 3. IRRIGATION INTELLIGENTE AVEC PLUIE
# ============================================================

def simuler_intelligente_avec_pluie(df):

    """
    Irrigation intelligente utilisant :

    - L'humidité du sol
    - La température
    - Le capteur de pluie

    Lorsqu'il pleut, la pompe est arrêtée.
    La pluie contribue naturellement à l'humidité du sol.
    """

    humidite = float(df["humidite_propre_pct"].iloc[0])

    pompe_active = False

    resultats = []

    for _, ligne in df.iterrows():

        temperature = float(ligne["temperature_C"])
        pluie = float(ligne["pluie_mm"])

        humidite_avant = humidite

        # Décision intelligente
        if pluie > 0:

            # Suspension de l'arrosage pendant la pluie
            decision = False

        else:

            decision = decider_arrosage(
                humidite,
                temperature,
                pompe_active
            )

        pompe_active = decision

        # Apport de la pompe
        apport_arrosage = (
            APPORT_ARROSAGE if pompe_active else 0.0
        )

        # Apport naturel de la pluie
        apport_pluie = pluie

        # Evolution de l'humidité
        humidite = pas_sol(
            humidite,
            temperature,
            apport_arrosage + apport_pluie
        )

        resultats.append({

            "horodatage": ligne["horodatage"],
            "temperature_C": temperature,

            "pluie_mm": pluie,

            "humidite_avant_pct": round(humidite_avant, 2),
            "humidite_apres_pct": round(humidite, 2),

            "pompe_active": int(pompe_active),

            "apport_pluie_pct": apport_pluie,
            "apport_arrosage_pct": apport_arrosage

        })

    return pd.DataFrame(resultats)

# ============================================================
# 4. CALCUL DES INDICATEURS
# ============================================================

def indicateurs(sim):

    pompe = sim["pompe_active"].values

    # Nombre de cycles d'arrosage
    nb_arrosages = int(
        ((pompe[1:] == 1) & (pompe[:-1] == 0)).sum()
        + (pompe[0] == 1)
    )

    # Durée de fonctionnement de la pompe
    heures_pompe = int(pompe.sum())

    # Consommation d'eau
    eau_cons = heures_pompe * DEBIT_EAU_L_H

    # Quantité totale de pluie
    pluie_totale = sim["pluie_mm"].sum()

    # Pourcentage du temps où le sol est sous le seuil
    temps_sec = (
        sim["humidite_avant_pct"] < SEUIL_HUMIDITE
    ).mean() * 100

    return {

        "arrosages": nb_arrosages,

        "pompe_h": heures_pompe,

        "eau_L": eau_cons,

        "pluie_mm": round(pluie_totale, 1),

        "pct_temps_sous_seuil": round(temps_sec, 1)

    }

# ============================================================
# 5. SIMULATIONS ET TABLEAU COMPARATIF
# ============================================================

resultats = {}
lignes = []

for nom in SCENARIOS_ANALYSE:

    df_scen = (
        df_all[df_all["scenario"] == nom]
        .sort_values("horodatage")
        .reset_index(drop=True)
    )

    # Simulation régulière
    sim_reg = simuler_reguliere(df_scen)

    # Simulation intelligente avec pluie
    sim_int = simuler_intelligente_avec_pluie(df_scen)

    for strategie, sim in [
        ("reguliere", sim_reg),
        ("intelligente", sim_int)
    ]:

        resultats[(nom, strategie)] = sim

        lignes.append({

            "scenario": nom,
            "strategie": strategie,

            **indicateurs(sim)

        })


# Tableau des résultats
tableau = pd.DataFrame(lignes)

# Export CSV
tableau.to_csv(
    "resultats_comparaison.csv",
    index=False
)

# Présentation
tableau_beau = tableau.rename(columns={

    "scenario": "Scénario",
    "strategie": "Stratégie",
    "arrosages": "Nombre d'arrosages",
    "pompe_h": "Pompe (heures)",
    "eau_L": "Eau consommée (L)",
    "pluie_mm": "Pluie totale (mm)",
    "pct_temps_sous_seuil": "Temps sous seuil (%)"

})

tableau_beau["Scénario"] = (
    tableau_beau["Scénario"].str.capitalize()
)

tableau_beau["Stratégie"] = (
    tableau_beau["Stratégie"].str.capitalize()
)

print("\n===== TABLEAU COMPARATIF DES STRATÉGIES =====")

display(
    tableau_beau.style
    .hide(axis="index")
    .format({
        "Eau consommée (L)": "{:.0f}",
        "Pluie totale (mm)": "{:.1f}",
        "Temps sous seuil (%)": "{:.1f}"
    })
    .bar(
        subset=["Eau consommée (L)"],
        color="#14A98C",
        vmin=0
    )
)

# ============================================================
# 6. FONCTION DE RÉCUPÉRATION DE LA CONSOMMATION
# ============================================================

def eau(nom, strategie):

    return tableau[
        (tableau["scenario"] == nom)
        & (tableau["strategie"] == strategie)
    ]["eau_L"].iloc[0]

# ============================================================
# 7. GRAPHIQUE 1 : HUMIDITÉ ET PLUIE
# ============================================================

fig, axes = plt.subplots(
    len(SCENARIOS_ANALYSE),
    1,
    figsize=(14, 14),
    sharex=True
)

for ax, nom in zip(axes, SCENARIOS_ANALYSE):

    reg = resultats[(nom, "reguliere")]
    intel = resultats[(nom, "intelligente")]

    temps = reg["horodatage"]

    # Humidité du sol
    ax.plot(
        temps,
        reg["humidite_apres_pct"],
        color=C_REG,
        linewidth=1.8,
        label="Irrigation régulière"
    )

    ax.plot(
        temps,
        intel["humidite_apres_pct"],
        color=C_INT,
        linewidth=2,
        label="Irrigation intelligente"
    )

    # Seuil de sécheresse
    ax.axhline(
        SEUIL_HUMIDITE,
        color=C_ROUGE,
        linestyle="--",
        label="Seuil de sécheresse"
    )

    # Pluie sur un deuxième axe
    ax_pluie = ax.twinx()

    ax_pluie.bar(
        temps,
        reg["pluie_mm"],
        width=0.035,
        color=C_PLUIE,
        alpha=0.4,
        label="Pluie (mm/h)"
    )

    ax_pluie.set_ylabel("Pluie (mm/h)")

    # Légendes combinées
    l1, lab1 = ax.get_legend_handles_labels()
    l2, lab2 = ax_pluie.get_legend_handles_labels()

    ax.legend(
        l1 + l2,
        lab1 + lab2,
        loc="upper right",
        fontsize=8
    )

    ax.set_title(
        f"Scénario : {nom.capitalize()}",
        loc="left"
    )

    ax.set_ylabel("Humidité (%)")
    ax.set_ylim(0, 105)

axes[-1].set_xlabel("Date")

fig.suptitle(
    "Évolution de l'humidité et influence de la pluie",
    fontsize=15,
    fontweight="bold"
)

plt.tight_layout()

plt.savefig(
    "fig3_comparaison_pluie.png",
    dpi=150,
    bbox_inches="tight"
)

plt.show()
# ============================================================
# 8. GRAPHIQUE 2 : INDICATEURS COMPARATIFS
# ============================================================

x = np.arange(len(SCENARIOS_ANALYSE))

w = 0.36

fig, axes = plt.subplots(
    1, 3,
    figsize=(16, 5)
)

indicateurs_graph = [

    ("eau_L", "Eau consommée (L)"),
    ("arrosages", "Nombre d'arrosages"),
    ("pct_temps_sous_seuil", "Temps sous le seuil (%)")

]

for ax, (col, titre) in zip(axes, indicateurs_graph):

    for k, (strategie, couleur, label) in enumerate([

        ("reguliere", C_REG, "Régulière"),
        ("intelligente", C_INT, "Intelligente")

    ]):

        d = (
            tableau[tableau["strategie"] == strategie]
            .set_index("scenario")
            .loc[SCENARIOS_ANALYSE]
        )

        barres = ax.bar(
            x + (k - 0.5) * w,
            d[col],
            w,
            color=couleur,
            label=label
        )

        ax.bar_label(
            barres,
            padding=3,
            fontsize=8
        )

    ax.set_title(titre)

    ax.set_xticks(x)

    ax.set_xticklabels(
        [n.capitalize() for n in SCENARIOS_ANALYSE],
        rotation=20
    )

    ax.legend(fontsize=8)

fig.suptitle(
    "Comparaison des performances des deux stratégies",
    fontsize=15,
    fontweight="bold"
)

plt.tight_layout()

plt.savefig(
    "fig4_indicateurs.png",
    dpi=150,
    bbox_inches="tight"
)

plt.show()

# ============================================================
# 9. GRAPHIQUE 3 : CARTE DE CHALEUR
# ============================================================

fig, axes = plt.subplots(
    1, 2,
    figsize=(14, 5),
    sharey=True
)

for ax, strategie, titre in [

    (axes[0], "reguliere", "Irrigation régulière"),

    (axes[1], "intelligente", "Irrigation intelligente")

]:

    sim = resultats[(SCENARIO_CARTE, strategie)]

    grille = sim["humidite_apres_pct"].values.reshape(-1, 24)

    im = ax.imshow(
        grille,
        aspect="auto",
        cmap="RdYlBu",
        vmin=0,
        vmax=100,
        origin="upper"
    )

    ax.set_title(titre)

    ax.set_xlabel("Heure de la journée")

    ax.set_xticks(range(0, 24, 3))

axes[0].set_ylabel("Jour")

axes[0].set_yticks(range(0, grille.shape[0], 2))

axes[0].set_yticklabels(
    range(1, grille.shape[0] + 1, 2)
)

cb = fig.colorbar(
    im,
    ax=axes,
    shrink=0.9
)

cb.set_label("Humidité du sol (%)")

fig.suptitle(
    f"Carte de chaleur : scénario {SCENARIO_CARTE}",
    fontsize=15,
    fontweight="bold"
)

plt.tight_layout()

plt.savefig(
    "fig5_carte_chaleur.png",
    dpi=150,
    bbox_inches="tight"
)

plt.show()

# ============================================================
# 10. ANALYSE DE L'IMPACT DE LA PLUIE
# ============================================================

print("\n===== ANALYSE DE L'IMPACT DE LA PLUIE =====")

sim_pluie_reg = resultats[("pluvieux", "reguliere")]

sim_pluie_int = resultats[("pluvieux", "intelligente")]

pluie_totale = sim_pluie_reg["pluie_mm"].sum()

heures_pluie = int((sim_pluie_reg["pluie_mm"] > 0).sum())

pompe_reg_pluie = int(
    (
        (sim_pluie_reg["pompe_active"] == 1)
        & (sim_pluie_reg["pluie_mm"] > 0)
    ).sum()
)

pompe_int_pluie = int(
    (
        (sim_pluie_int["pompe_active"] == 1)
        & (sim_pluie_int["pluie_mm"] > 0)
    ).sum()
)

print("Quantité totale de pluie :", round(pluie_totale, 1), "mm")

print("Nombre d'heures de pluie :", heures_pluie)

print(
    "Heures de fonctionnement pendant la pluie (régulière) :",
    pompe_reg_pluie
)

print(
    "Heures de fonctionnement pendant la pluie (intelligente) :",
    pompe_int_pluie
)

# ============================================================
# 11. CONCLUSION AUTOMATIQUE
# ============================================================

print("\n===== BILAN FINAL =====")

for nom in SCENARIOS_ANALYSE:

    eau_reg = eau(nom, "reguliere")

    eau_int = eau(nom, "intelligente")

    gain = (
        (1 - eau_int / eau_reg) * 100
        if eau_reg > 0 else 0
    )

    print(
        f"{nom.capitalize():10s} : "
        f"{eau_reg:.0f} L (régulière) -> "
        f"{eau_int:.0f} L (intelligente) | "
        f"Économie : {gain:.1f} %"
    )

print("\nAnalyse terminée.")
