# Audit front-end — Phase 2

Date : 25 août 2026

## État initial

Stockify disposait déjà d'une base shadcn/Radix cohérente dans `src/components/ui`, de Tailwind CSS v4 et de tokens sémantiques dans `src/styles.css`. Les primitives `Button`, `Input`, `Textarea`, `Select`, `Card`, `Dialog`, `Sheet`, `DropdownMenu`, `Tooltip`, `Tabs`, `Table`, `Skeleton` et les toasts Sonner étaient présentes et réellement utilisées. Il n'était donc ni utile ni souhaitable de créer un second Design System.

L'audit a toutefois trouvé une standardisation incomplète :

- 21 occurrences de `bg-white`, 19 de `rounded-xl`, 52 de `rounded-lg`, 82 de `rounded-md`, 32 de `shadow-sm` et 27 tailles de texte à 10 ou 11 px ;
- 42 contrôles HTML bruts dans les écrans, en plus des primitives existantes ;
- des en-têtes de page, recherches, barres de filtres et boutons icône reconstruits localement ;
- deux présentations concurrentes des KPI et des statuts réimplémentés par page ;
- des cards de section Dashboard qui répétaient surface, bordure, radius et padding ;
- des états d'erreur qui pouvaient afficher directement un détail technique.

Les primitives Radix, le système de tokens existant, Sonner, les skeletons existants et l'organisation `src/components/ui` ont été conservés.

## Décisions

- Une seule source de primitives : `src/components/ui`.
- Contrôles en `rounded-md`, cards en `rounded-lg`, dialogs/sheets en radius large et badges de statut en pill.
- Structure obtenue principalement par surface, bordure et espacement ; ombres réservées aux surfaces flottantes et ombre légère sur les tabs actifs.
- Hauteurs de bouton cohérentes : `sm` 32 px, `md` 36 px, `lg` 44 px ; mêmes dimensions pour les boutons icône.
- Focus visible commun par ring sémantique de 2 px.
- Composition plutôt que composant métier universel : `FilterBar`, `PageHeader`, `SectionHeader` et `Field` ne possèdent aucune logique Catalog/Supabase.
- Migration progressive limitée à Dashboard, Catalog et Settings, plus quelques consommateurs transverses de l'AppShell.
- Aucun changement du routing, de l'authentification, des repositories, du DemoStore, de Supabase, du scrollytelling ou du bundling.

## Tokens

Tokens conservés : `background`, `foreground`, `card`, `muted`, `primary`, `secondary`, `border`, `input`, `ring`, `destructive`, les tokens sidebar et les tokens stock/metric existants.

Compléments ajoutés au même système :

- `primary-hover` et `primary-soft` ;
- `border-strong` ;
- `success` / `success-soft` ;
- `warning` / `warning-soft` ;
- `info` / `info-soft`.

Les tokens `stock-healthy` et `stock-low` restent disponibles, mais délèguent désormais aux couleurs sémantiques correspondantes. Les valeurs claires et sombres sont déclarées afin de ne pas bloquer une évolution future, sans développer de dark mode dans cette phase.

## Composants

### Créés

- `IconButton` : label accessible obligatoire, tailles et états issus de `Button` ;
- `Field`, `FieldLabel`, `FieldDescription`, `FieldError` : association accessible des champs ;
- `SearchInput` : recherche, effacement, chargement et espacements logiques RTL ;
- `FilterBar`, `FilterBarGroup`, `FilterBarActions` : composition non métier ;
- `PageHeader` et `SectionHeader` : titres, descriptions et actions responsive ;
- `KpiCard` : valeur, helper, icône et tendance positive/négative/neutre avec indication non chromatique.

### Enrichis ou standardisés

- `Button` : variantes primary/default, secondary, outline, ghost et destructive, tailles `sm/md/lg`, loading stable en largeur et icon sizes ;
- `Badge`, `StatusBadge`, `Card`, `Input`, `Textarea`, `Select`, `Tabs`, `Table` ;
- `Dialog`, `AlertDialog`, `Sheet` et `DropdownMenu` sur leurs surfaces, focus, actions destructives, espacements logiques et responsive ;
- `EmptyState` différencie contenu absent et filtres sans résultat ;
- `AsyncErrorState` présente un message générique traduit et journalise le détail technique uniquement en développement ;
- `MetricCard` devient un adaptateur compatible vers `KpiCard` ;
- `TableSkeleton` et `MetricCardSkeleton` conservent la structure sans exposition inutile aux technologies d'assistance.

