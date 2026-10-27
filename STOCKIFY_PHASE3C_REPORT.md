# STOCKIFY — RAPPORT DE LA PHASE 3C : ORGANIZATION SERVICE, CONTEXT ET ONBOARDING

- **Date** : 18 octobre 2026
- **Branche** : `feat/frontend-redesign-foundation`
- **Commit de base (`HEAD`)** : `d5a1c9c`
- **Périmètre** : Service frontend des organisations, `OrganizationContext`, intégration de `RoleContext` avec `organization_members`, parcours d'onboarding `/app/onboarding`, gardes de navigation multi-tenant `/app/*`, sélecteur d'organisation active et tests E2E Playwright.

---

## 1. Résumé exécutif

La Phase 3C connecte l'authentification Supabase et le routeur TanStack Start/Router à la fondation SQL multi-tenant introduite en Phase 3B (`20261018000000_multi_tenant_organizations.sql`), sans toucher aux repositories métier (`supabaseRepository.ts`, `mapper.ts`) réservés à la Phase 3D.

Les garanties suivantes sont désormais appliquées côté frontend en complément du RLS PostgreSQL :
1. **Source de vérité unique des rôles** : En mode authentifié, `RoleContext` et `usePermissions` résolvent exclusivement le rôle depuis l'appartenance active (`organization_members.role` + `status = 'active'`) de l'organisation active dans `OrganizationContext`. La table historique `public.user_roles` n'est plus interrogée par `RoleContext` et ne peut en aucun cas accorder d'accès métier.
2. **Comportement *fail-closed* strict** :
   - Tant que `AuthContext` ou `OrganizationContext` charge ou change d'utilisateur (`resolvedUserId !== user.id`), aucune route métier ni aucun enfant `<Outlet />` n'est rendu.
   - Si l'utilisateur authentifié possède `0` appartenance active, toutes ses permissions sont verrouillées (`NO_ORG_PERMISSIONS`, toutes à `false`) et toute navigation vers `/app/*` est redirigée vers `/app/onboarding`.
   - Si le chargement des appartenances échoue (erreur réseau/RLS/SQL), l'application bascule sur un écran d'erreur explicite (`organization-error-screen`) avec actions **Réessayer** et **Se déconnecter**, sans exposer les routes ou menus métier.
3. **Onboarding atomique et sécurisé (`/app/onboarding`)** :
   - **Création d'entreprise** : appelle le RPC atomique `public.create_organization_with_admin(p_name, p_slug)`, recharge les appartenances, sélectionne la nouvelle organisation comme active (`admin`) et redirige vers `/app/dashboard`.
   - **Acceptation d'invitation** : calcule côté client le condensat SHA-256 hexadécimal (64 caractères minuscules) du jeton brut via Web Crypto (`crypto.subtle.digest`) avant d'appeler `public.accept_organization_invitation(p_token_hash)`. Le jeton brut n'est jamais journalisé et aucune acceptation par `organization_id` n'est possible.
4. **Validation résultats** :
   - `npm run typecheck` : **0 erreur**
   - `npm run lint` : **0 erreur** (11 warnings `react-refresh/only-export-components`)
   - `npm run build` : **Réussi** (client + SSR)
   - `npm run test:e2e` : **16/16 tests réussis** (dont 5 nouveaux tests multi-tenant dans `e2e/organization-onboarding.spec.ts` et 6 tests d'authentification/rôles dans `e2e/auth-roles.spec.ts`).

---

## 2. Architecture créée et modifiée

### 2.1. `OrganizationService` (`src/lib/organizations.ts` & `src/lib/supabase/organizations.ts`)

L'architecture sépare les fonctions pures de contrat/mapping (`src/lib/organizations.ts`, directement importables dans les tests unitaires et E2E sans dépendance d'environnement Vite) et les appels Supabase (`src/lib/supabase/organizations.ts`) :

- **Mapping `snake_case` -> `camelCase`** :
  - `mapOrganizationRow` convertit les lignes `public.organizations` (`id`, `name`, `slug`, `created_by`, `created_at`, `updated_at`) vers `Organization`.
  - `mapOrganizationMembershipRow` convertit les lignes `public.organization_members` (avec relation imbriquée `organizations`) vers `OrganizationMembership`, en normalisant le rôle (`admin`, `manager`, `requestor`) et le statut (`active`, `inactive`).
