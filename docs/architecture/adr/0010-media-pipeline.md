# ADR-0010 — Chaîne médias : SeaweedFS, ClamAV (clamd), BullMQ, FFmpeg dans le worker, lecteur hls.js
Statut : accepté — 2026-12-15 (écart au cahier des charges : SeaweedFS remplace MinIO, hls.js remplace Video.js)

## Contexte
La Phase 4 doit recevoir des vidéos (jusqu'à 2 Go), des images et des PDF envoyés par les formateurs, les
analyser avant toute diffusion, convertir les vidéos en HLS et les servir aux seuls lecteurs autorisés. Contraintes
du projet : gratuit, local sous Docker, aucun service payant, ASVS L2 (SR-FILE, SR-SSRF).

## Décisions
1. **Stockage objet S3 : SeaweedFS 4.58** (Apache-2.0), et non MinIO. Le dépôt MinIO a cessé de publier des images
   et binaires gratuits et le projet communautaire est passé en maintenance (2025) : l'utiliser aurait figé une
   version sans correctifs de sécurité. SeaweedFS expose une API S3 compatible (télémétrie désactivée,
   identifiants par variables d'environnement). Le code n'utilise que le SDK AWS S3 standard : changer de
   fournisseur S3 ne demande qu'une configuration.
2. **Deux buckets privés** : `itcamp-quarantine` (seule cible des envois, PUT présigné lié au type et à la taille
   déclarés, 15 min au plus) et `itcamp-media` (fichiers vérifiés, lecture par URL présignée ≤ 15 min). Aucun
   accès anonyme ; le fichier ne transite jamais par le serveur web.
3. **Antivirus : ClamAV 1.5.5 (clamd en TCP, INSTREAM)**, exécuté **avant** toute autre lecture du fichier.
   Un fichier détecté passe en `QUARANTINED`, reste dans le bucket de quarantaine pour analyse, génère un
   événement de sécurité `MALWARE_DETECTED` et une entrée d'audit ; il n'est jamais copié vers `itcamp-media`.
4. **Type réel** vérifié ensuite par les octets magiques (`file-type`) contre une liste blanche par catégorie
   (MP4/WebM/MOV, PNG/JPEG/WebP, PDF). SVG, HTML, archives et exécutables sont refusés.
5. **Traitements asynchrones : BullMQ** sur le Redis existant (file `media` : `scan`, `transcode`, `cleanup`
   toutes les 15 min), identifiants de jobs déterministes (`scan-<id>`) reflétés dans `processing_jobs` pour
   l'idempotence ; 3 tentatives, sauf rejet définitif.
6. **FFmpeg uniquement dans l'image Docker du worker** (paquet Debian), lancé sans shell avec des arguments fixes
   et un délai maximal. Images ré-encodées sans métadonnées (`-map_metadata -1`, EXIF/GPS supprimés, 50 MP max).
   Vidéos : HLS 360p/720p/1080p (jamais au-dessus de la source) + affiche.
7. **Diffusion HLS par l'API** : la playlist maître et les playlists de variantes sont générées à la demande après
   contrôle d'accès ; chaque segment y est remplacé par une URL présignée courte. Le lecteur recharge les playlists
   quand une signature expire.
8. **Lecteur : hls.js** (Apache-2.0) avec les contrôles natifs du navigateur, complétés par la qualité, la vitesse,
   les chapitres, la reprise locale et des raccourcis clavier. Video.js 10 étant une réécriture complète en cours
   de stabilisation, il n'a pas été retenu.
9. **Vidéos externes** : seulement YouTube (domaine `youtube-nocookie.com`) et Vimeo (`dnt=1`), à partir d'un
   identifiant validé ; l'URL est analysée localement, **aucune requête serveur** n'est faite vers l'URL fournie
   (pas de SSRF possible). Iframe en `sandbox`, autorisée par `frame-src` limité à ces deux domaines.

## Conséquences
- (+) Tout est gratuit et local ; chaque étape est testée contre les vrais services (e2e API, Playwright, CI).
- (+) Un fichier n'est utilisable dans une leçon qu'une fois `AVAILABLE` ; la soumission à relecture et la
  publication sont refusées tant qu'un média référencé ne l'est pas.
- (−) Le transcodage consomme CPU et disque dans le worker (limité à 2 CPU / 2 Go dans docker-compose).
- (−) FFmpeg n'est pas installé sous Windows : les tests de transcodage y sont ignorés localement, mais
  obligatoires en CI (`REQUIRE_FFMPEG=1`) et exécutés dans un conteneur Linux.
- Le passage à un S3 managé (production) ne demande que `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT` (HTTPS obligatoire en
  production) et des identifiants dédiés.