Les primitives Radix existantes continuent de fournir focus trap, fermeture par Échap, scroll lock, restauration du focus et navigation clavier.

## Migrations

### Dashboard

- `PageHeader` commun ;
- KPI basés sur `KpiCard`, avec skeletons pendant le chargement ;
- sections `NeedsAttention` et `RecentActivity` basées sur `Card` et `SectionHeader` ;
- suppression d'une enveloppe décorative redondante autour des KPI.

### Catalog

- `PageHeader`, `SearchInput` et `FilterBar` ;
- drawer de filtres mobile Radix ;
- états loading, error, contenu vide et filtres sans résultat distincts ;
- `StatusBadge` central, menus d'action et FAB basés sur les primitives ;
- table desktop conservée : aucune migration DataTable massive dans cette phase.

### Settings

- `PageHeader` commun ;
- champs de seuil associés à leurs labels via `Field` ;
- actions icône de catégories basées sur `IconButton` ;
- tabs mobiles scrollables sans scrollbar visuelle intrusive.

### AppShell transversal

- boutons icône du Header et des notifications standardisés ;
- `aria-current` sur la navigation Sidebar/BottomNav ;
- tailles de libellés mobiles ramenées à 12 px ;
- alignements logiques et focus visibles renforcés.

## Accessibilité

- `IconButton` impose un nom accessible ;
- focus visible cohérent pour boutons, champs, selects, tabs, menus et navigation ;
- `aria-busy` sur chargements concernés et loading de bouton ;
- `aria-invalid` supporté par Input/Textarea/Select ;
- erreurs de champ exposées avec `role="alert"` ;
- `aria-current="page"` sur les liens actifs ;
- drawer Catalog vérifié comme dialogue nommé, avec focus Radix et fermeture par Échap ;
- les statuts ajoutent un point et un libellé : la couleur n'est pas le seul signal ;
- aucun nouvel avertissement Radix lors de l'ouverture du drawer après correction de `aria-describedby`.

## i18n / RTL

Les nouvelles chaînes génériques (`Clear search`, `Retry`, filtres, erreurs, actions de catégories) et tous les libellés du `StatusBadge` ont été ajoutés aux ressources `common` FR, EN et AR. Les trois fichiers JSON sont valides.

Les composants utilisent des propriétés logiques (`start`, `end`, `ms`, `pe`) lorsque la direction a un effet. Dashboard, Catalog et Settings ont été contrôlés avec `dir="rtl"` aux largeurs 375, 768, 1024 et 1440 px. Le drawer bas mobile, les statuts, tables, menus, headers et actions restent lisibles et alignés.

## Dette restante

- Migration complète et API commune `DataTable` reportées à la phase Pages métier.
- Adoption des primitives sur les autres écrans à poursuivre progressivement.
- Textes métier historiques encore codés en dur à migrer écran par écran ; aucune nouvelle dette de ce type n'a été ajoutée.
- Quelques contrôles bruts et l'onboarding historique restent à traiter lors de la passe accessibilité globale.
- Débordements horizontaux existants de la landing aux breakpoints intermédiaires : ils proviennent de la zone scrollytelling, explicitement gelée pendant cette phase, et n'ont pas été modifiés.
- Frames de la box, chunks `shared`/Recharts, code splitting et compression reportés à la Phase 8 Performance.
- Les 10 avertissements Fast Refresh historiques restent inchangés et non bloquants.

## Validation

`npm run validate` exécute successivement `typecheck`, `lint`, `test:e2e` et `build`.

- Typecheck : réussi (`tsc --noEmit`).
- Lint : réussi, 0 erreur et les 10 avertissements Fast Refresh historiques uniquement.
- Playwright : réussi, 1 test Chromium (`demo catalog supports navigation, filtering, and bulk selection`).
- Build : réussi, client Vite et SSR Cloudflare ; avertissements de taille de chunks connus et volontairement reportés.
- `git diff --check` : réussi ; seuls les avis de normalisation LF/CRLF Git du workspace sont affichés.
- Validation visuelle : Dashboard, Catalog et Settings contrôlés à 375, 768, 1024 et 1440 px ; landing contrôlée aux mêmes largeurs pour absence de régression des primitives globales.
- Console : aucune erreur sur les parcours finaux ; l'avertissement Radix initial du drawer a été corrigé puis non reproduit.

