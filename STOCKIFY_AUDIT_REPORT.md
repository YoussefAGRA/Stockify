# STOCKIFY — RAPPORT D'AUDIT TECHNIQUE, ARCHITECTURAL, SÉCURITÉ & QA GLOBAL

- **Date de l'audit** : 16 octobre 2026
- **Dépôt audité** : `c:\Projets\Stockify`
- **Branche Git active** : `feat/frontend-redesign-foundation` (HEAD : `8c09e8d`)
- **Périmètre** : Architecture Full-Stack, Frontend React/TanStack, Couche Repository & Hooks, Supabase Auth & PostgREST, Schéma PostgreSQL & Politiques RLS, Migration DemoStore, Modèle Multi-Tenant SaaS, Qualité/Tests, Performance, Accessibilité, i18n et Préparation à la Production.
- **Contrainte appliquée** : Audit strictement non destructif. Aucune modification de code source, de migration, de configuration ou de fichier de verrouillage n'a été effectuée, et aucun secret n'est exposé dans ce rapport.

---

## A. Résumé exécutif

### 1. Verdict global

**Stockify est actuellement un prototype frontend interactif très riche en mode démonstration (`DemoStore` en mémoire), mais non fonctionnel et dangereux en mode authentifié Supabase.**

Bien que l'interface utilisateur couvre 18 routes (Landing page animée, Dashboard, Catalogue, Mouvements, Emplacements, Commandes d'achat, Demandes internes, Fournisseurs, Analyses, Insights IA, Notifications, Paramètres, Aide) et donne l'illusion d'un produit SaaS complet lorsqu'on clique sur **« Try Demo »**, l'inspection du code source, des hooks, des mappers et des migrations SQL révèle que **la transition vers Supabase/PostgreSQL est inachevée à ~85 %** et comporte des **failles bloquantes de priorité P0**.

### 2. Constats majeurs (Synthèse exécutive)

1. **Absence totale d'isolation multi-tenant (P0 — Critique)** :
   - Aucune table PostgreSQL (`docs/migrations/00001` à `00011`, `supabase/migrations/*`, `src/types/database.generated.ts`) ne possède de colonne `company_id`, `organization_id` ou `tenant_id`.
   - Toutes les politiques RLS `SELECT` sur les tables métier (`items`, `categories`, `suppliers`, `locations`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `custom_field_definitions`, `user_roles`) utilisent `TO authenticated USING (true)`.
   - **Conséquence** : Deux entreprises clientes distinctes qui s'inscrivent sur Stockify partagent exactement la même base de données globale et voient mutuellement tous leurs produits, coûts, fournisseurs, emplacements, commandes et mouvements.
2. **RBAC totalement cassé en mode authentifié (P0 — Critique)** :
   - Dans `src/contexts/RoleContext.tsx:51-55`, l'application récupère les rôles via `getAllUserRoles()` (`src/lib/supabase/userRoles.ts:7-11`), qui retourne les lignes brutes PostgreSQL en `snake_case` (`{ id, user_id, role }`), puis cherche `entry.userId === userId` (`camelCase`).
   - Comme `entry.userId` vaut toujours `undefined`, **tout utilisateur authentifié (même `admin` en base) est systématiquement forcé au rôle `"requestor"` côté interface**, se voyant bloquer l'accès à `/app/settings`, `/app/analytics`, `/app/suppliers`, `/app/movements`, `/app/ai-insights` ainsi qu'à tous les boutons de création/édition/suppression (`PermissionGate`).
   - De plus, côté base de données (`supabase/migrations/20260805_enforce_single_role_per_user.sql:54-56`), le trigger `handle_new_user()` assigne en dur le rôle `'requestor'` à chaque nouvel inscrit, et aucun mécanisme ne permet au créateur d'un compte de devenir `'admin'`.
3. **Seul le module Catégories est réellement fonctionnel de bout en bout avec Supabase (P0/P1)** :
   - **Emplacements (`useLocations`), Commandes d'achat (`usePurchaseOrders`), Demandes (`useRequests`) et Notifications (`useNotifications`)** : les hooks retournent en dur un tableau vide `[]` dès que `isDemo === false` (`src/hooks/useInventoryData.ts:225, 333, 340`, `src/hooks/useLocations.ts:47`, `src/hooks/useNotifications.ts:13`), et leurs mutations appellent `useDemoMutation` qui lève immédiatement `new Error("Not in demo mode")` (`src/hooks/useInventoryMutations.ts:30-32`).
   - **Insights IA (`/app/ai-insights`), Gestion des utilisateurs (`UserManagement`), Champs personnalisés (`CustomFieldManager`) et Seuils par défaut (`ReorderDefaults`)** : lisent directement `demoStore` via `useDemo()`, restant vides ou inopérants pour les utilisateurs connectés.
   - **Articles (`Items`), Fournisseurs (`Suppliers`) et Mouvements (`StockMovements`)** : bien que branchés à `supabaseRepository`, ils échouent lors des écritures ou lectures à cause d'écarts entre `src/lib/repository/mapper.ts` et le schéma SQL réel (ex. envoi d'IDs `"item-17..."` non-UUID à une colonne `uuid`, envoi de `Partial<Item>` en `camelCase` sans mapping dans `updateItem`/`updateSupplier`, colonnes inexistantes `rating`/`is_active` sur `suppliers`, colonnes inexistantes `type`/`reference`/`notes` sur `stock_movements`).
4. **Exposition historique de `.env` dans Git et 30 vulnérabilités `npm audit` (dont 7 Critiques) (P0/P1)** :
   - Le fichier `.env` a été commité dans l'historique Git (`commits 2d74b61` et `c19be5c`) avant d'être supprimé (`f4860ff`, `699bf31`).
   - `npm audit --package-lock-only` révèle **30 vulnérabilités** (7 Critiques, 18 Élevées, 3 Modérées, 2 Faibles), incluant une XSS réfléchie critique dans `@tanstack/react-start` / `@tanstack/start-server-core` (`GHSA-qx66-fv34-fjm8`) et une RCE/désérialisation dans `seroval` (`GHSA-p6vx-979v-rg4c`).
5. **Clés de traduction (i18n) cassées sur 8 des 11 sections de la Landing Page publique (P1)** :
   - Les composants `src/components/public/{ProblemsSolved,Features,ProductShowcase,UseCases,HowItWorks,Pricing,Faq,FinalCta}.tsx` appellent des clés i18n (`problems.items.*`, `features.items.*`, `pricing.tiers.*`, etc.) qui ne correspondent pas à la structure de `src/i18n/locales/{en,fr,ar}/marketing.json` (`problems.p1.*`, `features.f1.*`, `pricing.starter.*`), affichant des clés brutes non traduites en production.

---

## B. Stack technique et architecture réelle

### 1. Technologies et versions réelles (vérifiées dans `package.json` et `supabase/.temp/*`)

| Couche | Technologie | Version déclarée (`package.json` / config) | Statut réel dans le dépôt |
|---|---|---|---|
| **Framework & Routing** | `@tanstack/react-start` / `@tanstack/react-router` | `^1.132.0` (`package-lock.json` : `1.166.13` / `1.167.4`) | Utilisé en mode **SPA client pur** (`ssr: false` sur les 18 routes). |
| **UI Library** | `react` / `react-dom` | `^19.2.0` | Actif. |
| **Build Tool** | `vite` + `@cloudflare/vite-plugin` | `^7.1.7` + `^1.25.2` | Configuré dans `vite.config.ts` pour déploiement Cloudflare Workers (`wrangler.jsonc`). |
| **Langage** | `typescript` | `^5.7.2` | `strict: true` dans `tsconfig.json`, mais contourné dans `src/lib/supabase/*.ts` par suppression des génériques. |
| **Styling & Design System** | `tailwindcss` + `@tailwindcss/vite` + `shadcn` (Radix UI) | `^4.0.6` + `^3.8.5` | Tokens `oklch` définis dans `src/styles.css`. |
| **Animations & Graphiques** | `framer-motion` / `recharts` | `^12.38.0` / `^2.15.4` | Utilisés dans la Landing page, le Shell et Analytics/Insights. |
| **Formulaires & Validation** | `react-hook-form` + `zod` + `@hookform/resolvers` | `^7.71.2` + `^4.3.6` + `^5.2.2` | Utilisés sur une partie des formulaires (Item, Supplier, Movement, PO, Request), validation manuelle ailleurs. |
| **Internationalisation** | `i18next` + `react-i18next` | `^26.0.4` + `^17.0.2` | 3 langues (`en`, `fr`, `ar` RTL), 3 namespaces (`common`, `auth`, `marketing`). |
| **Backend-as-a-Service** | `@supabase/supabase-js` | `^2.100.1` | Client initialisé dans `src/lib/supabase/client.ts` sans type générique `<Database>`. |
| **Base de données distante** | PostgreSQL / GoTrue / PostgREST (via `supabase/.temp/*`) | PG `17.6.1.141`, GoTrue `v2.195.0`, PostgREST `v14.5` | Référencé dans `supabase/.temp/` (non commité). |
| **Tests E2E** | `@playwright/test` | `^1.58.2` | 2 specs présentes dans `e2e/` (`catalog.spec.ts`, `navigation.spec.ts`). Aucun framework de test unitaire (Vitest/Jest absent). |

### 2. État Git et environnement de travail

- **Branche actuelle** : `feat/frontend-redesign-foundation` (commit `8c09e8d` : *"Create reusable UI primitives for page headers, KPIs, and filter bars"*).
- **Arbre de travail (Working Tree) très sale** :
  - **73 fichiers modifiés non commités** (`M`), touchant `package.json`, `src/styles.css`, `src/routes/*`, `src/components/*`, `src/i18n/*`.
  - **2 fichiers temporaires supprimés** (`D`) : `e2e/eval-session.tmp.1774659138319.spec.ts` et `e2e/eval-session.tmp.1774659477460.spec.ts`.
  - **12 fichiers/dossiers non suivis (`??`)** : `docs/frontend-audit-phase-{1,2,3}.md`, `e2e/catalog.spec.ts`, `e2e/navigation.spec.ts`, `src/components/shared/AsyncErrorState.tsx`, `src/components/ui/{filter-bar,icon-button,kpi-card,page-header,search-input}.tsx`, `src/lib/analytics/supplier-metrics.ts`.
- **Fichiers parasites et de verrouillage multiples** :
  - **3 fichiers de verrouillage concurrents** à la racine : `package-lock.json`, `bun.lock` et `bun.lockb`.
  - **Absence de `node_modules/`** sur le disque local au moment de l'audit.
  - **Fichiers de debug/scratch suivis par Git** : `scratch/fixSupabase.cjs`, `test-auth.js`, et un raccourci Windows `src/lib/Visual Studio Code.lnk`.

### 3. Architecture réelle vs Architecture cible

**Architecture cible souhaitée** :
```mermaid
flowchart LR
  UI["React UI (Routes & Components)"] --> Hooks["Custom Hooks (useInventoryData / Mutations)"]
  Hooks --> Repo["Repository Layer (InventoryRepository)"]
  Repo --> SupaClient["Supabase Service (src/lib/supabase/*)"]
  SupaClient --> PG["PostgreSQL + RLS"]
```

**Architecture réellement présente dans le code** :
```mermaid
flowchart TD
  UI["React UI (Routes & Components)"]
  Hooks["Hooks (useInventoryData, useInventoryMutations, useLocations, useNotifications)"]
  DemoCtx["DemoContext (DemoStore in-memory)"]
  Repo["SupabaseRepository + mapper.ts"]
  DeadDemoRepo["demoRepository.ts (Instance DemoStore orpheline !)"]
  SupaServices["src/lib/supabase/*.ts (Client non typé)"]
  PG["Supabase PostgreSQL + Auth"]

  UI -->|"Appels directs (ai-insights, requests, UserManagement, CustomFieldManager, ReorderDefaults, CommandPalette)"| DemoCtx
  UI -->|"Appels directs RPC/Auth (login, register, verify-email)"| SupaServices
  UI --> Hooks
  Hooks -->|"Si isDemo = true"| DemoCtx
  Hooks -->|"Si isDemo = false : Items, Categories, Suppliers, Movements (GET)"| Repo
  Hooks -->|"Si isDemo = false : Locations, POs, Requests, Notifications -> Retourne [] ou Error('Not in demo mode')"| UI
  Repo --> SupaServices
  SupaServices --> PG
```

#### Principales ruptures architecturales constatées :
1. **Court-circuitage de la couche Repository par les Hooks en mode authentifié** :
   - Dans `src/hooks/useInventoryData.ts` (`lignes 221-226, 329-341`), `src/hooks/useLocations.ts` (`lignes 40-50`) et `src/hooks/useNotifications.ts` (`lignes 11-55`), lorsque `isDemo === false`, les hooks **n'appellent jamais `supabaseRepository`** et retournent directement `[]`.
   - Dans `src/hooks/useInventoryMutations.ts` (`lignes 84-205`), 9 des 16 hooks de mutation (`useCreateMovement`, `useCreatePurchaseOrder`, `useUpdatePurchaseOrder`, `useDeletePurchaseOrder`, `useCreateRequest`, `useUpdateRequest`, `useCreateLocation`, `useUpdateLocation`, `useDeleteLocation`) utilisent `useDemoMutation` au lieu de `useRepositoryMutation`, échouant systématiquement avec `"Not in demo mode"` hors démo.
2. **Accès directs des composants React à `demoStore` (`useDemo`)** :
   - `src/routes/app.ai-insights.tsx:56-58`, `src/routes/app.requests.tsx:138-139`, `src/components/requests/ApprovalActions.tsx:64-154`, `src/components/settings/UserManagement.tsx:26-86`, `src/components/settings/CustomFieldManager.tsx:21-64`, `src/components/settings/ReorderDefaults.tsx:12-39`, `src/components/notifications/NotificationPreferences.tsx:30-42` et `src/components/command/CommandPalette.tsx:69-81` lisent et mutent `demoStore` directement sans passer par les hooks ni par `InventoryRepository`.
3. **Accès directs des routes React à `supabase` (`@/lib/supabase/client`)** :
   - `src/routes/register.tsx:13, 97` et `src/routes/verify-email.tsx:6, 119-228` importent directement `supabase` pour exécuter les RPC `create_email_verification` et `check_email_confirmed_status` et gérer le polling de session.
   - *Impact* : Acceptable à court terme pour les flux spécifiques d'authentification (`login`, `register`, `verify-email`), mais devrait être encapsulé dans `src/lib/supabase/auth.ts` pour respecter la séparation des responsabilités.
4. **Duplication et incohérence de `demoRepository.ts` et `useLocations`** :
   - `src/lib/repository/demoRepository.ts:18` instancie `const store = new DemoStore();` (une instance totalement isolée de celle créée dans `DemoContext.tsx:28`), et `src/lib/repository/index.ts:8` exporte `export const currentRepository = demoRepository;` qui n'est utilisé nulle part.
   - Le hook `useLocations()` est défini en double dans `src/hooks/useInventoryData.ts:221-226` et `src/hooks/useLocations.ts:40-50`.
   - `src/lib/supabase.ts` ré-exporte un barrel legacy redondant avec `src/lib/supabase/index.ts`.

---

## C. Inventaire fonctionnel et Matrice de maturité

### 1. Matrice de maturité du projet (Section 14)

