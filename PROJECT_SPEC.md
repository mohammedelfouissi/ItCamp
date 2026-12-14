# ItCamp — Spécification du projet

> **Learn. Build. Master.**
> Version du document : 0.1 (Phase 0) — 2026-12-14

## 1. Vision

ItCamp est une plateforme de formation professionnelle qui combine un LMS, un CMS pédagogique, des roadmaps
d'apprentissage, une base de connaissances, un système d'évaluation, des outils de mémorisation (répétition
espacée) et un assistant IA optionnel (ItCamp AI). Elle doit permettre à un apprenant de passer de la
découverte d'une notion à sa **maîtrise démontrée**, et non à la simple consommation de contenus.

## 2. Objectifs produit

| # | Objectif | Indicateur de succès (à mesurer) |
|---|----------|----------------------------------|
| O1 | Offrir des parcours structurés et administrables (domaines, parcours, cours, modules, leçons, blocs) | Un administrateur crée un parcours complet sans intervention technique |
| O2 | Distinguer consommation et maîtrise | Chaque compétence a un critère de validation explicite (quiz, projet, révision) |
| O3 | Favoriser la rétention | Révisions FSRS planifiées, taux de rétention mesuré |
| O4 | Être sûr par conception | ASVS niveau 2 visé, traçabilité menace → contrôle → test |
| O5 | Être accessible et multilingue | WCAG 2.2 AA visé ; FR, EN, AR (RTL) |
| O6 | Rester fonctionnel sans IA ni GPU | Toutes les fonctionnalités cœur marchent sans clé API |

## 3. Périmètre

### Inclus (cible finale)
Les huit systèmes décrits dans le prompt maître : LMS, CMS, Roadmaps, Knowledge Management, Assessment,
Learning Analytics, Knowledge Retention, AI Learning Assistant. Le détail fonctionnel est dans
[REQUIREMENTS.md](REQUIREMENTS.md).

### Exclus (tant qu'une décision explicite ne les ajoute pas)
- Paiement, abonnements, marketplace de formateurs.
- Exécution de code des apprenants (désactivée tant que l'isolation n'est pas validée, voir ADR-0007).
- Applications mobiles natives (le web responsive couvre Android et iOS).
- Accréditation officielle des certificats.

## 4. Acteurs

| Acteur | Description |
|--------|-------------|
| Visiteur | Non authentifié, accès au catalogue public |
| Apprenant | Suit des cours, réalise des évaluations, révise |
| Formateur | Crée et maintient ses formations |
| Éditeur | Révise et valide la qualité des contenus |
| Administrateur | Gère utilisateurs, catalogue, modération, paramètres |
| Super administrateur | Gère les permissions sensibles, intégrations, politiques de sécurité |
| Systèmes externes | Fournisseur email, stockage S3, fournisseurs LLM (Gemini, Ollama), ClamAV |

## 5. Hypothèses

1. **H1** — Déploiement initial mono-région, quelques milliers d'utilisateurs actifs ; la scalabilité horizontale est préparée mais pas déployée.
2. **H2** — Un seul tenant (une seule organisation). Le multi-tenant n'est pas requis ; le modèle de données ne l'empêche pas.
3. **H3** — Langue par défaut : français ; anglais et arabe disponibles dès la Phase 5 pour l'interface. Les contenus pédagogiques portent leur propre langue.
4. **H4** — Le développement local se fait sous Windows 10 avec Docker Desktop ; la CI tourne sous Linux (GitHub Actions).
5. **H5** — Aucun service payant n'est engagé sans accord : emails via Mailpit en local, LLM via Ollama local ou Gemini avec clé fournie par l'utilisateur.
6. **H6** — Les vidéos de démonstration seront sous licence libre (ex. Creative Commons) ou produites pour le projet.
7. **H7** — Le cadre juridique (RGPD, loi marocaine 09-08) exige une validation juridique humaine ; nous documentons, nous ne certifions pas.

## 6. Ambiguïtés identifiées et décisions provisoires

| # | Ambiguïté | Décision provisoire | Statut |
|---|-----------|---------------------|--------|
| A1 | « Domaine » et « Sous-domaine » : deux tables ou une hiérarchie ? | Table `domains` auto-référencée (`parent_id`), profondeur limitée à 2 | Retenu |
| A2 | Catégories vs domaines | Les domaines structurent la navigation ; les catégories et tags sont transverses | Retenu |
| A3 | Sessions serveur ou JWT ? | Sessions serveur (cookie opaque HttpOnly, stockage Redis + PostgreSQL) — ADR-0004 | Retenu |
| A4 | Vitest et Jest tous deux listés | Vitest partout, Jest incompatible avec NestJS 12 ESM sous Node 22.21 — ADR-0006 révisé | Retenu |
| A5 | Prisma : version 8 en RC | Prisma 7.10.1 stable — ADR-0003 | Retenu |
| A6 | TypeScript 7 (natif Go) vient de sortir | TypeScript 6.0.x pour la compatibilité outillage (Nest CLI, ts-jest) — ADR-0002 | Retenu |
| A7 | Exécution de code des apprenants | Hors périmètre initial ; désactivée — ADR-0007 | Retenu |
| A8 | Certificats « officiels » | Certificats internes uniquement, mention explicite | Retenu |
| A9 | Recherche : moteur dédié ? | PostgreSQL FTS + `pg_trgm` d'abord ; pgvector pour le sémantique | Retenu |

## 7. User stories principales (extrait — backlog complet dans [BACKLOG.md](BACKLOG.md))

- **US-AUTH-01** — En tant que visiteur, je veux créer un compte avec mon email afin d'accéder aux formations.
  *Critères :* mot de passe ≥ 12 caractères et vérifié contre une liste de mots de passe compromis ; email de vérification envoyé ; aucune information ne révèle si l'email existait déjà.
- **US-AUTH-02** — En tant qu'utilisateur, je veux me connecter et voir mes sessions actives afin de révoquer un appareil perdu.
- **US-CMS-01** — En tant que formateur, je veux créer un cours avec modules et leçons et les réordonner au clavier ou à la souris.
- **US-CMS-02** — En tant que formateur, je veux éditer une leçon par blocs typés et retrouver une version antérieure.
- **US-LRN-01** — En tant qu'apprenant, je veux reprendre une leçon là où je l'ai laissée (position vidéo, progression de lecture).
- **US-ASM-01** — En tant qu'apprenant, je veux passer un quiz noté côté serveur et voir les explications après soumission.
- **US-RET-01** — En tant qu'apprenant, je veux réviser mes flashcards selon un planning FSRS.
- **US-ADM-01** — En tant qu'administrateur, je veux attribuer un rôle et que l'action soit tracée dans le journal d'audit.
- **US-AI-01** — En tant qu'apprenant, je veux poser une question sur un cours et obtenir une réponse citant ses sources, ou un aveu d'ignorance.

## 8. Critères d'acceptation globaux

Voir section 20 du prompt maître, reprise dans [ROADMAP.md](ROADMAP.md) (critères de sortie par phase).

## 9. Documents associés

| Document | Contenu |
|----------|---------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture, composants, flux, ADR |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Exigences fonctionnelles et non fonctionnelles |
| [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md) | Exigences de sécurité (ASVS L2) |
| [THREAT_MODEL.md](THREAT_MODEL.md) | STRIDE, DFD, registre des risques |
| [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | Modèle de données, ERD |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Identité visuelle, tokens, composants |
| [ROADMAP.md](ROADMAP.md) | Phases et critères de sortie |
| [BACKLOG.md](BACKLOG.md) | Backlog priorisé |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | État réel du projet |
