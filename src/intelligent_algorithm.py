#imports et paramètres
import numpy as np

SEUIL_HUMIDITE = 35.0   # Humidité minimale pour déclencher l'arrosage (sol sec)
SEUIL_ARRET = 60.0      # Humidité maximale pour couper l'arrosage (sol assez humide)
TEMP_CHAUDE = 30.0      # Température considérée comme chaude (°C)
TEMP_FROIDE = 15.0      # Température considérée comme froide (°C)
AJUST_CHAUD = 5.0       # % ajouté au seuil s'il fait chaud (arrose plus tôt)
AJUST_FROID = 5.0       # % retiré au seuil s'il fait froid (arrose plus tard)

#seuil adapté à la température
def seuil_ajuste(temperature_C):
    """Retourne le seuil d'humidité (%) adapté à la température (°C)."""
    seuil = SEUIL_HUMIDITE # On part du seuil de base (35%)
    # S'il fait chaud : on augmente le seuil (on arrose plus tôt)
    if temperature_C > TEMP_CHAUDE:
        seuil += AJUST_CHAUD
    # S'il fait froid : on diminue le seuil (on arrose plus tard)
    elif temperature_C < TEMP_FROIDE:
        seuil -= AJUST_FROID
    return seuil # On renvoie le seuil final ajusté

#décision d'arrosage
def decider_arrosage(humidite_sol_pct, temperature_C, pompe_active=False):
    """Retourne True (pompe ON) ou False (pompe OFF)."""
    # Si la pompe est DÉJÀ ALLUMÉE : on continue tant que le sol n'est pas assez humide
    if pompe_active:
        return humidite_sol_pct < SEUIL_ARRET
    # Si la pompe est ÉTEINTE : on l'allume seulement si le sol est trop sec (selon la température)
    return humidite_sol_pct < seuil_ajuste(temperature_C)
