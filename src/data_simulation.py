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
