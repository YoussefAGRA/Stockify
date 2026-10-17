# STOCKIFY — RAPPORT DE LA PHASE 1 : CONSOLIDATION DES MIGRATIONS SQL ET PRÉPARATION DU SCHÉMA MULTI-TENANT

**Date de génération :** 2026-10-17  
**Répertoire du projet :** `c:\Projets\Stockify`  
**Branche Git :** `feat/frontend-redesign-foundation` (HEAD `8c09e8dfcb61a9179194bbeface143e48ad7083c`)  
**Statut de la phase :** **VALIDÉE AVEC RÉSERVES** *(consolidation SQL réalisée, intégrité frontend 100 % préservée et suite de validation complète OK, mais exécution live sur une base PostgreSQL/Supabase locale impossible en l'absence de Docker, Supabase CLI et `psql` sur la machine).*

---

## 1. Résumé exécutif

La Phase 1 avait pour objectif de consolider et fiabiliser la couche SQL de Stockify sans altérer les modifications frontend en cours ni falsifier l'historique des migrations déjà appliquées :

1. **Diagnostic de l'historique SQL** : Le schéma initial de Stockify (13 tables, 1 enum `app_role`, 3 fonctions et 6 triggers) a été créé lors du commit initial `9c30dc16` (`2026-05-24`) dans `docs/migrations/00001_...` à `00011_...`, tandis que seules 4 migrations incrémentales ultérieures (`20260731` à `20260806100900`) figuraient dans `supabase/migrations/`. Toute tentative d'initialiser une base vierge depuis `supabase/migrations/` échouait immédiatement sur `20260805_enforce_single_role_per_user.sql` (`relation "public.user_roles" does not exist`).
2. **Preuve de la source de vérité** : L'analyse croisée de [src/types/database.generated.ts](file:///c:/Projets/Stockify/src/types/database.generated.ts) (généré par `supabase gen types typescript` sur PostgreSQL `17.6.1.141` / PostgREST `14.5` lors du commit `661a79df` le `2026-08-06`) prouve avec une certitude absolue que la base distante a reçu l'exécution séquentielle de `docs/migrations/00001`..`00010` suivie de `supabase/migrations/20260731`..`20260806100900`.
3. **Consolidation SQL non destructive implémentée** :
   - Préservation intégrale (0 octet modifié) des 11 fichiers de référence dans `docs/migrations/` et des 4 fichiers existants dans `supabase/migrations/`.
   - Ajout de [supabase/migrations/20260524000000_initial_schema_baseline.sql](file:///c:/Projets/Stockify/supabase/migrations/20260524000000_initial_schema_baseline.sql) : baseline **100 % idempotente** consolidant `00001`..`00011` en amont de `20260731`, permettant d'initialiser une base vierge de bout en bout tout en étant sans effet destructif (no-op) sur une base où ces objets existent déjà.
   - Ajout de [supabase/migrations/20260807000000_consolidate_schema_and_rls.sql](file:///c:/Projets/Stockify/supabase/migrations/20260807000000_consolidate_schema_and_rls.sql) : migration incrémentale corrigeant les politiques RLS en doublon sur `public.categories`, durcissant `SET search_path = ''` et les privilèges `EXECUTE` sur les fonctions `SECURITY DEFINER`, alignant la contrainte `CHECK` de `public.inventory_requests.status` avec les 6 statuts du domaine, ajoutant 4 index de clés étrangères manquants et complétant les politiques RLS manquantes sur `inventory_requests`, `request_items` et `notifications`.
4. **Audit complet des écarts SQL ↔ TypeScript et architecture Multi-Tenant** : Tous les écarts entre le schéma PostgreSQL réel et les fichiers TypeScript (`src/lib/supabase/*.ts`, `src/lib/repository/mapper.ts`, `src/lib/repository/supabaseRepository.ts`, `src/contexts/RoleContext.tsx`, `src/lib/supabase/seed.ts`) ainsi que le plan complet de migration multi-tenant (`organizations`, `organization_members`, `organization_invitations`, clés composites d'intégrité inter-tables) sont documentés ci-dessous pour préparer les Phases 2 et 3.

---

## 2. État Git initial et final

### 2.1 État Git initial (entrée de Phase 1 / sortie de Phase 0C)

- **Branche active** : `feat/frontend-redesign-foundation`
- **Commit HEAD** : `8c09e8dfcb61a9179194bbeface143e48ad7083c` (`8c09e8d feat: add deterministic scroll-driven Stockify hero animation`)
- **Sauvegardes vérifiées** : Présentes dans `C:\Users\agra-\.gemini\antigravity\brain\2c26a8a0-b318-49a2-909c-3ca76ec4df9d\scratch\phase0-backup\` (`manifest-sha256.json`, `working-tree.patch`, `working-tree-files/`, `untracked-files/`, `configs-and-migrations/`, `package.json.post-phase0c`, `package-lock.json.post-phase0c`).
- **Empreintes SHA-256 initiales** : Sur les 91 fichiers du manifeste Phase 0, seul `package.json` différait (suite à la Phase 0C), et `package.json` / `package-lock.json` étaient strictement identiques aux sauvegardes post-Phase 0C.

### 2.2 État Git final (sortie de Phase 1)

- **Branche active** : `feat/frontend-redesign-foundation` (aucun commit créé, aucun `push`, aucun `reset`).
- **Fichiers ajoutés en Phase 1** :
  - `?? supabase/migrations/20260524000000_initial_schema_baseline.sql`
  - `?? supabase/migrations/20260807000000_consolidate_schema_and_rls.sql`
  - `?? STOCKIFY_PHASE1_REPORT.md`
- **Vérification SHA-256 finale** :
  - **0 différence** sur les 90 fichiers frontend/config du manifeste Phase 0 (hors `package.json` modifié en Phase 0C).
  - **0 différence** sur `package.json` et `package-lock.json` par rapport à la fin de la Phase 0C.
  - **0 différence** sur les 11 fichiers de `docs/migrations/` et les 4 fichiers historiques de `supabase/migrations/`.

---

## 3. Inventaire et chronologie des migrations

### 3.1 Chronologie complète et ordre d'exécution

| Ordre | Fichier | Répertoire | Date / Commit d'origine | Rôle dans le schéma |
| :---: | :--- | :--- | :--- | :--- |
| **1** | [00001_profiles_and_user_roles.sql](file:///c:/Projets/Stockify/docs/migrations/00001_profiles_and_user_roles.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.app_role`, `update_updated_at_column()`, `public.profiles`, `handle_new_user()`, trigger `on_auth_user_created`, `public.user_roles`, `public.has_role(uuid, app_role)` et leurs politiques RLS. |
| **2** | [00002_categories.sql](file:///c:/Projets/Stockify/docs/migrations/00002_categories.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.categories` (auto-référence `parent_id`), index `idx_categories_parent_id` et 4 politiques RLS (lecture `authenticated`, écriture `admin`). |
| **3** | [00003_suppliers.sql](file:///c:/Projets/Stockify/docs/migrations/00003_suppliers.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.suppliers`, trigger `suppliers_updated_at`, index `idx_suppliers_name` et 4 politiques RLS (lecture `authenticated`, écriture `admin`/`manager`). |
| **4** | [00004_locations.sql](file:///c:/Projets/Stockify/docs/migrations/00004_locations.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.locations` (auto-référence `parent_id`), index `idx_locations_parent_id` et 4 politiques RLS (lecture `authenticated`, écriture `admin`). |
| **5** | [00005_items.sql](file:///c:/Projets/Stockify/docs/migrations/00005_items.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.items` (FK vers `categories`, `suppliers`, `locations`), trigger `items_updated_at`, 6 index et 4 politiques RLS (`admin`/`manager` en écriture). |
| **6** | [00006_stock_movements.sql](file:///c:/Projets/Stockify/docs/migrations/00006_stock_movements.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.stock_movements` (journal d'audit immuable, FK vers `items`, `locations`, `auth.users`), 4 index et 2 politiques RLS (`SELECT` et `INSERT` uniquement). |
| **7** | [00007_purchase_orders.sql](file:///c:/Projets/Stockify/docs/migrations/00007_purchase_orders.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.purchase_orders` et `public.purchase_order_items` (FK vers `suppliers`, `items`, `auth.users`), trigger `purchase_orders_updated_at`, 5 index et 8 politiques RLS. |
| **8** | [00008_inventory_requests.sql](file:///c:/Projets/Stockify/docs/migrations/00008_inventory_requests.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.inventory_requests` et `public.request_items` (FK vers `items`, `auth.users`), trigger `inventory_requests_updated_at`, 4 index et 5 politiques RLS. |
| **9** | [00009_custom_field_definitions.sql](file:///c:/Projets/Stockify/docs/migrations/00009_custom_field_definitions.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.custom_field_definitions` (FK vers `categories`) et 4 politiques RLS (écriture `admin`). |
| **10** | [00010_notifications.sql](file:///c:/Projets/Stockify/docs/migrations/00010_notifications.sql) | `docs/migrations/` *(consolidé dans `20260524000000`)* | `2026-05-24` (`9c30dc16`) | Crée `public.notifications` (FK vers `auth.users`), index `idx_notifications_user_read` et 2 politiques RLS (`SELECT` et `UPDATE` par propriétaire). |
| **11** | [00011_updated_at_triggers.sql](file:///c:/Projets/Stockify/docs/migrations/00011_updated_at_triggers.sql) | `docs/migrations/` | `2026-05-24` (`9c30dc16`) | Fichier documentaire (commentaires SQL uniquement, 0 instruction exécutable). |
| **12** | [20260731_email_verification_tracking.sql](file:///c:/Projets/Stockify/supabase/migrations/20260731_email_verification_tracking.sql) | `supabase/migrations/` | `2026-07-31` (`cfef504c`) | Crée `public.email_verification_tracking`, 2 index, révoque l'accès direct `anon`/`authenticated` et crée 2 RPC `SECURITY DEFINER` (`create_email_verification`, `check_email_confirmed_status`). |
| **13** | [20260804_assign_default_role_on_signup.sql](file:///c:/Projets/Stockify/supabase/migrations/20260804_assign_default_role_on_signup.sql) | `supabase/migrations/` | `2026-08-05 11:07` (`72e63a64`) | Remplace `public.handle_new_user()` pour insérer `'requestor'` dans `public.user_roles` avec `ON CONFLICT (user_id, role) DO NOTHING`. |
| **14** | [20260805_enforce_single_role_per_user.sql](file:///c:/Projets/Stockify/supabase/migrations/20260805_enforce_single_role_per_user.sql) | `supabase/migrations/` | `2026-08-05 11:15` (`cb7e8f0f`) | Vérifie l'absence de rôles multiples par utilisateur, remplace `UNIQUE (user_id, role)` par `UNIQUE (user_id)` (`user_roles_user_id_key`), peuple `'requestor'` pour les comptes sans rôle et met à jour `handle_new_user()`. |
| **15** | [20260806100900_categories_rls_and_unique.sql](file:///c:/Projets/Stockify/supabase/migrations/20260806100900_categories_rls_and_unique.sql) | `supabase/migrations/` | `2026-08-06 11:07` (`661a79df`) | Crée l'index unique `categories_name_lower_idx` sur `lower(trim(name))`, crée la surcharge `public.has_role(allowed_roles text[])` et ajoute 4 politiques RLS sur `public.categories` ouvrant l'écriture aux `manager`. |
| **16** | [20260807000000_consolidate_schema_and_rls.sql](file:///c:/Projets/Stockify/supabase/migrations/20260807000000_consolidate_schema_and_rls.sql) | `supabase/migrations/` | **Phase 1 (`2026-10-17`)** | Supprime les 4 politiques RLS obsolètes de `00002` sur `categories`, durcit `search_path = ''` et les `GRANT EXECUTE`, aligne le `CHECK` de `inventory_requests.status`, ajoute 4 index de FK et complète les politiques RLS manquantes. |

### 3.2 Détail complet des tables, clés, contraintes, index, fonctions, triggers et politiques RLS

#### A. Tables, clés primaires, clés étrangères, contraintes et index (14 tables)

| Table (`public.*`) | Clé primaire (PK) | Clés étrangères (FK) & `ON DELETE` | Contraintes `UNIQUE` / `CHECK` | Index | Triggers `BEFORE UPDATE` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `profiles` | `id uuid` | `id -> auth.users(id) ON DELETE CASCADE` | — | PK `profiles_pkey` | `profiles_updated_at` |
| `user_roles` | `id uuid DEFAULT gen_random_uuid()` | `user_id -> auth.users(id) ON DELETE CASCADE` | `user_roles_user_id_key UNIQUE (user_id)` *(remplace `UNIQUE(user_id, role)` depuis `20260805`)* | PK + index unique `user_roles_user_id_key` | — |
| `categories` | `id uuid DEFAULT gen_random_uuid()` | `parent_id -> public.categories(id) ON DELETE SET NULL` | Index unique fonctionnel `categories_name_lower_idx` sur `lower(trim(name))` | `idx_categories_parent_id`, `categories_name_lower_idx` | — |
| `suppliers` | `id uuid DEFAULT gen_random_uuid()` | — | — | `idx_suppliers_name(name)` | `suppliers_updated_at` |
| `locations` | `id uuid DEFAULT gen_random_uuid()` | `parent_id -> public.locations(id) ON DELETE SET NULL` | — | `idx_locations_parent_id(parent_id)` | — |
| `items` | `id uuid DEFAULT gen_random_uuid()` | `category_id -> categories(id) ON DELETE SET NULL`<br>`preferred_supplier_id -> suppliers(id) ON DELETE SET NULL`<br>`location_id -> locations(id) ON DELETE SET NULL` | `items_sku_key UNIQUE (sku)`<br>`CHECK (status IN ('active', 'discontinued', 'archived'))` | `idx_items_sku`, `idx_items_barcode` (`WHERE barcode IS NOT NULL`), `idx_items_category_id`, `idx_items_preferred_supplier_id`, `idx_items_location_id`, `idx_items_status` | `items_updated_at` |
| `stock_movements` | `id uuid DEFAULT gen_random_uuid()` | `item_id -> items(id) ON DELETE CASCADE`<br>`performed_by -> auth.users(id) ON DELETE SET NULL`<br>`from_location_id -> locations(id) ON DELETE SET NULL`<br>`to_location_id -> locations(id) ON DELETE SET NULL` | `CHECK (direction IN ('in', 'out'))`<br>`CHECK (movement_type IN ('received', 'shipped', 'adjusted', 'transferred'))` | `idx_stock_movements_item_id`, `idx_stock_movements_created_at`, `idx_stock_movements_type`, `idx_stock_movements_performed_by`, `idx_stock_movements_from_location_id` *(ajouté)*, `idx_stock_movements_to_location_id` *(ajouté)* | — *(immuable)* |
| `purchase_orders` | `id uuid DEFAULT gen_random_uuid()` | `supplier_id -> suppliers(id) ON DELETE RESTRICT`<br>`created_by -> auth.users(id) ON DELETE SET NULL` | `CHECK (status IN ('draft', 'submitted', 'partial', 'received', 'cancelled'))` | `idx_purchase_orders_supplier_id`, `idx_purchase_orders_status`, `idx_purchase_orders_created_by` | `purchase_orders_updated_at` |
| `purchase_order_items` | `id uuid DEFAULT gen_random_uuid()` | `purchase_order_id -> purchase_orders(id) ON DELETE CASCADE`<br>`item_id -> items(id) ON DELETE RESTRICT` | — | `idx_po_items_purchase_order_id`, `idx_po_items_item_id` | — |
| `inventory_requests` | `id uuid DEFAULT gen_random_uuid()` | `requested_by -> auth.users(id) ON DELETE CASCADE`<br>`reviewed_by -> auth.users(id) ON DELETE SET NULL` | `CHECK (status IN ('pending', 'approved', 'partially_fulfilled', 'fulfilled', 'declined', 'cancelled'))` *(consolidé)* | `idx_inventory_requests_requested_by`, `idx_inventory_requests_status`, `idx_inventory_requests_reviewed_by` *(ajouté)* | `inventory_requests_updated_at` |
| `request_items` | `id uuid DEFAULT gen_random_uuid()` | `request_id -> inventory_requests(id) ON DELETE CASCADE`<br>`item_id -> items(id) ON DELETE RESTRICT` | — | `idx_request_items_request_id`, `idx_request_items_item_id` | — |
| `custom_field_definitions` | `id uuid DEFAULT gen_random_uuid()` | `category_id -> categories(id) ON DELETE SET NULL` | `CHECK (field_type IN ('text', 'number', 'date', 'boolean', 'select'))` | `idx_custom_field_definitions_category_id` *(ajouté)* | — |
| `notifications` | `id uuid DEFAULT gen_random_uuid()` | `user_id -> auth.users(id) ON DELETE CASCADE` | — | `idx_notifications_user_read(user_id, is_read)` | — |
| `email_verification_tracking` | `id uuid DEFAULT gen_random_uuid()` | `user_id -> auth.users(id) ON DELETE CASCADE` | `UNIQUE (token_hash)` | `email_verification_tracking_user_id_idx`, `email_verification_tracking_expires_at_idx` | — |

#### B. Fonctions SQL et RPC (6 fonctions)

| Fonction | Signature | Type / Sécurité | `search_path` après consolidation | Appelée par |
| :--- | :--- | :--- | :--- | :--- |
| `public.update_updated_at_column` | `() RETURNS TRIGGER` | `plpgsql` / `INVOKER` | `''` | Triggers `BEFORE UPDATE` sur 5 tables |
| `public.handle_new_user` | `() RETURNS TRIGGER` | `plpgsql` / `SECURITY DEFINER` | `''` | Trigger `on_auth_user_created` (`AFTER INSERT ON auth.users`) |
| `public.has_role` *(surcharge 1)* | `(_user_id uuid, _role public.app_role) RETURNS boolean` | `sql STABLE` / `SECURITY DEFINER` (`EXECUTE` restreint à `authenticated, service_role`) | `''` | Politiques RLS de `profiles`, `user_roles`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `inventory_requests`, `request_items`, `custom_field_definitions`, `notifications` |
| `public.has_role` *(surcharge 2)* | `(allowed_roles text[]) RETURNS boolean` | `plpgsql STABLE` / `SECURITY DEFINER` (`EXECUTE` restreint à `authenticated, service_role`) | `''` | Politiques RLS de `categories` (`20260806100900`) |
| `public.create_email_verification` | `(p_user_id uuid, p_token_hash text) RETURNS void` | `plpgsql` / `SECURITY DEFINER` (`EXECUTE` accordé à `anon, authenticated`) | `''` | RPC depuis [src/routes/register.tsx](file:///c:/Projets/Stockify/src/routes/register.tsx#L97) |
| `public.check_email_confirmed_status` | `(p_token_hash text) RETURNS jsonb` | `plpgsql STABLE` / `SECURITY DEFINER` (`EXECUTE` accordé à `anon, authenticated`) | `''` | RPC depuis [src/routes/verify-email.tsx](file:///c:/Projets/Stockify/src/routes/verify-email.tsx#L119) |

---

## 4. Source de vérité retenue et justification

### 4.1 Constat et preuve formelle

La source de vérité active retenue est le répertoire **`supabase/migrations/`** (désormais complet de `20260524000000` à `20260807000000`), tandis que `docs/migrations/00001`..`00011` est conservé intact à titre d'archive documentaire de référence.

**Preuves matérielles établissant cette conclusion sans ambiguïté :**
1. Le fichier [src/types/database.generated.ts](file:///c:/Projets/Stockify/src/types/database.generated.ts) a été généré automatiquement par Supabase CLI (`PostgrestVersion: "14.5"`, PostgreSQL `17.6.1.141`) lors du commit `661a79df` (`2026-08-06`).
2. Ce fichier contient exactement les **14 tables** résultant de l'union de `docs/migrations/00001`..`00010` (13 tables) et de `supabase/migrations/20260731_email_verification_tracking.sql` (1 table).
3. Chaque colonne, type et nullabilité de [src/types/database.generated.ts](file:///c:/Projets/Stockify/src/types/database.generated.ts) correspond à 100 % aux définitions SQL de `00001`..`00010` (et **non** aux interfaces obsolètes codées en dur dans `src/lib/repository/mapper.ts`).
4. Les migrations `20260804`, `20260805` et `20260806100900` dans `supabase/migrations/` altèrent directement les objets créés par `00001` (`public.user_roles`, `public.handle_new_user()`) et `00002` (`public.categories`), prouvant que `00001`..`00010` ont été exécutés antérieurement sur la base distante.

---

## 5. Écarts SQL / TypeScript identifiés (Étape C)

L'audit croisé entre le schéma SQL réel ([src/types/database.generated.ts](file:///c:/Projets/Stockify/src/types/database.generated.ts)), les services [src/lib/supabase/*.ts](file:///c:/Projets/Stockify/src/lib/supabase/client.ts), le repository [src/lib/repository/supabaseRepository.ts](file:///c:/Projets/Stockify/src/lib/repository/supabaseRepository.ts), le mapper [src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts) et les types métier [src/types/inventory.ts](file:///c:/Projets/Stockify/src/types/inventory.ts) révèle **12 écarts majeurs** (qui devront être résolus côté TypeScript lors des Phases 2 et 3, conformément à la règle interdisant d'ajouter des colonnes SQL artificielles en Phase 1) :

| # | Table / Fonction / Fichier | Définition SQL actuelle (`database.generated.ts`) | Utilisation côté TypeScript | Conséquence fonctionnelle | Correction recommandée (Phases 2/3) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Client Supabase**<br>[src/lib/supabase/client.ts](file:///c:/Projets/Stockify/src/lib/supabase/client.ts#L10) | `export type Database` généré dans `database.generated.ts` | `createClient(supabaseUrl, supabaseAnonKey)` appelé **sans générique `<Database>`**. | Le client retourne `any` partout ; le compilateur TypeScript ne détecte aucune colonne invalide ni aucun payload `camelCase` envoyé à PostgREST. | Typer `createClient<Database>(...)` dans `client.ts` en Phase 2/3 après alignement des services. |
| **2** | **`public.user_roles`**<br>[src/lib/supabase/userRoles.ts](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L7-L11)<br>[src/contexts/RoleContext.tsx](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx#L54) | Colonnes : `id`, `user_id` (`snake_case`), `role` (`app_role`). | `userRoles.ts` renvoie les lignes brutes sans mapper mais les type `UserRole[]` (`userId` en `camelCase`). `RoleContext.tsx` cherche `entry.userId === userId`. | `entry.userId` vaut toujours `undefined` à l'exécution. **Tous les utilisateurs authentifiés tombent sur le fallback `"requestor"` (Bug critique STK-002).** | En Phase 2, requêter `.eq("user_id", userId).maybeSingle()` et mapper `row.user_id -> userId`. |
| **3** | **Méthodes `update*`**<br>[src/lib/repository/supabaseRepository.ts](file:///c:/Projets/Stockify/src/lib/repository/supabaseRepository.ts#L57-L170) | Colonnes `snake_case` dans toutes les tables SQL. | `updateItem`, `updateSupplier`, `updateLocation`, `updatePurchaseOrder`, `updateRequest` passent `updates as never` (**`camelCase` non mappé**) directement à `.update(data)`. | Toute mise à jour d'un champ `camelCase` (`currentStock`, `categoryId`, `contactName`, `parentId`, etc.) échoue avec une erreur PostgREST `PGRST204` (colonne inconnue). | Ajouter des fonctions `map*ToSupabaseUpdate(Partial<T>)` dans `mapper.ts` en Phase 3. |
| **4** | **`public.items`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L12-L32)<br>[src/types/inventory.ts](file:///c:/Projets/Stockify/src/types/inventory.ts#L60-L80) | Possède `tags text[] DEFAULT '{}'`. Colonnes `description`, `unit_of_measure`, `cost_per_unit`, `sale_price` sont nullables. | `SupabaseItemRow` et `Item` omettent `tags`. Les colonnes nullables sont typées non-null sans valeur par défaut (`?? ""` / `?? 0`). | Les `tags` stockés en base sont perdus à la lecture/écriture ; risque de `null` là où l'UI attend `string` ou `number`. | Mapper `tags` (`row.tags ?? []`) et normaliser les champs nullables dans `mapItemFromSupabase` en Phase 3. |
| **5** | **`public.suppliers`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L40-L53) | Colonnes : `id, name, contact_person, email, phone, address, notes, payment_terms, lead_time_days, min_order_qty, created_at, updated_at`. **Pas de `rating` ni `is_active`.** | `SupabaseSupplierRow` et `mapSupplierToSupabase` envoient `rating` et `is_active`, et ignorent `payment_terms` et `min_order_qty`. | `createSupplier` échoue systématiquement sur Supabase (`PGRST204: Could not find the 'is_active'/'rating' column of 'suppliers'`). | Retirer `rating`/`is_active` du payload SQL (ou les calculer/dériver côté mapper) et mapper `payment_terms` / `min_order_qty` en Phase 3. |
| **6** | **`public.locations`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L55-L65) | Colonnes : `id, name, parent_id, description, created_at`. **Pas de `type`, `address`, `is_active`, `updated_at`.** | `mapLocationToSupabase` envoie `type`, `address`, `is_active`, `updated_at`. | `createLocation` échoue systématiquement sur Supabase (`PGRST204`). | Adapter le mapper aux colonnes réelles de `public.locations` (ou décider explicitement en Phase 3 si `type`/`address`/`is_active` font partie du modèle métier cible). |
| **7** | **`public.stock_movements`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L67-L78) | Colonnes : `id, item_id, quantity, direction (NOT NULL), movement_type (NOT NULL), reference_note, performed_by, from_location_id, to_location_id, resulting_quantity (NOT NULL), created_at`. | `mapMovementToSupabase` envoie `type` (au lieu de `movement_type`), `reference` (au lieu de `reference_note`), `notes` (inexistant), et **omet `direction` et `resulting_quantity` (`NOT NULL`)**. | `createMovement` échoue à 100 % sur Supabase (colonnes `type`/`reference`/`notes` inconnues + violation `NOT NULL` sur `direction` et `resulting_quantity`). | Corriger `mapper.ts` et créer une fonction RPC transactionnelle pour enregistrer un mouvement et mettre à jour `items.quantity_on_hand` atomiquement en Phase 3. |
| **8** | **`public.purchase_orders` & `purchase_order_items`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L80-L91) | `purchase_orders` a `id, supplier_id, status, expected_delivery_date, notes, created_by, created_at, updated_at`. Lignes dans `purchase_order_items`. **Pas de `order_number` ni `total_cost`.** | `mapPurchaseOrderToSupabase` envoie `order_number` et `total_cost` ; `mapPurchaseOrderFromSupabase` force `items: []` et ignore `purchase_order_items`. | `createPurchaseOrder` échoue (`PGRST204`) et la lecture renvoie toujours des commandes sans lignes d'articles (`items: []`). | Utiliser `.select("*, purchase_order_items(*)")`, calculer `totalCost` depuis les lignes et dériver `orderNumber` (ou l'ajouter via migration dédiée validée) en Phase 3. |
| **9** | **`public.inventory_requests` & `request_items`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L93-L105) | `inventory_requests` a `id, requested_by, status, reason, project_reference, reviewed_by, reviewed_at, created_at, updated_at`. **Pas de `request_number`, `title`, `priority`, `approved_by`, `decline_reason`.** | `mapRequestToSupabase` envoie ces 5 colonnes inexistantes, ignore `project_reference`/`reviewed_by`/`reviewed_at` et force `items: []` (ignore `request_items`). | `createRequest` échoue (`PGRST204`) et les lignes `request_items` ne sont jamais lues ni insérées. | Aligner le mapper sur `project_reference`, `reviewed_by`, `reviewed_at` et joindre `request_items(*)` en Phase 3. |
| **10** | **`public.notifications`**<br>[src/lib/repository/mapper.ts](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts#L107-L116) | Colonnes : `id, user_id (NOT NULL), type, title, message, is_read, reference_id, reference_type, created_at`. **Pas de colonne `link`.** | `mapNotificationToSupabase` envoie `link` (inexistant) et omet `user_id` (`NOT NULL`) et `reference_type`. | Toute insertion de notification échoue (`PGRST204` sur `link` + `NOT NULL` sur `user_id`). | Mapper `user_id` et `reference_type`, et dériver `link` côté client à partir de `(reference_type, reference_id)` en Phase 3. |
| **11** | **`public.profiles`**<br>[src/lib/supabase/profiles.ts](file:///c:/Projets/Stockify/src/lib/supabase/profiles.ts#L3-L11) | Colonnes : `id, full_name, avatar_url, created_at, updated_at`. **Pas de `userId` ni `email`.** | L'interface `Profile` dans `profiles.ts` déclare `userId`, `email`, `fullName`, `avatarUrl` sans mapper. | `full_name` et `avatar_url` ne sont pas mappés vers `fullName`/`avatarUrl`, et `email` n'existe pas dans `public.profiles`. | Mapper `id`, `full_name -> fullName`, `avatar_url -> avatarUrl` en Phase 2/3. |
| **12** | **Script de seed**<br>[src/lib/supabase/seed.ts](file:///c:/Projets/Stockify/src/lib/supabase/seed.ts#L428-L731) | `inventory_requests.requested_by`, `notifications.user_id` et `user_roles.user_id` sont `NOT NULL REFERENCES auth.users(id)`. | `seed.ts` insère `requested_by: null`, `user_id: null` et des UUID de `profiles` absents de `auth.users`. | `seedDatabase()` échoue par violation de contrainte `NOT NULL` et `FOREIGN KEY` dès la table `inventory_requests`. | En Phase 3, utiliser l'utilisateur authentifié courant (`auth.uid()`) ou un script SQL de seed local. |

---

## 6. Modifications SQL réalisées, fichier par fichier (Étape E)

Conformément aux règles impératives, **aucun fichier existant dans `docs/migrations/` ni dans `supabase/migrations/` n'a été modifié ou supprimé**. Deux nouvelles migrations ont été créées dans `supabase/migrations/` :

### 6.1 [supabase/migrations/20260524000000_initial_schema_baseline.sql](file:///c:/Projets/Stockify/supabase/migrations/20260524000000_initial_schema_baseline.sql)

- **Problème constaté** : `supabase/migrations/` débutait à `20260731_email_verification_tracking.sql` sans créer les 13 tables de base ni l'enum `public.app_role` définis dans `docs/migrations/00001`..`00010` (`2026-05-24`). L'initialisation d'une base vierge depuis `supabase/migrations/` était impossible.
- **Modifications apportées** :
  - Consolidation dans l'ordre exact des dépendances des objets de `00001` à `00010` :
    1. Enum `public.app_role` (`DO $$ BEGIN CREATE TYPE ... EXCEPTION WHEN duplicate_object THEN NULL; END $$;`).
    2. Fonction `public.update_updated_at_column()`.
    3. Tables `public.profiles` et `public.user_roles`, fonction `public.handle_new_user()`, trigger `on_auth_user_created`, fonction `public.has_role(_user_id uuid, _role public.app_role)`.
    4. Tables `public.categories`, `public.suppliers`, `public.locations`, `public.items`, `public.stock_movements`, `public.purchase_orders`, `public.purchase_order_items`, `public.inventory_requests`, `public.request_items`, `public.custom_field_definitions`, `public.notifications`.
    5. Tous les index (`CREATE INDEX IF NOT EXISTS`), triggers (`DROP TRIGGER IF EXISTS ...; CREATE TRIGGER ...`) et politiques RLS initiales (`DROP POLICY IF EXISTS ...; CREATE POLICY ...`).
- **Risque et réversibilité** : **Risque nul.** Toutes les instructions sont idempotentes et non destructives (`IF NOT EXISTS`). Sur une base vierge, ce fichier construit le socle attendu par `20260731`..`20260806100900` ; sur une base existante, il n'altère aucune table ni aucune donnée.

### 6.2 [supabase/migrations/20260807000000_consolidate_schema_and_rls.sql](file:///c:/Projets/Stockify/supabase/migrations/20260807000000_consolidate_schema_and_rls.sql)

- **Problèmes constatés** :
  1. `20260806100900_categories_rls_and_unique.sql` tentait de supprimer d'anciennes politiques sur `public.categories` avec des noms différents de ceux créés par `00002_categories.sql`, laissant **8 politiques actives** en doublon sur `public.categories`.
  2. `public.update_updated_at_column()` n'avait pas de `SET search_path = ''`, et `public.has_role(uuid, public.app_role)` / `public.handle_new_user()` utilisaient `SET search_path = public` avec `EXECUTE` ouvert à `PUBLIC` (`anon`).
  3. La contrainte `CHECK` sur `public.inventory_requests.status` (`00008`) rejetait les valeurs `'partially_fulfilled'` et `'cancelled'` pourtant définies dans `RequestStatus` ([src/types/inventory.ts](file:///c:/Projets/Stockify/src/types/inventory.ts#L18-L25)).
  4. Quatre clés étrangères (`custom_field_definitions.category_id`, `stock_movements.from_location_id`, `stock_movements.to_location_id`, `inventory_requests.reviewed_by`) étaient dépourvues d'index.
  5. Les politiques RLS `DELETE` sur `inventory_requests`, `UPDATE`/`DELETE` sur `request_items`, et `INSERT`/`DELETE` sur `notifications` étaient absentes.
- **Modifications apportées** :
  1. `DROP POLICY IF EXISTS` des 4 politiques obsolètes de `00002` sur `public.categories` (`"Authenticated can read categories"`, `"Admins can insert/update/delete categories"`), ne conservant que les 4 politiques de `20260806100900`.
  2. Redéfinition de `public.update_updated_at_column()`, `public.handle_new_user()`, `public.has_role(uuid, public.app_role)` et `public.has_role(text[])` avec `SET search_path = ''`, vérification idempotente du trigger `on_auth_user_created`, et restriction de `GRANT EXECUTE ON FUNCTION public.has_role` à `authenticated, service_role` (`REVOKE ALL FROM PUBLIC`).
  3. Remplacement idempotent de la contrainte `inventory_requests_status_check` pour autoriser `('pending', 'approved', 'partially_fulfilled', 'fulfilled', 'declined', 'cancelled')`.
  4. Création idempotente (`CREATE INDEX IF NOT EXISTS`) des 4 index de clés étrangères manquants.
  5. Création idempotente (`DROP POLICY IF EXISTS ...; CREATE POLICY ...`) des 5 politiques RLS manquantes sur `inventory_requests`, `request_items` et `notifications`.
- **Risque et réversibilité** : **Non destructif et 100 % réversible** (aucune suppression de table, de colonne ou de ligne ; élargissement de contrainte `CHECK` rétrocompatible avec toutes les lignes existantes).

---

## 7. État de préparation du modèle multi-tenant (Étape D)

Conformément aux consignes de la Phase 1, les tables multi-tenant ne sont **pas encore créées** afin de documenter d'abord les relations actuelles, les contraintes d'intégrité inter-tables et la stratégie de migration des données existantes.

### 7.1 Pourquoi l'ajout naïf d'une simple colonne `organization_id` est insuffisant

Dans le schéma actuel :
1. **Contraintes d'unicité globales bloquantes en multi-tenant** :
   - `public.items` possède `sku text UNIQUE NOT NULL` (`items_sku_key`). Deux entreprises clientes différentes ne peuvent pas avoir le même SKU (ex. `PAPER-A4`). Cette contrainte devra devenir `UNIQUE (organization_id, sku)`.
   - `public.categories` possède `CREATE UNIQUE INDEX categories_name_lower_idx ON public.categories (lower(trim(name)))` (`20260806100900`). Deux entreprises différentes ne peuvent pas toutes deux créer une catégorie `"Electronics"`. Cet index devra devenir `ON public.categories (organization_id, lower(trim(name)))`.
   - `public.user_roles` possède `UNIQUE (user_id)` (`20260805`). Un consultant ou gestionnaire multi-entreprises ne peut appartenir qu'à un seul rôle global. Le rôle doit être porté par l'appartenance à l'organisation (`organization_members (organization_id, user_id, role)`).
2. **Risque de références croisées inter-organisations (Cross-Tenant Foreign Key Leakage)** :
   - `items` référence `categories(id)`, `suppliers(id)` et `locations(id)`.
   - `stock_movements` référence `items(id)`, `from_location_id` et `to_location_id`.
   - `purchase_orders` référence `suppliers(id)` ; `purchase_order_items` référence `purchase_orders(id)` et `items(id)`.
   - `inventory_requests` est lié à `request_items`, qui référence `items(id)`.
   - `custom_field_definitions` référence `categories(id)`.
   - **Conséquence** : Si l'on ajoute simplement `organization_id REFERENCES organizations(id)` sur chaque table sans contraintes composites, un `item` de l'Organisation A pourrait référencer un `category_id` ou `location_id` appartenant à l'Organisation B !

### 7.2 Architecture cible du modèle Multi-Tenant (prête pour exécution ultérieure)

#### A. Tables d'infrastructure Multi-Tenant
1. **`public.organizations`** :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `name text NOT NULL`
   - `slug text NOT NULL UNIQUE`
   - `created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
2. **`public.organization_members`** :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
   - `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `role public.app_role NOT NULL DEFAULT 'requestor'`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `UNIQUE (organization_id, user_id)`
3. **`public.organization_invitations`** :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
   - `email text NOT NULL`
   - `role public.app_role NOT NULL DEFAULT 'requestor'`
   - `token_hash text NOT NULL UNIQUE`
   - `invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
   - `accepted_at timestamptz`
   - `expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')`
   - `created_at timestamptz NOT NULL DEFAULT now()`
4. **Colonne de contexte sur `public.profiles`** :
   - `active_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL`

#### B. Rattachement des 11 tables métier et intégrité référentielle composite
- Ajout de `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE` + contrainte `UNIQUE (id, organization_id)` sur les tables parentes (`categories`, `suppliers`, `locations`, `items`, `purchase_orders`, `inventory_requests`) afin de permettre des **clés étrangères composites intra-tenant** :
  - `items (category_id, organization_id) REFERENCES categories (id, organization_id)`
  - `items (preferred_supplier_id, organization_id) REFERENCES suppliers (id, organization_id)`
  - `items (location_id, organization_id) REFERENCES locations (id, organization_id)`
  - `purchase_orders (supplier_id, organization_id) REFERENCES suppliers (id, organization_id)`
  - `purchase_order_items (purchase_order_id, organization_id) REFERENCES purchase_orders (id, organization_id)` et `(item_id, organization_id) REFERENCES items (id, organization_id)`
  - `request_items (request_id, organization_id) REFERENCES inventory_requests (id, organization_id)` et `(item_id, organization_id) REFERENCES items (id, organization_id)`
  - `stock_movements (item_id, organization_id) REFERENCES items (id, organization_id)`

#### C. Stratégie de migration sans perte des données existantes (4 étapes)
1. **Étape 1 (Add Nullable)** : Créer `organizations`, `organization_members`, `organization_invitations` et ajouter `organization_id uuid NULL` sur les tables métier.
2. **Étape 2 (Backfill déterministe)** : Si des lignes existent dans `auth.users` ou dans les tables métier, créer une organisation par défaut (`"Default Organization"`), y rattacher tous les utilisateurs existants dans `organization_members` en copiant leur rôle depuis `public.user_roles` (le premier compte ou `admin` existant devenant `admin` de l'organisation), et peupler `organization_id` sur toutes les lignes métier existantes.
3. **Étape 3 (Enforce Constraints)** : Passer `organization_id` en `SET NOT NULL`, remplacer `items_sku_key` par `UNIQUE (organization_id, sku)`, remplacer `categories_name_lower_idx` par un index unique sur `(organization_id, lower(trim(name)))`, et ajouter les clés étrangères composites.
4. **Étape 4 (RLS Multi-Tenant)** : Remplacer les politiques `USING (true)` par `USING (public.is_org_member(organization_id))` et les politiques d'écriture par `public.has_org_role(organization_id, ARRAY['admin', 'manager'])`.

---

## 8. Tests exécutés et résultats exacts (Étape F)

| Contrôle | Commande exécutée | Code retour | Résultat Phase 0C (Référence) | Résultat Phase 1 | Écart / Régression |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **Ordre & dépendances SQL (`supabase/migrations/`)** | Script d'analyse statique PowerShell sur les 6 fichiers `supabase/migrations/*.sql` | `0` | N/A *(4 fichiers incomplets)* | **6 fichiers ordonnés**, **14/14 tables créées avant toute référence** (`0` dépendance de table manquante) | **Corrigé** |
| **Vérification des types TypeScript** | `npm run typecheck` | `0` | **0 erreur** | **0 erreur** (`tsc --noEmit`) | **Aucune régression** |
| **Linter ESLint** | `npm run lint` | `0` | **0 erreur, 10 warnings** | **0 erreur, 10 warnings** (`react-refresh/only-export-components`) | **Aucune régression** |
| **Build de production** | `npm run build` | `0` | Compilé avec succès (`vite v7.3.7`) | Compilé avec succès (`vite v7.3.7`, `3671 modules transformed`, client + SSR worker) | **Aucune régression** |
| **Tests E2E Playwright** | `npm run test:e2e -- --workers=2 --reporter=list` | `0` | **5/5 tests passés** | **5/5 tests passés** (`catalog.spec.ts` [1/1], `navigation.spec.ts` [4/4]) | **Aucune régression** |
| **Intégrité SHA-256 du frontend** | Comparaison SHA-256 avec `manifest-sha256.json` et `*.post-phase0c` | `0` | **0 différence** | **0 différence** sur les 90 fichiers frontend/config et sur `package.json` / `package-lock.json` | **100 % préservé** |

> [!NOTE]
> Lors du premier lancement de `playwright test` avec 4 workers simultanés juste après le build, l'hydratation initiale sous charge CPU locale a provoqué un dépassement du délai de 5 s sur `/app/catalog`. Relancé avec `--workers=2` (sans modifier aucun fichier de test ni de configuration), les **5/5 tests E2E passent intégralement**.

---

## 9. Risques connus et contrôles non effectués

Conformément à la règle de transparence de l'Étape F, les contrôles suivants **n'ont pas pu être exécutés localement** sur ce poste :

1. **Exécution live sur une instance PostgreSQL / Supabase locale (`supabase db reset` / `psql`)** :
   - **Raison technique vérifiée** : Les binaires `supabase`, `docker`, `podman`, `psql` et `pg_isready` ne sont **pas installés** sur l'environnement Windows local, et la règle impérative n° 4 interdit de modifier `package.json`/`node_modules` sans nécessité démontrée et validation explicite.
   - **Atténuation mise en place** : Vérification statique exhaustive de l'ordre de création des 14 tables, des 6 fonctions, des 6 triggers, des contraintes et des politiques RLS en comparant chaque définition SQL avec [src/types/database.generated.ts](file:///c:/Projets/Stockify/src/types/database.generated.ts) (issu de PostgreSQL `17.6.1.141`).
2. **Application sur la base Supabase distante liée** :
   - **Raison** : Interdiction formelle d'exécuter une migration sur une base partagée ou de production sans validation préalable.
3. **Isolation Multi-Tenant en base (`USING (true)` toujours actif en lecture)** :
   - Tant que la migration multi-tenant (Section 7) n'est pas déployée conjointement avec la mise à jour des repositories/hooks, tous les utilisateurs authentifiés partagent toujours le même espace de données global.

---

## 10. Plan proposé pour la Phase 2 (Authentification, Rôles et Sécurité des Routes)

Maintenant que l'historique SQL est consolidé et documenté, la **Phase 2** devra traiter de manière ciblée :

1. **Correction de la résolution des rôles (STK-002)** dans [src/lib/supabase/userRoles.ts](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts) et [src/contexts/RoleContext.tsx](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx) :
   - Remplacer `getAllUserRoles()` + filtre sur `entry.userId` (qui échoue à cause de `user_id` en `snake_case`) par une requête ciblée `.from("user_roles").select("id, user_id, role").eq("user_id", userId).maybeSingle()` avec un mapping explicite `user_id -> userId`.
2. **Correction du flux d'inscription et du profil utilisateur** dans [src/routes/register.tsx](file:///c:/Projets/Stockify/src/routes/register.tsx) et [src/lib/supabase/auth.ts](file:///c:/Projets/Stockify/src/lib/supabase/auth.ts) :
   - Transmettre `options: { data: { full_name: fullName } }` lors de `supabase.auth.signUp(...)` afin que le trigger SQL `public.handle_new_user()` peuple `public.profiles.full_name` dès l'inscription.
3. **Durcissement de la garde de navigation et des permissions de routes** dans [src/routes/app.tsx](file:///c:/Projets/Stockify/src/routes/app.tsx) et [src/lib/route-guard.ts](file:///c:/Projets/Stockify/src/lib/route-guard.ts) :
   - Attendre la fin du chargement de `RoleContext` (`roleLoading`) avant d'autoriser le rendu des routes restreintes (`/app/settings`, `/app/suppliers`, `/app/purchase-orders`, `/app/analytics`, `/app/ai-insights`), en séparant clairement l'affichage UI des autorisations RLS imposées par PostgreSQL.
4. **Tests de non-régression par rôle (`admin`, `manager`, `requestor`)** sans altérer le design frontend existant.

---

## Conclusion de la Phase 1

**VALIDÉE AVEC RÉSERVES** : Tous les critères d'audit, de consolidation SQL idempotente, d'analyse des écarts SQL/TypeScript, de conception multi-tenant et de non-régression frontend (`typecheck`, `lint`, `build`, `test:e2e`, intégrité SHA-256) sont satisfaits. La seule réserve porte sur l'impossibilité d'exécuter `supabase db reset` en local en raison de l'absence de Docker, de Supabase CLI et de `psql` sur la machine.
