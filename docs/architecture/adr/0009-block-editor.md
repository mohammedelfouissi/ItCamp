# ADR-0009 — Éditeur de leçons par blocs maison plutôt que Tiptap
Statut : accepté — 2026-12-15 (à valider par le porteur du projet ; le backlog initial mentionnait Tiptap)

## Contexte
Les leçons sont rédigées par des formateurs et lues par tous les apprenants : le contenu des auteurs est une
entrée non fiable (XSS stocké, liens `javascript:`, contenu injecté via import). Le cahier des charges demande
aussi des blocs pédagogiques spécifiques (exercices, onglets de code, terminal, avant/après, glossaire…), des
versions, un import/export Markdown et une accessibilité WCAG 2.2 AA au clavier.

## Décision
Le contenu d'une leçon est un **tableau JSON de blocs typés** (30 types), validé par des schémas Zod stricts du
package partagé `@itcamp/content`, à l'identique côté navigateur et côté API (champs inconnus refusés, 300 blocs
max, identifiants uniques). Le texte riche se limite à un sous-ensemble Markdown en ligne (`**`, `*`, `` ` ``,
liens https ou internes) analysé en jetons et rendu en éléments React : **aucun HTML d'auteur n'est jamais
interprété**. Les formules passent par KaTeX en sortie MathML seule, `trust: false`. L'éditeur est un formulaire
par bloc (champs natifs, boutons monter/descendre en plus du glisser-déposer, annonces `aria-live`).

## Alternatives écartées
- **Tiptap / ProseMirror** : modèle de document générique, sérialisation HTML ou JSON ProseMirror à re-valider
  côté serveur (assainissement HTML nécessaire), blocs pédagogiques à développer en extensions de toute façon,
  accessibilité clavier du glisser-déposer à reconstruire, dépendances supplémentaires côté client.
- **Markdown libre + assainisseur HTML** : surface d'attaque plus large (dépend de la qualité de l'assainisseur),
  structure pédagogique non garantie.

## Conséquences
- (+) Pas d'assainissement HTML à maintenir ; le même schéma protège l'API, l'import et l'affichage.
- (+) Export/import Markdown et JSON simples, diff de versions lisible.
- (−) Édition moins « WYSIWYG » qu'un éditeur riche ; mise en forme limitée au sous-ensemble en ligne.
- (−) Chaque nouveau type de bloc demande schéma + rendu + champs d'édition + traductions.
- Réversible : un éditeur Tiptap pourrait produire ce même format de blocs plus tard sans migration de données.
