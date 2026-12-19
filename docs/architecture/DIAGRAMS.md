# Diagrammes

Contexte, flux d'authentification et d'envoi de vidéo : [ARCHITECTURE](../../ARCHITECTURE.md). Modèle de données (ERD) :
[DATABASE_DESIGN](../../DATABASE_DESIGN.md). Flux de données et frontières de confiance :
[THREAT_MODEL](../../THREAT_MODEL.md).

## Cas d'utilisation

```mermaid
flowchart LR
  visiteur((Visiteur)) --> catalogue[Parcourir le catalogue]
  visiteur --> inscription[Créer un compte]
  visiteur --> verifier[Vérifier un certificat]
  apprenant((Apprenant)) --> suivre[Suivre un cours, prendre des notes]
  apprenant --> evaluer[Passer un quiz, rendre un projet]
  apprenant --> reviser[Réviser ses flashcards]
  apprenant --> demander[Interroger l'assistant]
  formateur((Formateur)) --> rediger[Rédiger cours, médias, évaluations]
  formateur --> corriger[Corriger]
  editeur((Éditeur)) --> relire[Relire et approuver]
  admin((Administrateur)) --> publier[Publier]
  admin --> gerer[Gérer comptes et catalogue]
  admin --> auditer[Contrôler l'audit]
  superadmin((Super administrateur)) --> nommer[Nommer des administrateurs]
```

Formateur, éditeur et administrateur peuvent aussi tout ce que peut un apprenant.

## Composants et réseaux

```mermaid
flowchart TB
  nav[Navigateur] -->|HTTPS| edge[edge · nginx]
  subgraph frontend
    edge --> web[web · Next.js]
  end
  subgraph media
    edge -->|URL signées| s3[(SeaweedFS)]
  end
  subgraph backend
    web -->|/api/v1| api[api · NestJS]
    api --> pg[(PostgreSQL + pgvector)]
    api --> redis[(Redis)]
    redis -->|files BullMQ| worker[worker · FFmpeg]
    worker --> pg
    worker --> s3
    worker --> clam[ClamAV]
  end
  subgraph ai
    api --> ia[ai-service · FastAPI]
    worker --> ia
  end
  ia -->|seule sortie| llm[Gemini ou Ollama]
```

`edge` n'existe que dans la configuration de production. En développement, `web`, l'API et le stockage sont publiés sur
`127.0.0.1`.

## Publication d'un cours

```mermaid
sequenceDiagram
  actor F as Formateur
  actor E as Éditeur
  actor A as Administrateur
  participant API
  participant DB as PostgreSQL
  F->>API: soumettre à relecture
  API->>DB: statut IN_REVIEW, audit
  E->>API: approuver
  API->>API: refuse si l'éditeur est l'auteur
  API->>DB: statut APPROVED
  A->>API: publier
  API->>DB: une transaction : instantané figé, index de recherche, index de l'assistant, statut, audit
  Note over DB: les apprenants lisent l'instantané, jamais le brouillon
```

## Tentative de quiz

```mermaid
sequenceDiagram
  actor L as Apprenant
  participant API
  participant DB as PostgreSQL
  L->>API: commencer
  API->>DB: fige questions et corrigés dans la tentative
  API-->>L: questions sans corrigé
  loop chaque réponse
    L->>API: enregistrer
    API->>DB: réponse validée, délai contrôlé
  end
  L->>API: soumettre
  API->>API: corrige côté serveur
  API->>DB: score, ou attente d'un correcteur
  API-->>L: résultat, corrigés selon la règle du quiz
```

## Question à l'assistant

```mermaid
sequenceDiagram
  actor L as Apprenant
  participant API
  participant DB as PostgreSQL
  participant IA as ai-service
  participant M as Modèle
  L->>API: question
  API->>DB: quota, budget, droits sur les cours
  API->>IA: vecteur de la question
  IA->>M: calcul
  API->>DB: passages proches, parmi les seuls cours autorisés
  alt aucun passage assez proche
    API-->>L: pas de réponse dans vos cours
  else
    API->>IA: question et passages
    IA->>M: génération
    API-->>L: réponse et sources
  end
```
