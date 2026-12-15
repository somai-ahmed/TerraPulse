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

print(decider_arrosage(25, 20))        # température normale et 25 < 35 (hum minimale) ->True
print(decider_arrosage(36, 20))        # température normale et 36 > 35 ->False
print(decider_arrosage(38, 35))        # il fait chaud et 38 < 40 (35+5=40:le seuil monte de 5%)->True
print(decider_arrosage(34, 20))        # température normale et 34 < 35 ->True
print(decider_arrosage(45, 20, True))  # 45<60  ->True
print(decider_arrosage(60, 20, True))  # seuil d'arrêt atteint ->False

#vérifier le tableau
# Affiche la liste de toutes les colonnes du tableau (noms des variables)
print(df_all.columns.tolist())
# Affiche la taille du tableau : (nombre de lignes, nombre de colonnes)
print(df_all.shape)
# Affiche les 5 premières lignes du tableau pour voir un aperçu des données
df_all.head()

#appliquer l'algorithme
import pandas as pd
# --- 1. CHOIX DES COLONNES À UTILISER ---
# On choisit la colonne d'humidité : on préfère "humidite_propre_pct" si elle existe, sinon on prend "humidite_sol_pct"
col_h = "humidite_propre_pct" if "humidite_propre_pct" in df_all.columns else "humidite_sol_pct"

# La colonne de température (toujours la même)
col_T = "temperature_C"

# On cherche automatiquement la colonne qui contient "scen" dans son nom
col_scen = next((c for c in df_all.columns if "scen" in c.lower()), None)

# On affiche les colonnes choisies pour vérifier
print("Humidité :", col_h, "| Température :", col_T, "| Scénario :", col_scen)

def appliquer_decision(groupe):
    """Applique decider_arrosage ligne par ligne sur un groupe de données."""
    etat = False   # Au début, la pompe est éteinte
    decisions = [] # Liste pour stocker les décisions (0 ou 1)

# On parcourt chaque ligne : humidité (h) et température (T)
    for h, T in zip(groupe[col_h], groupe[col_T]):
        etat = decider_arrosage(h, T, etat) # On décide en tenant compte de l'état précédent
        decisions.append(int(etat)) # On convertit True/False en 1/0
    groupe = groupe.copy()  # On copie le groupe pour ne pas modifier l'original
    groupe["decision_arrosage"] = decisions # On ajoute une nouvelle colonne avec les décisions
    return groupe


# --- 3. APPLICATION SUR TOUT LE TABLEAU ---
# Si une colonne "scénario" existe : on applique l'algorithme séparément à chaque scénario
# (car chaque scénario doit repartir de zéro : pompe éteinte au début)
if col_scen:
    df_all = pd.concat([appliquer_decision(g) for _, g in df_all.groupby(col_scen)]).sort_index()
# Sinon : on applique l'algorithme sur tout le tableau d'un coup
else:
    df_all = appliquer_decision(df_all)

# --- 4. VÉRIFICATION DU RÉSULTAT ---
# On compte combien de fois la pompe est ON (1) et OFF (0)
print(df_all["decision_arrosage"].value_counts())
# On affiche les 20 premières lignes pour vérifier
df_all.head(20)
