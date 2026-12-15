# ===== PARTIE 3 : POMPE VIRTUELLE =====

# Paramètres de la pompe
APPORT_ARROSAGE = 10.0  # Quantité d'eau ajoutée par heure (%)
DEBIT_EAU_L_H = 100.0

print("Paramètres de la pompe chargés")

def simuler_pompe(df):
    humidite = float(df["humidite_propre_pct"].iloc[0])

    pompe_active = False
    resultats = []
    historique = []

    debut_arrosage = None
    duree_arrosage = 0

    for _, ligne in df.iterrows():

        temperature = float(ligne["temperature_C"])
        temps = ligne["horodatage"]

        # Quantité de pluie pendant cette heure
        pluie = float(ligne["pluie_mm"])

        humidite_avant = humidite

        # Décision intelligente
        decision = decider_arrosage(
            humidite, temperature, pompe_active
        )

        # Activation ou arrêt de la pompe
        if decision and not pompe_active:
            pompe_active = True
            debut_arrosage = temps
            duree_arrosage = 0

        elif not decision and pompe_active:
            pompe_active = False

            historique.append({
                "debut": debut_arrosage,
                "fin": temps,
                "duree_heures": duree_arrosage
            })

            debut_arrosage = None

        # Apports d'eau
        apport_arrosage = (
            APPORT_ARROSAGE if pompe_active else 0.0
        )

        # Hypothèse simplifiée : 1 mm de pluie = 1 point d'humidité
        apport_pluie = pluie

        # Mise à jour de l'humidité
        humidite = pas_sol(
            humidite,
            temperature,
            apport_arrosage + apport_pluie
        )

        if pompe_active:
            duree_arrosage += 1

        resultats.append({
            "horodatage": temps,
            "temperature_C": temperature,
            "pluie_mm": pluie,
            "humidite_avant_pct": round(humidite_avant, 2),
            "humidite_apres_pct": round(humidite, 2),
            "pompe_active": int(pompe_active),
            "apport_pluie_pct": apport_pluie,
            "apport_arrosage_pct": apport_arrosage
        })

    # Si la pompe fonctionne encore à la fin
    if pompe_active:
        historique.append({
            "debut": debut_arrosage,
            "fin": df["horodatage"].iloc[-1]
                  + pd.Timedelta(hours=1),
            "duree_heures": duree_arrosage
        })

    return pd.DataFrame(resultats), pd.DataFrame(historique)


# ============================================================
# PARTIE 3 : EXECUTION ET VISUALISATION DE LA POMPE VIRTUELLE
# ============================================================

from IPython.display import display
import matplotlib.pyplot as plt
import pandas as pd

DEBIT_EAU_L_H = 100.0

# Dictionnaires pour stocker les résultats
resultats_pompe = {}
historiques_pompe = {}

# ============================================================
# 1. SIMULATION DE LA POMPE POUR TOUS LES SCENARIOS
# ============================================================

for nom in SCENARIOS:

    df_scenario = df_all[
        df_all["scenario"] == nom
    ].sort_values("horodatage").reset_index(drop=True)

    res_pompe, hist_pompe = simuler_pompe(df_scenario)

    resultats_pompe[nom] = res_pompe
    historiques_pompe[nom] = hist_pompe


# ============================================================
# 2. AFFICHAGE DES RESULTATS POUR CHAQUE SCENARIO
# ============================================================

for nom in SCENARIOS:

    res_pompe = resultats_pompe[nom]
    hist_pompe = historiques_pompe[nom]

    res_pompe["etat_pompe"] = res_pompe["pompe_active"].map({
        1: "ON",
        0: "OFF"
    })

    heures = int(res_pompe["pompe_active"].sum())
    consommation = heures * DEBIT_EAU_L_H

    pluie_totale = res_pompe["pluie_mm"].sum()

    print("\n====================================")
    print("SCENARIO :", nom)
    print("====================================")

    print("Nombre d'arrosages :", len(hist_pompe))
    print("Duree totale d'activation :", heures, "heures")
    print("Debit de la pompe :", DEBIT_EAU_L_H, "L/h")
    print("Eau consommee :", consommation, "litres")
    print("Pluie totale :", round(pluie_totale, 1), "mm")

    print("\nHistorique des arrosages :")
    display(hist_pompe)


