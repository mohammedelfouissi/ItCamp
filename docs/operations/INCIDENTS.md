# Réponse aux incidents

À compléter avant la production : personne d'astreinte, canal d'alerte, contact juridique.

## Gravité

| Niveau | Exemple | Réaction visée |
|---|---|---|
| Critique | fuite de données, compte administrateur compromis, audit altéré | immédiate |
| Majeur | service indisponible, base saturée | dans l'heure |
| Mineur | une fonction dégradée, assistant indisponible | jour ouvré |

## Déroulé

1. **Constater.** Noter l'heure, les symptômes et l'en-tête `X-Request-Id` de la réponse en erreur (outils du navigateur, onglet Réseau) :
   il permet de retrouver les logs.
2. **Contenir.** Agir au plus étroit d'abord (tableau ci-dessous).
3. **Conserver les preuves** avant tout redémarrage : `docker compose logs --no-color > incident.log`, sauvegarde
   (BACKUP.md), export du journal d'audit. Ces fichiers contiennent des données personnelles : accès restreint.
4. **Corriger**, tester, redéployer.
5. **Informer.** Une fuite de données personnelles peut imposer une déclaration à l'autorité (CNDP au Maroc, 72 h pour le
   RGPD) et aux personnes concernées : décision du responsable, avec un juriste.
6. **Bilan écrit** sous une semaine : chronologie, cause, ce qui change.

## Contenir

| Situation | Action |
|---|---|
| Compte compromis | « Administration » › « Suspendre » : toutes ses sessions sont fermées |
| Secret divulgué | le remplacer (PRODUCTION.md, « Rotation des secrets ») ; le retirer d'un fichier ne suffit pas |
| Sessions volées en nombre | vider la table `sessions` avec le compte de migration : tout le monde se reconnecte |
| Fichier malveillant diffusé | supprimer le média ; vérifier que ClamAV est à jour |
| Assistant détourné ou trop coûteux | le désactiver dans « Administration », effet immédiat |
| Chaîne d'audit rompue | ne rien réparer ; comparer avec la dernière sauvegarde saine |
| Attaque par déni de service | filtrer chez l'hébergeur ; les limites de l'application ne suffisent pas |

Pannes courantes : [RUNBOOK.md](RUNBOOK.md).
