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

