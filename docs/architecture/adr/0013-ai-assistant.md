# ADR-0013 — Assistant IA : RAG sous contrôle de l'API

Statut : accepté — 2026-12-19

## Contexte

La Phase 7 ajoute un assistant (FR-AI-1 à 4) : réponses fondées sur les cours avec leurs sources, résumés, exercices,
explication d'erreurs, plans de révision, brouillons de quiz et de flashcards. Risques principaux : fuite d'un cours
fermé par le modèle (T12), injection de prompt directe ou indirecte, coût non maîtrisé, dépendance à un fournisseur.

## Décision

**Séparation des rôles**

- `apps/ai-service` (FastAPI) ne fait que parler au modèle : embeddings, réponse, génération. Il n'a ni accès à
  PostgreSQL, ni à Redis, ni au stockage (réseau Docker `ai` dédié) et n'est joignable qu'avec un secret partagé.
- L'API NestJS garde les droits, les quotas, l'historique et l'index. Le modèle n'a aucun outil et ne décide de rien.
- Sans `AI_SERVICE_URL`, ou interrupteur `ai_assistant` coupé par un administrateur (`ai:manage`, MFA), l'assistant
  répond 503 `ai_disabled` et le reste de la plateforme n'est pas touché.

**Index (pgvector)**

- Les leçons publiées sont découpées par section (1 500 caractères au plus) dans la **transaction de publication** :
  `ai_chunks` ne peut pas diverger du contenu. Le worker calcule chaque minute les vecteurs manquants (768 dimensions,
  index HNSW, distance cosinus) et réutilise ceux d'un texte inchangé.
- Les droits ne sont **pas** copiés dans l'index (écart avec la conception initiale) : ils sont vérifiés dans la
  requête SQL, à chaque question, sur le cours et l'inscription. Un accès retiré prend effet immédiatement.
- Seuls les passages plus proches que `AI_MAX_DISTANCE` sont gardés. S'il n'en reste aucun, le modèle n'est pas appelé
  et l'assistant dit qu'il n'a pas assez d'informations.

**Injection et sorties**

- Les extraits et la question sont des données encadrées par une balise aléatoire propre à chaque requête ; les
  caractères invisibles sont retirés. Les citations inventées sont supprimées.
- La réponse est du Markdown limité, converti en blocs puis en éléments React : aucun HTML, liens et images retirés.
- Ces mesures réduisent le risque sans l'annuler. La vraie barrière est que le modèle ne reçoit que ce que
  l'utilisateur peut déjà lire.

**Relecture humaine** : quiz et flashcards générés sont des brouillons privés. Rien n'entre dans la banque ou un deck
sans un clic, qui passe par les mêmes contrôles de droits et de format qu'une saisie manuelle.

**Coûts** : limite par minute, quotas par compte sur 24 heures (demandes et jetons) et budget mensuel global, réservés
sous verrou avant l'appel. Un échec ne consomme rien.

**Fournisseur** : Gemini par défaut (`gemini-3.5-flash-lite`, `gemini-embedding-2`), car le poste du porteur du projet
ne peut pas faire tourner un modèle local. Ollama reste pris en charge (`AI_PROVIDER=ollama`, profil `ai-local`).

## Conséquences

- Avec Gemini, les questions et **tous les cours publiés, y compris restreints et privés**, sont envoyés à Google pour
  l'indexation. Avec l'offre gratuite, Google peut utiliser ces données pour améliorer ses produits : offre à réserver
  aux essais. L'interface signale le fournisseur externe avant l'envoi. Aucun nom, email ou score n'est transmis par
  l'API, mais un utilisateur peut écrire des données personnelles dans sa question (avertissement affiché).
- Limites gratuites observées le 2026-12-19 : 20 demandes par jour pour `gemini-3.8-flash` (message de l'API) ;
  premiers refus 429 après une quinzaine de demandes en une minute pour `gemini-3.5-flash-lite`. L'utilisateur voit
  alors « momentanément indisponible ».
- `AI_MAX_DISTANCE` (0,4) vient d'un essai de 10 questions : à recalibrer avec de vrais cours ou un autre modèle.
- Changer de modèle d'embeddings relance l'indexation de tous les passages.
- Ollama n'a été testé qu'avec des réponses simulées.