# ============================================================
# 3. TABLEAU COMPARATIF DES SCENARIOS
# ============================================================

comparaison = []

for nom in SCENARIOS:

    res = resultats_pompe[nom]
    hist = historiques_pompe[nom]

    heures = int(res["pompe_active"].sum())

    comparaison.append({
        "Scenario": nom,
        "Nombre_arrosages": len(hist),
        "Duree_heures": heures,
        "Eau_consommee_L": heures * DEBIT_EAU_L_H,
        "Pluie_totale_mm": round(res["pluie_mm"].sum(), 1)
    })

df_comparaison = pd.DataFrame(comparaison)

print("\nTABLEAU COMPARATIF DES SCENARIOS")
display(df_comparaison)


# ============================================================
# 4. GRAPHIQUES : HUMIDITE, PLUIE ET ETAT DE LA POMPE
# ============================================================

fig, axes = plt.subplots(
    nrows=len(SCENARIOS),
    ncols=1,
    figsize=(15, 4 * len(SCENARIOS)),
    sharex=True
)

for i, nom in enumerate(SCENARIOS):

    res = resultats_pompe[nom]

    # Humidité du sol
    axes[i].plot(
        res["horodatage"],
        res["humidite_apres_pct"],
        label="Humidite du sol",
        color="blue"
    )

    # Seuil de démarrage
    axes[i].axhline(
        y=35,
        color="orange",
        linestyle="--",
        label="Seuil de base (35 %)"
    )

    # Seuil d'arrêt
    axes[i].axhline(
        y=60,
        color="green",
        linestyle="--",
        label="Seuil d'arret (60 %)"
    )

    # Activité de la pompe : bande rouge en bas du graphique
    axes[i].fill_between(
        res["horodatage"],
        0,
        res["pompe_active"] * 8,
        alpha=0.3,
        color="red",
        label="Pompe active"
    )

    axes[i].set_title("Scenario : " + nom)
    axes[i].set_ylabel("Humidite (%)")
    axes[i].set_ylim(0, 100)
    axes[i].grid(alpha=0.3)

    # Pluie sur un deuxième axe vertical
    ax_pluie = axes[i].twinx()

    ax_pluie.bar(
        res["horodatage"],
        res["pluie_mm"],
        width=0.035,
        color="deepskyblue",
        alpha=0.5,
        label="Pluie (mm/h)"
    )

    ax_pluie.set_ylabel("Pluie (mm/h)")

    # Légende combinée
    lignes1, labels1 = axes[i].get_legend_handles_labels()
    lignes2, labels2 = ax_pluie.get_legend_handles_labels()

    axes[i].legend(
        lignes1 + lignes2,
        labels1 + labels2,
        loc="upper right",
        fontsize=8
    )

axes[-1].set_xlabel("Date et heure")

plt.suptitle(
    "Evolution de l'humidite, de la pluie et de la pompe",
    fontsize=14
)

plt.tight_layout()
plt.savefig(
    "fig3_humidite_pluie_pompe.png",
    dpi=150,
    bbox_inches="tight"
)
plt.show()


# ============================================================
# 5. GRAPHIQUE COMPARATIF DE LA CONSOMMATION D'EAU
# ============================================================

plt.figure(figsize=(10, 5))

plt.bar(
    df_comparaison["Scenario"],
    df_comparaison["Eau_consommee_L"]
)

plt.title("Consommation d'eau selon les scenarios")
plt.xlabel("Scenarios")
plt.ylabel("Eau consommee (litres)")
plt.grid(axis="y", alpha=0.3)

plt.xticks(rotation=20)

for i, valeur in enumerate(df_comparaison["Eau_consommee_L"]):
    plt.text(
        i,
        valeur,
        f"{valeur:.0f} L",
        ha="center",
        va="bottom"
    )

plt.tight_layout()
plt.savefig(
    "fig4_consommation_eau.png",
    dpi=150,
    bbox_inches="tight"
)
plt.show()