- **Résolution déterministe de l'organisation active (`resolveActiveOrganizationSelection`)** :
  - Filtre uniquement les appartenances ayant `status === "active"` et une organisation valide.
  - Si `preferredActiveOrganizationId` (issu de `profiles.active_organization_id`) correspond à une appartenance active, cette organisation est retenue.
  - Si `preferredActiveOrganizationId` pointe vers une organisation étrangère ou un membre `inactive`, il est rejeté (`rejectedPreferredOrgId = true`, `needsProfileSync = true`) et le service sélectionne la première appartenance active (ou `null` si aucune).
- **Opérations Supabase (`src/lib/supabase/organizations.ts`)** :
  - `getUserOrganizationMemberships(userId)` : interroge `public.organization_members` filtré sur `user_id` et `status = 'active'` avec jointure `organizations (...)`.
  - `getActiveOrganizationIdFromProfile(userId)` : lit `profiles.active_organization_id`.
  - `setActiveOrganizationInProfile(userId, organizationId, knownActiveMemberships?)` : vérifie l'appartenance active avant tout `UPDATE public.profiles SET active_organization_id = ...`.
  - `createOrganizationWithAdmin(name, slug?)` : invoque `supabase.rpc("create_organization_with_admin", { p_name, p_slug })`.
  - `acceptOrganizationInvitation(rawToken)` : hache `rawToken` via `hashInvitationToken(rawToken)` (SHA-256 hex 64 chars) et invoque `supabase.rpc("accept_organization_invitation", { p_token_hash })`.
- **Gestion structurée des erreurs (`OrganizationServiceError` & `mapSupabaseOrgError`)** :
  - Traduit les erreurs PostgreSQL/PostgREST et les exceptions des RPC (`invalid_organization_name`, `organization_slug_taken`, `invalid_invitation_token`, `invitation_not_found`, `invitation_not_pending`, `invitation_expired`, `invitation_email_mismatch`, `membership_not_active`, `unauthenticated`, `forbidden`, `network`, `sql`, `unknown`).

### 2.2. `OrganizationContext` (`src/contexts/OrganizationContext.tsx` & `src/hooks/useOrganization.ts`)

- Fournit à l'arbre React (`__root.tsx`) :
  - `organizations`, `memberships`
  - `activeOrganizationId`, `activeOrganization`, `activeMembershipRole`
  - `loading`, `initialized`, `error`, `errorCode`
  - `refreshOrganizations()`, `switchOrganization(organizationId)`, `createOrganization({ name, slug })`, `acceptInvitation(rawToken)`
- **Protection synchrone contre les fuites d'état inter-sessions** :
  - Suit `resolvedUserId` et maintient `effectiveLoading = true` tant que `resolvedUserId !== currentUserId`.
  - En cas d'erreur de chargement, réinitialise immédiatement `organizations = []`, `memberships = []`, `activeOrganization = null`, `activeMembershipRole = null` (*fail-closed*).
- **Compatibilité Mode Démo** :
  - Lorsque `isDemo && !user`, expose une organisation de démonstration isolée (`Acme Demo Workspace`) sans requête réseau Supabase.

### 2.3. `RoleContext` & `usePermissions` (`src/contexts/RoleContext.tsx`, `src/lib/roles.ts`, `src/hooks/usePermissions.tsx`)

