# Rapport de performance — Phase 8 (2026-12-19)

**Objectifs tenus à 100 utilisateurs simultanés, pas à 500 ni à 1000 sur le PC de test.**

## Conditions

Un seul PC Windows 10 héberge tout, y compris k6 : Docker avec 4 processeurs et 10 Go, API limitée à 1 processeur par
instance, PostgreSQL à 1 processeur. Chaque utilisateur virtuel lit le catalogue, des cours et des leçons, cherche et
enregistre sa progression, avec 1 à 3 s de pause. Ces chiffres ne prédisent pas ceux d'un serveur : à refaire sur le
matériel choisi. L'assistant IA et l'envoi de médias ne sont pas dans le scénario.

## API (95 % des requêtes sous…)

| Utilisateurs | Instances | Lecture (≤ 200 ms) | Écriture (≤ 500 ms) | Recherche (≤ 500 ms) | Erreurs 5xx |
|---|---|---|---|---|---|
| 100, avant corrections | 1 | 1,34 s | 1,49 s | 733 ms | 0 |
| **100** | 1 | **56 ms** | **165 ms** | **48 ms** | 0 |
| **100** | 2 | **41 ms** | **92 ms** | **51 ms** | 0 |
| 500 | 1 | 3,78 s | 9,16 s | non tenu | 0 |
| 500 | 2 | 1,98 s | 4,66 s | 1,23 s | 0 |
| 1000 | 1 | 9,39 s | 27,9 s | non tenu | 2,01 % |

Débit maximal observé : 86 requêtes par seconde avec une instance, 126 avec deux. Avec deux instances, PostgreSQL atteint
sa limite d'un processeur. À 1000 utilisateurs, les erreurs étaient des transactions en attente trop longue ; elles
répondent maintenant 503 avec `Retry-After`, sans nouvelle mesure à ce niveau.

### Corrections

1. Catalogue : une requête groupée au lieu d'une par cours, instantanés publiés gardés en mémoire (48 à 6,7 ms).
2. Vérification de session : une requête SQL au lieu de plusieurs.
3. Contrôle de santé Docker sans lancer Node toutes les 10 secondes.

## Pages

Téléphone moyen simulé dans Chrome (processeur ralenti 4 fois, 1,6 Mbit/s, 150 ms de latence, cache vide), médiane de 3
chargements :

| Page | LCP (≤ 2,5 s) | CLS (≤ 0,1) | Interaction (≤ 200 ms) | Téléchargé |
|---|---|---|---|---|
| Accueil | 0,99 s | 0 | 48 ms | 295 Ko |
| Accueil en arabe | 0,99 s | 0 | 56 ms | 297 Ko |
| Catalogue | 1,04 s | 0 | 48 ms | 300 Ko |
| Page de cours | 1,00 s | 0 | 56 ms | 339 Ko |
| Leçon (aperçu d'un visiteur) | 1,07 s | 0 | 56 ms | 301 Ko |
| Parcours avec roadmap | 1,07 s | 0 | 56 ms | 387 Ko |
| Connexion | 0,86 s | 0 | 56 ms | 299 Ko |

Mesures de laboratoire, serveur sur la même machine : aucun utilisateur réel n'a été mesuré (NFR-1 demande le 75e centile
réel). Les leçons avec vidéo et les pages connectées ne sont pas mesurées. Lighthouse ne fonctionne pas sur ce poste ; il
s'exécute dans la CI.

## Reproduire

```bash
# API : pile Docker démarrée avec au moins un cours public, sur une base de test
docker run --rm -i --network itcamp_backend -e VUS=100 -e DURATION=90s grafana/k6 run - < tests/load/api.js
# Pages
pnpm --filter @itcamp/web exec playwright test performance
```

## Pour aller plus loin

Plus de processeur pour PostgreSQL et un regroupement de connexions (PgBouncer) avant d'ajouter des instances ; CDN pour
les médias ; mesure des utilisateurs réels, avec leur information.
