# Rapport d'accessibilité — Phase 8 (2026-12-19)

Objectif : WCAG 2.2 niveau AA (NFR-6). **Les contrôles automatiques passent ; la conformité n'est pas établie**, car
aucune personne n'a testé le site avec un lecteur d'écran.

## Ce qui a été vérifié

| Contrôle | Résultat |
|---|---|
| axe (règles WCAG 2.0 à 2.2, A et AA) sur toutes les pages, visiteur, apprenant et administrateur | aucune violation |
| Trois présentations : français clair 1920 px, français sombre 768 px, arabe (droite à gauche) 320 px | aucune violation |
| Défilement horizontal de la page, de 320 à 1920 px | aucun |
| Langue, sens de lecture, un seul titre principal par page | conformes |
| Clavier : lien d'évitement, puis ordre des champs de connexion | conforme |
| Quiz, éditeur, médiathèque, assistant pendant les parcours complets | axe sans violation |

Commande : `pnpm --filter @itcamp/web exec playwright test accessibility`. Elle s'exécute aussi dans la CI.

## Défauts corrigés

- À 320 px, le tableau des utilisateurs faisait déborder toute la page d'administration.
- Les tableaux qui défilent n'étaient pas atteignables au clavier : ils ont maintenant un nom et reçoivent le focus.

## Ce qui reste

- **Revue humaine avec NVDA ou VoiceOver**, au clavier seul et avec un zoom de 200 à 400 %. Les outils automatiques ne
  détectent qu'une partie des problèmes.
- Le lecteur YouTube intégré contient deux défauts signalés par axe, dans la page de YouTube elle-même.
- Textes alternatifs, sous-titres et clarté des cours dépendent des formateurs.
- Roadmap graphique : le même contenu existe en liste, « Étape par étape ».
