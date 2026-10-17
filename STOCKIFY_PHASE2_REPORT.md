# STOCKIFY — RAPPORT DE PHASE 2 : AUDIT ET CORRECTION DE L'AUTHENTIFICATION ET DES RÔLES

**Date :** 17 octobre 2026  
**Projet :** Stockify (`C:\Projets\Stockify`)  
**Branche Git :** `feat/frontend-redesign-foundation`  
**Commit HEAD :** `8c09e8dfcb61a9179194bbeface143e48ad7083c`  
**Verdict :** **`VALIDÉE`**

---

## 1. Résumé exécutif

La Phase 2 avait pour objectif d'auditer et de fiabiliser de bout en bout la chaîne d'authentification, de résolution des rôles et de protection des routes de Stockify (`Connexion / Inscription → Session → Profil → Rôles → Autorisation → Route`), tout en préservant intégralement la refonte frontend présente dans l'arbre de travail et les migrations SQL validées en Phase 1D.

L'audit du code actuel a confirmé et corrigé **six défauts techniques** dans la gestion des sessions, des rôles et des gardes de routes :
1. **Rupture de contrat `user_id` vs `userId` (STK-002 confirmé)** : [`src/lib/supabase/userRoles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts) retournait les lignes brutes de PostgreSQL (`{ id, user_id, role }`) sans mapping, tandis que [`src/contexts/RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx) recherchait `entry.userId === userId` (`undefined === userId`), rétrogradant systématiquement **100 % des utilisateurs authentifiés** (y compris `admin` et `manager`) au rôle `requestor`. Le même écart `snake_case` / `camelCase` existait dans [`src/lib/supabase/profiles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/profiles.ts).
2. **Condition de course entre `authLoading` et `roleLoading` (Redirection prématurée et affichage furtif)** : Dans [`src/contexts/RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx), `loading` était initialisé à `false` et accusait un décalage d'un cycle de rendu après la résolution de `authLoading`. En parallèle, [`src/routes/app.tsx`](file:///c:/Projets/Stockify/src/routes/app.tsx), [`src/routes/app.settings.tsx`](file:///c:/Projets/Stockify/src/routes/app.settings.tsx), [`src/routes/app.analytics.tsx`](file:///c:/Projets/Stockify/src/routes/app.analytics.tsx) et [`src/routes/app.ai-insights.tsx`](file:///c:/Projets/Stockify/src/routes/app.ai-insights.tsx) n'attendaient pas `roleLoading` avant d'évaluer les permissions, provoquant une fausse redirection `"Access denied"` vers `/app/dashboard` lorsqu'un `admin` ou `manager` rechargeait une page protégée, et montant `<Outlet />` avant la validation des droits d'accès.
3. **Normalisation incomplète des chemins dans `canAccessRoute`** : [`src/lib/route-guard.ts`](file:///c:/Projets/Stockify/src/lib/route-guard.ts) ne déclarait pas `/app` (route index redirigeant vers `/app/dashboard`) et ne normalisait pas les barres obliques finales (`/app/dashboard/`), refusant l'accès aux rôles `manager` et `requestor`.
4. **Absence de filtrage par rôle dans la barre mobile `BottomNav`** : [`src/components/layout/BottomNav.tsx`](file:///c:/Projets/Stockify/src/components/layout/BottomNav.tsx) affichait le lien `/app/movements` aux utilisateurs `requestor` sur mobile alors que la route leur est interdite.
5. **Résilience de `AuthContext` et nettoyage à la déconnexion / connexion** : [`src/contexts/AuthContext.tsx`](file:///c:/Projets/Stockify/src/contexts/AuthContext.tsx) ne nettoyait pas l'état local (`user`, `session`) dans un bloc `finally` si `signOut()` échouait côté réseau, et une session de démonstration active (`isDemo`) pouvait persister et écraser le rôle réel si l'utilisateur se connectait ensuite via [`src/routes/login.tsx`](file:///c:/Projets/Stockify/src/routes/login.tsx).
6. **Transmission de `full_name` à l'inscription** : [`src/routes/register.tsx`](file:///c:/Projets/Stockify/src/routes/register.tsx) et [`src/lib/supabase/auth.ts`](file:///c:/Projets/Stockify/src/lib/supabase/auth.ts) ne transmettaient pas `options.data.full_name` lors de l'appel à `supabase.auth.signUp`, laissant `raw_user_meta_data->>'full_name'` vide lors de l'exécution du trigger PostgreSQL `handle_new_user()`.

Aucune modification de schéma SQL ni de migration n'a été nécessaire. Six nouvelles suites de tests Playwright E2E et unitaires ont été ajoutées dans [`e2e/auth-roles.spec.ts`](file:///c:/Projets/Stockify/e2e/auth-roles.spec.ts), portant la suite E2E de **5 à 11 tests (`11/11` réussis)**.

---

## 2. État Git initial et final

- **Branche active :** `feat/frontend-redesign-foundation`
- **Commit HEAD :** `8c09e8dfcb61a9179194bbeface143e48ad7083c`
- **Index Git (`git diff --cached`) :** Vide (`0` fichier indexé, aucun commit créé)
- **Évolution de l'arbre de travail en Phase 2 :**
  - **5 fichiers techniques (non modifiés avant la Phase 2) mis à jour pour l'authentification et le contrat de données :**
    - `src/contexts/AuthContext.tsx`
    - `src/lib/roles.ts`
    - `src/lib/supabase/auth.ts`
    - `src/lib/supabase/profiles.ts`
    - `src/lib/supabase/userRoles.ts`
  - **9 fichiers déjà modifiés dans l'arbre de travail mis à jour chirurgicalement en préservant 100 % des changements de refonte UI :**
    - `src/contexts/RoleContext.tsx`
    - `src/lib/route-guard.ts`
    - `src/routes/app.tsx`
    - `src/routes/app.settings.tsx`
    - `src/routes/app.analytics.tsx`
    - `src/routes/app.ai-insights.tsx`
    - `src/components/layout/BottomNav.tsx`
    - `src/routes/login.tsx`
    - `src/routes/register.tsx`
  - **1 nouveau fichier de tests E2E/unitaires ajouté :**
    - `e2e/auth-roles.spec.ts`
  - **Intégrité SHA-256 des autres fichiers :** Les **81 autres fichiers** du manifeste de sauvegarde Phase 0 (ainsi que `package.json`, `package-lock.json` et les 6 migrations SQL de `supabase/migrations/`) ont été vérifiés par empreinte SHA-256 et sont **100 % intacts (`0` divergence)**.

---

## 3. Architecture d'authentification constatée

### Cartographie du flux `Connexion → Session → Profil → Rôles → Autorisation → Route`

```mermaid
flowchart LR
  A["/login ou /register\n(supabase.auth)"] --> B["AuthProvider\n(session, user, authLoading)"]
  B --> C["Trigger SQL handle_new_user()\n(profiles + user_roles='requestor')"]
  B --> D["RoleProvider\n(getAllUserRoles -> resolveUserRole)"]
  D --> E["useRole / usePermissions\n(role, permissions, roleLoading)"]
  E --> F["AppLayout (/app)\n(canAccessRoute + gardes)"]
  F --> G["Routes enfants\n(/app/dashboard, /app/settings, ...)"]
```

1. **Client Supabase ([`src/lib/supabase/client.ts`](file:///c:/Projets/Stockify/src/lib/supabase/client.ts#L10-L17)) :**
   Instancie le client `@supabase/supabase-js` avec `flowType: "implicit"`, `detectSessionInUrl: true`, `persistSession: true`, `autoRefreshToken: true`.
2. **Hiérarchie des Providers ([`src/routes/__root.tsx`](file:///c:/Projets/Stockify/src/routes/__root.tsx#L100-L111)) :**
   `I18nextProvider` $\rightarrow$ `AuthProvider` $\rightarrow$ `DemoProvider` $\rightarrow$ `RoleProvider` $\rightarrow$ `ErrorBoundary` $\rightarrow$ `<Outlet />`.
3. **Gestion de session ([`src/contexts/AuthContext.tsx`](file:///c:/Projets/Stockify/src/contexts/AuthContext.tsx#L29-L108)) :**
   Expose `user`, `session`, `loading`, `signInWithEmail`, `signUp`, `signOut` via le hook [`useAuth()`](file:///c:/Projets/Stockify/src/hooks/useAuth.ts#L4-L8).
4. **Provisionnement SQL à l'inscription (`public.handle_new_user()`) :**
   Lors d'un `INSERT` dans `auth.users`, le trigger `on_auth_user_created` crée automatiquement la ligne dans `public.profiles` (`id`, `email`, `full_name`) et insère le rôle par défaut `'requestor'` dans `public.user_roles` avec `ON CONFLICT (user_id) DO NOTHING`.
5. **Résolution du rôle ([`src/contexts/RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx#L27-L123)) :**
   En mode démo (`isDemo && !user`), utilise `demoRole` (`"admin"` par défaut). En mode authentifié, appelle `getAllUserRoles()` ([`src/lib/supabase/userRoles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L31-L38)) et résout le rôle de `user.id` via `resolveUserRole()`, avec repli systématique vers `"requestor"` en cas d'absence ou d'erreur.
6. **Contrôle d'accès aux routes et actions UI :**
   - Niveau route : [`canAccessRoute(pathname, role)`](file:///c:/Projets/Stockify/src/lib/route-guard.ts#L28-L35) appliqué dans [`AppLayout` (`src/routes/app.tsx`)](file:///c:/Projets/Stockify/src/routes/app.tsx#L22-L60) et doublé dans les pages sensibles (`/app/settings`, `/app/analytics`, `/app/ai-insights`).
   - Niveau composant : [`usePermissions()` et `<PermissionGate>`](file:///c:/Projets/Stockify/src/hooks/usePermissions.tsx#L26-L45) pilotés par `role`.

---

## 4. Problèmes confirmés et causes racines

| ID | Problème confirmé dans le code | Cause racine exacte | Impact fonctionnel / sécurité |
|---|---|---|---|
| **P2-01** *(STK-002)* | Échec systématique de la lecture du rôle d'un utilisateur authentifié | `supabase.from("user_roles").select("*")` retourne `{ id, user_id, role }` (colonne SQL `user_id`), mais [`userRoles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts) retournait `data` sans transformation et [`RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx) filtrait sur `entry.userId === userId`. | `entry.userId` valait toujours `undefined` : tous les `admin` et `manager` authentifiés étaient forcés au rôle `requestor` et perdaient l'accès à Settings, Analytics, Suppliers et Movements. |
| **P2-02** | Redirection prématurée `"Access denied"` au rechargement d'une route protégée (`admin` / `manager`) | Dans [`RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx), `loading` démarrait à `false` et restait `false` pendant le cycle de rendu où `authLoading` passait à `false`. De plus, [`src/routes/app.tsx`](file:///c:/Projets/Stockify/src/routes/app.tsx), [`app.settings.tsx`](file:///c:/Projets/Stockify/src/routes/app.settings.tsx) et [`app.analytics.tsx`](file:///c:/Projets/Stockify/src/routes/app.analytics.tsx) ignoraient `roleLoading`. | Au rechargement de `/app/settings` ou `/app/analytics` par un `admin`, le garde évaluait `canAccessRoute(path, "requestor")` avant la fin de la requête `user_roles` et redirigeait l'administrateur vers `/app/dashboard`. |
| **P2-03** | Rendu furtif de `<Outlet />` sur une route non autorisée avant redirection | Dans [`src/routes/app.tsx`](file:///c:/Projets/Stockify/src/routes/app.tsx), la condition d'affichage du spinner (`if (!isDemo && (loading || !user))`) ne vérifiait ni `roleLoading` ni `canAccessRoute(location.pathname, role)`. | Un `requestor` naviguant vers `/app/movements` ou `/app/suppliers` montait brièvement la page privée avant l'exécution du `useEffect` de redirection, et `location.pathname` manquait en dépendance lors d'une transition entre deux routes refusées. |
| **P2-04** | Chemins `/app`, `/app/` et URLs avec `/` final rejetés pour `manager` et `requestor` | [`src/lib/route-guard.ts`](file:///c:/Projets/Stockify/src/lib/route-guard.ts) ne contenait pas la clé `"/app"` et ne normalisait pas les barres obliques finales avant la recherche dans `ROUTE_ACCESS`. | Un `requestor` ou `manager` accédant à `/app` ou `/app/dashboard/` tombait dans le cas par défaut (`role === "admin"`) et recevait un refus d'accès. |
| **P2-05** | Persistance potentielle du mode démo (`demoRole = "admin"`) lors d'une connexion réelle et `signOut` non protégé par `finally` | Dans [`RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx), `if (isDemo)` était évalué avant `user`, et [`login.tsx`](file:///c:/Projets/Stockify/src/routes/login.tsx) n'appelait pas `exitDemoMode()`. Dans [`AuthContext.tsx`](file:///c:/Projets/Stockify/src/contexts/AuthContext.tsx), `setUser(null)` n'était pas dans un bloc `finally`. | Un utilisateur ayant visité la démo avant de se connecter via `/login` conservait les droits `admin` de démo dans l'interface ; une erreur réseau sur `signOut()` laissait la session active côté client. |
| **P2-06** | `fullName` non transmis à Supabase Auth lors de l'inscription et `profiles.ts` non mappé | [`src/routes/register.tsx`](file:///c:/Projets/Stockify/src/routes/register.tsx) appelait `signUp(email, password)` sans `fullName`, et [`src/lib/supabase/profiles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/profiles.ts) ne convertissait pas `full_name` / `created_at` / `updated_at` vers `Profile`. | Le trigger SQL `handle_new_user()` recevait `raw_user_meta_data->>'full_name' = NULL` et créait un profil avec `full_name = ''`. |

---

## 5. Corrections réalisées, fichier par fichier

1. **[`src/lib/roles.ts`](file:///c:/Projets/Stockify/src/lib/roles.ts#L1-L86)**
   - Ajout de `VALID_USER_ROLES`, `DEFAULT_USER_ROLE = "requestor"`, `isValidUserRole(value)` et `normalizeUserRole(value, fallback)`.
   - Ajout de `resolveUserRole(entries, userId)` qui résout le rôle associé à `userId` en acceptant de façon transparente le contrat `camelCase` (`userId`) et `snake_case` (`user_id`), ignore les entrées d'autres utilisateurs, valide la valeur du rôle et retourne `"requestor"` par défaut.
   - Sécurisation de `getPermissionsForRole(role)` via `normalizeUserRole(role)` pour éviter tout `undefined` à l'exécution.

2. **[`src/lib/supabase/userRoles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L1-L97)**
   - Définition explicite de l'interface `UserRoleRow` (`{ id, user_id, userId, role }`) et du mapper [`mapUserRoleRow(row)`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L16-L25) convertissant les lignes PostgreSQL vers le contrat `UserRole` (`{ id, userId, role }`).
   - Application de `mapUserRoleRow` dans `getAll()`, `getById()`, `getByUserId()`, `create()` et `update()`, et conversion inverse `userId -> user_id` lors des écritures Supabase.

3. **[`src/lib/supabase/profiles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/profiles.ts#L1-L95)**
   - Ajout de `ProfileRow` et `mapProfileRow(row)` alignant `id` / `user_id`, `full_name` $\leftrightarrow$ `fullName`, `avatar_url` $\leftrightarrow$ `avatarUrl`, `created_at` $\leftrightarrow$ `createdAt` et `updated_at` $\leftrightarrow$ `updatedAt`.

4. **[`src/lib/supabase/auth.ts`](file:///c:/Projets/Stockify/src/lib/supabase/auth.ts#L30-L41)**
   - Extension rétrocompatible de `signUp(email, password, fullName?)` pour transmettre `options: { data: { full_name: trimmedName } }` à `supabase.auth.signUp`.

5. **[`src/contexts/AuthContext.tsx`](file:///c:/Projets/Stockify/src/contexts/AuthContext.tsx#L34-L98)**
   - Résolution initiale explicite via `supabase.auth.getSession()` avec gestion des erreurs (`catch`) garantissant que `loading` passe toujours à `false` même en cas de jeton local corrompu.
   - Protection de `handleSignOut` par un bloc `try ... finally` garantissant la remise à `null` de `user` et `session` côté client même si la requête réseau `signOut` échoue.

6. **[`src/contexts/RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx#L27-L123)**
   - Calcul de `isDemoActive = isDemo && !user` et verrouillage de `setDemoRole` lorsqu'un utilisateur réel est connecté (`if (!isDemo || user) return`).
   - Suivi de `resolvedUserId` pour calculer de manière synchrone `effectiveLoading = isDemoActive ? false : authLoading || (Boolean(user?.id) && (loading || resolvedUserId !== user?.id))`, éliminant tout battement d'un cycle de rendu entre la fin de `authLoading` et le début de `roleLoading`.
   - Comportement *fail-closed* strict : tant que `effectiveLoading` est `true`, ou si `!user?.id`, ou si `getAllUserRoles()` échoue, `effectiveRole` vaut `"requestor"`.

7. **[`src/lib/route-guard.ts`](file:///c:/Projets/Stockify/src/lib/route-guard.ts#L1-L36)**
   - Ajout de `"/app": ["admin", "manager", "requestor"]` dans `ROUTE_ACCESS`.
   - Ajout de `normalizeRoutePath(path)` (suppression des paramètres de requête/hash et de la barre oblique finale) et validation de `isValidUserRole(role)` dans `canAccessRoute`.

8. **[`src/routes/app.tsx`](file:///c:/Projets/Stockify/src/routes/app.tsx#L22-L60)**
   - Attente conjointe de `authLoading` et `roleLoading` (`isAuthOrRoleLoading = !isDemo && (authLoading || (Boolean(user) && roleLoading))`) avant toute évaluation de `canAccessRoute` ou redirection.
   - Blocage du rendu de `<Outlet />` tant que `isAuthOrRoleLoading`, `(!isDemo && !user)` ou `!hasRouteAccess` est vrai, empêchant tout affichage furtif d'écran privé non autorisé.

9. **[`src/routes/app.settings.tsx`](file:///c:/Projets/Stockify/src/routes/app.settings.tsx#L20-L33), [`src/routes/app.analytics.tsx`](file:///c:/Projets/Stockify/src/routes/app.analytics.tsx#L32-L42), [`src/routes/app.ai-insights.tsx`](file:///c:/Projets/Stockify/src/routes/app.ai-insights.tsx#L41-L45)**
   - Prise en compte de `roleLoading` (via `useRole()`) dans les gardes internes de ces trois pages afin d'éviter toute redirection ou affichage d'erreur prématuré pendant le chargement du rôle.

10. **[`src/components/layout/BottomNav.tsx`](file:///c:/Projets/Stockify/src/components/layout/BottomNav.tsx#L17-L28)**
    - Filtrage de `NAV_ITEMS` par `canAccessRoute(item.href, role)` pour masquer `/app/movements` aux utilisateurs `requestor` sur mobile, en cohérence avec `Sidebar.tsx`.

11. **[`src/routes/login.tsx`](file:///c:/Projets/Stockify/src/routes/login.tsx#L31-L55) et [`src/routes/register.tsx`](file:///c:/Projets/Stockify/src/routes/register.tsx#L87-L90)**
    - Dans `login.tsx` : appel automatique à `exitDemoMode()` si `isDemo` était actif lors d'une connexion réelle.
    - Dans `register.tsx` : passage de `fullName` à `signUp(email, password, fullName)`.

---

## 6. Tests ajoutés et résultats

Le fichier [`e2e/auth-roles.spec.ts`](file:///c:/Projets/Stockify/e2e/auth-roles.spec.ts) a été créé et exécuté via Playwright (`npx playwright test`). Il couvre l'intégralité des **10 scénarios obligatoires** de l'Étape E en combinant des assertions unitaires directes sur les fonctions de contrat/garde et des tests E2E navigateur avec interception réseau réaliste des endpoints Supabase Auth (`/auth/v1/token`, `/auth/v1/user`, `/auth/v1/logout`) et PostgREST (`/rest/v1/user_roles` renvoyant des lignes au format PostgreSQL `{ id, user_id, role }`) :

| # | Scénario obligatoire (Étape E) | Test correspondant dans `e2e/auth-roles.spec.ts` | Statut |
|---:|---|---|---:|
| **1** | Session absente : route privée inaccessible | `unauthenticated session cannot access private routes` (`/app/settings` et `/app/dashboard` $\rightarrow$ `/`) | **PASS** |
| **2** | Session valide : route privée accessible | `authenticated admin session resolves snake_case user_id role...` (connexion `/login` $\rightarrow$ `/app/dashboard`) | **PASS** |
| **3** | Chargement en cours : aucune redirection prématurée | `delayed role loading does not cause premature access-denied redirect for authorized admin` (délai de `600 ms` sur `/rest/v1/user_roles` lors d'un accès direct à `/app/settings`) | **PASS** |
| **4** | Rôle requis absent : accès refusé | `authenticated user without required role is denied access to restricted routes` (`requestor` bloqué sur `/app/settings` et `/app/analytics`) | **PASS** |
| **5** | Rôle requis présent : accès autorisé | `authenticated admin session...` (`admin` accède à `/app/settings`) + contrat `canAccessRoute` pour `admin` / `manager` / `requestor` | **PASS** |
| **6** | Erreur lors de la lecture des rôles : aucun accès privilégié accordé | `error when reading user_roles fails closed to requestor and grants no privileged access` (HTTP 500 sur `/rest/v1/user_roles` $\rightarrow$ repli sur `requestor`, lien Settings masqué et routes `/app/settings` & `/app/analytics` refusées) | **PASS** |
| **7** | Rechargement de page avec une session valide | `authenticated admin session...` (`await page.reload()` sur `/app/settings` conserve la session et le rôle `admin` sans fausse redirection) | **PASS** |
| **8** | Déconnexion : les pages privées ne restent pas accessibles | `authenticated admin session...` (clic sur `User menu -> Log out` redirige vers `/`, puis `/app/dashboard` redirige vers `/`) | **PASS** |
| **9** | Contrat `user_id`/`userId` cohérent | `unit contract: user_id/userId resolution, role normalization, and route guard matrix` + résolution E2E sur payload PostgREST `user_id` | **PASS** |
| **10** | Navigation vers une route protégée avec un utilisateur authentifié mais insuffisamment autorisé | `authenticated user without required role is denied access to restricted routes` (navigation vers `/app/settings` et `/app/analytics` bloquée et redirigée vers `/app/dashboard`) | **PASS** |

---

## 7. Résultats des quatre commandes de non-régression

Toutes les commandes de vérification ont été exécutées et comparées à la référence de la Phase 1D :

| Commande | Référence Phase 1D | Résultat Phase 2 | Code de sortie |
|---|---|---|---:|
| `npm run typecheck` (`tsc --noEmit`) | `0` erreur | **PASS** — `0` erreur TypeScript | `0` |
| `npm run lint` (`eslint .`) | `0` erreur, `10` warnings préexistants | **PASS** — `0` erreur, `10` warnings préexistants (aucun nouveau warning) | `0` |
| `npm run build` (`vite build`) | Client + SSR réussis | **PASS** — Build client (3671 modules) + build SSR (3733 modules) réussis | `0` |
| `npm run test:e2e` (`playwright test`) | `5/5` tests réussis | **PASS** — **`11/11` tests réussis** (`5` tests existants + `6` nouveaux tests dans `e2e/auth-roles.spec.ts`) | `0` |

---

## 8. Points de sécurité vérifiés et limites restantes

### Points de sécurité vérifiés (Étape D)

1. **Attribution du rôle par défaut (`handle_new_user()`) :**
   - Confirmé dans les migrations validées (`20260524000000`, `20260804`, `20260805`, `20260807000000`) : tout nouvel utilisateur créé dans `auth.users` reçoit exclusivement le rôle `'requestor'` dans `public.user_roles` via `ON CONFLICT (user_id) DO NOTHING`.
   - Aucune valeur fournie par le client (`raw_user_meta_data`) n'est utilisée pour déterminer le rôle SQL.
2. **Impossibilité d'auto-promotion de rôle :**
   - Côté PostgreSQL : les politiques RLS sur `public.user_roles` (`INSERT`, `UPDATE`, `DELETE`) exigent toutes `public.has_role(auth.uid(), 'admin')`, et la contrainte `user_roles_user_id_key UNIQUE (user_id)` empêche l'accumulation de rôles multiples.
   - Côté Frontend : `setDemoRole` dans `RoleContext.tsx` est désormais inopérant dès qu'un utilisateur réel est authentifié (`if (!isDemo || user) return`), et tout échec de lecture de `user_roles` replie l'utilisateur sur `"requestor"` (*fail-closed*).
3. **Indépendance vis-à-vis du contrôle frontend :**
   - Les gardes de routes (`canAccessRoute`, `AppLayout`) et de composants (`PermissionGate`) assurent la cohérence de l'expérience utilisateur, tandis que l'autorisation réelle sur les données demeure garantie par les 49 politiques RLS PostgreSQL validées en Phase 1D.

### Limites restantes (Périmètre des phases suivantes)

1. **Composant `UserManagement.tsx` encore branché sur `DemoStore` (STK-003/STK-004) :**
   Dans [`src/components/settings/UserManagement.tsx`](file:///c:/Projets/Stockify/src/components/settings/UserManagement.tsx#L25-L31), la liste et la modification des utilisateurs utilisent encore `demoStore?.getUsers()`. Conformément au périmètre de la Phase 2 (Section 7 : *"N'ajoute pas de mécanisme d'administration ou de promotion de rôle s'il n'existe pas déjà"*), la connexion des composants métier encore liés à `DemoStore` relève de la phase dédiée aux repositories/hooks métier et au modèle multi-tenant.
2. **Absence d'isolation multi-tenant (`company_id` / `organization_id`) :**
   Dans le schéma SQL actuel, tous les utilisateurs authentifiés partagent le même espace global et tout nouvel inscrit reçoit `requestor` sans création d'organisation. Ce point fait l'objet de la phase d'architecture multi-tenant.
3. **Tests E2E avec mock HTTP Supabase vs instance Supabase Cloud distante :**
   Les 11 tests E2E Playwright valident l'intégralité du code client (`@supabase/supabase-js`, `AuthContext`, `RoleContext`, `userRoles.ts`, `route-guard.ts`, `AppLayout`) via l'interception réseau des endpoints `/auth/v1/*` et `/rest/v1/*` sans dépendre ni polluer d'environnement distant.

---

## 9. Modifications de schéma éventuelles

**Aucune modification de schéma SQL ni de migration n'a été nécessaire.**  
Les 6 migrations de `supabase/migrations/` validées en Phase 1D (notamment `handle_new_user()`, `has_role()`, la contrainte `user_roles_user_id_key UNIQUE (user_id)` et les politiques RLS de `public.user_roles` et `public.profiles`) sont complètes, cohérentes et sécurisées pour le périmètre de la Phase 2.

---

## 10. Liste des risques et recommandations pour la phase suivante

1. **Transition vers le modèle multi-tenant (Phase 3) :**
   - Actuellement, `handle_new_user()` attribue `requestor` à tout nouvel inscrit, ce qui est sûr dans un espace unique mais empêche le fondateur d'une nouvelle entreprise d'administrer son propre espace. Lors de la mise en place des organisations (`companies` / `company_members`), le flux d'onboarding devra distinguer la création d'une nouvelle entreprise (où le créateur devient `admin` de **son** entreprise uniquement) de l'invitation d'un collaborateur (`requestor` ou `manager` au sein de cette entreprise).
2. **Requête `getAllUserRoles()` vs filtrage par utilisateur :**
   - `RoleContext` utilise `getAllUserRoles()` (`SELECT * FROM public.user_roles`) et résout le rôle de `user.id` via `resolveUserRole(userRoles, userId)`. Pour un `requestor` ou `manager`, RLS ne retourne que sa propre ligne ; pour un `admin`, RLS retourne les rôles de tous les utilisateurs et `resolveUserRole` sélectionne la ligne correspondant à `user.id`. La fonction `getByUserId(userId)` a également été ajoutée dans [`src/lib/supabase/userRoles.ts`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L40-L49) pour permettre un ciblage direct lors de la future refonte multi-tenant.
3. **Migration des modules encore liés à `DemoStore` (STK-003 / STK-004) :**
   - Plusieurs pages et composants (`UserManagement`, `AiInsightsPage`, `RequestsPage`, `Locations`, `Notifications`, etc.) lisent encore directement `demoStore` lorsqu'un utilisateur est authentifié hors mode démo. Ils devront être raccordés à Supabase dans la phase dédiée à la couche de données.

---

## 11. Verdict

### **`VALIDÉE`**

L'authentification, la gestion de session, le contrat de données `user_id`/`userId`, le cycle de chargement `authLoading`/`roleLoading` et les gardes de routes par rôle sont corrigés, vérifiés sans régression (`typecheck`, `lint`, `build`, `11/11` tests E2E) et 100 % des modifications frontend préexistantes ont été préservées.
