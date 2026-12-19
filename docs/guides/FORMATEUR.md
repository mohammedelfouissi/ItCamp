# Guide formateur

Le rôle « Formateur » est donné par un administrateur. Tout se passe dans **Atelier**.

## Créer un cours

1. « Nouveau cours » : donnez un titre.
2. « Informations du cours » : description, niveau, objectifs, prérequis, durée, visibilité.
3. « Modules et leçons » : ajoutez les modules, puis les leçons ; l'ordre se change à tout moment.
4. Ouvrez une leçon et ajoutez des blocs : texte, code, formule, tableau, exercice, définition, vidéo, image, document…

| Visibilité | Qui voit quoi |
|---|---|
| Public | dans le catalogue, inscription libre |
| Non répertorié | inscription libre avec le lien, absent du catalogue |
| Restreint | visible dans le catalogue, inscription par l'équipe du cours |
| Privé | visible des seuls inscrits |

Dans un texte : `**gras**`, `*italique*`, `` `code` `` et `[lien](https://…)`. Le HTML n'est pas interprété.
Chaque enregistrement garde une version, qui peut être restaurée. Si quelqu'un d'autre a modifié la leçon entre-temps,
l'enregistrement est refusé pour ne rien écraser.

## Médias

« Médiathèque » : vidéo MP4, WebM ou MOV, image PNG, JPEG ou WebP, PDF. Chaque fichier est analysé par un antivirus ; il
devient utilisable quand il est « Disponible ». Ajoutez chapitres et sous-titres (`.vtt`) dans « Détails ». Les vidéos
YouTube et Vimeo s'intègrent par leur adresse. N'utilisez que des contenus dont vous avez les droits.

Donnez un texte alternatif à chaque image et des sous-titres à chaque vidéo : la plateforme ne peut pas les inventer.

## Évaluer

- **Banque de questions** : onze types. Les questions ouvertes, de code et les études de cas sont corrigées par vous.
  Leur définition se saisit en JSON, à partir d'un modèle fourni.
- **Quiz** : seuil de réussite, durée, tentatives, moment d'affichage des corrigés, obligatoire ou non pour le certificat.
- **Exercices et projets** : rendu par PDF ou lien GitHub, noté avec votre grille. Le code rendu n'est jamais exécuté.
- **Correction** : liste des rendus et réponses à noter. Les notes remplacées restent dans l'historique.
- **Certificat** : document interne, non accrédité.
- **Assistant** : propose des questions à partir d'une leçon. Elles n'entrent dans la banque qu'après votre relecture.

## Publier

« Soumettre à relecture ». Un éditeur approuve ou renvoie le cours avec un commentaire, puis un administrateur publie.
Vous pouvez continuer à modifier : les apprenants gardent la version publiée.
