#imports et paramètres
import numpy as np

SEUIL_HUMIDITE = 35.0   # Humidité minimale pour déclencher l'arrosage (sol sec)
SEUIL_ARRET = 60.0      # Humidité maximale pour couper l'arrosage (sol assez humide)
TEMP_CHAUDE = 30.0      # Température considérée comme chaude (°C)
TEMP_FROIDE = 15.0      # Température considérée comme froide (°C)
AJUST_CHAUD = 5.0       # % ajouté au seuil s'il fait chaud (arrose plus tôt)
AJUST_FROID = 5.0       # % retiré au seuil s'il fait froid (arrose plus tard)
