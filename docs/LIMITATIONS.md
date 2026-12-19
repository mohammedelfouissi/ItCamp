# Limitations connues

## Avant une mise en production

Voir la liste des décisions dans [PRODUCTION.md](operations/PRODUCTION.md). En résumé : aucun déploiement, pas de
fournisseur d'email, alertes sans destinataire, sauvegardes sur la même machine et sans RPO d'une heure, pas d'audit de
sécurité externe ni de revue au lecteur d'écran, licence et mentions légales absentes.

## Fonctions absentes ou incomplètes

| Sujet | Aujourd'hui |
|---|---|
| Exécution du code des apprenants | volontairement absente (ADR-0007) : une personne corrige |
| Discussions et commentaires | non développés |
| Transcription des vidéos | non ; sous-titres à fournir |
| Éditeur de questions | définition en JSON à partir de modèles |
| Certificats | internes, non accrédités ; noms en écriture latine seulement ; pas de réémission après révocation |
| Compétences rattachées aux cours | non développées |
| Quotas de stockage par formateur, écran de quarantaine | non |
| Recherche | pas de synonymes ni de choix de langue par requête |
| Recommandation de cours | seulement par les sources que cite l'assistant |
| Suppression d'un compte par son propriétaire, export de toutes ses données | non : un administrateur peut suspendre ; les notes s'exportent |
| Connexion par un compte externe (Google, GitHub…) | non |

## Mesures

- 500 utilisateurs simultanés ne sont pas tenus sur le PC de test ([PERFORMANCE.md](reports/PERFORMANCE.md)).
- Disponibilité de 99,9 % (NFR-5) : non mesurable sans hébergement.
- Mesures de pages en laboratoire, sans utilisateurs réels.
- Assistant : qualité vérifiée sur quelques cas seulement, offre gratuite de Gemini limitée en nombre de demandes.

## Chaîne logicielle

TypeScript 6 et pnpm 9 sont conservés : TypeScript 7 attend les outils (ADR-0002) et pnpm 10 est prévu (SC-01).