| Domaine | Statut | UI | Repository | Supabase | RLS | Tests | Priorité |
|---|---|---|---|---|---|---|---|
| **Landing page (`/`)** | **Partiel** | Riche (11 sections + vidéo canvas 192 frames), mais **8 sections affichent des clés i18n brutes** | N/A (`src/data/landing.ts`) | N/A | N/A | Partiels (`test-plan.json` TEST-001, 033) | **P1** |
| **Authentification (`/login`, `/register`, `/verify-email`)** | **Partiel** | Complète | Partiel (`src/lib/supabase/auth.ts`) | Connecté (`auth.users` + `email_verification_tracking`) | RPC `SECURITY DEFINER` exposées à `anon` | Aucun test E2E actif | **P1** |
| **Protection des routes (`/app`)** | **Cassé (Auth)** | Guard client-only (`useEffect`) | N/A | `RoleContext` échoue (`userId` vs `user_id`) -> force `"requestor"` | `has_role` surchargée | E2E Demo uniquement (`navigation.spec.ts`) | **P0** |
| **Dashboard (`/app/dashboard`)** | **Partiel** | Complète (`KpiCard`, `NeedsAttention`, `RecentActivity`, Reorder/Anomaly) | Items/Movements/Suppliers via repo | Lecture seule partielle (`movements` cassé par mapper) | `USING (true)` global | E2E Demo (`navigation.spec.ts`) | **P1** |
| **Catégories (`CategoryManager`)** | **Fonctionnel (hors bug RBAC)** | Complète (Arbre CRUD dans Settings) | Complet (`supabaseRepository`) | Connecté et typé (`categories.ts`) | Policies dupliquées (`00002` + `20260806`) | Aucun test E2E | **P2** |
| **Fournisseurs (`/app/suppliers`)** | **Partiel / Cassé en écriture** | Complète (Table, Détail, Form, Performance) | Mapper invalide (`rating`, `is_active`) + `updateSupplier` non mappé | Lecture partielle, Création/MàJ échouent en SQL | `USING (true)` global | `test-plan.json` (Demo) | **P1** |
| **Emplacements (`/app/locations`)** | **Démo uniquement** | Complète (Arbre 5 niveaux, Résumé, Transfert) | Mapper invalide (`type`, `address`, `is_active`) ; ignoré par `useLocations` | Non connecté (`useLocations` renvoie `[]`, mutations `useDemoMutation`) | `USING (true)` global | `test-plan.json` (Demo) | **P1** |
| **Articles / Catalogue (`/app/catalog`)** | **Partiel / Cassé en écriture** | Complète (Table, Filtres, CSV, QuickEntry, Codes-barres) | `createItem` envoie ID non-UUID ; `updateItem` non mappé ; `_filters` ignorés | Lecture fonctionne ; Création/MàJ/Import CSV échouent en SQL | `USING (true)` global | E2E Demo (`catalog.spec.ts`) | **P0** |
| **Mouvements de stock (`/app/movements`)** | **Démo uniquement** | Complète (Stats, Filtres, Table, Formulaire) | Mapper invalide (`type`/`reference`/`notes` vs `direction`/`movement_type`/`resulting_quantity`) | Lecture cassée (`type: undefined`), Création échoue (`useDemoMutation`) | `USING (true)` global | `test-plan.json` (TEST-015 bloqué) | **P0** |
| **Commandes d'achat (`/app/purchase-orders`)** | **Démo uniquement** | Complète (Table, Détail, Réception, Impression) | Mapper invalide (`order_number`, `total_cost`, `items: []`) | Non connecté (`usePurchaseOrders` renvoie `[]`, mutations `useDemoMutation`) | `USING (true)` global | `test-plan.json` (TEST-019 bloqué) | **P1** |
| **Demandes d'inventaire (`/app/requests`)** | **Démo uniquement** | Complète (Tabs par rôle, Stepper, Approbation) | Mapper invalide (`request_number`, `title`, `priority`, `items: []`) | Non connecté (`useRequests` renvoie `[]`, `ApprovalActions` appelle `demoStore`) | Pas de policy `DELETE` | `test-plan.json` (Demo) | **P1** |
| **Analyses (`/app/analytics`)** | **Partiel** | 3 onglets Recharts (couleurs `hsl(var(--primary))` cassées) | Dépend de Items/Movements/Suppliers/POs | POs = `[]` et Movements `type: undefined` hors démo | N/A | `test-plan.json` (Demo) | **P2** |
| **Insights IA (`/app/ai-insights`)** | **Démo uniquement** | 3 onglets (Prévisions, Réappro, Anomalies) | Court-circuité (`app.ai-insights.tsx:56` lit `demoStore` directement) | Toujours vide (`[]`) pour un utilisateur authentifié | N/A | `test-plan.json` (Demo) | **P1** |
| **Notifications** | **Démo uniquement** | Cloche, Centre slide-over, Préférences | `useNotifications` renvoie `[]` hors démo ; `markAllAsRead` N+1 | Non connecté ; table `notifications` sans policy `INSERT`/`DELETE` | Sans `INSERT`/`DELETE` | Aucun test | **P2** |
| **Utilisateurs et rôles (`UserManagement`)** | **Démo uniquement** | Table + modale d'invitation dans Settings | Absent de `InventoryRepository` ; lit `demoStore.getUsers()` | Non connecté ; affiche `"No users found"` hors démo | Lecture `profiles` admin-only | Aucun test | **P1** |
| **Paramètres (`/app/settings`)** | **Démo uniquement (5/6 onglets)** | 6 onglets | Seul `Categories` utilise le repository | `Locations`, `ReorderDefaults`, `CustomFields`, `Users`, `System` = Démo uniquement | `custom_field_definitions` `USING (true)` | `test-plan.json` (Demo) | **P1** |
| **Multi-tenant / Entreprises** | **Absent** | Aucune UI d'organisation ou de workspace | Aucun `company_id` / `organization_id` | Aucune table d'entreprise, isolation nulle | **Fuite inter-entreprises totale** | Aucun test | **P0** |
| **Abonnements / Facturation SaaS** | **Absent** | Section `Pricing.tsx` statique avec bandeau *"Plans in preparation"* | Absent | Aucune intégration Stripe/facturation | N/A | Aucun test | **P2** |
| **Tests & QA** | **Partiel (Démo uniquement)** | N/A | Aucun test unitaire | Aucun test d'intégration Supabase | Aucun test RLS | 2 fichiers Playwright (mode Démo) | **P1** |
| **Sécurité** | **Critique** | Guards client-only | Client Supabase non typé | `.env` dans l'historique Git ; 30 vulnérabilités `npm audit` | RLS mono-tenant + RPC `anon` | Aucun test de sécurité | **P0** |

---

### 2. Détail fonctionnel par module frontend (Section 4)

#### 2.1 Landing Page (`/`)
- **Fichiers** : `src/routes/index.tsx`, `src/data/landing.ts`, `src/components/public/{Hero,SocialProof,ProblemsSolved,Features,ProductShowcase,UseCases,HowItWorks,Pricing,Faq,FinalCta,Footer,StockifyBoxScrollVideo}.tsx`.
- **Source de données** : Statique (`src/data/landing.ts` et `src/i18n/locales/{en,fr,ar}/marketing.json`).
- **Opérations réelles** :
  - Redirection automatique vers `/app/dashboard` si `user` est connecté (`src/routes/index.tsx:235-239`).
  - Bouton « Try Demo » (`handleTryDemo`, `lignes 241-244`) : active `enterDemoMode()` et redirige vers `/app/dashboard`.
  - Sélecteur de langue (`en`/`fr`/`ar`) et animation canvas 192 frames (`StockifyBoxScrollVideo.tsx`).
- **Problèmes constatés** :
  1. **8 composants publics sur 11 affichent des clés i18n brutes** (`problems.description`, `problems.items.p1.problem`, `features.badge`, `features.items.f1.title`, `showcase.title`, `usecases.title`, `howitworks.title`, `pricing.tiers.starter.name`, `faq.items.q1.question`, `cta.title`) car les clés appelées dans le JSX ne correspondent pas à `marketing.json`.
  2. `HowItWorks.tsx:18` affiche `"step1"`, `"step2"`, `"step3"`, `"step4"` dans la pastille numérique au lieu de `1..4`.
  3. `Footer.tsx:33-53` : les 10 liens du pied de page pointent tous vers `<a href="#top">`.
  4. `StockifyBoxScrollVideo.tsx:30-79, 239, 301` : textes anglais codés en dur sans i18n et téléchargement immédiat de 192 images WebP dès le montage de `/`.

#### 2.2 Inscription, Connexion et Vérification d'email (`/login`, `/register`, `/verify-email`)
- **Fichiers** : `src/routes/login.tsx`, `src/routes/register.tsx`, `src/routes/verify-email.tsx`, `src/lib/supabase/auth.ts`, `src/lib/verification-token.ts`, `src/lib/register-draft.ts`.
- **Opérations réelles** :
  - Connexion par email/mot de passe (`signInWithEmail`), inscription (`signUp`), suivi de confirmation d'email inter-navigateurs par polling toutes les 5s via RPC (`create_email_verification` et `check_email_confirmed_status`), renvoi d'email avec cooldown de 60s.
- **Problèmes constatés** :
  1. **`fullName` perdu lors de l'inscription (`src/routes/register.tsx:89`)** : `signUp(email, password)` (`src/lib/supabase/auth.ts:32-36`) n'envoie pas `options: { data: { full_name: fullName } }`. Le trigger SQL `handle_new_user()` insère donc toujours `full_name = ''` dans `public.profiles`.
  2. **Message d'erreur de mot de passe remplacé par une erreur générique (`src/routes/register.tsx:71, 76, 206`)** : `setError("Please ensure your password meets all requirements.")` passe par `getErrorMessage(error)` (`lignes 17-29`) qui ne reconnaît pas cette chaîne et affiche `t("errors.default")` (*"An unexpected error occurred"*).
  3. **Absence de détection d'email déjà existant (`register.tsx:89-112`)** : avec la confirmation d'email activée sur Supabase, `signUp` renvoie `data.user.identities = []` sans erreur explicite ; `register.tsx` ne vérifie pas `identities.length === 0` et redirige vers `/verify-email`.
  4. **Renvoi d'email expiré défaillant (`src/routes/verify-email.tsx:220-246`)** : lorsque `isExpired` vaut `true`, cliquer sur « Resend » appelle `supabase.auth.resend()` mais ne recrée pas de token dans `email_verification_tracking` et ne relance pas `pollingInterval.current`.
  5. **Interpolation `<Trans>` cassée (`src/routes/verify-email.tsx:348-350`)** : `<Trans i18nKey="verify.description" ns="auth">` omet `values={{ email: maskedEmail }}` requis par `{{email}}` dans `auth.json`.
  6. **Liens factices** : `"Forgot password?"` (`login.tsx:136` -> `href="#forgot"`), Terms & Privacy (`register.tsx:222, 226` -> `href="#terms"`, `href="#privacy"`). Aucune fonctionnalité de récupération de mot de passe n'est implémentée.

#### 2.3 Protection des routes et App Shell (`/app`, `Sidebar`, `Header`, `BottomNav`, `CommandPalette`)
- **Fichiers** : `src/routes/app.tsx`, `src/routes/app.index.tsx`, `src/components/layout/{Sidebar,Header,BottomNav,DemoBanner}.tsx`, `src/components/command/{CommandPalette,ShortcutsHelpDialog}.tsx`, `src/lib/route-guard.ts`.
- **Problèmes constatés** :
  1. **Verrouillage de tous les utilisateurs authentifiés en `"requestor"` (`src/contexts/RoleContext.tsx:54`)** : `entry.userId === userId` compare `undefined` (car la colonne retournée par `getAllUserRoles()` est `user_id`) avec `user.id`.
  2. **Condition de course (Race Condition) sur le chargement du rôle (`src/routes/app.tsx:24-40`)** : `app.tsx` vérifie `!loading` de `useAuth()` mais ignore `loading` de `useRole()`, éjectant tout accès direct à `/app/settings` ou `/app/analytics` avant que la requête `user_roles` ne se termine.
  3. **Doubles toasts `"Access denied"` (`src/routes/app.tsx:35-40` + `app.analytics.tsx:35-40` / `app.settings.tsx:24-29`)**.
  4. **`BottomNav` mobile non filtrée par rôle (`src/components/layout/BottomNav.tsx:9-14`)** : affiche `/app/movements` et `/app/purchase-orders` aux `requestor` sur mobile.
  5. **`CommandPalette` (`src/components/command/CommandPalette.tsx:69-81, 100-108`)** : utilise `demoStore.getCategories()` et `demoStore.getSuppliers()` pour la recherche en langage naturel (échoue hors démo) et affiche toutes les pages/actions sans filtrage par rôle.

#### 2.4 Dashboard (`/app/dashboard`)
- **Fichiers** : `src/routes/app.dashboard.tsx`, `src/components/dashboard/{MetricCard,DashboardSearch,NeedsAttention,RecentActivity,ActivityItem}.tsx`, `src/components/insights/{DashboardReorderSection,DashboardAnomalySection}.tsx`.
- **Sources de données** : `useItems()`, `useMovements()`, `useSuppliers()`, `useStockSummary()`.
- **Problèmes constatés** :
  1. En mode Supabase, `useMovements()` renvoie des mouvements dont `type` est `undefined` (erreur de mapping `type` vs `movement_type` dans `mapper.ts:272`), ce qui fausse `RecentActivity`, `DashboardReorderSection` et `DashboardAnomalySection`.
  2. Le bouton d'action rapide `"Add Item"` (`app.dashboard.tsx:96`) navigue vers `/app/catalog` sans ouvrir le panneau de création d'article.
  3. Le bouton `"Replay Tour"` de `/app/help` (`app.help.tsx:66-71`) ne démarre jamais le tour pour un utilisateur authentifié car `app.dashboard.tsx:69` exige `if (isDemo && !isCompleted)`.

#### 2.5 Catalogue / Articles (`/app/catalog`)
- **Fichiers** : `src/routes/app.catalog.tsx`, `src/components/catalog/{CatalogTable,CatalogFilters,BulkActionBar,ItemDetailSheet,ItemFormSheet,CustomFieldsTab,MovementTimeline,BarcodeDisplay,PrintBarcodeLabel,RowActionsMenu}.tsx`, `src/components/data/{CSVExportButton,CSVImportSheet,QuickEntryMode}.tsx`.
- **Sources de données** : `useItems()`, `useCategories()`, `useSuppliers()`, `useLocations()`.
- **Problèmes constatés** :
  1. **Échec de création d'article en mode Supabase (`app.catalog.tsx:157, 399` & `mapper.ts:120`)** : le frontend génère `id: \`item-${Date.now()}\`` et `mapItemToSupabase` l'envoie dans la colonne `id` (`uuid`) de `public.items`, provoquant une erreur PostgreSQL `22P02 invalid input syntax for type uuid`.
  2. **Échec de mise à jour d'article en mode Supabase (`supabaseRepository.ts:57-60`)** : `updateItem` envoie directement `Partial<Item>` en `camelCase` (`currentStock`, `reorderPoint`, `categoryId`, `supplierId`, `costPrice`) à PostgREST sans passer par `mapItemToSupabase`.
  3. **Filtres ignorés côté Supabase (`supabaseRepository.ts:42`)** : `getItems(_filters)` ignore totalement `_filters`.
  4. **Emplacements toujours vides dans les filtres et formulaires du Catalogue hors démo** (`useLocations` renvoie `[]`).
  5. **Actions groupées (`handleBulkUpdate`, `handleBulkDelete` dans `app.catalog.tsx:208-226`) et Import CSV (`lignes 393-427`) non attendus (`mutate` synchrone)** : affichent immédiatement un toast de succès avant même l'exécution des requêtes Supabase.
  6. **Champs personnalisés (`CustomFieldsTab.tsx:57`) déconnectés de `CustomFieldManager`** : itère uniquement sur `Object.entries(item.customFields)` (toujours `{}` pour un nouvel article) sans lire les définitions de champs.
  7. **`QuickEntryMode.tsx:78-100`** : appelle `createMovement.mutate` (qui échoue hors démo avec `"Not in demo mode"`) sans `onError`, joue quand même un bip sonore de succès, et enregistre des quantités positives pour `Shipped`/`Transferred`.
  8. **`MovementTimeline.tsx:70-75`** : utilise `<a href="/app/movements?item=...">` provoquant un rechargement complet du navigateur (qui réinitialise `DemoStore`).

