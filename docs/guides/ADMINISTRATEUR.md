# Guide administrateur

## Premier compte

Il n'existe aucun compte par défaut. Créez un compte par « Créer un compte », confirmez l'email, puis donnez-lui le rôle
depuis le serveur :

```bash
# développement
cd apps/api && node --env-file=../../.env dist/cli/grant-role.js --email vous@exemple.org --role super_admin --confirm
# Docker
docker compose exec api node dist/cli/grant-role.js --email vous@exemple.org --role super_admin --confirm
```

En production, un compte administrateur doit activer la vérification en deux étapes (« Mon compte ») avant d'agir.

## Rôles

| Rôle | Peut |
|---|---|
| Apprenant | suivre les cours, notes, favoris, quiz, révisions |
| Formateur | créer ses cours, ses médias et ses évaluations, corriger |
| Éditeur | relire et approuver les cours des autres |
| Administrateur | publier, gérer le catalogue et les comptes, lire l'audit, régler l'assistant |
| Super administrateur | en plus, nommer ou retirer des administrateurs |

Personne ne peut approuver son propre cours. Retirer le dernier super administrateur est refusé.

## Page « Administration »

- **Utilisateurs** : ajouter ou retirer un rôle ; **Suspendre** ferme toutes les sessions du compte et bloque la
  connexion, sans effacer ses données ; **Réactiver** annule.
- **Certificats** : révoquer avec un motif. La page publique indique « révoqué » sans montrer le motif.
- **Assistant** : activer, désactiver, voir la consommation du mois, relancer l'indexation.
- **Journal d'audit** : « Vérifier l'intégrité du journal » recalcule la chaîne. Une chaîne rompue est un incident :
  suivez [INCIDENTS.md](../operations/INCIDENTS.md).
- **Gérer le catalogue** : domaines, catégories, tags, parcours, ordre des cours et roadmap.

Les actions sensibles redemandent le mot de passe.

## Publier un cours

Le formateur le soumet, un éditeur l'approuve, puis un administrateur choisit « Publier maintenant » ou « Programmer la
publication » dans l'atelier. Les modifications suivantes restent en brouillon jusqu'à la prochaine publication.

## Démonstration

`pnpm demo` charge le parcours « Python Fundamentals » et quatre comptes dans un environnement **local** (README).