- `RoleContext` consomme désormais `useOrganization()` :
  - Expose `membershipRole: UserRoleType | null` (rôle exact dans l'organisation active, ou `null` sans organisation active) et `hasActiveOrganization: boolean`.
  - Expose `role: UserRoleType` (égal à `membershipRole` lorsqu'une organisation active est présente, ou `"requestor"` par défaut pour l'affichage UI).
  - Calcule `permissions` via `getPermissionsForMembershipRole(membershipRole)` : retourne `NO_ORG_PERMISSIONS` (toutes les permissions à `false`) lorsque `membershipRole` est `null`.
- `usePermissions().can(action)` retourne systématiquement `false` si `loading === true` ou `hasActiveOrganization === false`, et est mémorisé avec `useCallback`.

### 2.4. Parcours d'onboarding (`/app/onboarding` — `src/routes/app.onboarding.tsx`)

- Route dédiée `/app/onboarding` (rendue sans `Sidebar` ni `Header` métier) proposant deux onglets :
  1. **Créer une entreprise** (`create-organization-form`) : saisie du nom (2–120 caractères) et de l'identifiant URL (`slug` optionnel avec prévisualisation automatique via `slugifyOrganizationName`).
  2. **Rejoindre avec une invitation** (`accept-invitation-form`) : saisie du jeton d'invitation brut (ou pré-remplissage automatique depuis `?invite=` / `?token=`), hachage SHA-256 côté client et appel du RPC `accept_organization_invitation`.
- Inclut le sélecteur de langue (`en`, `fr`, `ar` avec support RTL) et un bouton de déconnexion (`onboarding-signout`).

### 2.5. Gardes de routes et sélecteur d'organisation (`src/lib/route-guard.ts`, `src/routes/app.tsx`, `src/components/layout/Header.tsx`)

- **Machine à états pure `resolveAppNavigationGuard` (`src/lib/route-guard.ts`)** :
  1. `isLoading === true` -> `status: "loading"` (spinner plein écran).
  2. `!isDemo && !isAuthenticated` -> `status: "redirect_unauthenticated"`, `redirectTo: "/"`.
  3. `!isDemo && hasOrgError` -> sur `/app/dashboard`, `status: "org_error"` (écran `organization-error-screen`) ; sur toute autre route `/app/*`, redirige d'abord vers `/app/dashboard`.
  4. `!isDemo && !hasActiveOrganization` -> sur `/app/onboarding`, `status: "onboarding"` ; sur toute autre route `/app/*`, `status: "redirect_to_onboarding"`, `redirectTo: "/app/onboarding"`.
  5. `hasActiveOrganization && pathname === "/app/onboarding"` -> `status: "redirect_onboarding_to_dashboard"`, `redirectTo: "/app/dashboard"`.
  6. `!canAccessRoute(pathname, role)` -> `status: "redirect_access_denied"`, `redirectTo: "/app/dashboard"`.
  7. Sinon -> `status: "allow"`, rendu du shell applicatif et de `<Outlet />`.
- **Synchronisation avec les routes résolues (`useChildMatches` dans `src/routes/app.tsx`)** :
  - Évalue `resolveAppNavigationGuard` sur le `pathname` du match enfant effectivement engagé dans `<Outlet />` (`childMatches[0]?.pathname ?? location.pathname`), garantissant qu'aucune page restreinte (ex. `SettingsPage`) n'est montée pendant une transition asynchrone vers `/app/onboarding` ou `/app/dashboard`.
- **Indicateur et sélecteur d'organisation (`src/components/layout/Header.tsx`)** :
  - Affiche le badge `active-org-badge` lorsque l'utilisateur appartient à une seule organisation, ou le menu déroulant `org-switcher` lorsqu'il appartient à plusieurs organisations actives, permettant de basculer d'organisation avec mise à jour de `profiles.active_organization_id` et recalcul immédiat du rôle et des permissions.

---

## 3. Liste des fichiers créés et modifiés

### Fichiers créés (6)
| Fichier | Rôle |
|---|---|
| `src/lib/organizations.ts` | Contrats TypeScript, mapping `snake_case`/`camelCase`, sélection déterministe d'organisation active, hachage SHA-256 (`hashInvitationToken`), `slugifyOrganizationName`, `OrganizationServiceError` et `mapSupabaseOrgError`. |
| `src/lib/supabase/organizations.ts` | Requêtes Supabase (`organization_members`, `organizations`, `profiles.active_organization_id`) et appels RPC (`create_organization_with_admin`, `accept_organization_invitation`). |
| `src/contexts/OrganizationContext.tsx` | Provider React gérant le cycle de vie des appartenances, l'organisation active, le changement d'organisation et les actions d'onboarding. |
| `src/hooks/useOrganization.ts` | Hook d'accès typé à `OrganizationContext`. |
| `src/routes/app.onboarding.tsx` | Page d'onboarding `/app/onboarding` (création d'organisation et acceptation d'invitation par jeton). |
| `e2e/organization-onboarding.spec.ts` | Suite de tests unitaires et E2E Playwright couvrant les contrats multi-tenant, l'onboarding, les invitations, le changement d'organisation et le mode *fail-closed*. |

### Fichiers modifiés (17)
| Fichier | Modification |
|---|---|
| `src/types/database.generated.ts` | Ajout des tables `organizations`, `organization_members`, `organization_invitations`, de `profiles.active_organization_id`, des colonnes `organization_id`, des enums et des signatures RPC multi-tenant. |
| `src/lib/supabase/profiles.ts` | Ajout de `activeOrganizationId` / `active_organization_id` sur `Profile` et `mapProfile`. |
| `src/lib/roles.ts` | Ajout de `NO_ORG_PERMISSIONS` et `getPermissionsForMembershipRole(role)`. |
| `src/contexts/RoleContext.tsx` | Résolution du rôle depuis `OrganizationContext` (`activeMembershipRole`), suppression de la dépendance à `public.user_roles`, exposition de `membershipRole` et `hasActiveOrganization`. |
| `src/hooks/usePermissions.tsx` | Verrouillage *fail-closed* lorsque `!hasActiveOrganization` et mémorisation de `can` via `useCallback`. |
| `src/lib/route-guard.ts` | Ajout de `/app/onboarding`, `isOnboardingRoute` et de la machine à états `resolveAppNavigationGuard`. |
| `src/routes/__root.tsx` | Insertion de `<OrganizationProvider>` autour de `<RoleProvider>`. |
| `src/routes/app.tsx` | Intégration de `resolveAppNavigationGuard`, `useChildMatches`, écran d'erreur *fail-closed* `organization-error-screen` et rendu dédié pour `/app/onboarding`. |
| `src/components/layout/Header.tsx` | Ajout de `active-org-badge` et du sélecteur multi-organisations `org-switcher`. |
| `src/routeTree.gen.ts` | Régénération automatique de l'arbre de routes TanStack incluant `/app/onboarding`. |
| `src/i18n/locales/en/auth.json` | Clés de traduction `onboarding.*` (anglais). |
| `src/i18n/locales/fr/auth.json` | Clés de traduction `onboarding.*` (français). |
| `src/i18n/locales/ar/auth.json` | Clés de traduction `onboarding.*` (arabe). |
| `src/i18n/locales/en/common.json` | Clés `navigation.switchOrganization`, `organizationLoadError*`, `retryLoadingOrganization`. |
| `src/i18n/locales/fr/common.json` | Clés `navigation.switchOrganization`, `organizationLoadError*`, `retryLoadingOrganization`. |
| `src/i18n/locales/ar/common.json` | Clés `navigation.switchOrganization`, `organizationLoadError*`, `retryLoadingOrganization`. |
| `e2e/auth-roles.spec.ts` | Prise en compte des endpoints `organization_members` et `profiles` dans le mock d'authentification E2E. |

---

## 4. Scénarios multi-tenant testés

### 4.1. Tests de contrat unitaires (`e2e/organization-onboarding.spec.ts` & `e2e/auth-roles.spec.ts`)
1. Mapping `snake_case` -> `camelCase` de `organizations` et `organization_members` (`mapOrganizationRow`, `mapOrganizationMembershipRow`).
2. Sélection d'organisation active valide selon `profiles.active_organization_id` (`resolveActiveOrganizationSelection`).
3. Rejet d'un `active_organization_id` appartenant à une organisation étrangère non rejointe ou à une appartenance `inactive`, avec bascule automatique sur la première organisation active et indicateur `needsProfileSync = true`.
4. Permissions *fail-closed* (`getPermissionsForMembershipRole(null)` -> toutes les permissions à `false`).
5. Hachage SHA-256 d'un jeton d'invitation brut (`hashInvitationToken`) produisant exactement 64 caractères hexadécimaux minuscules sans exposer le jeton brut.
6. Mapping déterministe des codes d'erreur RPC (`invitation_expired`, `invitation_not_pending`, `invitation_email_mismatch`, `organization_slug_taken`).
7. Matrice d'états de `resolveAppNavigationGuard` (0 organisation -> `/app/onboarding`, organisation active sur `/app/onboarding` -> `/app/dashboard`).

### 4.2. Scénarios E2E Playwright (`e2e/organization-onboarding.spec.ts` & `e2e/auth-roles.spec.ts`)
1. **Utilisateur authentifié avec `0` organisation (même avec `user_roles = admin` historique)** :
   - Redirigé automatiquement vers `/app/onboarding` après connexion.
   - Toute tentative d'accès direct à `/app/settings`, `/app/analytics` ou `/app/catalog` est bloquée et redirigée vers `/app/onboarding`.
   - Création d'organisation via le formulaire -> appel vérifié à `POST /rest/v1/rpc/create_organization_with_admin` -> rôle `admin` activé -> redirection vers `/app/dashboard` -> accès débloqué à `/app/settings` -> retour sur `/app/onboarding` redirigé vers `/app/dashboard`.
2. **Onboarding par invitation et sécurité du jeton** :
   - Jeton expiré -> erreur explicite `invitation_expired`, maintien sur `/app/onboarding`.
   - Jeton déjà utilisé/révoqué -> erreur explicite `invitation_not_pending`.
   - Jeton destiné à un autre email -> erreur explicite `invitation_email_mismatch`, accès à `/app/dashboard` refusé.
   - Jeton valide (`manager`) -> vérification que `p_token_hash` envoyé au RPC `accept_organization_invitation` est bien le SHA-256 hexadécimal de 64 caractères -> organisation active définie -> accès autorisé à `/app/analytics` et `/app/movements`, accès refusé à `/app/settings`.
3. **Utilisateur membre de 2 organisations avec rôles distincts (`Alpha Corp` en `admin`, `Beta Logistics` en `requestor`)** :
   - Accède à `/app/settings` dans `Alpha Corp`.
   - Bascule vers `Beta Logistics` via le sélecteur `org-switcher` dans l'en-tête -> `PATCH /rest/v1/profiles` met à jour `active_organization_id` -> redirection immédiate hors de `/app/settings` vers `/app/dashboard`, disparition du lien `Settings`, et blocage de `/app/analytics`.
4. **Erreur de chargement des organisations (*fail-closed*) et reprise** :
   - Lorsque `GET /rest/v1/organization_members` retourne HTTP `500`, `/app/settings` redirige vers `/app/dashboard` et affiche `organization-error-screen` sans menu ni contenu métier.
   - Le clic sur `org-error-retry` après rétablissement du service recharge l'organisation et restaure l'accès.
5. **Non-régression Mode Démo et Authentification** :
   - Navigation démo, catalogue démo, persistance au rechargement (`page.reload()`), chargement retardé (`roleDelayMs: 600`) et déconnexion.

---

## 5. Résultats de vérification (`typecheck`, `lint`, `build`, `test:e2e`)

| Commande | Statut | Détails |
|---|---|---|
| `npm run typecheck` | **RÉUSSI** | `tsc --noEmit` — 0 erreur TypeScript. |
| `npm run lint` | **RÉUSSI** | `eslint .` — 0 erreur, 11 warnings `react-refresh/only-export-components`. |
| `npm run build` | **RÉUSSI** | Build client (`22.56s`) + Build SSR (`19.74s`) réussis, chunk `app.onboarding` généré. |
| `npm run test:e2e` | **RÉUSSI (16/16)** | `auth-roles.spec.ts` (6/6), `organization-onboarding.spec.ts` (5/5), `navigation.spec.ts` (4/4), `catalog.spec.ts` (1/1) — `16 passed (26.6s)`. |

---

## 6. Risques restants et préparation de la Phase 3D

1. **Propagation de `activeOrganizationId` dans les repositories et mutations métier (Phase 3D)** :
   - Bien que PostgreSQL applique désormais les politiques RLS basées sur `is_org_member(organization_id)` et `has_org_role(organization_id, ...)`, les modules de `src/lib/supabase/*` (`items.ts`, `categories.ts`, `suppliers.ts`, `stockMovements.ts`, `locations.ts`, `purchaseOrders.ts`, `inventoryRequests.ts`, etc.) et `src/lib/repository/supabaseRepository.ts` doivent être mis à jour en Phase 3D pour :
     - filtrer explicitement les lectures par `.eq("organization_id", activeOrganizationId)` ;
     - renseigner `organization_id: activeOrganizationId` lors des insertions (`INSERT`) ;
     - invalider/recharger les données des hooks métier (`useInventoryData`, `useLocations`, `useNotifications`, etc.) lors d'un `switchOrganization`.
2. **Gestion des membres et des invitations dans `/app/settings` (Phase 3D / 3E)** :
   - Le composant `UserManagement.tsx` dans `/app/settings` lit encore les profils/rôles selon l'ancien contrat et devra être connecté à `organization_members` et au RPC `create_organization_invitation` afin de permettre aux administrateurs d'inviter des membres et de gérer leurs rôles au sein de l'organisation active.
