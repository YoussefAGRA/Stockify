# STOCKIFY — RAPPORT DE PHASE 3B : IMPLÉMENTATION SQL MULTI-TENANT

**Date :** 18 octobre 2026  
**Projet :** Stockify (`C:\Projets\Stockify`)  
**Branche Git :** `feat/frontend-redesign-foundation`  
**Commit de référence initial :** `d5a1c9c` / `614c8d4` (arbre Git strictement identique : `96141a17a55c6033239e2d0232a326dc8e42b840`)  
**Verdict :** **`VALIDÉE`**

---

## 1. Résumé exécutif

La Phase 3B a implémenté et validé sur PostgreSQL 18.6 (`@electric-sql/pglite`) la fondation SQL multi-tenant complète de Stockify via la migration incrémentale [`supabase/migrations/20261018000000_multi_tenant_organizations.sql`](file:///c:/Projets/Stockify/supabase/migrations/20261018000000_multi_tenant_organizations.sql), sans modifier aucun fichier frontend, hook, repository ni aucune migration historique :

1. **Modèle de gouvernance multi-tenant (`organizations`, `organization_members`, `organization_invitations` et `profiles.active_organization_id`)** :
   - Création des 3 tables d'organisation avec contraintes `CHECK`, `UNIQUE`, clés étrangères, index de performance et durcissement des privilèges (`REVOKE ALL FROM PUBLIC, anon, authenticated` puis `GRANT` explicites).
   - L'insertion directe dans `public.organizations` est révoquée pour le rôle `authenticated`, imposant le passage par la RPC atomique `public.create_organization_with_admin` afin qu'aucune entreprise ne puisse être créée sans administrateur initial.
2. **Traitement déterministe et sécurisé des données existantes (Backfill avec blocage en cas d'ambiguïté)** :
   - Propagation hiérarchique déterministe de `organization_id` depuis les entités parentes et depuis les utilisateurs appartenant à une seule organisation active.
   - Attribution automatique à une organisation d'initialisation uniquement lorsqu'il existe **un seul utilisateur propriétaire** (`count(auth.users) = 1`).
   - **Blocage explicite (`RAISE EXCEPTION 'ambiguous_tenant_backfill'`, `SQLSTATE 23502`)** si des lignes métier non attribuées coexistent avec plusieurs utilisateurs distincts ou sans aucun utilisateur (refus catégorique de mélanger arbitrairement les données de plusieurs utilisateurs dans une même entreprise).
   - **Blocage explicite (`RAISE EXCEPTION 'cross_tenant_reference_detected'`, `SQLSTATE 23503`)** si une référence étrangère existante pointe vers une entité d'une autre organisation.
3. **Intégrité référentielle inter-organisations et immutabilité de `organization_id`** :
   - Ajout de contraintes `UNIQUE (organization_id, id)` sur les 6 tables parentes (`categories`, `suppliers`, `locations`, `items`, `purchase_orders`, `inventory_requests`).
   - Remplacement des 11 clés étrangères inter-tables par des **clés étrangères composites `(organization_id, <fk_column>)`** utilisant `ON DELETE SET NULL (<fk_column>)` (PostgreSQL 15+), rendant mathématiquement impossible toute référence croisée entre l'Organisation A et l'Organisation B tout en préservant `organization_id NOT NULL` lors de la suppression d'une entité optionnelle.
   - Remplacement des contraintes d'unicité globales (`items_sku_key`, `categories_name_lower_idx`) par des contraintes scopées par tenant : `UNIQUE (organization_id, sku)`, `UNIQUE (organization_id, lower(trim(name)))` sur `categories` et `custom_field_definitions`.
   - Trigger `prevent_organization_id_change()` (`BEFORE UPDATE`) sur les 11 tables métier + `organization_members` et `organization_invitations` interdisant tout transfert d'enregistrement entre organisations.
   - Trigger `prevent_last_org_admin_removal()` (`BEFORE UPDATE OR DELETE ON public.organization_members`) protégé contre les conditions de concurrence par un verrou exclusif `FOR UPDATE` sur la ligne parente de `public.organizations` et sur les administrateurs actifs restants.
4. **Fonctions SQL, RPCs et refonte complète des politiques RLS** :
   - Fonctions `is_org_member`, `has_org_role` (surcharges `app_role[]` et `app_role`), `shares_active_org`, et RPCs `create_organization_with_admin`, `create_organization_invitation`, `accept_organization_invitation` toutes définies avec `SECURITY DEFINER` et `SET search_path = ''`.
   - Suppression de **100 % des politiques `USING (true)` et des appels à `public.has_role(...)`** dans `pg_policies`.
   - Verrouillage de `public.user_roles` en lecture seule stricte de sa propre ligne (`user_id = auth.uid()`), sans aucun pouvoir sur les tables métier ou d'organisation.
5. **Validation SQL (`53/53 PASS`) et non-régression (`typecheck`, `lint`, `build`, `test:e2e`)** :
   - Les 53 assertions de la suite d'isolation SQL multi-tenant PGlite et les 4 commandes de non-régression (`11/11` tests E2E Playwright) passent avec succès.

---

## 2. Commit de départ et état Git initial / final

### 2.1 Vérification de l'état Git initial
- **Branche active** : `feat/frontend-redesign-foundation`
- **Commit de référence Phase 3A** : `d5a1c9c` (`feat: consolidate SQL migrations, harden auth/roles, and complete Phase 0C-3A audits`)
- **Commit `HEAD` courant** : `614c8d4` (`chore: merge origin/main into main (keep feat/frontend-redesign-foundation tree)`), créé lors de la synchronisation avec `origin/main` demandée juste avant la Phase 3B.
- **Preuve d'identité de l'arbre Git (`git rev-parse`)** :
  - `git rev-parse "d5a1c9c^{tree}"` = `96141a17a55c6033239e2d0232a326dc8e42b840`
  - `git rev-parse "614c8d4^{tree}"` = `96141a17a55c6033239e2d0232a326dc8e42b840`
  - `git diff d5a1c9c 614c8d4` = vide (`0` fichier modifié).
- **Arbre de travail initial (`git status --short`)** : Propre (`0` modification locale).

### 2.2 État Git final (à la fin de la Phase 3B)
Conformément aux règles strictes de la Phase 3B, **seuls deux nouveaux fichiers non suivis (`??`)** ont été créés dans le dépôt :
1. `supabase/migrations/20261018000000_multi_tenant_organizations.sql`
2. `STOCKIFY_PHASE3B_REPORT.md`

Aucun fichier applicatif (`src/**`), aucun fichier de configuration, aucun test E2E et aucune migration historique (`20260524000000` à `20260807000000`) n'a été modifié. Aucun commit ni push n'a été effectué.

---

## 3. Migration créée

- **Fichier créé** : [`supabase/migrations/20261018000000_multi_tenant_organizations.sql`](file:///c:/Projets/Stockify/supabase/migrations/20261018000000_multi_tenant_organizations.sql)
- **Ordre d'exécution lexicographique dans `supabase/migrations/`** :
  1. `20260524000000_initial_schema_baseline.sql` (`198 ms`)
  2. `20260731_email_verification_tracking.sql` (`20 ms`)
  3. `20260804_assign_default_role_on_signup.sql` (`2 ms`)
  4. `20260805_enforce_single_role_per_user.sql` (`12 ms`)
  5. `20260806100900_categories_rls_and_unique.sql` (`8 ms`)
  6. `20260807000000_consolidate_schema_and_rls.sql` (`27 ms`)
  7. **`20261018000000_multi_tenant_organizations.sql`** (`342 ms`)
- **Idempotence** : La ré-exécution directe de `20261018000000_multi_tenant_organizations.sql` sur une base déjà migrée réussit en `0` erreur (`[PASS] MIG-01`).

---

## 4. Stratégie d'attribution des données existantes (Étape 2)

Avant de passer `organization_id` en `NOT NULL` sur les 11 tables métier (`categories`, `suppliers`, `locations`, `items`, `custom_field_definitions`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `inventory_requests`, `request_items`, `notifications`), la migration exécute un algorithme en 4 phases déterministes :

1. **Phase 1 — Propagation parent $\rightarrow$ enfant** :
   - `categories.parent_id -> categories.id`
   - `locations.parent_id -> locations.id`
   - `custom_field_definitions.category_id -> categories.id`
   - `stock_movements.item_id -> items.id`
   - `purchase_order_items.purchase_order_id -> purchase_orders.id`
2. **Phase 2 — Dérivation par utilisateur à adhésion unique** :
   - `notifications.user_id` et `inventory_requests.requested_by` héritent de `organization_id` lorsque l'utilisateur correspondant possède exactement une adhésion active dans `public.organization_members`, puis `request_items` hérite de `inventory_requests.organization_id`.
3. **Phase 3 — Contrôle d'ambiguïté sur les lignes restantes (`organization_id IS NULL`)** :
   - Si `v_unassigned_business_rows = 0` (base vierge ou déjà intégralement attribuée) : aucune organisation par défaut artificielle n'est créée.
   - Si `v_unassigned_business_rows > 0` **et** `count(auth.users) = 1` **et** `count(organizations) <= 1` (cas d'une instance mono-utilisateur historique) : l'organisation de cet unique propriétaire est créée (ou réutilisée), l'utilisateur en est nommé `admin` actif dans `organization_members`, et ses lignes lui sont rattachées.
   - **Sinon (`count(auth.users) = 0` avec lignes orphelines, ou `count(auth.users) > 1` avec lignes partagées non attribuées)** : la migration **avorte immédiatement** avec :
     ```
     SQLSTATE 23502: ambiguous_tenant_backfill: <N> business rows have NULL organization_id across <U> users and <O> organizations. Refusing to arbitrarily merge multi-user or orphan data into a single organization.
     ```
4. **Phase 4 — Contrôle de cohérence référentielle inter-tables avant `SET NOT NULL`** :
   - Vérifie sur les 14 relations étrangères que `child.organization_id = parent.organization_id`. Si un écart existe (`v_mismatch_count > 0`), la migration avorte avec `SQLSTATE 23503: cross_tenant_reference_detected`.

---

## 5. Contraintes, fonctions et politiques RLS ajoutées ou modifiées (Étapes 1, 3, 4, 5)

### 5.1 Nouvelles tables et colonnes
- **`public.organizations`** : `id` (PK), `name` (`CHECK 2..120`), `slug` (`UNIQUE`, `CHECK ^[a-z0-9]+(?:-[a-z0-9]+)*$`), `created_by` (FK `auth.users ON DELETE SET NULL`), `created_at`, `updated_at`.
- **`public.organization_members`** : `id` (PK), `organization_id` (FK `organizations ON DELETE CASCADE`), `user_id` (FK `auth.users ON DELETE CASCADE`), `role` (`public.app_role DEFAULT 'requestor'`), `status` (`CHECK IN ('active', 'inactive')`), `invited_by`, `joined_at`, `updated_at`, `UNIQUE (organization_id, user_id)`.
- **`public.organization_invitations`** : `id` (PK), `organization_id` (FK `organizations ON DELETE CASCADE`), `email`, `role` (`public.app_role`), `token_hash` (`UNIQUE`, `CHECK length=64 hex`), `status` (`CHECK IN ('pending', 'accepted', 'revoked', 'expired')`), `invited_by`, `expires_at`, `accepted_at`, `accepted_by`, `created_at`, index unique partiel `idx_org_invitations_pending_email ON (organization_id, lower(trim(email))) WHERE status = 'pending'`.
- **`public.profiles.active_organization_id`** : `uuid REFERENCES public.organizations(id) ON DELETE SET NULL`.
- **Colonne `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`** ajoutée sur les 11 tables métier.

### 5.2 Contraintes d'intégrité référentielle et d'unicité par organisation

| Table | Contrainte / Index ajouté | Effet de sécurité |
|---|---|---|
| `categories`, `suppliers`, `locations`, `items`, `purchase_orders`, `inventory_requests` | `UNIQUE (organization_id, id)` (`*_org_id_id_key`) | Permet le ciblage par clés étrangères composites incluant `organization_id`. |
| `items` | Suppression de `items_sku_key`, ajout de `items_org_sku_key UNIQUE (organization_id, sku)` | Deux organisations peuvent utiliser le même code SKU sans collision. |
| `categories` | Suppression de `categories_name_lower_idx`, ajout de `categories_org_name_lower_idx UNIQUE (organization_id, lower(trim(name)))` | Deux organisations peuvent créer des catégories de même nom. |
| `custom_field_definitions` | `custom_fields_org_name_lower_idx UNIQUE (organization_id, lower(trim(name)))` | Unicité des noms de champs personnalisés par organisation. |
| `categories` | `categories_org_parent_fkey FOREIGN KEY (organization_id, parent_id) REFERENCES categories(organization_id, id) ON DELETE SET NULL (parent_id)` | Empêche une sous-catégorie de pointer vers une catégorie parente d'une autre organisation. |
| `locations` | `locations_org_parent_fkey FOREIGN KEY (organization_id, parent_id) REFERENCES locations(organization_id, id) ON DELETE SET NULL (parent_id)` | Empêche un sous-emplacement de pointer vers un emplacement parent d'une autre organisation. |
| `items` | `items_org_category_fkey`, `items_org_supplier_fkey`, `items_org_location_fkey` (`ON DELETE SET NULL (<col>)`) | Empêche un article de référencer une catégorie, un fournisseur ou un emplacement d'une autre organisation. |
| `custom_field_definitions` | `custom_fields_org_category_fkey` (`ON DELETE SET NULL (category_id)`) | Empêche un champ personnalisé de référencer une catégorie d'une autre organisation. |
| `stock_movements` | `stock_movements_org_item_fkey` (`CASCADE`), `stock_movements_org_from_loc_fkey`, `stock_movements_org_to_loc_fkey` (`SET NULL (<col>)`) | Empêche un mouvement de stock d'affecter un article ou un emplacement d'une autre organisation. |
| `purchase_orders` | `purchase_orders_org_supplier_fkey` (`RESTRICT`) | Empêche une commande d'achat de référencer un fournisseur d'une autre organisation. |
| `purchase_order_items` | `po_items_org_po_fkey` (`CASCADE`), `po_items_org_item_fkey` (`RESTRICT`) | Empêche d'insérer un article d'une organisation B dans une commande d'achat de l'organisation A. |
| `request_items` | `request_items_org_request_fkey` (`CASCADE`), `request_items_org_item_fkey` (`RESTRICT`) | Empêche d'insérer un article d'une organisation B dans une demande d'inventaire de l'organisation A. |

### 5.3 Triggers de sécurité et fonctions / RPCs

| Objet SQL | Type & Sécurité | Rôle exact |
|---|---|---|
| `public.prevent_organization_id_change()` | Trigger `BEFORE UPDATE` (`search_path = ''`) sur 13 tables | Rejette avec `SQLSTATE 42501` (`organization_id_immutable`) toute tentative de modifier `organization_id`. |
| `public.prevent_last_org_admin_removal()` | Trigger `BEFORE UPDATE OR DELETE ON organization_members` (`SECURITY DEFINER`, `search_path = ''`) | Verrouille la ligne parente `public.organizations` (`FOR UPDATE`) ainsi que les autres `admin` actifs de l'organisation (`FOR UPDATE`) pour sérialiser les opérations concurrentes, et rejette avec `SQLSTATE 23514` (`cannot_remove_last_active_admin`) toute suppression/rétrogradation/désactivation du dernier administrateur actif. |
| `public.is_org_member(_user_id, _org_id)` | `SQL STABLE SECURITY DEFINER` (`search_path = ''`) | Retourne `true` ssi `_user_id` est membre `status = 'active'` de `_org_id`. |
| `public.has_org_role(_user_id, _org_id, _roles)` | `SQL STABLE SECURITY DEFINER` (`search_path = ''`) | Retourne `true` ssi `_user_id` est membre `status = 'active'` de `_org_id` avec un rôle figurant dans `_roles`. |
| `public.shares_active_org(_viewer_id, _target_user_id)` | `SQL STABLE SECURITY DEFINER` (`search_path = ''`) | Retourne `true` ssi `_viewer_id = _target_user_id` ou si les deux utilisateurs partagent au moins une organisation où tous deux sont `status = 'active'`. |
| `public.create_organization_with_admin(p_name, p_slug)` | `PL/pgSQL SECURITY DEFINER` (`search_path = ''`) | Crée une organisation et inscrit atomiquement `auth.uid()` comme `admin` actif, puis renseigne `profiles.active_organization_id` s'il était `NULL`. |
| `public.create_organization_invitation(...)` | `PL/pgSQL SECURITY DEFINER` (`search_path = ''`) | Vérifie que `auth.uid()` est `admin` actif de `p_organization_id`, valide l'email et le condensat SHA-256 (`64` hex), vérifie que l'invité n'est pas déjà membre actif, et crée l'invitation `pending`. |
| `public.accept_organization_invitation(p_token_hash)` | `PL/pgSQL SECURITY DEFINER` (`search_path = ''`) | Verrouille l'invitation (`FOR UPDATE`), vérifie `status = 'pending'`, `expires_at > now()`, et l'égalité stricte `lower(trim(auth.users.email)) = lower(trim(invitation.email))`, crée/réactive le membre dans `organization_members` (sans jamais rétrograder un membre déjà actif) et marque l'invitation `accepted`. |

### 5.4 Politiques RLS finales (58 politiques sur 16 tables + `0` sur `email_verification_tracking`)

Aucune politique dans `pg_policies` n'utilise `USING (true)` ni `public.has_role(...)` :
- **`organizations`** (`3` politiques) : `SELECT` (`is_org_member`), `UPDATE` (`has_org_role('admin')`), `DELETE` (`has_org_role('admin')`). `INSERT` direct interdit au rôle `authenticated` (uniquement via RPC `create_organization_with_admin`).
- **`organization_members`** (`4` politiques) : `SELECT` (`user_id = auth.uid() OR is_org_member`), `INSERT` (`has_org_role('admin')`), `UPDATE` (`has_org_role('admin')`), `DELETE` (`has_org_role('admin') OR user_id = auth.uid()`, protégé par le trigger du dernier admin).
- **`organization_invitations`** (`4` politiques) : `SELECT`, `INSERT` (`+ invited_by = auth.uid()`), `UPDATE`, `DELETE` réservés à `has_org_role(auth.uid(), organization_id, 'admin')`.
- **`profiles`** (`3` politiques) : `SELECT` (`shares_active_org(auth.uid(), id)`), `INSERT` & `UPDATE` (`id = auth.uid()` et `active_organization_id IS NULL OR is_org_member(auth.uid(), active_organization_id)`).
- **`user_roles`** (`1` politique) : `SELECT` uniquement sur sa propre ligne (`user_id = auth.uid()`). Aucune politique `INSERT`/`UPDATE`/`DELETE`.
- **`categories`, `suppliers`, `items`, `purchase_order_items`** (`4` politiques chacune) : `SELECT` (`is_org_member`), `INSERT`/`UPDATE`/`DELETE` (`has_org_role(['admin', 'manager'])`).
- **`locations`** (`4` politiques) : `SELECT` (`is_org_member`), `INSERT`/`UPDATE` (`has_org_role(['admin', 'manager'])`), `DELETE` (`has_org_role('admin')`).
- **`custom_field_definitions`** (`4` politiques) : `SELECT` (`is_org_member`), `INSERT`/`UPDATE`/`DELETE` (`has_org_role('admin')`).
- **`stock_movements`** (`2` politiques) : `SELECT` (`is_org_member`), `INSERT` (`has_org_role(['admin', 'manager']) AND (performed_by IS NULL OR performed_by = auth.uid())`). Immuable (aucun `UPDATE`/`DELETE`).
- **`purchase_orders`** (`4` politiques) : `SELECT` (`is_org_member`), `INSERT` (`has_org_role(['admin', 'manager']) AND (created_by IS NULL OR created_by = auth.uid())`), `UPDATE`/`DELETE` (`has_org_role(['admin', 'manager'])`).
- **`inventory_requests`** (`4` politiques) : `SELECT` (`is_org_member AND (requested_by = auth.uid() OR has_org_role(['admin', 'manager']))`), `INSERT` (`is_org_member AND requested_by = auth.uid()`), `UPDATE` (`has_org_role(['admin', 'manager'])`), `DELETE` (`has_org_role('admin')`).
- **`request_items`** (`4` politiques) : `SELECT` (`is_org_member` + existence de la demande parente dans la même organisation appartenant à `auth.uid()` ou gérée par `admin`/`manager`), `INSERT` (`is_org_member` + demande parente `pending` appartenant à `auth.uid()` dans la même organisation), `UPDATE`/`DELETE` (`has_org_role(['admin', 'manager'])`).
- **`notifications`** (`4` politiques) : `SELECT`/`UPDATE`/`DELETE` (`user_id = auth.uid() AND is_org_member(auth.uid(), organization_id)`), `INSERT` (`is_org_member(auth.uid(), organization_id)` pour soi-même, ou par un `admin`/`manager` de l'organisation uniquement vers un `user_id` lui-même membre actif de cette organisation).

---

## 6. Résultats des tests positifs et négatifs entre Organisations A et B (Étape 6)

Tous les tests ont été exécutés sous `@electric-sql/pglite` (PostgreSQL 18.6) en basculant réellement le rôle PostgreSQL (`SET ROLE authenticated` ou `SET ROLE anon`) et les claims JWT (`request.jwt.claim.sub`, `request.jwt.claim.role`), jamais sous le superutilisateur `postgres` :

| ID Test | Scénario testé | Résultat | Preuve / SQLSTATE observé |
|---|---|---|---|
| **BF-01** | Backfill déterministe d'une base historique mono-utilisateur (1 user + données métier) | **PASS** | Organisation créée, fondateur nommé `admin` actif, 100 % des lignes rattachées |
| **BF-02** | Blocage du backfill si plusieurs utilisateurs coexistent avec des lignes non attribuées | **PASS** | Rejeté avec `SQLSTATE 23502` (`ambiguous_tenant_backfill`) |
| **BF-03** | Blocage du backfill si des lignes métier orphelines existent avec `0` utilisateur | **PASS** | Rejeté avec `SQLSTATE 23502` (`ambiguous_tenant_backfill`) |
| **MIG-01** | Exécution sur base vierge (7 migrations) + ré-exécution idempotente de `20261018000000` | **PASS** | `7/7` migrations exécutées + ré-exécution en `0` erreur |
| **CAT-01/02** | Audit catalogue : 17 tables avec RLS activé, `0` politique `USING (true)` ou `has_role` | **PASS** | `17/17` tables RLS, `0` politique permissive/globale restante |
| **ISO-01a/b** | Refus d'`INSERT` direct sur `organizations` (`42501`) et création de `Org A` et `Org B` via RPC | **PASS** | `Org A` et `Org B` créées avec leurs fondateurs respectifs comme `admin` |
| **ISO-02** | Attribution de membres distincts (`adminA`, `managerA`, `requestorA` dans `Org A` ; `adminB`, `requestorB` dans `Org B`) | **PASS** | `adminA` voit exactement les 3 membres de `Org A` et `0` membre de `Org B` |
| **ISO-03/04** | Lecture positive des données de `Org A` par les membres de `Org A` & refus total de lecture des données de `Org B` (13 tables vérifiées + `profiles`) | **PASS** | `0` ligne de `Org B` visible par `adminA` ou `requestorA` sur toutes les tables ; `profiles` n'expose que les 3 co-membres de `Org A` (`0` fuite de `Org B` ou d'`outsider`) ; `Org A` et `Org B` peuvent toutes deux utiliser `sku = 'SKU-SHARED-100'` et la catégorie `'Electronics'` |
| **ISO-05** | Refus des `INSERT` (`12` tables testées), `UPDATE` et `DELETE` de `adminA` ciblant `Org B` | **PASS** | Tous les `INSERT` rejetés avec `SQLSTATE 42501` ; `UPDATE`/`DELETE` affectent `0` ligne |
| **ISO-06** | Refus des clés étrangères inter-organisations (`11` relations testées : `items -> catB/supB/locB`, `categories -> catB`, `locations -> locB`, `custom_fields -> catB`, `movements -> itemB/locB`, `po -> supB`, `po_items -> itemB`, `request_items -> itemB`) + vérification `ON DELETE SET NULL (category_id)` | **PASS** | Les 11 injections inter-tenants sont rejetées par PostgreSQL avec `SQLSTATE 23503` (`foreign_key_violation`). La suppression d'une catégorie de `Org A` met `itemA.category_id` à `NULL` tout en conservant `itemA.organization_id = Org A` |
| **ISO-07** | Refus de modification de `organization_id` via `UPDATE` (même par un utilisateur simultanément `admin` de `Org A` et `admin` de `Org B`) | **PASS** | Rejeté par `trg_items_org_immutable` avec `SQLSTATE 42501` (`organization_id_immutable`) |
| **ISO-08a/b** | Absence totale de privilège inter-organisations pour un utilisateur ayant `role = 'admin'` dans `public.user_roles` + respect strict des rôles intra-organisation (`requestor` vs `manager` vs `admin`) | **PASS** | `0` ligne de `Org B` visible ; `user_roles` limitée en lecture à sa propre ligne et écriture bloquée (`42501`) ; `requestorA` bloqué sur `INSERT items` (`42501`) ; `managerA` bloqué sur `DELETE locations` (`0` ligne) |
| **ISO-09** | Sécurité des invitations : non-admin rejeté (`42501`), mauvais email rejeté (`42501: invitation_email_mismatch`), jeton déjà accepté rejeté (`23514: invitation_not_pending`), jeton expiré rejeté (`23514: invitation_expired`) | **PASS** | Les 4 vecteurs d'attaque sur les invitations sont bloqués |
| **ISO-10** | Protection du dernier `admin` actif (rétrogradation, désactivation, suppression) et vérification des verrous `FOR UPDATE` dans `pg_locks` | **PASS** | Rétrogradation, désactivation et suppression du dernier admin rejetées (`SQLSTATE 23514: cannot_remove_last_active_admin`) ; verrous transactionnels actifs sur `organizations` et `organization_members` confirmés dans `pg_locks` |
| **ISO-11/12** | Protection de `profiles.active_organization_id` contre une organisation non-membre (`42501`) et refus d'exécution des RPCs par le rôle `anon` (`42501`) | **PASS** | `UPDATE profiles SET active_organization_id = Org_B` par `adminA` rejeté (`42501`) ; appel RPC par `anon` rejeté (`42501`) |

---

## 7. Vérification de compatibilité avec `public.user_roles` (Étape 5)

1. **Conservation non destructive pour le frontend actuel** :
   - La table `public.user_roles` et le trigger `handle_new_user()` (qui insère `'requestor'` dans `public.user_roles` lors de la création d'un compte `auth.users`) sont conservés afin que le code frontend actuel (`src/lib/supabase/userRoles.ts`, `RoleContext.tsx`) ne plante pas avant sa mise à jour en Phase 3C.
2. **Neutralisation complète de tout privilège global** :
   - Aucune politique RLS de la base de données n'appelle plus `public.has_role(...)` (vérifié par la requête catalogue `CAT-02` sur `pg_policies` : `0` politique).
   - Les anciennes politiques sur `public.user_roles` (`"Authenticated can read roles"`, `"Admins can insert/update/delete roles"`) ont été supprimées et remplacées par l'unique politique `"Users can read own legacy role"` (`FOR SELECT TO authenticated USING (user_id = auth.uid())`).
   - Aucune synchronisation automatique de `organization_members` vers `public.user_roles` n'a été créée : devenir `admin` d'une organisation dans `organization_members` n'accorde aucun rôle `admin` global dans `public.user_roles`, et même un enregistrement `'admin'` historique dans `public.user_roles` ne donne accès à aucune donnée d'aucune organisation (`[PASS] ISO-08`).

---

## 8. Résultats des commandes de non-régression (Étape 7)

| Commande | Code de sortie | Résultat détaillé |
|---|---:|---|
| `npm run typecheck` (`tsc --noEmit`) | `0` | **PASS** — `0` erreur TypeScript |
| `npm run lint` (`eslint .`) | `0` | **PASS** — `0` erreur (`10` warnings `react-refresh/only-export-components` préexistants inchangés) |
| `npm run build` (`vite build`) | `0` | **PASS** — Build client et SSR réussis (`29.10s`) |
| `npm run test:e2e` (`playwright test`) | `0` | **PASS** — `11/11` tests E2E Chromium réussis (`20.6s` : `auth-roles.spec.ts` [6 tests], `catalog.spec.ts` [1 test], `navigation.spec.ts` [4 tests]) |

---

## 9. Limites de PGlite et vérifications Supabase restantes

1. **Mono-connexion de PGlite WASM vs sessions TCP parallèles** :
   - PGlite exécute un véritable moteur PostgreSQL 18.6 mais sur un bus de connexion unique en mémoire. La sérialisation anti-concurrence du trigger `prevent_last_org_admin_removal` a donc été vérifiée en inspectant directement `pg_locks` à l'intérieur d'une transaction ouverte (`BEGIN ... UPDATE ... SELECT FROM pg_locks ... ROLLBACK`), confirmant l'acquisition effective des verrous `FOR UPDATE` sur `public.organizations` et `public.organization_members`, ainsi que le rejet immédiat d'une seconde rétrogradation d'admin dans la même transaction.
2. **Couche HTTP GoTrue / PostgREST** :
   - Les rôles PostgreSQL (`anon`, `authenticated`, `service_role`) et les fonctions `auth.uid()` / `auth.role()` lisant `request.jwt.claim.sub` et `request.jwt.claim.role` reproduisent fidèlement le mécanisme interne de PostgREST, mais le test sur une pile Docker Supabase complète (`supabase start`) reste à effectuer lorsque Docker sera disponible.

---

## 10. Risques et actions nécessaires avant la Phase 3C

Maintenant que la base de données impose `organization_id NOT NULL` et vérifie l'appartenance active via RLS sur toutes les tables métier :
1. **Adaptation obligatoire du Frontend et du Repository en Phase 3C / 3D** :
   - Tant que la Phase 3C (`OrganizationContext`, onboarding de création/sélection d'entreprise, résolution du rôle depuis `organization_members`) et la Phase 3D (`supabaseRepository` passant `organization_id` dans les `SELECT`/`INSERT`) ne sont pas implémentées, un utilisateur authentifié hors mode démo qui n'a pas encore créé d'organisation verra `0` ligne en lecture et ses `INSERT` sans `organization_id` seront rejetés par PostgreSQL (`NOT NULL` / RLS).
2. **Synchronisation des types générés (`src/types/database.generated.ts`)** :
   - En Phase 3C, `src/types/database.generated.ts` devra être enrichi avec les définitions de `organizations`, `organization_members`, `organization_invitations`, `profiles.active_organization_id`, la colonne `organization_id` sur les 11 tables métier, et les signatures des nouvelles RPCs (`create_organization_with_admin`, `create_organization_invitation`, `accept_organization_invitation`).

---

## 11. Verdict

### **VERDICT : `VALIDÉE`**

La fondation SQL multi-tenant (`20261018000000_multi_tenant_organizations.sql`) est complète, résiliente, validée par **53 tests d'isolation SQL positifs et négatifs** sous PostgreSQL 18.6 ainsi que par l'intégralité des contrôles de non-régression (`typecheck`, `lint`, `build`, `test:e2e`). Le projet est prêt pour la **Phase 3C** dès votre approbation explicite.
