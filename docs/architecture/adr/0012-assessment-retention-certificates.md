# ADR-0012 — Évaluations, répétition espacée et certificats internes

Statut : accepté — 2026-12-17

## Contexte

La Phase 6 ajoute les quiz (11 types de questions), les exercices et projets, les flashcards à répétition
espacée et les certificats (REQUIREMENTS FR-ASM-1 à 3, FR-PRJ-1, FR-RET-1, FR-CERT-1). Les risques principaux
sont la falsification des scores (T05), la fuite des bonnes réponses, l'IDOR sur les tentatives et les rendus,
et la contrefaçon ou l'énumération de certificats.

## Décision

**Questions et quiz**

- Une question appartient à un cours et est gérée par son équipe (propriétaire avec `course:update:own`, ou
  publieur). Sa spécification (options, clés, tolérances…) est un objet JSON validé par un schéma zod strict
  partagé (`@itcamp/content`), plutôt qu'une table d'options par type : 11 types sans 11 tables, et une seule
  fonction `publicView` qui produit ce que voit l'apprenant, **sans clé**.
- Au démarrage, la tentative fige les questions, leurs clés et la vue publique (`quiz_attempts.snapshot`). La
  correction se fait toujours sur cet instantané : modifier ou archiver une question ne change aucune note.
- Le score est calculé par le serveur (`gradeAnswer`) ; le client n'envoie que des réponses au format strict.
  Échéance contrôlée par le serveur avec 5 s de grâce ; une tentative échue est clôturée paresseusement (à la
  prochaine lecture ou écriture) avec les réponses déjà enregistrées.
- Une seule tentative en cours par apprenant et par quiz, garantie par un index unique partiel.
- Mélange par `crypto.randomInt` ; un classement est toujours présenté mélangé (et jamais dans le bon ordre).
- Questions ouvertes, code et étude de cas : correction manuelle (`PENDING_REVIEW`), barème borné par question.
- **Écart assumé** : publier un quiz (`is_published`) ne passe pas par la relecture éditoriale à 4 yeux du cours
  (ADR-0009/Phase 3). Un quiz n'est visible que des inscrits, son contenu reste sous la responsabilité de
  l'équipe du cours et chaque (dé)publication est journalisée. Le circuit de relecture des quiz est reporté.

**Exercices et projets**

- Rendu par lien GitHub (validé par analyse d'URL : https, hôte `github.com`, compte et dépôt, sans port,
  identifiants, requête ni fragment) et/ou par PDF. Le serveur ne récupère jamais le lien (pas de SSRF) et
  n'exécute jamais rien : l'exécution de code reste désactivée (ADR-0007).
- Le PDF passe par la chaîne de la médiathèque (ADR-0010 : quarantaine, ClamAV, type réel) via des routes
  propres à l'exercice, sans donner `media:upload` aux apprenants. Il doit être `AVAILABLE` pour être rendu.
- Corrections selon une grille (1 à 20 critères), décision et commentaire ; historique **en ajout seul**.

**Répétition espacée**

- Algorithme FSRS via **ts-fsrs** 6 (MIT), paramètres par défaut (rétention visée 90 %), calculé côté serveur.
  Carte « maîtrisée » : état REVIEW avec une stabilité d'au moins 21 jours. La rétention affichée est mesurée sur
  les révisions réelles des 30 derniers jours (part des cartes déjà apprises non oubliées), jamais estimée.

**Certificats**

- Conditions : certificat activé pour le cours, cours terminé, tous les quiz publiés « requis » réussis.
- Identifiant public de 128 bits aléatoires en base32 (26 caractères), PDF généré par **pdf-lib** (MIT) avec un
  QR code vectoriel (**qrcode**, MIT) vers la page publique de vérification.
- Les polices standard PDF ne couvrent que le jeu WinAnsi : le nom imprimé est limité à l'écriture latine
  (accents compris). Le titre du cours est translittéré si nécessaire.
- Vérification publique limitée par IP, sans email ni motif de révocation. Révocation définitive par
  `certificate:revoke` (administrateur, MFA), motivée, journalisée, en ajout seul ; un apprenant n'a qu'un
  certificat par cours (pas de réémission après révocation pour l'instant).
- Le PDF et la page publique indiquent qu'il s'agit d'un **certificat interne, non accrédité**.

## Conséquences

- Les clés ne quittent jamais le serveur avant que la politique du quiz l'autorise ; les tests e2e le vérifient.
- L'éditeur de questions de l'atelier saisit la spécification en JSON (modèles fournis, validation serveur) :
  fonctionnel mais technique ; des formulaires dédiés par type sont au BACKLOG (P6-11).
- Noms en écritures non latines, réémission après révocation : BACKLOG (P6-12).
- Quand la page de vérification est rendue par le serveur web, l'API voit l'IP du serveur web : la limite par IP
  est alors partagée (P6-13).
