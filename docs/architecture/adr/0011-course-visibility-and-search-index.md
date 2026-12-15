# ADR-0011 — Visibilité des cours, inscriptions et index de recherche

Statut : accepté — 2026-12-15

## Contexte

La Phase 3 publiait seulement des cours PUBLIC et UNLISTED ; RESTRICTED et PRIVATE étaient refusés faute
d'inscriptions (P3-09). La recherche du catalogue était un simple `contains` (P3-10). La Phase 5 ajoute les
inscriptions et une recherche globale qui ne doit jamais révéler un contenu que le visiteur ne peut pas lire.

## Décision

**Visibilités**

| Visibilité | Listé et recherchable | Fiche (sommaire) | Leçons | Inscription |
|------------|----------------------|------------------|--------|-------------|
| PUBLIC | oui | tout le monde | tout compte connecté | libre |
| UNLISTED | non | qui a le lien | tout compte connecté | libre |
| RESTRICTED | oui (leçons : inscrits seulement) | tout le monde | inscrits | accordée par l'équipe du cours |
| PRIVATE | inscrits seulement | inscrits (404 sinon) | inscrits | accordée par l'équipe du cours |

L'accès est accordé par l'adresse email d'un compte existant, par qui peut modifier le cours (son propriétaire ou un
rôle autorisé sur tous les cours) ;
chaque attribution et retrait est inscrit au journal d'audit. Aucun email n'est envoyé (pas d'invitation de
personnes sans compte : à reconsidérer avec les organisations, Phase 8).

**Index de recherche** : une table `search_documents` (un document par cours et par leçon) est écrite dans la
transaction de publication ; la requête ne retient que les documents de la dernière publication en ligne
(`live_from <= now()`), si bien qu'une publication programmée devient cherchable à sa mise en ligne. Les documents
des publications remplacées sont purgés à la publication suivante ; un rattrapage au démarrage indexe les
publications en ligne qui n'auraient pas de documents (données antérieures à la Phase 5). Le `tsvector` est calculé par un
trigger plutôt qu'une colonne générée, pour que le schéma Prisma reste sans écart avec la base. La requête combine
plein texte (`websearch_to_tsquery`) et similarité trigramme sur le titre, et applique le filtre de visibilité dans
la même requête SQL. Les extraits utilisent `ts_headline` avec des caractères de contrôle comme marqueurs : le
client les transforme en `<mark>` sans jamais interpréter de HTML.

## Conséquences

- Des lignes de publications remplacées peuvent subsister jusqu'à la publication suivante : elles ne sont jamais
  renvoyées (filtre de la requête) et seulement le volume en pâtit.
- La configuration de langue est choisie par document (langue du cours : `french`, `english`, sinon `simple`) ; la
  requête est analysée dans chacune de ces configurations. Synonymes et langue de requête : P5-10.
- Pas de moteur externe ; à réévaluer avec les mesures de charge (ADR-0008).