#### 2.6 Mouvements de stock (`/app/movements`)
- **Fichiers** : `src/routes/app.movements.tsx`, `src/components/movements/{MovementStats,MovementsFilters,MovementsTable,MovementFormSheet,movement-filter-types.ts}.tsx`.
- **Problèmes constatés** :
  1. **Création de mouvement 100 % non fonctionnelle hors démo** : `useCreateMovement` (`src/hooks/useInventoryMutations.ts:84-89`) utilise `useDemoMutation`.
  2. **Incompatibilité majeure du schéma SQL (`mapper.ts:67-78, 254-282` vs `00006_stock_movements.sql:4-16`)** : `mapper.ts` lit/écrit `type`, `reference`, `notes`, alors que la table PostgreSQL exige `direction` (`NOT NULL`), `movement_type` (`NOT NULL`), `reference_note` et `resulting_quantity` (`NOT NULL`).
  3. **Absence de transaction atomique (`supabaseRepository.ts:132-135`)** : `createMovement` n'actualise ni `items.quantity_on_hand` ni `items.location_id`.
  4. **Incohérence de signe sur `quantity`** : `MovementFormSheet.tsx:135` enregistre `-qty` pour les sorties, tandis que `ApprovalActions.tsx:53`, `QuickEntryMode.tsx:86` et `TransferStockSheet.tsx:108` enregistrent `+qty`.

#### 2.7 Emplacements de stockage (`/app/locations`)
- **Fichiers** : `src/routes/app.locations.tsx`, `src/components/locations/{LocationTree,LocationSummary,LocationFormSheet,LocationDeleteDialog,TransferStockSheet}.tsx`, `src/hooks/useLocations.ts`.
- **Problèmes constatés** :
  1. **100 % Démo uniquement** : `useLocations` retourne `[]` quand `!isDemo`, et toutes les mutations d'emplacement utilisent `useDemoMutation`.
  2. **Écart de schéma SQL (`00004_locations.sql` vs `mapper.ts:55-65`)** : la table `public.locations` ne contient que `id, name, parent_id, description, created_at`. Les colonnes `type` (`warehouse`/`zone`/`aisle`/`shelf`/`bin`), `address`, `is_active` et `updated_at` utilisées dans toute l'UI et dans `mapper.ts` **n'existent pas en base**.
  3. **Bug `<StatusBadge>` dans `LocationSummary.tsx:110`** : passe `status={item.status}` (`"active"`) au lieu du statut de stock (`"in-stock" | "low-stock" | "out-of-stock"`).
  4. **Rechargement complet sur le lien `"View all X items in Catalog"` (`LocationSummary.tsx:115`)** : utilise `<a href="/app/catalog?location=...">` (et `app.catalog.tsx` ne lit pas `?location=`).

#### 2.8 Commandes d'achat (`/app/purchase-orders`)
- **Fichiers** : `src/routes/app.purchase-orders.tsx`, `src/components/purchase-orders/{POSummaryStats,PurchaseOrdersFilters,PurchaseOrdersTable,PurchaseOrderDetailSheet,PurchaseOrderFormSheet,LineItemsEditor,LowStockSuggestions,POStatusActions,ReceiveShipmentSheet,POPrintView}.tsx`.
- **Problèmes constatés** :
  1. **100 % Démo uniquement** : `usePurchaseOrders` renvoie `[]` hors démo (`useInventoryData.ts:329-334`) et les mutations utilisent `useDemoMutation`.
  2. **Écart de schéma SQL (`00007_purchase_orders.sql` vs `mapper.ts:80-91, 284-313`)** : `order_number` et `total_cost` n'existent pas dans `public.purchase_orders`, et `mapPurchaseOrderFromSupabase` code en dur `items: []` sans joindre `purchase_order_items`.
  3. **Bug critique de double comptage du stock à la réception d'une commande (`src/routes/app.purchase-orders.tsx:191-212`)** : en mode Démo, `createMovement.mutate` incrémente déjà `item.currentStock` en place dans `demoStore.ts:215`, puis la ligne 208 rappelle `updateItem.mutate({ currentStock: item.currentStock + line.qty })`, doublant systématiquement la quantité reçue !

#### 2.9 Demandes d'inventaire (`/app/requests`)
- **Fichiers** : `src/routes/app.requests.tsx`, `src/components/requests/{RequestsTable,RequestsFilters,RequestDetailSheet,RequestFormSheet,ApprovalActions,StatusStepper}.tsx`.
- **Problèmes constatés** :
  1. **100 % Démo uniquement** : `useRequests` renvoie `[]` hors démo ; `app.requests.tsx:138` et `ApprovalActions.tsx:64-154` mutent directement `demoStore`.
  2. **Écart de schéma SQL (`00008_inventory_requests.sql` vs `mapper.ts:93-105, 315-346`)** : `request_number`, `title`, `priority`, `approved_by`, `decline_reason` n'existent pas dans `public.inventory_requests`, la contrainte `CHECK (status IN ('pending', 'approved', 'fulfilled', 'declined'))` rejette `'partially_fulfilled'` et `'cancelled'`, et `mapRequestFromSupabase` renvoie `items: []`.
  3. **Bug fonctionnel en mode Démo pour le rôle `requestor` (`app.requests.tsx:98` vs `RequestFormSheet.tsx:133`)** : une demande créée par un `requestor` reçoit `requestedBy: "demo-user"`, mais l'onglet « My Requests » filtre sur `r.requestedBy === "Bob Martinez" || r.requestedBy === "Requestor"` — la demande créée disparaît immédiatement de la liste du demandeur.

#### 2.10 Fournisseurs (`/app/suppliers`)
- **Fichiers** : `src/routes/app.suppliers.tsx`, `src/components/suppliers/{SuppliersTable,SupplierDetailSheet,SupplierFormSheet,SupplierDeleteDialog,SupplierOrderHistory,SupplierPerformance}.tsx`.
- **Problèmes constatés** :
  1. **Échec de création et de mise à jour en mode Supabase** : `mapSupplierToSupabase` (`mapper.ts:192-206`) envoie `rating` et `is_active` qui n'existent pas dans `public.suppliers` (`00003_suppliers.sql`), et `updateSupplier` (`supabaseRepository.ts:97`) envoie du `camelCase` non mappé.
  2. **Champs de formulaire factices ignorés (`SupplierFormSheet.tsx:34, 36, 87-136`)** : les champs `paymentTerms` et `minOrderQuantity` sont affichés et validés par Zod, mais ignorés lors de la soumission (alors même que `payment_terms` et `min_order_qty` existent dans `00003_suppliers.sql` !).

#### 2.11 Analyses (`/app/analytics`) et Insights IA (`/app/ai-insights`)
- **Fichiers** : `src/routes/app.analytics.tsx`, `src/components/analytics/*`, `src/routes/app.ai-insights.tsx`, `src/components/insights/*`.
- **Problèmes constatés** :
  1. **`/app/ai-insights` est intégralement vide hors démo (`src/routes/app.ai-insights.tsx:56-58`)** : lit `demoStore?.getItems() ?? []` au lieu d'utiliser `useItems()`, `useMovements()`, `useSuppliers()`.
  2. **Couleurs CSS invalides dans les graphiques (`CostByCategoryChart.tsx:13-17`, `DemandForecastChart.tsx:69-98`)** : utilise `hsl(var(--primary))` alors que `--primary` et `--chart-*` contiennent déjà `oklch(...)` dans `src/styles.css`, générant `hsl(oklch(...))` (rendu noir).
  3. **Incohérence de calcul du stock bas (`StockSummaryCards.tsx:15` vs `StockStatusChart.tsx:15`)** : `<` strict vs `<=` sur le même écran.

#### 2.12 Notifications, Utilisateurs, Paramètres (`/app/settings`) et Aide (`/app/help`)
- **Fichiers** : `src/components/notifications/*`, `src/routes/app.settings.tsx`, `src/components/settings/{CategoryManager,LocationSettings,ReorderDefaults,CustomFieldManager,UserManagement,SystemSettings}.tsx`, `src/routes/app.help.tsx`, `src/components/onboarding/{OnboardingTour,DemoWalkthrough}.tsx`.
- **Problèmes constatés** :
  1. Sur les 6 onglets de `/app/settings`, seul **Categories** (`CategoryManager.tsx`) est relié à Supabase. Les 5 autres (**Locations**, **Reorder Defaults**, **Custom Fields**, **Users**, **System**) dépendent exclusivement de `demoStore`.
  2. **`DemoWalkthrough` se détruit dès l'étape 1 (`SystemSettings.tsx:92` & `DemoWalkthrough.tsx:32-36`)** : comme `DemoWalkthrough` est monté à l'intérieur de `SystemSettings` (`/app/settings`), cliquer sur `"Show me"` à l'étape 1 navigue vers `/app/catalog`, ce qui démonte `SystemSettings` et ferme définitivement le walkthrough.

---

## D. Authentification et sécurité

### 1. Analyse du cycle d'authentification Supabase Auth

- **Client Supabase (`src/lib/supabase/client.ts:10-16`)** :
  - Configuré avec `flowType: "implicit"`, `detectSessionInUrl: true`, `persistSession: true`, `autoRefreshToken: true`.
  - La clé utilisée côté client est `VITE_SUPABASE_ANON_KEY` (conforme pour un client navigateur, à condition que les politiques RLS soient strictes).
- **Synchronisation d'état (`src/contexts/AuthContext.tsx:29-81`)** :
  - Écoute `supabase.auth.onAuthStateChange` pour mettre à jour `session`, `user` et `loading`.
  - Lors de `signOut()` (`lignes 60-65`), `user` et `session` sont remis à `null`, mais `exitDemoMode()` n'est pas appelé.
- **Absence de protection SSR (`src/routes/app.tsx:34-54`)** :
  - Toutes les routes ayant `ssr: false` et la session étant stockée dans `localStorage`, la vérification d'authentification et de rôle est effectuée uniquement côté client dans deux `useEffect` après hydratation.

### 2. Contrôles d'autorisation (Client vs Serveur/RLS)

