# ItCamp — Design System

Version 0.1 — 2026-12-14. Implémentation : Tailwind CSS 4 (tokens CSS dans `@theme`), composants shadcn/ui
(Radix) adaptés dans `packages/ui`, icônes Lucide.

## 1. Identité

- **Nom** : ItCamp — **Slogan** : Learn. Build. Master.
- **Ton** : sobre, précis, encourageant. Pas de gradients excessifs ni d'animations décoratives.

## 2. Couleurs

Palette du brief, vérifiée en contraste WCAG (ratios calculés le 2026-12-14 par script Node avec la formule WCAG 2.x de luminance relative ; les valeurs du thème sombre seront vérifiées en Phase 2 avec axe-core) :

| Token | Clair | Sombre | Usage | Contraste vérifié |
|-------|-------|--------|-------|-------------------|
| `--color-primary` | `#2563EB` | `#3B82F6` | actions principales, liens | #2563EB sur #FFFFFF : 5,17:1 (AA texte) ; texte blanc sur #2563EB : 5,17:1 |
| `--color-primary-hover` | `#1D4ED8` | `#60A5FA` | survol | — |
| `--color-secondary` | `#0F172A` | `#E2E8F0` | titres, navigation | #0F172A sur #F8FAFC : 17,1:1 |
| `--color-accent` | `#0F766E` (texte) / `#14B8A6` (décor) | `#2DD4BF` | progression, mise en avant | #14B8A6 sur blanc = 2,5:1 → **non conforme pour du texte** : utiliser `#0F766E` (5,5:1) pour le texte, #14B8A6 réservé aux éléments non textuels ≥ 3:1 sur fond sombre |
| `--color-bg` | `#F8FAFC` | `#020617` | fond de page | — |
| `--color-surface` | `#FFFFFF` | `#0F172A` | cartes, panneaux | — |
| `--color-text` | `#0F172A` | `#F1F5F9` | texte principal | 17,85:1 sur blanc / 18,41:1 sur #020617 |
| `--color-text-muted` | `#64748B` → **`#475569`** pour le petit texte | `#94A3B8` | texte secondaire | #64748B sur #F8FAFC : 4,55:1 (limite) ; #475569 : 7,2:1 |
| `--color-success` | `#15803D` (texte) / `#16A34A` | `#4ADE80` | réussite | #16A34A sur blanc : 3,3:1 → texte en #15803D (5,0:1) |
| `--color-warning` | `#B45309` (texte) / `#D97706` | `#FBBF24` | avertissement | #D97706 sur blanc : 3,2:1 → texte en #B45309 (5,0:1) |
| `--color-error` | `#DC2626` | `#F87171` | erreurs | #DC2626 sur blanc : 4,8:1 |
| `--color-border` | `#E2E8F0` | `#1E293B` | bordures | — |
| `--color-ring` | `#2563EB` | `#60A5FA` | anneau de focus (2 px + offset 2 px) | ≥ 3:1 contre fond adjacent |

**Ajustements documentés** : accent, success et warning reçoivent une variante « texte » plus foncée, car les
valeurs du brief n'atteignent pas 4,5:1 sur fond blanc. Les valeurs d'origine restent utilisées pour les
icônes, barres de progression et fonds.

## 3. Typographie

- Texte : **Inter** (variable, auto-hébergée via `next/font`), repli `system-ui`.
- Code : **JetBrains Mono**.
- Échelle (rem, base 16 px, ratio ≈ 1,25) : `xs 0.75` · `sm 0.875` · `base 1` · `lg 1.125` · `xl 1.25` · `2xl 1.5` · `3xl 1.875` · `4xl 2.25` · `5xl 3`.
- Interligne : 1,5 pour le corps, 1,7 en mode lecture d'article ; longueur de ligne max 72 ch.
- Taille réglable par l'utilisateur en mode lecture (90 % → 150 %).

## 4. Espacement, rayons, ombres

- Grille de **4 px** : `1=4px, 2=8px, 3=12px, 4=16px, 6=24px, 8=32px, 12=48px, 16=64px`.
- Rayons : `sm 4px`, `md 8px` (défaut), `lg 12px` (cartes), `full`.
- Ombres : `sm` (cartes), `md` (menus), `lg` (dialogues) — opacité ≤ 10 %.
- Points de rupture (mobile-first) : `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`. Tests : 320, 375, 768, 1024, 1440, 1920.

## 5. Mouvement

Durées 150 ms (micro), 200 ms (panneaux), 300 ms (dialogues), courbe `cubic-bezier(0.2, 0, 0, 1)`.
`prefers-reduced-motion: reduce` ⇒ toutes les transitions non essentielles désactivées.

## 6. Composants

Chaque composant documente : variantes, tailles, états (`default`, `hover`, `focus-visible`, `active`,
`disabled`, `loading`, `error`), comportement clavier et attributs ARIA.

| Composant | Variantes | Clavier / ARIA |
|-----------|-----------|----------------|
| Button | primary, secondary, outline, ghost, destructive, link ; sm/md/lg/icon | `aria-busy` en chargement ; icône seule ⇒ `aria-label` |
| Input, Textarea | default, error | `<label>` associé, `aria-describedby` pour aide et erreur, `aria-invalid` |
| Select, Checkbox, Radio, Switch | — | Radix, flèches, Espace |
| Card | default, interactive | carte cliquable = un seul lien principal |
| Dialog, Drawer | — | piège de focus, `Esc`, retour du focus au déclencheur |
| Tooltip | — | apparaît au focus, jamais seul porteur d'information |
| Dropdown menu | — | flèches, typeahead |
| Data table | tri, pagination, sélection | `aria-sort`, en-têtes `<th scope>` |
| Pagination, Breadcrumbs, Tabs, Accordion | — | `nav aria-label`, `aria-current`, rôles Radix |
| Progress bar | linéaire, circulaire | `role="progressbar"` + `aria-valuenow` |
| Badge | neutral, info, success, warning, danger, niveau, statut | texte toujours présent (pas seulement la couleur) |
| Toast | success, error, info | région `aria-live="polite"` (`assertive` pour erreurs) |
| Skeleton, Empty state, Error state | — | `aria-busy` sur la zone chargée |
| File uploader | — | alternative bouton au drag & drop, progression annoncée |
| Rich text / Block editor | — | Tiptap, raccourcis documentés, réordonnancement clavier |
| Video player | — | Video.js, sous-titres, raccourcis (`k`, `j`, `l`, `f`, `c`) |
| Code block | — | bouton copier avec retour `aria-live` |
| Quiz | par type de question | `fieldset`/`legend`, retour d'erreur explicite |
| Charts | Recharts | table de données alternative |
| Navigation | sidebar rétractable, topbar, mobile drawer | lien d'évitement « Aller au contenu » |

## 7. Internationalisation et RTL

- `next-intl`, messages dans `apps/web/messages/{fr,en,ar}.json` ; aucun texte d'UI codé en dur.
- `dir="rtl"` pour l'arabe ; utiliser les propriétés logiques Tailwind (`ms-*`, `me-*`, `ps-*`, `start-*`).
- Formats via `Intl` (dates, nombres, durées) selon la locale.

## 8. Accessibilité (rappel)

WCAG 2.2 AA : focus visible (2.4.7, 2.4.11), cibles ≥ 24×24 px (2.5.8), alternatives au glisser (2.5.7),
pas d'information portée uniquement par la couleur, contrastes ci-dessus, sous-titres vidéo.
