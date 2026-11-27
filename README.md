# Observatoire Numérique du Gabon — Mission N°2 : Radar Maritime (AIS), Activité Portuaire & Matières Premières

Plateforme Full-Stack Open Source de **Data Science, Modélisation Mathématique (MIASHS) & Géomatique (SIG)** dédiée à l'analyse de l'activité portuaire à **Owendo (Estuaire du Komo)** et **Port-Gentil (Cap Lopez)**, au jaugeage hydrostatique des cargaisons par tirant d'eau ($\Delta\text{Draft} \times \text{TPC}$) et au croisement économétrique avec les cours mondiaux des matières premières gabonaises (**Manganèse 44% Mn, Pétrole Brut Rabi Light / Brent, Bois Okoumé transformé de la ZES de Nkok**).

---

## 1. Architecture Technique & Pages de la Plateforme

L'application web est structurée en **5 modules analytiques et opérationnels** :
1. **Carte Radar AIS Gabon** : Cartographie interactive (*OpenStreetMap Gabon*, *Mode Radar Naval*, *Satellite Esri + Villes*) localisant 30 unités maritimes (vraquiers minéraliers, tankers pétroliers/GNL, porte-conteneurs, ravitailleurs offshore et centrales électriques flottantes *Karpowership* raccordées au réseau SEEG à Alénakiri/Owendo) ainsi que leur fiche de jaugeage hydrostatique.
2. **Terminaux Portuaires & Registre de Flotte** : Évaluation des 6 terminaux portuaires via l'Indice de Fluidité et de Performance Portuaire (**IFPP** basé sur une file d'attente $M/M/c$ d'Erlang-C) et registre complet recherchable.
3. **Observatoire des Matières Premières (2020–2025)** : Séries temporelles mensuelles sur 72 mois croisant les rotations portuaires avec les cours du Manganèse 44% Mn, du Pétrole Rabi Light, du Bois Okoumé et du Baltic Dry Index (BDI).
4. **Cadrage PIB & Loi de Finances** : Simulateur macro-budgétaire distinguant la **Valeur Marchande Brute des Exportations FOB** (chiffre d'affaires des entreprises exportatrices, ~43% à 48% du PIB nominal de 12 650 Mds FCFA) et les **Recettes Fiscales, Douanières & CEPP Nettes revenant au Budget de l'État** (~24% de la valeur FOB, soit ~10,5% du PIB).
5. **Laboratoire Hybride Online Learning (RLS & Filtre de Kalman)** : Architecture à deux vitesses combinant un modèle **Batch OLS** sur séries mensuelles consolidées et un moteur d'apprentissage incrémental en ligne (**Moindres Carrés Récursifs RLS** avec facteur d'oubli $\lambda = 0{,}97$, **Filtre de Kalman 1D** sur la salinité de l'Estuaire du Komo et **Détecteur de dérive CUSUM**).

---

## 2. Méthodologie & Transparence des Données

- **Cadrage Macro-Économique (2020–2025)** : Calibré sur les publications publiques de la Direction Générale de l'Économie et de la Politique Fiscale (DGEPF Gabon), de la BEAC et des Lois de Finances.
- **Météo Marine & Taux de Change en Direct** : Connecté aux API publiques ouvertes *Open-Meteo Marine* (houle et vent à Owendo et au Cap Lopez) et *Open Exchange Rates* (parité USD/XAF).
- **Jumeau Numérique Cinématique & Hydrostatique AIS** : Modélise en temps réel les trajectoires d'approche, l'enfoncement progressif à quai sous l'effet du chargement et l'évitage au mouillage, prêt à être interfacé avec un flux WebSocket AIS portuaire ou satellitaire.

---

## 3. Installation & Lancement en Local

### Prérequis
- Python 3.10+
- Node.js 18+

### Étape 1 — Pipeline ETL Géospatial & Modélisation Mathématique
```bash
pip install -r requirements.txt
python src/etl_maritime_gabon.py
```

### Étape 2 — Serveur API Backend (Django REST Framework)
```bash
python backend/manage.py migrate
python backend/manage.py runserver 127.0.0.1:8002
```
- Endpoint principal : `http://127.0.0.1:8002/api/v1/maritime-dashboard/`
- Calculateur hydrostatique : `http://127.0.0.1:8002/api/v1/draft-survey-calculator/`

### Étape 3 — Interface Frontend (Next.js 14 / TypeScript / Leaflet)
```bash
cd frontend
npm install
npm run dev
```
- Ouvrir `http://localhost:3002` dans votre navigateur.

---

## 4. Licence
Ce projet est distribué sous licence Open Source **MIT** (voir le fichier [LICENSE](LICENSE)).