| Rôle | Droits prévus côté UI (`src/lib/roles.ts` & `route-guard.ts`) | Comportement réel côté UI (Mode Authentifié) | Comportement réel côté PostgreSQL (RLS) |
|---|---|---|---|
| **`admin`** | Accès total (toutes les routes, gestion des utilisateurs, paramètres, suppression). | **Cassé** : reçoit `"requestor"` à cause du bug `entry.userId` (`RoleContext.tsx:54`). | Droits complets sur toutes les tables (sans aucune limite d'entreprise !). |
| **`manager`** | Toutes les routes sauf `/app/settings` (et pas d'onglet Users ni suppression d'emplacement). | **Cassé** : reçoit `"requestor"` (`RoleContext.tsx:54`). | Peut créer/modifier items, fournisseurs, emplacements, mouvements, POs, et **peut aussi créer/modifier/supprimer des catégories** (`20260806100900:49-70`) bien que l'UI bloque `/app/settings` aux managers. |
| **`requestor`** | Uniquement `/app/dashboard`, `/app/catalog` (lecture), `/app/locations` (lecture), `/app/requests`, `/app/help`. | Reçoit `"requestor"`, mais `BottomNav` mobile et `CommandPalette` affichent des liens non autorisés. | Rôle attribué d'office à **100 % des nouveaux inscrits** (`20260805:54-56`), sans aucun moyen de passer `admin`. |

### 3. Sécurité des secrets et de l'historique Git

- **Aucune clé secrète `service_role` ni mot de passe DB n'est présent dans le code actuel**.
- **Fuite dans l'historique Git** :
  - La commande `git log --all --full-history --stat -- .env "supabase/.temp/*"` confirme que le fichier `.env` (contenant `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`) a été **commité deux fois dans l'historique Git** :
    - Commit `2d74b61` (*"Phase 3: Setup & Configuration — Supabase client, barrel exports, env"* — 4 lignes ajoutées dans `.env`), supprimé dans `f4860ff`.
    - Commit `c19be5c` (*"Update UI components and add new migration"* — 2 lignes ajoutées dans `.env`), supprimé dans `699bf31`.
  - Bien que `.env` figure aujourd'hui dans `.gitignore` (`ligne 14`), ses valeurs restent extractibles via `git show 2d74b61:.env`.

### 4. Audit des vulnérabilités des dépendances (`npm audit --package-lock-only`)

L'exécution de `npm audit --package-lock-only --json` sur `package-lock.json` remonte **30 vulnérabilités** :
- **7 Critiques**
- **18 Élevées (High)**
- **3 Modérées**
- **2 Faibles (Low)**

| Package | Sévérité | Advisory / CVE | Description technique & Impact |
|---|---|---|---|
| `@tanstack/start-server-core` / `@tanstack/react-start` (`<=1.166.15`) | **CRITICAL (9.3)** | `GHSA-qx66-fv34-fjm8` | **Reflected XSS** via injection d'URL malveillante dans le script inline d'hydratation SSR. |
| `seroval` (`<=1.4.0`, via `@tanstack/start-server-core`) | **CRITICAL (9.8)** / **HIGH** | `GHSA-p6vx-979v-rg4c`, `GHSA-265r-hfxg-964p`, `GHSA-8223-4665-752m` | Injection de code / Prototype Pollution / DoS lors de la désérialisation. |
| `next` (`15.2.3`, dépendance transitive) | **CRITICAL (9.1)** | `GHSA-9qr9-h5gf-34mp`, `GHSA-mwv6-3258-q52c`, `GHSA-f82v-jwr5-mffw` | RCE dans React flight protocol, contournement d'autorisation middleware et DoS. |
| `vite` (`7.0.0 - 7.3.1`) | **HIGH** / **MODERATE** | `GHSA-fx2h-pf6j-xcff`, `GHSA-4w7w-66w2-5vf9`, `GHSA-v2wj-q39q-566r`, `GHSA-p9ff-h696-f583` | Lecture arbitraire de fichiers via WebSocket de dev et traversée de chemin sur `@fs`. |
| `undici` (`7.0.0 - 7.23.0`) | **HIGH** | `GHSA-vrm6-8vpv-qv8q`, `GHSA-phc3-fgpg-7m6h`, `GHSA-v9p9-hfj2-hcw8`, `GHSA-f269-vfmq-vjvj`, `GHSA-2mjp-6q6p-2qxm`, `GHSA-4992-7rv2-5pvq` | CRLF injection, HTTP Request/Response Smuggling et consommation mémoire non bornée (WebSocket/Deduplication). |
| `ws` (`8.0.0 - 8.18.1`) | **HIGH** | `GHSA-3h5v-q93c-6h6q` | Crashing du serveur via frames WebSocket malformées (DoS). |
| `postcss` (`<8.4.31`, via `lovable-tagger`) | **MODERATE** | `GHSA-7fh5-64p2-3v2j` | Erreur d'analyse de retour à la ligne dans les règles CSS externes. |
| `flatted` (`<=3.4.1`) | **HIGH** | `GHSA-25h7-pfq9-p65f`, `GHSA-rf6f-7fwh-wjgh` | Prototype Pollution et DoS par récursion non bornée dans `parse()`. |
| `picomatch` (`4.0.0 - 4.0.3`) | **HIGH** | `GHSA-c2c7-rcm5-vvqj`, `GHSA-3v7f-55p6-f55p` | ReDoS et injection de méthode dans les expressions POSIX. |

---

## E. Supabase, PostgreSQL et migration depuis DemoStore

### 1. Inventaire et cohérence des migrations SQL

Le dépôt souffre d'une **scission critique de ses migrations SQL en deux répertoires distincts** :
1. `docs/migrations/00001_profiles_and_user_roles.sql` à `00011_updated_at_triggers.sql` (11 fichiers) : contiennent la création des tables de base (`profiles`, `user_roles`, `categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `inventory_requests`, `request_items`, `custom_field_definitions`, `notifications`), l'enum `app_role`, les fonctions `update_updated_at_column()`, `handle_new_user()`, `has_role(uuid, app_role)` et les politiques RLS initiales.
2. `supabase/migrations/` (4 fichiers : `20260731_email_verification_tracking.sql`, `20260804_assign_default_role_on_signup.sql`, `20260805_enforce_single_role_per_user.sql`, `20260806100900_categories_rls_and_unique.sql`) : contiennent uniquement les migrations incrémentales ultérieures qui modifient `user_roles`, `handle_new_user()` et `categories`.

> [!CAUTION]
> **Migrations non reproductibles via Supabase CLI** : Toute exécution de `supabase db reset` ou déploiement sur un nouvel environnement Supabase à partir de `supabase/migrations/` échoue immédiatement à la migration `20260804` car les tables `public.profiles`, `public.user_roles` et `public.categories` n'existent pas dans `supabase/migrations/`.

### 2. Tableau comparatif : Schéma PostgreSQL vs `mapper.ts` / Types Frontend (`src/types/inventory.ts`)

| Table PostgreSQL | Colonnes SQL réelles (`docs/migrations/*`) | Colonnes attendues par `src/lib/repository/mapper.ts` | Conséquence à l'exécution |
|---|---|---|---|
| `public.categories` | `id, name, parent_id, description, created_at` | `id, name, parent_id, description, created_at` (et `updatedAt: row.created_at`) | **Fonctionne** (seule table alignée). |
| `public.items` | `id (uuid), name, description, image_url, sku, barcode, category_id, tags, unit_of_measure, quantity_on_hand, reorder_threshold, reorder_quantity, preferred_supplier_id, cost_per_unit, sale_price, location_id, status, custom_fields, created_at, updated_at` | `mapItemToSupabase` envoie `id: item.id` (où `item.id = "item-17..."`). `updateItem` envoie du `camelCase` (`currentStock`, `reorderPoint`, `costPrice`). `tags` est ignoré. | **Lecture OK**, mais **Création (`22P02 invalid uuid`) et Mise à jour (colonnes `camelCase` inconnues) échouent**. |
| `public.suppliers` | `id, name, contact_person, email, phone, address, notes, payment_terms, lead_time_days, min_order_qty, created_at, updated_at` | `mapSupplierToSupabase` envoie `rating` et `is_active` (absents en SQL) et ignore `payment_terms` / `min_order_qty`. `updateSupplier` envoie du `camelCase`. | **Création et Mise à jour échouent en SQL**. |
| `public.locations` | `id, name, parent_id, description, created_at` | `mapLocationToSupabase` envoie `type, address, is_active, updated_at` (absents en SQL). | **Inutilisable en SQL** (et court-circuité par `useLocations` qui renvoie `[]`). |
| `public.stock_movements` | `id, item_id, quantity, direction ('in'\|'out' NOT NULL), movement_type ('received'\|'shipped'\|'adjusted'\|'transferred' NOT NULL), reference_note, performed_by, from_location_id, to_location_id, resulting_quantity (NOT NULL), created_at` | `mapMovementToSupabase` / `FromSupabase` utilise `type`, `reference`, `notes` (absents en SQL) et omet `direction`, `movement_type`, `resulting_quantity`. | **Lecture renvoie `type: undefined` ; Insertion échoue en SQL** (et court-circuitée par `useDemoMutation`). |
| `public.purchase_orders` | `id, supplier_id, status, expected_delivery_date, notes, created_by, created_at, updated_at` | `mapPurchaseOrderToSupabase` envoie `order_number, total_cost` (absents en SQL). `FromSupabase` force `items: []`. | **Inutilisable en SQL** (et court-circuité par `usePurchaseOrders` qui renvoie `[]`). |
| `public.inventory_requests` | `id, requested_by, status ('pending'\|'approved'\|'fulfilled'\|'declined'), reason, project_reference, reviewed_by, reviewed_at, created_at, updated_at` | `mapRequestToSupabase` envoie `request_number, title, priority, approved_by, decline_reason` (absents en SQL). `FromSupabase` force `items: []`. | **Inutilisable en SQL** (et court-circuité par `useRequests` qui renvoie `[]`). |
| `public.notifications` | `id, user_id (NOT NULL), type, title, message, is_read, reference_id, reference_type, created_at` | `mapNotificationToSupabase` envoie `link` (absent en SQL) et omet `user_id`. | **Inutilisable en SQL** (et court-circuité par `useNotifications` qui renvoie `[]`). |
| `public.profiles` | `id, full_name, avatar_url, created_at, updated_at` | `src/lib/supabase/profiles.ts` attend `{ id, userId, email, fullName, avatarUrl, createdAt, updatedAt }`. | **Non mappé (`snake_case` vs `camelCase`) et `email`/`userId` absents en SQL**. |
| `public.user_roles` | `id, user_id, role` | `src/lib/supabase/userRoles.ts` attend `{ id, userId, role }` sans transformer `user_id -> userId`. | **Casse `RoleContext.tsx:54` (`entry.userId` est `undefined`)**. |

### 3. Audit de la sécurité PostgreSQL (RLS & `SECURITY DEFINER`)

1. **Activation RLS** :
   - Toutes les 14 tables de `public` ont `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` dans leurs migrations respectives.
2. **Failles et incohérences dans les politiques RLS** :
   - **Lecture ouverte à tous les utilisateurs authentifiés (`USING (true)`)** sur `user_roles`, `categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `custom_field_definitions`.
   - **Conflit et duplication de politiques sur `public.categories`** : `20260806100900_categories_rls_and_unique.sql:35-39` tente de supprimer `"Enable read access for all authenticated users"`, etc., alors que `00002_categories.sql:17-36` les avait nommées `"Authenticated can read categories"`, `"Admins can insert categories"`, etc. Les 8 politiques coexistent donc sur la table.
   - **Politiques manquantes bloquant des fonctionnalités légitimes** :
     - `public.notifications` (`00010_notifications.sql:20-31`) : aucune politique `INSERT` ni `DELETE`.
     - `public.inventory_requests` (`00008_inventory_requests.sql:26-55`) : aucune politique `DELETE`, et un `requestor` ne peut pas annuler (`UPDATE`) sa propre demande en attente.
     - `public.request_items` (`00008:69-95`) : aucune politique `UPDATE` ni `DELETE`.
3. **Fonctions `SECURITY DEFINER`** :
   - `public.has_role(_user_id uuid, _role public.app_role)` (`00001:64-77`) : définit `SET search_path = public` (au lieu de `''`) et ne révoque pas `EXECUTE` pour `PUBLIC`/`anon`, permettant à n'importe quel appelant non authentifié d'énumérer les rôles par UUID via `supabase.rpc('has_role', ...)`.
   - `public.create_email_verification(p_user_id uuid, p_token_hash text)` (`20260731:21-59, 118`) : `SECURITY DEFINER` accordée à `anon`. Ne vérifie pas que l'appelant vient de créer le compte et ne purge pas les anciens tokens par `user_id`, permettant à un tiers connaissant un `user_id` d'insérer ses propres hashs et d'interroger `check_email_confirmed_status`.

---

## F. Audit du modèle SaaS et du multi-tenant

### Verdict Multi-Tenant : **Inexistant (Niveau 0/5)**

| Critère d'évaluation Multi-Tenant & SaaS | État réel dans Stockify | Preuves vérifiables |
|---|---|---|
| **Modèle Entreprise / Workspace (`companies`, `organizations`, `workspaces`)** | **Absent** | Aucune table dans `docs/migrations/*`, `supabase/migrations/*` ni `src/types/database.generated.ts`. |
| **Colonne d'isolation (`company_id` / `organization_id` / `tenant_id`)** | **Absente sur 100 % des tables** | Vérifié dans les 14 tables de `src/types/database.generated.ts`. |
| **Relation Utilisateurs ↔ Entreprises** | **Absente** | `public.profiles` et `public.user_roles` sont directement liés à `auth.users(id)` à l'échelle globale de l'instance Supabase. |
| **Isolation des requêtes dans les Repositories** | **Absente** | `src/lib/supabase/*.ts` exécute `.from("items").select("*")` sans aucun filtre de tenant. |
| **Isolation imposée par les politiques RLS** | **Absente (Fuite inter-entreprises totale)** | `FOR SELECT TO authenticated USING (true)` sur toutes les tables d'inventaire ; un `admin` ou `manager` modifie les lignes de toute la base. |
| **Invitations et adhésion à une entreprise** | **Fictif (Démo uniquement)** | `src/components/settings/UserManagement.tsx:26, 78` ajoute uniquement un objet en mémoire dans `demoStore.addUser()`. Aucune invitation Supabase Auth ni table d'invitations n'existe. |
| **Quotas, limites par plan, abonnements et facturation** | **Absents** | `src/components/public/Pricing.tsx:27-33` affiche un bandeau flouté *"Plans in preparation — Free access during beta"*. Aucune table de souscription ni intégration Stripe. |

---

## G. Audit des tests et de la qualité

### 1. Inventaire des tests existants

- **Tests unitaires (Vitest / Jest)** : **0 fichier** (aucun runner de test unitaire n'est installé dans `package.json`).
- **Tests d'intégration Repository / Supabase / RLS** : **0 fichier**.
- **Tests End-to-End Playwright (`e2e/`)** : **2 fichiers** (non suivis par Git : `?? e2e/catalog.spec.ts` et `?? e2e/navigation.spec.ts`) :
  - `e2e/navigation.spec.ts` (3 tests) : vérifie l'entrée en mode Démo depuis `/`, la navigation vers Catalog/Movements/Locations/Help, et la réduction de la Sidebar.
  - `e2e/catalog.spec.ts` (2 tests) : vérifie la recherche d'articles (`"Arduino"`) et le filtre `"Low Stock"` en mode Démo.
- **Rapports de tests historiques présents à la racine** :
  - `test-plan.json` et `test-summary.md` (générés le 18 mars 2026 pour *"Stackwise — Inventory Command Center"*) : documentent 35 scénarios exécutés **exclusivement en mode Démo**, dont 33 passés et 2 bloqués (`TEST-015` sur `Log Movement` et `TEST-019` sur `Create Purchase Order` à cause du menu Radix Select hors viewport).
  - `docs/frontend-audit-phase-3.md` : documente le passage des 5 tests Playwright de `e2e/{navigation,catalog}.spec.ts` lors de la session de refonte UI.

### 2. Commandes de vérification exécutées pendant cet audit

Conformément aux règles impératives (aucune modification de fichiers ni installation modifiant l'environnement), les commandes non destructives suivantes ont été exécutées dans `c:\Projets\Stockify` :

| Commande exécutée | Code de sortie | Résultat observé |
|---|---|---|
| `git status -sb` & `git branch -vv` | `0` | Branche `feat/frontend-redesign-foundation` (`8c09e8d`), 73 fichiers modifiés, 2 supprimés, 12 non suivis. |
| `npm run typecheck` (`tsc --noEmit`) | `1` | `'tsc' n'est pas reconnu...` car le dossier `node_modules/` n'est pas installé sur le disque local. |
| `npm run lint` (`eslint .`) | `1` | `'eslint' n'est pas reconnu...` (`node_modules/` absent). |
| `npm run build` (`vite build && tsc --noEmit`) | `1` | `'vite' n'est pas reconnu...` (`node_modules/` absent). |
| `npm run test:e2e` (`playwright test`) | `1` | `'playwright' n'est pas reconnu...` (`node_modules/` absent). |
| `npm audit --package-lock-only --json` | `1` (vulnérabilités trouvées) | Exécuté avec succès sur `package-lock.json` : **30 vulnérabilités détectées** (7 Critical, 18 High, 3 Moderate, 2 Low). |

### 3. Ce qui n'est PAS couvert par les tests

- **0 % de couverture du mode authentifié Supabase** (inscription, connexion, vérification d'email, `RoleContext`, CRUD Supabase).
- **0 % de couverture des moteurs métier** (`src/lib/reorder-engine.ts`, `src/lib/anomaly-engine.ts`, `src/lib/nl-search-parser.ts`, `src/lib/notification-generators.ts`).
- **0 % de couverture du mapping `mapper.ts`** et des politiques RLS PostgreSQL.
- **0 % de couverture des flux de réception de commandes d'achat** (où se trouve le bug de double comptage du stock) et d'approbation des demandes.

---

## H. Audit de la performance, du Design System, de l'i18n et de l'accessibilité

### 1. Performance

1. **Désactivation globale du SSR (`ssr: false` sur les 18 routes de `src/routes/*.tsx`)** :
   - Même les pages publiques statiques (`src/routes/index.tsx:16`, `login.tsx:14`, `register.tsx:16`) ont `ssr: false`. Le serveur Cloudflare Worker renvoie une coquille vide et le client doit télécharger tout le bundle JS avant le premier rendu (mauvais LCP et SEO nul sur la Landing page).
2. **Préchargement agressif de 192 frames WebP au chargement de `/` (`src/components/public/StockifyBoxScrollVideo.tsx:96-143`)** :
   - Dès le montage de `LandingPage`, `StockifyBoxScrollVideo` lance le téléchargement de 192 images (`/frames/box-scroll/frame_0001.webp` à `frame_0192.webp`) avec une concurrence de 4 workers, saturant la bande passante initiale avant même que l'utilisateur ne fasse défiler la page.
3. **Requête N+1 dans `SupabaseRepository.markAllAsRead()` (`src/lib/repository/supabaseRepository.ts:181-184`)** :
   - Récupère toutes les notifications via `getAll()` puis exécute un `UPDATE` HTTP distinct par notification non lue dans `Promise.all(...)` au lieu d'un seul `.update({ is_read: true }).eq("is_read", false)`.
4. **Chargement non paginé côté base de données (`src/lib/supabase/*.ts`)** :
   - Toutes les méthodes `getAll()` (`items.ts:5`, `stockMovements.ts:5`, `purchaseOrders.ts:5`, etc.) exécutent `.select("*")` sans `.range()` ni `.limit()`. La pagination dans `app.catalog.tsx` et `app.movements.tsx` est effectuée uniquement en mémoire côté client après téléchargement de toute la table.

### 2. Design System, Thème Clair/Sombre et Responsive

1. **Conflit `oklch` vs `hsl` dans les graphiques Recharts (`CostByCategoryChart.tsx:13-17`, `DemandForecastChart.tsx:69-98`)** :
   - `src/styles.css:9-81` définit `--primary: oklch(...)` et `--chart-1..5: oklch(...)`. Les envelopper dans `hsl(var(--primary))` produit une valeur CSS invalide `hsl(oklch(...))`, rendant les graphiques noirs ou invisibles.
2. **Couleurs `bg-white` codées en dur cassant le mode sombre (`.dark`)** :
   - 16 composants (`CatalogFilters.tsx:88`, `CatalogTable.tsx:164`, `ItemDetailSheet.tsx:113`, `MovementsFilters.tsx:113`, `MovementsTable.tsx:113`, `LocationSummary.tsx:92`, `PurchaseOrderDetailSheet.tsx:244`, `PurchaseOrdersTable.tsx:100`, `ReceiveShipmentSheet.tsx:93`, `RequestDetailSheet.tsx:135`, `RequestsTable.tsx:55`, `SupplierOrderHistory.tsx:52`, `SuppliersTable.tsx:97, 134`, `UserManagement.tsx:100`, `app.help.tsx:61`) utilisent `bg-white` au lieu de `bg-card` / `bg-background`.
3. **Migration partielle des nouveaux composants UI (`src/components/ui/*`)** :
   - Seuls `app.dashboard.tsx`, `Sidebar.tsx`, `Header.tsx` et `CategoryManager.tsx` utilisent les nouveaux composants `PageHeader`, `KpiCard`, `FilterBar`, `SearchInput` et `IconButton`. Les 10 autres écrans `/app/*` utilisent encore d'anciens titres `<h1>` et `MetricCard`.

### 3. Internationalisation (i18n) et support RTL (Arabe)

1. **Landing page cassée dans les 3 langues (`en`, `fr`, `ar`)** : 8 des 11 composants de `src/components/public/` appellent des clés absentes de `marketing.json` (voir Section C.2.1).
2. **Absence d'i18n sur 10 des 11 routes `/app/*`** : `Catalog`, `Movements`, `Locations`, `Purchase Orders`, `Requests`, `Suppliers`, `Analytics`, `AI Insights`, `Settings` (hors `CategoryManager`), `Help` et `CommandPalette` ont 100 % de leurs textes codés en dur en anglais.
3. **Propriétés physiques CSS cassant le mode RTL (`dir="rtl"`)** : utilisation massive de `pl-9`, `left-3`, `right-2.5`, `text-left`, `ml-auto`, `mr-1.5` et `style={{ paddingLeft }}` dans `CatalogFilters.tsx`, `CatalogTable.tsx`, `LocationTree.tsx:66` et `LocationSettings.tsx:77, 112`.

### 4. Accessibilité (a11y)

1. **Absence de `<SheetTitle>` dans `ItemDetailSheet.tsx:81`** (violation d'accessibilité Dialog Radix UI) et double bouton de fermeture `<X />` (`ligne 101`).
2. **Boutons icônes dépourvus d'`aria-label`** : `CustomFieldManager.tsx:124-126`, `LocationSettings.tsx:83-84, 95-105, 116-117, 144-145`, `UserManagement.tsx:296`, `DemoWalkthrough.tsx:51, 77-78`, `OnboardingTour.tsx:86-88`, `RequestFormSheet.tsx:251-260`.
3. **Éléments interactifs non accessibles au clavier** : `<Badge onClick={...}>` (`<div>` sans `role="button"` ni `tabIndex={0}`) dans `CatalogFilters.tsx:157-170` et `RequestsFilters.tsx:36-45`.

---

## I. Préparation à la production (Production Readiness)

| Dimension | État actuel | Verdict |
|---|---|---|
| **Gestion des variables d'environnement** | `src/lib/supabase/client.ts:3-8` lit `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, mais n'échoue pas proprement (fait `console.warn` et passe `""` à `createClient`, ce qui crashe au premier appel). Aucun fichier `.env.example` n'existe. | **Insuffisant** |
| **Déploiement & Build (`wrangler.jsonc`, `vite.config.ts`)** | Configuré pour Cloudflare Workers (`compatibility_date: "2025-09-02"`, `main: "@tanstack/react-start/server-entry"`). Aucune configuration d'environnements `staging` vs `production` ni déclaration de variables dans `wrangler.jsonc`. | **Partiel** |
| **CI/CD (GitHub Actions / Pipelines)** | Aucun dossier `.github/workflows` ni pipeline CI/CD dans le dépôt. | **Absent** |
| **Observabilité, Logs & Monitoring d'erreurs** | Aucun outil de suivi d'erreurs (Sentry, LogRocket, Datadog) ; simples `console.error` et `ErrorBoundary.tsx` local. | **Absent** |
| **Migrations & Reproductibilité DB** | Migrations scindées entre `docs/migrations/` (11 fichiers) et `supabase/migrations/` (4 fichiers). Impossible de reconstruire la base via `supabase db reset`. | **Bloquant (P0)** |
| **Gestion des paquets & Lockfiles** | 3 lockfiles concurrents (`package-lock.json`, `bun.lock`, `bun.lockb`) et fichiers parasites suivis (`scratch/fixSupabase.cjs`, `test-auth.js`, `src/lib/Visual Studio Code.lnk`). | **Dette élevée** |

---

## J. Registre des problèmes (Priorisés de P0 à P3)

### Priorité P0 — Bloquants critiques (Sécurité, Intégrité des données, Fonctionnalités cœur cassées)

#### `STK-001` — Absence totale de modèle multi-tenant et fuite complète de données inter-entreprises
- **Priorité** : **P0**
- **Catégorie** : Sécurité / Architecture SaaS / PostgreSQL RLS
- **Emplacement exact** :
  - `docs/migrations/00001_profiles_and_user_roles.sql` à `00010_notifications.sql`
  - `supabase/migrations/20260806100900_categories_rls_and_unique.sql:43-70`
  - `src/types/database.generated.ts:1-620`
  - `src/lib/supabase/*.ts`
- **Description technique** : Aucune table ne comporte de colonne `organization_id` / `company_id`. Les politiques RLS `SELECT` sur `items`, `categories`, `suppliers`, `locations`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `custom_field_definitions` et `user_roles` sont définies avec `TO authenticated USING (true)`. Les politiques d'écriture (`INSERT`/`UPDATE`/`DELETE`) vérifient uniquement `has_role(auth.uid(), 'admin')` ou `'manager'` sans restriction de tenant.
- **Impact concret** : Tout utilisateur authentifié voit l'intégralité du stock, des prix et des fournisseurs de toutes les entreprises inscrites. Un administrateur d'une entreprise peut modifier ou supprimer les données d'une autre entreprise et modifier les rôles de n'importe quel utilisateur.
- **Scénario de reproduction** :
  1. Créer un compte Utilisateur A (Entreprise A) et insérer des articles/catégories dans Supabase.
  2. Créer un compte Utilisateur B (Entreprise B) totalement indépendant.
  3. Se connecter avec Utilisateur B et ouvrir `/app/catalog` ou exécuter `supabase.from('items').select('*')` : Utilisateur B reçoit 100 % des articles de l'Entreprise A.
- **Stratégie de correction recommandée** :
  1. Créer les tables `public.organizations` et `public.organization_members` (`organization_id`, `user_id`, `role`).
  2. Ajouter `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE` (avec index) sur toutes les tables métier (`categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `inventory_requests`, `custom_field_definitions`, `notifications`).
  3. Remplacer toutes les politiques RLS `USING (true)` par une vérification d'appartenance à l'organisation (`organization_id IN (SELECT get_user_org_ids())`) combinée au rôle de l'utilisateur au sein de cette organisation.
- **Dépendances éventuelles** : Prérequis pour toute ouverture multi-clients et pour le modèle d'abonnement SaaS.
- **Test de validation requis** : Test d'intégration RLS créant 2 organisations A et B avec 2 utilisateurs distincts et vérifiant que `SELECT`, `UPDATE` et `DELETE` croisés retournent 0 ligne / erreur RLS.

---

#### `STK-002` — Bug `RoleContext` (`entry.userId` vs `entry.user_id`) forçant tous les utilisateurs authentifiés au rôle `"requestor"` + absence de bootstrap `"admin"` à l'inscription
- **Priorité** : **P0**
- **Catégorie** : Authentification / Autorisations (RBAC)
- **Emplacement exact** :
  - `src/contexts/RoleContext.tsx:51-55`
  - `src/lib/supabase/userRoles.ts:7-11`
  - `src/routes/app.tsx:24-40`
  - `supabase/migrations/20260805_enforce_single_role_per_user.sql:54-56`
- **Description technique** :
  1. `getAllUserRoles()` (`src/lib/supabase/userRoles.ts:7-11`) retourne les lignes brutes de `public.user_roles` avec la colonne `user_id` (`snake_case`). Dans `RoleContext.tsx:54`, `userRoles.find((entry) => entry.userId === userId)` compare `undefined === userId`, ce qui échoue toujours et renvoie `"requestor"`.
  2. Dans `src/routes/app.tsx:24-40`, le guard de route ne vérifie pas `loading` de `useRole()`, provoquant une redirection immédiate (`"Access denied"`) lors du chargement initial d'une route protégée.
  3. En base (`20260805_enforce_single_role_per_user.sql:54-56`), `handle_new_user()` attribue toujours `'requestor'` et la politique RLS sur `user_roles` interdit toute auto-promotion en `'admin'`.
- **Impact concret** : Aucun utilisateur authentifié (même administrateur en base) ne peut accéder à `/app/settings`, `/app/analytics`, `/app/suppliers`, `/app/movements`, `/app/ai-insights` ni créer/modifier/supprimer un article dans l'interface.
- **Scénario de reproduction** :
  1. Se connecter avec un compte Supabase ayant `role = 'admin'` dans `public.user_roles`.
  2. Observer la Sidebar : les liens Movements, Suppliers, Analytics, AI Insights et Settings sont masqués, et le bouton « New Item » dans `/app/catalog` est absent.
- **Stratégie de correction recommandée** :
  1. Remplacer `getAllUserRoles()` dans `RoleContext.tsx` par `getUserRoleByUserId(userId)` (`src/lib/supabase/userRoles.ts:13-24`) en mappant correctement `user_id -> userId` (ou sélectionner directement `.select("role").eq("user_id", userId).maybeSingle()`).
  2. Dans `src/routes/app.tsx:26, 35`, récupérer `loading: roleLoading` depuis `useRole()` et attendre `!loading && !roleLoading` avant d'évaluer `canAccessRoute(role, location.pathname)` et avant d'afficher l'Outlet.
  3. Lors de la création d'une nouvelle organisation à l'inscription, attribuer le rôle `'admin'` au créateur de l'organisation.
- **Dépendances éventuelles** : Lié à `STK-001` pour le bootstrap d'organisation.
- **Test de validation requis** : Test E2E et test unitaire vérifiant qu'un utilisateur avec `role = 'admin'` dans `user_roles` obtient `role === "admin"` dans `useRole()` et accède à `/app/settings` sans redirection.

---

#### `STK-003` — Déconnexion massive des hooks et composants en mode authentifié (retours `[]` codés en dur et erreurs `"Not in demo mode"`)
- **Priorité** : **P0**
- **Catégorie** : Architecture / Couche Repository & Hooks
- **Emplacement exact** :
  - `src/hooks/useInventoryData.ts:221-226, 329-341` (`useLocations`, `usePurchaseOrders`, `useRequests`)
  - `src/hooks/useLocations.ts:40-50` (`useLocations`)
  - `src/hooks/useNotifications.ts:11-55` (`useNotifications`, `useUnreadCount`, `useMarkAsRead`, `useMarkAllAsRead`, `useDismissNotification`)
  - `src/hooks/useInventoryMutations.ts:21-52, 84-103, 177-205` (`useDemoMutation` utilisé pour Movements, PurchaseOrders, Requests, Locations)
  - `src/routes/app.ai-insights.tsx:56-58`, `src/routes/app.requests.tsx:138-139`, `src/components/requests/ApprovalActions.tsx:64-154`, `src/components/settings/{UserManagement,CustomFieldManager,ReorderDefaults}.tsx`, `src/components/command/CommandPalette.tsx:69-81`
- **Description technique** : Lorsque `isDemo === false`, `useLocations`, `usePurchaseOrders`, `useRequests` et `useNotifications` retournent `[]` en dur sans appeler `supabaseRepository`. Les 9 hooks de mutation correspondants utilisent `useDemoMutation` qui rejette immédiatement avec `new Error("Not in demo mode")`. De plus, 8 composants/routes lisent ou mutent `demoStore` directement (`null` hors démo).
- **Impact concret** : Pour un utilisateur réel connecté à Supabase, 80 % des modules de l'application (Emplacements, Mouvements [création], Commandes d'achat, Demandes, Insights IA, Notifications, Utilisateurs, Champs personnalisés, Seuils de réapprovisionnement) sont totalement vides ou échouent à la moindre action.
- **Scénario de reproduction** :
  1. Se connecter avec un compte Supabase valide (`isDemo === false`).
  2. Naviguer vers `/app/locations`, `/app/purchase-orders`, `/app/requests` ou `/app/ai-insights` : toutes les données sont vides (`[]`) et toute tentative de création lève `"Not in demo mode"`.
- **Stratégie de correction recommandée** :
  1. Supprimer le hook dupliqué `useLocations` dans `useInventoryData.ts`.
  2. Connecter `useLocations`, `usePurchaseOrders`, `useRequests` et `useNotifications` à `supabaseRepository` lorsque `!isDemo`.
  3. Remplacer tous les appels à `useDemoMutation` dans `useInventoryMutations.ts` par `useRepositoryMutation` après alignement du schéma et des mappers (`STK-004`).
  4. Remplacer tous les accès directs à `demoStore` dans `app.ai-insights.tsx`, `app.requests.tsx`, `ApprovalActions.tsx`, `CommandPalette.tsx`, `UserManagement.tsx`, `CustomFieldManager.tsx` et `ReorderDefaults.tsx` par des hooks branchés au repository.
- **Dépendances éventuelles** : Nécessite la correction préalable de `STK-004` (alignement des mappers et du schéma SQL).
- **Test de validation requis** : Suite de tests d'intégration exécutant chaque hook (`isDemo = false`) contre Supabase et vérifiant la lecture et l'écriture effectives.

---

#### `STK-004` — Incompatibilités bloquantes entre `mapper.ts`, `supabaseRepository.ts` et le schéma PostgreSQL (échecs CRUD sur Items, Suppliers, Movements, Locations, POs, Requests, Notifications)
- **Priorité** : **P0**
- **Catégorie** : Supabase / Couche Repository / Intégrité des données
- **Emplacement exact** :
  - `src/lib/repository/mapper.ts:12-372`
  - `src/lib/repository/supabaseRepository.ts:42, 57-60, 97-100, 117-120, 147-150, 167-170`
  - `src/routes/app.catalog.tsx:157, 399`
  - `src/lib/supabase/client.ts:10` & `scratch/fixSupabase.cjs`
- **Description technique** :
  1. **Client non typé** : `createClient` dans `src/lib/supabase/client.ts:10` omet `<Database>`, masquant les erreurs de colonnes à la compilation.
  2. **Updates non mappés** : `supabaseRepository.updateItem`, `updateSupplier`, `updateLocation`, `updatePurchaseOrder` et `updateRequest` passent directement l'objet `Partial<T>` en `camelCase` à PostgREST sans conversion en `snake_case`.
  3. **UUID invalides à la création d'articles** : `app.catalog.tsx:157, 399` génère `id: \`item-${Date.now()}\`` et `mapItemToSupabase` (`mapper.ts:120`) l'envoie à la colonne `items.id` (`uuid`).
  4. **Colonnes SQL inexistantes dans `mapper.ts`** :
     - `suppliers` : envoie `rating` et `is_active` (absents de `00003_suppliers.sql`).
     - `locations` : envoie `type`, `address`, `is_active`, `updated_at` (absents de `00004_locations.sql`).
     - `stock_movements` : lit/écrit `type`, `reference`, `notes` au lieu de `direction`, `movement_type`, `reference_note`, `resulting_quantity` (`00006_stock_movements.sql`).
     - `purchase_orders` : envoie `order_number`, `total_cost` et ignore `purchase_order_items` (`00007_purchase_orders.sql`).
     - `inventory_requests` : envoie `request_number`, `title`, `priority`, `approved_by`, `decline_reason` et ignore `request_items` (`00008_inventory_requests.sql`).
     - `notifications` : envoie `link` et omet `user_id` (`00010_notifications.sql`).
- **Impact concret** : Même pour les entités reliées à `supabaseRepository` (`Items`, `Suppliers`, `Movements`), la création et la modification échouent avec des erreurs PostgreSQL (`22P02` ou `PGRST204 column not found`).
- **Scénario de reproduction** :
  1. En mode authentifié, tenter de créer ou modifier un article dans `/app/catalog` ou un fournisseur dans `/app/suppliers`.
  2. Observer la requête PostgREST en erreur `400 Bad Request` (`invalid input syntax for type uuid: "item-..."` ou `Could not find the 'currentStock' column of 'items'`).
- **Stratégie de correction recommandée** :
  1. Typer le client Supabase : `createClient<Database>(supabaseUrl, supabaseAnonKey, ...)` dans `src/lib/supabase/client.ts`.
  2. Créer une migration SQL consolidée ajoutant les colonnes métier manquantes aux tables (`locations.type`, `locations.address`, `locations.is_active`, `suppliers.rating`, `suppliers.is_active`, `purchase_orders.order_number`, `inventory_requests.request_number`, `inventory_requests.title`, `inventory_requests.priority`, `inventory_requests.decline_reason`, élargissement du `CHECK` de `inventory_requests.status`, etc.).
  3. Dans `mapItemToSupabase` (et tous les `map*ToSupabase`), omettre `id` lorsque celui-ci n'est pas un UUID valide afin de laisser PostgreSQL générer `gen_random_uuid()`, et ajouter des fonctions `mapPartial*ToSupabase(updates: Partial<T>)` utilisées par tous les `update*` de `supabaseRepository.ts`.
  4. Créer des fonctions RPC transactionnelles PostgreSQL pour `create_stock_movement` (insérant dans `stock_movements` et mettant à jour `items.quantity_on_hand` atomiquement), `create_purchase_order_with_items`, `receive_purchase_order_items` et `create_inventory_request_with_items`.
- **Dépendances éventuelles** : Bloquant pour `STK-003`.
- **Test de validation requis** : `npm run typecheck` avec `createClient<Database>` activé + tests d'intégration CRUD complets sur chaque table.

---

#### `STK-005` — Scission des migrations SQL entre `docs/migrations/` et `supabase/migrations/` rendant la base non reproductible
- **Priorité** : **P0**
- **Catégorie** : Base de données / DevOps & Migrations
- **Emplacement exact** :
  - `docs/migrations/00001_profiles_and_user_roles.sql` à `00011_updated_at_triggers.sql`
  - `supabase/migrations/20260731_email_verification_tracking.sql` à `20260806100900_categories_rls_and_unique.sql`
- **Description technique** : Les 11 migrations de création du schéma initial sont stockées dans `docs/migrations/` tandis que `supabase/migrations/` ne contient que 4 migrations incrémentales qui font `ALTER TABLE` / `CREATE POLICY` sur des tables créées dans `docs/migrations/`. De plus, `20260806100900_categories_rls_and_unique.sql:35-39` tente de supprimer des politiques RLS sur `categories` avec de mauvais noms, laissant les anciennes politiques de `00002_categories.sql` actives en doublon.
- **Impact concret** : Impossible d'initialiser un environnement local ou de staging via `supabase start` ou `supabase db reset`.
- **Scénario de reproduction** : Exécuter `supabase db reset` sur une instance vierge : échec immédiat sur `20260804_assign_default_role_on_signup.sql` (`relation "public.profiles" does not exist`).
- **Stratégie de correction recommandée** :
  1. Déplacer et horodater proprement les migrations `00001` à `00011` en tête de `supabase/migrations/` (avant `20260731`).
  2. Corriger les noms de `DROP POLICY IF EXISTS` dans `20260806100900_categories_rls_and_unique.sql` pour supprimer effectivement `"Authenticated can read categories"` et `"Admins can insert/update/delete categories"`.
  3. Régénérer `src/types/database.generated.ts` via `supabase gen types typescript`.
- **Dépendances éventuelles** : Aucune (peut être exécuté immédiatement).
- **Test de validation requis** : Exécution réussie de `supabase db reset` sans erreur sur une base PostgreSQL vierge.

---

### Priorité P1 — Problèmes majeurs (Sécurité, Bugs fonctionnels graves, Vulnérabilités critiques)

#### `STK-006` — Double comptage du stock lors de la réception d'une commande d'achat (`app.purchase-orders.tsx`)
- **Priorité** : **P1**
- **Catégorie** : Bug métier / Intégrité des stocks
- **Emplacement exact** : `src/routes/app.purchase-orders.tsx:191-212` et `src/lib/demo-store.ts:209-216`
- **Description technique** : Dans `handleReceiveConfirm`, l'appel à `createMovement.mutate(...)` (`ligne 192`) exécute `demoStore.createMovement()` qui incrémente directement `item.currentStock += Math.abs(movement.quantity)` sur l'objet `item` en mémoire (`demo-store.ts:215`). Aux lignes `206-211`, `handleReceiveConfirm` récupère ce même objet `item` déjà incrémenté et appelle `updateItem.mutate({ id: item.id, updates: { currentStock: item.currentStock + line.qty } })`, ajoutant `line.qty` une seconde fois.
- **Impact concret** : Toute réception de marchandise sur un bon de commande ajoute **2× la quantité reçue** au stock de l'article (recevoir 10 unités augmente le stock de 20 unités).
- **Scénario de reproduction** :
  1. En mode Démo, noter le stock actuel d'un article présent sur une commande au statut `Submitted` ou `Partial`.
  2. Cliquer sur « Receive Shipment », saisir une quantité reçue de `5`, et valider.
  3. Vérifier l'article dans `/app/catalog` : son stock a augmenté de `10` au lieu de `5`.
- **Stratégie de correction recommandée** : Supprimer l'appel redondant à `updateItem.mutate` dans `app.purchase-orders.tsx:206-212` et confier la mise à jour du stock exclusivement à l'opération atomique de création de mouvement (`createMovement`).
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Test unitaire et E2E vérifiant que la réception de `N` unités sur un PO augmente `currentStock` d'exactement `N`.

---

#### `STK-007` — Clés i18n cassées sur 8 des 11 sections de la Landing Page publique (`/`)
- **Priorité** : **P1**
- **Catégorie** : Frontend / Internationalisation (i18n) / UX publique
- **Emplacement exact** :
  - `src/components/public/ProblemsSolved.tsx:16, 26, 40`
  - `src/components/public/Features.tsx:12, 18, 28, 30`
  - `src/components/public/ProductShowcase.tsx:14, 17, 37, 41, 64, 72`
  - `src/components/public/UseCases.tsx:12, 15, 25, 26`
  - `src/components/public/HowItWorks.tsx:18, 23, 24, 37, 40`
  - `src/components/public/Pricing.tsx:14, 20, 39, 40, 43, 54, 62`
  - `src/components/public/Faq.tsx:21, 29, 32`
  - `src/components/public/FinalCta.tsx:34, 37`
  - `src/i18n/locales/{en,fr,ar}/marketing.json`
- **Description technique** : Les composants publics appellent des clés restructurées (`problems.items.${id}.problem`, `features.items.${id}.title`, `showcase.modules.${id}.title`, `usecases.items.${id}.title`, `howitworks.steps.${id}.title`, `pricing.tiers.${id}.name`, `faq.items.${id}.question`, `cta.title`) qui n'existent pas dans `marketing.json` (`problems.${id}.problem`, `features.${id}.title`, `showcase.${id}.title`, `useCases.${id}.title`, `howItWorks.${id}.title`, `pricing.${id}.name`, `faq.${id}.q`, `finalCta.title`).
- **Impact concret** : La vitrine commerciale publique de Stockify affiche des identifiants techniques bruts (`"features.items.f1.title"`, `"faq.items.q1.question"`, `"cta.title"`) en anglais, français et arabe.
- **Scénario de reproduction** : Ouvrir `/` et faire défiler la page sous la section `SocialProof`.
- **Stratégie de correction recommandée** : Aligner les appels `t(...)` dans les 8 composants de `src/components/public/` avec les clés existantes de `src/i18n/locales/{en,fr,ar}/marketing.json` (et afficher `idx + 1` au lieu de `{step.id}` dans `HowItWorks.tsx:18`).
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Test E2E Playwright sur `/` vérifiant qu'aucun texte visible ne correspond au pattern `/^(problems|features|showcase|usecases|howitworks|pricing|faq|cta)\./i` en `en`, `fr` et `ar`.

---

#### `STK-008` — 30 vulnérabilités de dépendances (`npm audit`) dont 7 Critiques (`@tanstack/react-start` XSS, `seroval` RCE) et exposition historique de `.env` dans Git
- **Priorité** : **P1**
- **Catégorie** : Sécurité / Supply Chain & Secrets
- **Emplacement exact** :
  - `package.json`, `package-lock.json` (`@tanstack/react-start`, `@tanstack/start-server-core`, `seroval`, `vite`, `undici`, `ws`)
  - Historique Git : commits `2d74b61` et `c19be5c` (`.env`)
- **Description technique** :
  1. `@tanstack/start-server-core <= 1.166.15` est affecté par `GHSA-qx66-fv34-fjm8` (Reflected XSS CVSS 9.3) et `seroval <= 1.4.0` par `GHSA-p6vx-979v-rg4c` (CVSS 9.8).
  2. Le fichier `.env` contenant l'URL et la clé `anon` du projet Supabase a été commité dans `2d74b61` et `c19be5c`.
- **Impact concret** : Risque d'exécution de script malveillant (XSS/RCE) et exposition permanente des identifiants du projet Supabase dans l'historique Git.
- **Scénario de reproduction** : Exécuter `npm audit --package-lock-only` et `git log -p 2d74b61 -- .env`.
- **Stratégie de correction recommandée** :
  1. Mettre à jour `@tanstack/react-start`, `@tanstack/react-router` (`>= 1.166.16`), `vite` (`>= 7.3.2`) et régénérer un fichier de verrouillage unique (en supprimant `bun.lock` et `bun.lockb` si `npm` est le gestionnaire standard).
  2. Effectuer une rotation des clés Supabase dans le dashboard Supabase et purger `.env` de l'historique Git avec `git filter-repo`.
- **Dépendances éventuelles** : Nécessite l'accès au dashboard Supabase distant pour la rotation des clés.
- **Test de validation requis** : `npm audit --omit=dev` retournant `0 critical, 0 high`.

---

#### `STK-009` — Perte de `fullName`, masquage des erreurs de mot de passe et bug de renvoi d'email expiré dans le flux d'inscription (`/register`, `/verify-email`)
- **Priorité** : **P1**
- **Catégorie** : Authentification & Onboarding
- **Emplacement exact** :
  - `src/routes/register.tsx:71, 76, 89-112, 206`
  - `src/lib/supabase/auth.ts:32-36`
  - `src/routes/verify-email.tsx:220-246, 348-350`
- **Description technique** :
  1. `signUp(email, password)` (`auth.ts:32-36`) n'accepte ni ne transmet `options: { data: { full_name: fullName }, emailRedirectTo }`. Le profil créé en base a toujours `full_name = ''`.
  2. `register.tsx:71, 76` passe `"Please ensure your password meets all requirements."` à `getErrorMessage()`, qui retourne l'erreur générique `"An unexpected error occurred"`.
  3. `register.tsx:89` ne vérifie pas `data.user?.identities?.length === 0` (cas d'un email déjà inscrit sur Supabase).
  4. `verify-email.tsx:220-246` : après expiration du token de suivi, cliquer sur « Resend » ne génère pas de nouveau token via `create_email_verification` et ne relance pas le timer de polling.
- **Impact concret** : Tous les profils utilisateurs sont créés sans nom en base, les erreurs de saisie de mot de passe sont incompréhensibles, et le bouton « Resend » après expiration laisse l'écran bloqué en état expiré.
- **Scénario de reproduction** : S'inscrire sur `/register` avec un nom complet et vérifier `public.profiles.full_name` (vide `""`).
- **Stratégie de correction recommandée** :
  1. Passer `options: { data: { full_name: fullName }, emailRedirectTo: `${window.location.origin}/verify-email` }` dans `signUp`.
  2. Utiliser une clé de traduction dédiée dans `getErrorMessage` pour la validation du mot de passe et vérifier `data.user?.identities?.length === 0`.
  3. Lors d'un `handleResend` dans `verify-email.tsx`, régénérer un token, appeler `create_email_verification` et relancer le polling.
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Test E2E d'inscription vérifiant la présence de `full_name` dans `user_metadata` / `profiles` et l'affichage de l'erreur de mot de passe.

---

#### `STK-010` — Fonctions `SECURITY DEFINER` exposées à `anon` (`has_role`, `create_email_verification`) et politiques RLS manquantes (`notifications`, `inventory_requests`)
- **Priorité** : **P1**
- **Catégorie** : Sécurité PostgreSQL & RLS
- **Emplacement exact** :
  - `docs/migrations/00001_profiles_and_user_roles.sql:64-77`
  - `supabase/migrations/20260731_email_verification_tracking.sql:21-122`
  - `docs/migrations/00008_inventory_requests.sql:26-95`
  - `docs/migrations/00010_notifications.sql:20-31`
- **Description technique** :
  1. `public.has_role(_user_id uuid, _role public.app_role)` utilise `SET search_path = public` et est appelable par `anon` pour n'importe quel `_user_id`.
  2. `create_email_verification(p_user_id, p_token_hash)` est accordée à `anon` sans nettoyage des tokens précédents ni limite par `user_id`, et `check_email_confirmed_status` ne consomme pas le token après confirmation.
  3. `public.notifications` n'a aucune politique `INSERT` ou `DELETE`, et `public.inventory_requests` n'a aucune politique `DELETE` ni droit d'annulation pour le demandeur.
- **Impact concret** : Énumération de rôles possible sans authentification, flooding de `email_verification_tracking`, et impossibilité de créer/supprimer des notifications ou de supprimer/annuler des demandes sous RLS.
- **Scénario de reproduction** : Appeler `supabase.rpc('has_role', { _user_id: '<uuid>', _role: 'admin' })` avec la clé `anon` sans session, ou tenter `notificationsDb.remove(id)` avec un utilisateur connecté.
- **Stratégie de correction recommandée** :
  1. Définir `SET search_path = ''` sur toutes les fonctions `SECURITY DEFINER`, révoquer `EXECUTE` sur `has_role` pour `PUBLIC` et `anon`, et vérifier `auth.uid() = _user_id OR public.has_role(auth.uid(), 'admin')`.
  2. Dans `create_email_verification`, supprimer les tokens existants du `p_user_id` avant insertion ; dans `check_email_confirmed_status`, supprimer le token une fois `confirmed = true`.
  3. Ajouter les politiques `INSERT` et `DELETE` manquantes sur `notifications` et `inventory_requests`.
- **Dépendances éventuelles** : Lié à `STK-005`.
- **Test de validation requis** : Tests SQL pgTAP / Supabase vérifiant le rejet de `has_role` pour `anon` et le succès du cycle CRUD complet sur `notifications` et `inventory_requests`.

---

### Priorité P2 — Problèmes fonctionnels, UI, i18n et cohérence métier

#### `STK-011` — Incohérence de signe des quantités de mouvements (`+qty` vs `-qty`) et `requestedBy` incompatible dans `/app/requests`
- **Priorité** : **P2**
- **Catégorie** : Logique métier Frontend
- **Emplacement exact** :
  - `src/components/movements/MovementFormSheet.tsx:135` vs `src/components/requests/ApprovalActions.tsx:53`, `src/components/data/QuickEntryMode.tsx:86`, `src/components/locations/TransferStockSheet.tsx:108`
  - `src/routes/app.requests.tsx:96-99` vs `src/components/requests/RequestFormSheet.tsx:133`
- **Description technique** :
  1. `MovementFormSheet` stocke des quantités négatives (`-qty`) pour les sorties (`Shipped`, `Transferred`), mais `ApprovalActions`, `QuickEntryMode` et `TransferStockSheet` stockent des quantités positives (`+qty`). Or `MovementsTable.tsx:86` et `MovementTimeline.tsx:39` affichent un badge vert `+qty` dès que `m.quantity > 0`.
  2. En mode Démo, lorsqu'un `requestor` crée une demande via `RequestFormSheet.tsx:133`, `requestedBy` est fixé à `"demo-user"`, alors que `app.requests.tsx:98` filtre « My Requests » avec `r.requestedBy === "Bob Martinez" || r.requestedBy === "Requestor"`.
- **Impact concret** : Les sorties de stock issues d'approbations de demandes ou du mode Quick Entry apparaissent comme des entrées positives (`+`), et un `requestor` ne voit jamais les demandes qu'il vient de créer.
- **Scénario de reproduction** : Passer en rôle `Requestor` en mode Démo, créer une demande dans `/app/requests`, et observer qu'elle n'apparaît pas dans « My Requests ».
- **Stratégie de correction recommandée** : Normaliser le signe des mouvements dans une fonction centrale (ou se baser sur `direction: 'in' | 'out'` / `MovementType`), et utiliser l'identifiant réel de l'utilisateur courant (`user?.id` ou l'utilisateur démo actif correspondant au rôle) dans `RequestFormSheet` et `app.requests.tsx`.
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Test fonctionnel vérifiant la création d'une demande en tant que `Requestor` et son affichage immédiat dans « My Requests ».

---

#### `STK-012` — Bugs d'interface et de navigation (`DemoWalkthrough` détruit à l'étape 1, liens `<a href>` rechargeant l'application, `StatusBadge` invalide, couleurs de graphiques `hsl(oklch(...))`)
- **Priorité** : **P2**
- **Catégorie** : Frontend UX / Design System
- **Emplacement exact** :
  - `src/components/settings/SystemSettings.tsx:92` & `src/components/onboarding/DemoWalkthrough.tsx:32-36`
  - `src/components/catalog/MovementTimeline.tsx:70-75` & `src/components/locations/LocationSummary.tsx:110, 115-121`
  - `src/components/analytics/CostByCategoryChart.tsx:13-17` & `src/components/insights/DemandForecastChart.tsx:69-98`
  - `src/components/analytics/StockSummaryCards.tsx:15` vs `StockStatusChart.tsx:15`
  - `src/components/catalog/CustomFieldsTab.tsx:57` & `src/components/suppliers/SupplierFormSheet.tsx:87-136`
- **Description technique** :
  1. `DemoWalkthrough` est monté dans `SystemSettings` (`/app/settings`) ; cliquer sur `"Show me"` à l'étape 1 navigue vers `/app/catalog` et démonte `DemoWalkthrough`.
  2. `MovementTimeline.tsx:70` et `LocationSummary.tsx:115` utilisent `<a href="/app/...">` au lieu de `<Link>`, déclenchant un rechargement complet qui détruit l'état `DemoStore` en mémoire.
  3. `LocationSummary.tsx:110` passe `item.status` (`"active"`) à `<StatusBadge>` qui attend `"in-stock" | "low-stock" | "out-of-stock"`.
  4. `CostByCategoryChart` et `DemandForecastChart` enveloppent des variables CSS `oklch(...)` dans `hsl(var(...))`.
  5. `CustomFieldsTab` n'affiche jamais les définitions de champs créées dans `CustomFieldManager`, et `SupplierFormSheet` jette les champs `paymentTerms` et `minOrderQuantity` à la soumission.
- **Impact concret** : Dégradation visible de l'expérience utilisateur, perte de la session démo au clic sur certains liens, graphiques noirs et fonctionnalités de formulaire inopérantes.
- **Scénario de correction recommandée** :
  1. Monter `DemoWalkthrough` dans `src/routes/app.tsx` (au niveau du layout `/app`) au lieu de `SystemSettings.tsx`.
  2. Remplacer les `<a href>` internes par `<Link to="...">` de `@tanstack/react-router`.
  3. Calculer le statut de stock (`in-stock`/`low-stock`/`out-of-stock`) dans `LocationSummary.tsx:110`.
  4. Utiliser `var(--primary)` / `var(--chart-2)` directement (sans `hsl(...)`) dans `CostByCategoryChart.tsx` et `DemandForecastChart.tsx`.
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Tests E2E vérifiant le parcours complet des 4 étapes de `DemoWalkthrough` et la navigation interne sans rechargement de page.

---

#### `STK-013` — Absence d'internationalisation (i18n) sur 10 des 11 routes `/app/*` et défauts RTL / Dark Mode / Accessibilité
- **Priorité** : **P2**
- **Catégorie** : i18n / RTL / Accessibilité / Design System
- **Emplacement exact** :
  - Routes `app.{catalog,movements,locations,purchase-orders,requests,suppliers,analytics,ai-insights,settings,help}.tsx` et leurs sous-composants dans `src/components/*`
  - `src/components/catalog/ItemDetailSheet.tsx:81, 101-103`
- **Description technique** : Seuls la Sidebar, le Header, la BottomNav et une partie du Dashboard utilisent `useTranslation("common")`. Tout le reste de l'application `/app/*` est codé en dur en anglais, utilise `bg-white` en dur (16 fichiers) et des classes physiques `left`/`right`, et plusieurs boutons icônes ainsi que `ItemDetailSheet` manquent d'attributs d'accessibilité (`aria-label`, `<SheetTitle>`).
- **Impact concret** : L'application reste à 90 % en anglais lorsqu'un utilisateur sélectionne le Français (`fr`) ou l'Arabe (`ar`), avec des décalages visuels en RTL et un lecteur d'écran mal renseigné.
- **Stratégie de correction recommandée** : Extraire les chaînes des modules `/app/*` dans `src/i18n/locales/{en,fr,ar}/common.json`, remplacer `bg-white` par `bg-card`, remplacer `left`/`right`/`pl`/`pr`/`ml`/`mr` par les propriétés logiques Tailwind (`start`/`end`/`ps`/`pe`/`ms`/`me`), et ajouter `<SheetTitle>` et les `aria-label` manquants.
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : Audit automatisé `axe-core` sous Playwright + vérification du changement de langue `fr` et `ar` sur chaque route `/app/*`.

---

### Priorité P3 — Dette technique, Nettoyage et Optimisations

#### `STK-014` — Désactivation globale du SSR (`ssr: false`), préchargement immédiat de 192 frames WebP et requête N+1 sur les notifications
- **Priorité** : **P3**
- **Catégorie** : Performance
- **Emplacement exact** :
  - `src/routes/*.tsx` (`ssr: false` sur les 18 routes)
  - `src/components/public/StockifyBoxScrollVideo.tsx:96-143`
  - `src/lib/repository/supabaseRepository.ts:181-184`
- **Description technique** :
  1. Toutes les routes désactivent le SSR, y compris `/`, `/login` et `/register`.
  2. `StockifyBoxScrollVideo` télécharge 192 images WebP dès `useEffect` au montage de `/` sans `IntersectionObserver`.
  3. `markAllAsRead` exécute `N` requêtes `UPDATE` au lieu d'une seule.
- **Impact concret** : Ralentissement du chargement initial sur `/` et requêtes réseau excessives.
- **Stratégie de correction recommandée** : Activer le SSR sur les routes publiques, déclencher le préchargement des 192 frames via `IntersectionObserver` (`rootMargin: "600px"`), et remplacer `markAllAsRead` par une seule requête `.update({ is_read: true }).eq("is_read", false)`.
- **Dépendances éventuelles** : Sécuriser les accès directs à `window`/`localStorage` (ex. `useOnboarding.ts:14`) avant de réactiver le SSR.
- **Test de validation requis** : Vérification du nombre de requêtes réseau au chargement initial de `/` et lors d'un `markAllAsRead`.

---

#### `STK-015` — Fichiers parasites suivis dans Git, triple fichier de verrouillage et code mort (`demoRepository.ts`)
- **Priorité** : **P3**
- **Catégorie** : Dette technique & Hygiène du dépôt
- **Emplacement exact** :
  - `scratch/fixSupabase.cjs`, `test-auth.js`, `src/lib/Visual Studio Code.lnk`
  - `package-lock.json`, `bun.lock`, `bun.lockb`
  - `src/lib/repository/demoRepository.ts:18`, `src/lib/repository/index.ts:8`, `src/lib/supabase.ts`
- **Description technique** : Le dépôt contient un raccourci Windows `.lnk` dans `src/lib/`, des scripts de bricolage (`scratch/fixSupabase.cjs`, `test-auth.js`), 3 lockfiles concurrents, un barrel dupliqué (`src/lib/supabase.ts`) et une instance `DemoStore` orpheline dans `demoRepository.ts`.
- **Impact concret** : Confusion pour les développeurs, risque de dérive des dépendances entre `npm` et `bun`, et code mort trompeur.
- **Stratégie de correction recommandée** : Choisir un seul gestionnaire de paquets, nettoyer les fichiers parasites suivis par Git, et supprimer ou connecter proprement `demoRepository.ts` à l'instance de `DemoContext`.
- **Dépendances éventuelles** : Aucune.
- **Test de validation requis** : `git status` propre et installation reproductible via `npm ci`.

---

## K. Dette technique

1. **Suppression volontaire du typage Supabase (`scratch/fixSupabase.cjs`)** : Un script Node a été utilisé pour retirer les génériques TypeScript des appels `.from(...)` dans `src/lib/supabase/*.ts` et `createClient` a été laissé sans `<Database>` afin de faire passer `tsc` malgré les divergences entre le schéma SQL et le code frontend. Cela a masqué toutes les erreurs de colonnes (`rating`, `is_active`, `type`, `order_number`, etc.) qui explosent désormais au runtime.
2. **Coexistence de deux architectures de données incompatibles** :
   - Une architecture synchrone en mémoire (`DemoStore` + `bumpVersion` + `useDemoMutation`), sur laquelle toute l'interface a été construite et testée.
   - Une ébauche d'architecture asynchrone (`SupabaseRepository` + `mapper.ts` + `useRepositoryMutation`), branchée uniquement sur 3 entités et demi (`Categories`, et partiellement `Items`, `Suppliers`, `Movements`).
3. **Mutations asynchrones appelées de manière synchrone sans `await` (`mutate` au lieu de `mutateAsync`)** :
   - Dans `app.catalog.tsx:208-226` (actions groupées), `app.catalog.tsx:393-427` (import CSV), `SupplierDeleteDialog.tsx:51-55` et `CategoryManager.tsx:75-96`, les composants appellent `mutate(...)` dans des boucles ou gestionnaires et affichent immédiatement un toast de succès ou ferment la modale sans attendre la promesse ni gérer les erreurs.
4. **Incohérence de nommage et d'identité du produit** :
   - Le code mélange l'ancien nom **"Stackwise"** (`localStorage` keys `stackwise-onboarding-complete-*` dans `useOnboarding.ts:12`, `test-plan.json`, `test-summary.md`, `lessons-learned.md`) et le nouveau nom **"Stockify"** (`stockify_tour_completed` dans `OnboardingTour.tsx:9`, `stockify_sidebar_collapsed`, `stockify:verify-token`). Notons que `useOnboarding.ts:12` et `OnboardingTour.tsx:9` n'utilisent même pas la même clé `localStorage` !

---

## L. Roadmap recommandée (7 étapes logiques)

### Étape 1 — Corrections critiques de sécurité et d'intégrité (P0/P1 immédiats)
1. Mettre à jour `@tanstack/react-start`, `@tanstack/react-router`, `vite` et corriger les vulnérabilités critiques `npm audit` (`STK-008`).
2. Faire tourner les clés Supabase exposées dans l'historique Git (`2d74b61`, `c19be5c`) et nettoyer l'historique (`STK-008`).
3. Sécuriser les fonctions `SECURITY DEFINER` (`has_role`, `create_email_verification`, `check_email_confirmed_status`) avec `SET search_path = ''`, révocation des droits `anon` sur `has_role` et consommation des tokens (`STK-010`).
4. Corriger le bug de double comptage du stock à la réception des commandes d'achat dans `app.purchase-orders.tsx:191-212` (`STK-006`).

### Étape 2 — Stabilisation de Supabase, des migrations et de l'authentification/RBAC
1. Unifier toutes les migrations SQL (`00001` à `00011` + les 4 migrations de `20260731` à `20260806`) dans `supabase/migrations/` dans un ordre chronologique strict et corriger les politiques RLS dupliquées ou manquantes (`STK-005`, `STK-010`).
2. Aligner le schéma PostgreSQL avec les besoins métier du frontend (colonnes manquantes sur `locations`, `suppliers`, `purchase_orders`, `inventory_requests`, contraintes `CHECK` et RPC transactionnelles pour les mouvements et réceptions).
3. Régénérer `src/types/database.generated.ts` et activer `createClient<Database>(...)` dans `src/lib/supabase/client.ts` (`STK-004`).
4. Corriger `RoleContext.tsx:54` (`user_id` vs `userId`), la condition de course `roleLoading` dans `src/routes/app.tsx:35`, et la transmission de `fullName` à l'inscription dans `register.tsx` (`STK-002`, `STK-009`).

### Étape 3 — Finalisation de la couche Repository et suppression des dépendances directes à `DemoStore`
1. Corriger tous les mappers dans `src/lib/repository/mapper.ts` (y compris les mappers partiels pour `update*` et la génération d'UUID côté base) (`STK-004`).
2. Étendre `InventoryRepository` (`src/lib/repository/types.ts`) pour couvrir les lignes de commandes (`purchase_order_items`), les lignes de demandes (`request_items`), la création/suppression de notifications, les champs personnalisés (`custom_field_definitions`), les profils/utilisateurs et les paramètres.
3. Connecter `useLocations`, `usePurchaseOrders`, `useRequests`, `useNotifications` et toutes les mutations de `useInventoryMutations.ts` à `InventoryRepository` (`STK-003`).
4. Remplacer tous les appels directs à `demoStore` dans `app.ai-insights.tsx`, `app.requests.tsx`, `ApprovalActions.tsx`, `CommandPalette.tsx`, `UserManagement.tsx`, `CustomFieldManager.tsx`, `ReorderDefaults.tsx` et `NotificationPreferences.tsx` par les hooks du repository (`STK-003`).

### Étape 4 — Finalisation des fonctionnalités cœur d'inventaire et de l'UI
1. Corriger les clés i18n de la Landing page publique (`src/components/public/*`) (`STK-007`).
2. Normaliser le signe des quantités de mouvements (`+` / `-`), corriger le filtre « My Requests », connecter `CustomFieldsTab` aux définitions de champs personnalisés, et persister `paymentTerms` / `minOrderQuantity` sur les fournisseurs (`STK-011`, `STK-012`).
3. Corriger `DemoWalkthrough` (montage dans `app.tsx`), les liens `<a href>` internes, le `<StatusBadge>` de `LocationSummary`, et les couleurs `oklch` des graphiques Recharts (`STK-012`).

### Étape 5 — Mise en place du modèle Multi-Tenant (Isolation par Entreprise)
1. Créer les tables `public.organizations`, `public.organization_members` et `public.organization_invitations`.
2. Ajouter `organization_id` sur toutes les tables métier et mettre à jour toutes les politiques RLS pour imposer une isolation stricte par `organization_id` (`STK-001`).
3. Ajouter un flux d'onboarding d'organisation après inscription (création d'entreprise -> attribution automatique du rôle `'admin'` sur cette organisation) et un sélecteur d'espace de travail dans l'interface.

### Étape 6 — Fonctionnalités SaaS (Invitations réelles, Plans, Quotas et Facturation)
1. Implémenter le système réel d'invitation d'utilisateurs par email dans `UserManagement.tsx` (via Edge Function Supabase + `organization_invitations`).
2. Implémenter la récupération de mot de passe (`/forgot-password`, `/reset-password`).
3. Intégrer Stripe (Checkout + Customer Portal + Webhooks) et appliquer les quotas par plan (Starter / Pro / Enterprise).

### Étape 7 — Tests, internationalisation complète, performance et mise en production
1. Mettre en place Vitest pour les tests unitaires (`mapper.ts`, `reorder-engine.ts`, `anomaly-engine.ts`, `nl-search-parser.ts`) et des tests d'intégration RLS multi-tenant.
2. Étendre la suite Playwright E2E aux parcours authentifiés complets (Catalog, Movements, Locations, PO Receiving, Requests Approval, Settings).
3. Compléter la traduction i18n (`fr`, `ar`) et les classes logiques RTL sur les 10 routes `/app/*` restantes (`STK-013`).
4. Mettre en place un pipeline CI/CD GitHub Actions (`lint`, `typecheck`, `test`, `build`, `audit`) et un monitoring d'erreurs (Sentry).

---

## M. Première prochaine étape (Action N°1 prioritaire)

### Tâche N°1 à exécuter en premier :
**Unifier les migrations SQL dans `supabase/migrations/`, aligner le schéma PostgreSQL et `src/types/database.generated.ts`, activer le typage strict `createClient<Database>()` et corriger le bug RBAC de `RoleContext.tsx` (`STK-005` + `STK-002` + fondation de `STK-004`).**

### Pourquoi cette tâche doit passer avant toutes les autres :
1. **Déblocage de l'accès authentifié** : Tant que `RoleContext.tsx:54` lit `entry.userId` (toujours `undefined`) au lieu de `entry.user_id`, **aucun utilisateur connecté ne peut dépasser le rôle `"requestor"`**, ce qui bloque l'accès à 5 routes sur 11 et désactive toutes les actions d'écriture dans l'interface.
2. **Source de vérité unique du schéma** : Tant que les 11 migrations de base restent isolées dans `docs/migrations/` hors de `supabase/migrations/` et que `createClient` dans `src/lib/supabase/client.ts:10` reste non typé, le compilateur TypeScript est aveugle aux divergences entre les mappers (`mapper.ts`) et PostgreSQL. Activer `createClient<Database>()` après unification des migrations mettra immédiatement en évidence à la compilation (`npm run typecheck`) toutes les colonnes erronées à corriger dans `mapper.ts` et `supabaseRepository.ts`.

### Critères de vérification (Definition of Done) :
1. `supabase/migrations/` contient la séquence complète et ordonnée des migrations ; `supabase db reset` s'exécute sans aucune erreur sur une base vierge.
2. `src/lib/supabase/client.ts` utilise `createClient<Database>(supabaseUrl, supabaseAnonKey, ...)` et `src/types/database.generated.ts` est à jour.
3. `RoleContext.tsx` récupère et mappe correctement `user_id` et `role` pour l'utilisateur connecté, et `src/routes/app.tsx` attend la fin de `roleLoading` avant d'appliquer `canAccessRoute`.
4. Un utilisateur authentifié ayant le rôle `admin` dans `public.user_roles` accède à `/app/dashboard`, `/app/catalog`, `/app/movements`, `/app/suppliers`, `/app/analytics`, `/app/ai-insights` et `/app/settings` avec toutes les permissions `admin` actives.

---

## N. Limites de l'audit

Conformément à la méthodologie exigée (Section 6), voici la distinction explicite entre ce qui a été vérifié :

1. **Ce qui est confirmé à 100 % à partir des fichiers du dépôt** :
   - L'intégralité des routes (`src/routes/*.tsx`), composants (`src/components/**`), contextes (`src/contexts/*.tsx`), hooks (`src/hooks/*`), repositories (`src/lib/repository/*`), services Supabase (`src/lib/supabase/*`), utilitaires (`src/lib/*`), fichiers i18n (`src/i18n/**`), styles (`src/styles.css`), configurations et migrations SQL (`docs/migrations/*` et `supabase/migrations/*`).
   - L'historique Git complet, l'état des branches et les fichiers suivis/non suivis.
2. **Ce qui a été vérifié par l'exécution de commandes non destructives** :
   - État Git et historique des commits (`git status`, `git branch`, `git log`).
   - Audit de sécurité complet de l'arbre de dépendances (`npm audit --package-lock-only --json`).
   - Constat de l'absence du dossier `node_modules/` sur le poste local empêchant l'exécution directe des binaires `tsc`, `eslint`, `vite` et `playwright` sans exécuter `npm install` (interdit par la règle de non-modification de l'environnement).
3. **Ce qui nécessite une vérification directe dans le projet Supabase distant / Cloudflare** :
   - L'état exact des tables, politiques RLS et triggers actuellement appliqués en production/staging sur l'instance distante Supabase (savoir si des migrations manuelles ont été exécutées dans le SQL Editor de Supabase sans être commitées).
   - La configuration du dashboard Supabase Auth (activation effective de *Confirm email*, URLs de redirection autorisées *Redirect URLs*, templates SMTP).
   - La rotation effective des clés API (`anon` / `service_role`) sur le projet Supabase distant suite à leur présence passée dans l'historique Git.

---

## Conclusion — Réponses directes aux 10 questions clés (Section 18)

### 1. Quelles fonctionnalités sont réellement terminées de bout en bout ?
- **En mode Démonstration (`DemoStore` en mémoire)** : Le parcours de démonstration est fonctionnel à ~90 % (Dashboard, Catalogue, Mouvements, Emplacements, Commandes d'achat [hors bug de double comptage du stock à la réception], Demandes internes [hors filtre « My Requests » pour un nouveau demandeur], Fournisseurs, Analyses, Insights IA, Notifications, Paramètres et Aide).
- **En mode Authentifié réel (UI → Hooks → Repository → Supabase → PostgreSQL)** : **Aucune fonctionnalité métier n'est 100 % fonctionnelle de bout en bout en l'état actuel** à cause du bug `RoleContext.tsx:54` (`entry.userId` vs `user_id`) qui force tous les utilisateurs connectés au rôle `"requestor"`. Si l'on corrige ce bug d'une ligne, **seul le CRUD des Catégories (`CategoryManager.tsx`) et la lecture simple du Catalogue (`useItems`)** fonctionnent réellement de bout en bout avec Supabase.

### 2. Quelles fonctionnalités semblent terminées dans l'UI mais ne le sont pas réellement ?
- **Emplacements (`/app/locations`)** : Arbre d'entrepôt complet à 5 niveaux et transfert de stock dans l'UI, mais `useLocations` renvoie `[]` hors démo, les mutations lèvent `"Not in demo mode"`, et les colonnes `type`, `address`, `is_active` n'existent pas dans `public.locations`.
- **Commandes d'achat (`/app/purchase-orders`)** : Éditeur de lignes, suggestions de stock bas, réception partielle et bon d'impression dans l'UI, mais `usePurchaseOrders` renvoie `[]` hors démo, `items: []` est codé en dur dans le mapper, et `order_number`/`total_cost` n'existent pas en base.
- **Demandes d'inventaire (`/app/requests`)** : Stepper de statut et workflow d'approbation/refus dans l'UI, mais `useRequests` renvoie `[]` hors démo et `ApprovalActions.tsx` mute directement `demoStore`.
- **Mouvements de stock (`/app/movements`)** : Formulaire et historique complets dans l'UI, mais `useCreateMovement` lève `"Not in demo mode"` hors démo et `mapper.ts` utilise des noms de colonnes (`type`, `reference`, `notes`) incompatibles avec `public.stock_movements`.
- **Insights IA (`/app/ai-insights`)** : Prévisions de demande, suggestions de réapprovisionnement et détection d'anomalies dans l'UI, mais `app.ai-insights.tsx:56-58` lit directement `demoStore` et affiche une page vide aux utilisateurs connectés.
- **Notifications (`NotificationCenter` & `NotificationPreferences`)** : Cloche animée, filtres et préférences dans l'UI, mais `useNotifications` renvoie `[]` hors démo et la sauvegarde des préférences est factice.
- **Paramètres (`Users`, `Custom Fields`, `Reorder Defaults`)** : Modale d'invitation d'utilisateur, éditeur de champs personnalisés et formulaire de seuils par défaut dans l'UI, mais tous lisent/écrivent uniquement dans `demoStore` (et `ReorderDefaults` n'est même jamais lu lors de la création d'un article).

### 3. Quelles parties dépendent encore de `DemoStore` ?
- **Hooks retournant `[]` ou échouant hors `DemoStore`** : `useLocations` (`useLocations.ts:47`), `usePurchaseOrders` (`useInventoryData.ts:333`), `useRequests` (`useInventoryData.ts:340`), `useNotifications` / `useUnreadCount` (`useNotifications.ts:13, 21`), `useAlertGenerator` (`useStockAlertGenerator.ts:14`), et les 9 mutations `useDemoMutation` de `useInventoryMutations.ts` (`Movements`, `PurchaseOrders`, `Requests`, `Locations`).
- **Routes et composants appelant `demoStore` directement** : `src/routes/app.ai-insights.tsx:56-58`, `src/routes/app.requests.tsx:138-139`, `src/components/requests/ApprovalActions.tsx:64-154`, `src/components/settings/UserManagement.tsx:26-86`, `src/components/settings/CustomFieldManager.tsx:21-64`, `src/components/settings/ReorderDefaults.tsx:12-39`, `src/components/notifications/NotificationPreferences.tsx:30-42`, `src/components/command/CommandPalette.tsx:69-81`.

### 4. Le schéma Supabase est-il cohérent avec le frontend ?
**Non.** Sur les 10 tables métier principales, seule `public.categories` est alignée avec `mapper.ts`. Les tables `suppliers`, `locations`, `stock_movements`, `purchase_orders`, `inventory_requests`, `notifications`, `profiles` et `user_roles` présentent des écarts de noms de colonnes ou des colonnes manquantes qui provoquent des erreurs SQL ou des valeurs `undefined` à l'exécution (voir le tableau complet en Section E.2).

### 5. Les politiques RLS protègent-elles réellement les données ?
**Non pour un usage SaaS multi-entreprises.** Bien que RLS soit activé sur toutes les tables pour bloquer les accès non authentifiés (`anon`), toutes les politiques `SELECT` métier autorisent `TO authenticated USING (true)` sans aucun `organization_id`/`company_id`. Tout utilisateur connecté peut lire les données de tous les autres clients, et tout `admin`/`manager` peut modifier ou supprimer les données de toute la base. De plus, la fonction `SECURITY DEFINER` `public.has_role(uuid, app_role)` est exposée au rôle `anon`.

### 6. Le projet est-il réellement multi-tenant ?
**Non, pas du tout (0 %).** Il n'existe ni table d'entreprise/organisation, ni colonne `company_id` / `organization_id` dans aucune table de la base de données, ni filtre dans les repositories ou les politiques RLS.

### 7. Quels sont les risques les plus critiques aujourd'hui ?
1. **Fuite totale de données inter-clients (`STK-001`)** due à l'absence de multi-tenancy et aux politiques RLS `USING (true)`.
2. **Blocage complet des utilisateurs authentifiés en rôle `"requestor"` (`STK-002`)** dans `RoleContext.tsx:54` et dans le trigger d'inscription `handle_new_user()`.
3. **Échec des opérations CRUD en mode authentifié (`STK-003`, `STK-004`)** sur 90 % des modules (retours `[]`, erreurs `"Not in demo mode"`, IDs non-UUID, updates `camelCase` non mappés).
4. **Migrations SQL scindées et non reproductibles (`STK-005`)** entre `docs/migrations/` et `supabase/migrations/`.
5. **Vulnérabilités critiques de dépendances (`STK-008`)** (`@tanstack/react-start` XSS CVSS 9.3, `seroval` CVSS 9.8) et exposition passée de `.env` dans l'historique Git.

### 8. Le projet peut-il être utilisé par de vrais clients dès maintenant ?
**Non, catégoriquement.** Un client réel qui crée un compte aujourd'hui :
1. Voit une Landing page dont 8 sections affichent des clés de traduction cassées (`"features.items.f1.title"`).
2. Perd son nom complet à l'inscription (`full_name = ''`).
3. Est bloqué à vie avec le rôle `"requestor"` sans accès aux paramètres, aux fournisseurs, aux mouvements ni à la création d'articles.
4. S'il contourne ce rôle, fait face à des pages vides ou à des erreurs SQL dès qu'il crée un article, un mouvement, un emplacement ou une commande, tout en partageant la même base de données que tous les autres inscrits.

### 9. Que manque-t-il pour en faire un SaaS commercialisable ?
1. **Couche Multi-Tenant complète** (`organizations`, `organization_members`, `organization_id` sur toutes les tables + politiques RLS isolées par organisation + onboarding d'entreprise).
2. **Alignement complet Schéma SQL ↔ Mappers ↔ Repositories ↔ Hooks** (suppression de tous les retours `[]` et `useDemoMutation` hors démo, transactions RPC pour les mouvements et réceptions de commandes).
3. **Gestion réelle des utilisateurs et invitations par email** (remplacement du mock `UserManagement.tsx`).
4. **Intégration de la facturation et des abonnements** (Stripe Checkout/Portal, plans, quotas).
5. **Correction des clés i18n de la Landing page et traduction des 10 routes `/app/*`** codées en dur en anglais.
6. **Tests automatisés sur les flux authentifiés et RLS**, pipeline CI/CD et monitoring d'erreurs.

### 10. Par quoi faut-il commencer immédiatement ?
Il faut commencer immédiatement par **l'Étape M (Première prochaine étape)** :
1. **Unifier les migrations SQL** (`docs/migrations/00001..00011` + `supabase/migrations/*`) dans `supabase/migrations/` et corriger le schéma SQL pour qu'il soit reproductible via `supabase db reset`.
2. **Régénérer `src/types/database.generated.ts` et activer `createClient<Database>()`** dans `src/lib/supabase/client.ts`.
3. **Corriger `RoleContext.tsx:54` (`user_id` vs `userId`) et `app.tsx:35` (`roleLoading`)** pour restaurer les droits `admin`/`manager` des utilisateurs authentifiés et réparer les mappers de `src/lib/repository/mapper.ts` et `supabaseRepository.ts`.
