# STOCKIFY — RAPPORT DE PHASE 1D : VALIDATION RÉELLE DES MIGRATIONS SQL

**Date :** 17 octobre 2026  
**Projet :** Stockify (`C:\Projets\Stockify`)  
**Branche Git :** `feat/frontend-redesign-foundation`  
**Commit HEAD :** `8c09e8dfcb61a9179194bbeface143e48ad7083c`  
**Verdict :** **`PASS`**

---

## 1. Résumé exécutif

La Phase 1D avait pour unique objectif de lever l'incertitude laissée par la Phase 1 en validant l'exécution réelle, sur un moteur PostgreSQL local vierge, de l'intégralité de la chaîne des 6 migrations SQL de `supabase/migrations/`.

Suite au diagnostic de l'environnement hôte (Section 3) confirmant l'absence de Docker, Podman, Supabase CLI, `psql` et de distribution Linux WSL — ainsi que la présence dans `supabase/.temp/` de métadonnées pointant vers un projet Supabase distant sans fichier `supabase/config.toml` local —, l'utilisateur a validé l'**Option 1** : l'utilisation d'une instance PostgreSQL 18.6 locale isolée en mémoire/disque via `@electric-sql/pglite` (`PostgreSQL 18.6 on wasm32-unknown-emscripten`) installée hors du dépôt (`C:\Users\agra-\.gemini\antigravity\brain\2c26a8a0-b318-49a2-909c-3ca76ec4df9d\scratch\pg-validator`), complétée par un bootstrap minimal strictement local du schéma interne Supabase (`auth.users`, `auth.uid()`, `auth.role()`, et rôles `anon`, `authenticated`, `service_role`).

### Synthèse des résultats

| Contrôle | Statut | Détail factuel |
|---|---|---|
| **Exécution des 6 migrations sur base vierge** | **PASS** | `6/6` migrations exécutées dans l'ordre lexicographique en `105 ms`, `0` erreur SQL |
| **Tables `public` & RLS activé** | **PASS** | `14/14` tables créées avec `relrowsecurity = true` (`113` colonnes au total) |
| **Type énuméré `public.app_role`** | **PASS** | `['admin', 'manager', 'requestor']` |
| **Fonctions SQL & `search_path`** | **PASS** | `6/6` fonctions créées avec `prosecdef = true` (ou `invoker` pour trigger `updated_at`) et `proconfig = ['search_path=""']` |
| **Triggers (`public` + `auth.users`)** | **PASS** | `6/6` triggers actifs (`on_auth_user_created` + 5 triggers `*_updated_at`) |
| **Contraintes (`PK`, `FK`, `UNIQUE`, `CHECK`)** | **PASS** | `45` contraintes (`14` PK, `22` FK, `3` UNIQUE, `6` CHECK dont `inventory_requests_status_check` à 6 statuts) |
| **Index (`PK`, `UNIQUE`, fonctionnel, `FK`)** | **PASS** | `47` index dans `public` (incluant `categories_name_lower_idx` et les 4 index de clés étrangères ajoutés en Phase 1) |
| **Politiques RLS & déduplication** | **PASS** | `49` politiques RLS sur 13 tables (`0` sur `email_verification_tracking`), `0` doublon sur `categories` |
| **Tests dynamiques (Triggers, RPC, CHECK, RLS)** | **PASS** | Trigger signup, RPC email, `has_role` (2 surcharges), 6 statuts `inventory_requests`, unicité `categories`, isolation par rôle (`requestor` / `manager` / `admin`) et `REVOKE` sur `email_verification_tracking` |
| **Non-régression (`typecheck`, `lint`, `build`, `test:e2e`)** | **PASS** | `tsc --noEmit` (`0` erreur), `eslint` (`0` erreur, `10` warnings préexistants), `vite build` (client + SSR OK), Playwright (`5/5` tests passés) |
| **Préservation des fichiers frontend (SHA-256)** | **PASS** | `90/90` fichiers suivis/non-suivis du manifeste Phase 0 strictement identiques au bit près (`0` divergence) |

---

## 2. Branche et état Git initial / final

Aucune modification n'a été apportée aux fichiers du dépôt durant la Phase 1D (seul le présent rapport `STOCKIFY_PHASE1D_REPORT.md` a été ajouté à la racine).

- **Branche active :** `feat/frontend-redesign-foundation`
- **Commit HEAD :** `8c09e8dfcb61a9179194bbeface143e48ad7083c`
- **Index Git (`git diff --cached`) :** Vide (`0` fichier indexé)
- **Statut Git (`git status --short`) :**
  - `69` fichiers modifiés (`M`) : `67` fichiers de la refonte frontend + `package.json` et `package-lock.json` (mis à jour en Phase 0C)
  - `4` fichiers supprimés (`D`) : `bun.lock`, `bun.lockb` (Phase 0C) et `2` fichiers temporaires `e2e/eval-session.tmp.*.spec.ts`
  - `17` entrées non suivies (`??`) avant création de ce rapport : `12` fichiers/dossiers de la refonte frontend (`docs/frontend-audit-phase-*.md`, `e2e/*.spec.ts`, `src/components/ui/*`, `src/lib/analytics/`), `2` migrations SQL créées en Phase 1 (`20260524000000_initial_schema_baseline.sql`, `20260807000000_consolidate_schema_and_rls.sql`), et `3` rapports (`STOCKIFY_AUDIT_REPORT.md`, `STOCKIFY_REMEDIATION_PLAN.md`, `STOCKIFY_PHASE1_REPORT.md`).

---

## 3. Outils disponibles et versions

Le diagnostic en lecture seule exécuté à l'Étape A a établi l'état exact de la machine Windows :

| Outil | Statut sur la machine | Version / Détail |
|---|---|---|
| `node` | Disponible | `v24.12.0` (`C:\Program Files\nodejs\node.exe`) |
| `npm` | Disponible | `11.6.2` |
| `winget` | Disponible | `v1.12.470` |
| `docker` / `podman` | Absent | `MISSING` |
| `supabase` (CLI) | Absent | `MISSING` |
| `psql` / `pg_isready` / `initdb` / `postgres` | Absent | `MISSING` |
| `wsl --status` | Sans distribution | Version par défaut : 2, aucune distribution Linux installée |
| `@electric-sql/pglite` (isolé hors dépôt) | Installé dans `scratch/pg-validator` | `0.5.10` — **PostgreSQL 18.6** (`wasm32-unknown-emscripten`, compilé par `emcc 3.1.68`) |

---

## 4. Environnement PostgreSQL utilisé et preuve d'isolation locale

### 4.1 Vérification de sécurité `supabase/` (Étape B)

- `supabase/config.toml` : **Absent** (`Test-Path supabase/config.toml` = `False`).
- `supabase/.temp/` : Contient `linked-project.json`, `pooler-url`, `project-ref`, `cli-latest`, `postgres-version` (`17.6.1.141`), `gotrue-version` (`v2.195.0`), `rest-version` (`v14.5`), `storage-version` (`v1.68.1`).
- **Mesure de sécurité appliquée :** Conformément aux règles impératives, aucun fichier secret ou URL de connexion n'a été lu ni utilisé, et aucune commande `supabase db push` ou `supabase db reset` n'a été invoquée.

### 4.2 Preuve d'isolation de l'instance PostgreSQL locale

L'exécution SQL a été réalisée via `@electric-sql/pglite` dans le répertoire temporaire hors dépôt :
`C:\Users\agra-\.gemini\antigravity\brain\2c26a8a0-b318-49a2-909c-3ca76ec4df9d\scratch\pg-validator\validate-migrations.mjs`

- **Stockage :** Base PostgreSQL 18.6 éphémère purement en mémoire (`new PGlite()`, aucune connexion réseau sortante, aucun socket TCP distant, aucune lecture de `.env` ni de `supabase/.temp/`).
- **Version rapportée par `SELECT version(), current_database(), current_user;` :**
  ```json
  {
    "version": "PostgreSQL 18.6 (PGlite 0.5.10) on wasm32-unknown-emscripten, compiled by emcc (Emscripten gcc/clang-like replacement + linker emulating GNU ld) 3.1.68 (686212809826a8d364ef4ede0ef6fba2ff2ef4d1), 32-bit",
    "current_database": "template1",
    "current_user": "postgres"
  }
  ```
- **Bootstrap minimal du schéma `auth` de Supabase (exécuté avant la première migration) :**
  Pour reproduire fidèlement un environnement Supabase local vierge où le schéma `auth` préexiste aux migrations de `public`, le validateur initialise :
  - les rôles `anon`, `authenticated`, `service_role` ;
  - le schéma `auth` et la table `auth.users (id uuid PRIMARY KEY, email text UNIQUE, raw_user_meta_data jsonb, email_confirmed_at timestamptz, created_at timestamptz, updated_at timestamptz)` ;
  - les fonctions `auth.uid() RETURNS uuid` (lisant `current_setting('request.jwt.claim.sub', true)`) et `auth.role() RETURNS text` (lisant `current_setting('request.jwt.claim.role', true)`).

---

## 5. Liste des migrations exécutées dans l'ordre

Les 6 fichiers de `supabase/migrations/` ont été triés et exécutés dans l'ordre lexicographique strict :

| Ordre | Fichier de migration | SHA-256 | Rôle |
|---:|---|---|---|
| **1** | [`20260524000000_initial_schema_baseline.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260524000000_initial_schema_baseline.sql) | `99617139C805C5BABE58EBE2D2EA8A004518834937C320B59140FCA38FF61269` | Baseline consolidée des 11 fichiers historiques de `docs/migrations/` (`00001` à `00011`) |
| **2** | [`20260731_email_verification_tracking.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260731_email_verification_tracking.sql) | `206410B19DF4D723C23F6A43CBD09A4808A66BD973230E2D7BCB227FA7B06E91` | Table `email_verification_tracking` + RPC `create_email_verification` et `check_email_confirmed_status` |
| **3** | [`20260804_assign_default_role_on_signup.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260804_assign_default_role_on_signup.sql) | `CCD20B2D4A36827AE4A509F3E11EAA35E03E319EA27179F4CC491E863496CF08` | Redéfinition de `handle_new_user()` et du trigger `on_auth_user_created` |
| **4** | [`20260805_enforce_single_role_per_user.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260805_enforce_single_role_per_user.sql) | `910E8A2A192EC70ACCD3C4BF67B482DB5C617008AC03CFBFFF61E9AB42747B6A` | Déduplication `user_roles`, contrainte `user_roles_user_id_key UNIQUE (user_id)`, et `ON CONFLICT (user_id) DO NOTHING` |
| **5** | [`20260806100900_categories_rls_and_unique.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260806100900_categories_rls_and_unique.sql) | `D4FFC9EEA42CF358F999ED408BAEBFD055B8AD17E1FA7B547EC98B2F1E8DFEE3` | Surcharge `has_role(text[])`, index unique `categories_name_lower_idx`, politiques RLS `categories` pour `admin` + `manager` |
| **6** | [`20260807000000_consolidate_schema_and_rls.sql`](file:///c:/Projets/Stockify/supabase/migrations/20260807000000_consolidate_schema_and_rls.sql) | `EA6AC9F24B7F8ACE8D7F424DA1367494AA466981BE383DEDC7F3C95B9ADC5CEC` | Durcissement `search_path = ''`, nettoyage des politiques `categories` en doublon, extension CHECK `inventory_requests` (6 statuts), `REVOKE` sur `email_verification_tracking`, et 4 index de FK |

---

## 6. Résultats de l'exécution depuis une base vierge

### 6.1 Exécution sur base PostgreSQL vierge (1er passage)

| # | Migration | Statut | Durée | Erreur SQL |
|---:|---|---:|---:|---|
| 1 | `20260524000000_initial_schema_baseline.sql` | **PASS** | `69 ms` | Aucune |
| 2 | `20260731_email_verification_tracking.sql` | **PASS** | `11 ms` | Aucune |
| 3 | `20260804_assign_default_role_on_signup.sql` | **PASS** | `2 ms` | Aucune |
| 4 | `20260805_enforce_single_role_per_user.sql` | **PASS** | `12 ms` | Aucune |
| 5 | `20260806100900_categories_rls_and_unique.sql` | **PASS** | `3 ms` | Aucune |
| 6 | `20260807000000_consolidate_schema_and_rls.sql` | **PASS** | `8 ms` | Aucune |
| **Total** | **6 fichiers** | **PASS (6/6)** | **`105 ms`** | **`0` erreur** |

### 6.2 Test de ré-exécution directe (Idempotence brute hors table `schema_migrations`)

Conformément à l'Étape C.3, une seconde passe brute (sans suivi de version `supabase_migrations.schema_migrations`) a été testée sur la même base déjà migrée :
- **5 fichiers sur 6 sont intégralement idempotents** même en ré-exécution brute :
  - `20260524000000_initial_schema_baseline.sql` : **PASS** (`23 ms`)
  - `20260731_email_verification_tracking.sql` : **PASS** (`4 ms`)
  - `20260804_assign_default_role_on_signup.sql` : **PASS** (`1 ms`)
  - `20260806100900_categories_rls_and_unique.sql` : **PASS** (`3 ms`)
  - `20260807000000_consolidate_schema_and_rls.sql` : **PASS** (`8 ms`)
- **Seul le fichier historique `20260805_enforce_single_role_per_user.sql`** échoue en cas de ré-exécution brute sans table `schema_migrations` (`SQLSTATE 42P07: relation "user_roles_user_id_key" already exists` à la ligne 23 : `ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_key UNIQUE (user_id);`). Conformément à la règle interdisant de modifier les migrations historiques, ce fichier a été conservé tel quel ; lors d'une exécution standard par Supabase CLI, chaque version enregistrée dans `supabase_migrations.schema_migrations` n'est exécutée qu'une seule fois.

---

## 7. Résultats des contrôles SQL avec requêtes et résultats

### 7.1 Contrôle des tables et de l'activation RLS (`pg_class` / `information_schema.columns`)

**Requête exécutée :**
```sql
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced,
       (SELECT count(*)::int FROM information_schema.columns col
        WHERE col.table_schema = 'public' AND col.table_name = c.relname) AS column_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;
```

**Résultat (`14` tables, `14/14` avec `rls_enabled = true`) :**

| Table (`public`) | `rls_enabled` | `column_count` | Colonnes principales vérifiées |
|---|---:|---:|---|
| `categories` | `true` | `5` | `id`, `name`, `description`, `color`, `created_at` |
| `custom_field_definitions` | `true` | `7` | `id`, `entity_type`, `field_name`, `field_type`, `options`, `required`, `created_at` |
| `email_verification_tracking` | `true` | `5` | `id`, `user_id`, `token_hash`, `created_at`, `expires_at` |
| `inventory_requests` | `true` | `9` | `id`, `requested_by`, `department`, `status`, `notes`, `approved_by`, `fulfilled_at`, `created_at`, `updated_at` |
| `items` | `true` | `20` | `id`, `sku`, `name`, `description`, `category_id`, `supplier_id`, `location_id`, `quantity`, `unit`, `reorder_point`, `reorder_quantity`, `unit_cost`, `selling_price`, `status`, `image_url`, `barcode`, `tags`, `custom_fields`, `created_at`, `updated_at` |
| `locations` | `true` | `5` | `id`, `name`, `type`, `parent_id`, `created_at` |
| `notifications` | `true` | `9` | `id`, `user_id`, `type`, `severity`, `title`, `message`, `link_to`, `read`, `created_at` |
| `profiles` | `true` | `5` | `id`, `email`, `full_name`, `created_at`, `updated_at` |
| `purchase_order_items` | `true` | `6` | `id`, `po_id`, `item_id`, `quantity_ordered`, `quantity_received`, `unit_cost` |
| `purchase_orders` | `true` | `8` | `id`, `supplier_id`, `status`, `expected_date`, `notes`, `created_by`, `created_at`, `updated_at` |
| `request_items` | `true` | `4` | `id`, `request_id`, `item_id`, `quantity_requested` |
| `stock_movements` | `true` | `11` | `id`, `item_id`, `type`, `quantity`, `quantity_before`, `quantity_after`, `from_location_id`, `to_location_id`, `reference`, `notes`, `performed_by`, `created_at` |
| `suppliers` | `true` | `12` | `id`, `name`, `contact_name`, `email`, `phone`, `address`, `website`, `notes`, `lead_time_days`, `rating`, `created_at`, `updated_at` |
| `user_roles` | `true` | `3` | `id`, `user_id`, `role` |

---

### 7.2 Contrôle du type énuméré `public.app_role` (`pg_type` / `pg_enum`)

**Requête exécutée :**
```sql
SELECT t.typname AS enum_name,
       array_agg(e.enumlabel ORDER BY e.enumsortorder) AS enum_values
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
GROUP BY t.typname;
```

**Résultat :**
- `enum_name`: `app_role`
- `enum_values`: `["admin", "manager", "requestor"]`

---

### 7.3 Contrôle des fonctions SQL et de `search_path` (`pg_proc`)

**Requête exécutée :**
```sql
SELECT p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_function_result(p.oid) AS return_type,
       p.prosecdef AS security_definer,
       p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY p.proname, args;
```

**Résultat (`6` fonctions, toutes avec `search_path=""`) :**

| Fonction (`public`) | Arguments | Type retour | `security_definer` | `proconfig` (`search_path`) |
|---|---|---|---:|---|
| `check_email_confirmed_status` | `p_token_hash text` | `jsonb` | `true` | `["search_path=\"\""]` |
| `create_email_verification` | `p_user_id uuid, p_token_hash text` | `void` | `true` | `["search_path=\"\""]` |
| `handle_new_user` | *(aucun)* | `trigger` | `true` | `["search_path=\"\""]` |
| `has_role` | `_user_id uuid, _role app_role` | `boolean` | `true` | `["search_path=\"\""]` |
| `has_role` | `allowed_roles text[]` | `boolean` | `true` | `["search_path=\"\""]` |
| `update_updated_at_column` | *(aucun)* | `trigger` | `false` | `["search_path=\"\""]` |

---

### 7.4 Contrôle des triggers (`pg_trigger`)

**Requête exécutée :**
```sql
SELECT tg.tgname AS trigger_name,
       n.nspname AS table_schema,
       c.relname AS table_name,
       p.proname AS function_name
FROM pg_trigger tg
JOIN pg_class c ON c.oid = tg.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = tg.tgfoid
WHERE NOT tg.tgisinternal
  AND n.nspname IN ('public', 'auth')
ORDER BY n.nspname, c.relname, tg.tgname;
```

**Résultat (`6` triggers actifs) :**

| Trigger | Schéma | Table | Fonction appelée |
|---|---|---|---|
| `on_auth_user_created` | `auth` | `users` | `handle_new_user` |
| `inventory_requests_updated_at` | `public` | `inventory_requests` | `update_updated_at_column` |
| `items_updated_at` | `public` | `items` | `update_updated_at_column` |
| `profiles_updated_at` | `public` | `profiles` | `update_updated_at_column` |
| `purchase_orders_updated_at` | `public` | `purchase_orders` | `update_updated_at_column` |
| `suppliers_updated_at` | `public` | `suppliers` | `update_updated_at_column` |

---

### 7.5 Contrôle des contraintes (`pg_constraint`)

**Requête exécutée :**
```sql
SELECT c.relname AS table_name,
       con.conname AS constraint_name,
       con.contype AS constraint_type,
       pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
ORDER BY c.relname, con.contype, con.conname;
```

**Résultat (`45` contraintes au total : `14` PK, `22` FK, `3` UNIQUE, `6` CHECK) :**
- **Contraintes `UNIQUE` (`contype = 'u'`) :**
  1. `email_verification_tracking` : `email_verification_tracking_token_hash_key` — `UNIQUE (token_hash)`
  2. `items` : `items_sku_key` — `UNIQUE (sku)`
  3. `user_roles` : `user_roles_user_id_key` — `UNIQUE (user_id)`
- **Contraintes `CHECK` (`contype = 'c'`) :**
  1. `custom_field_definitions_field_type_check` : `CHECK ((field_type = ANY (ARRAY['text'::text, 'number'::text, 'date'::text, 'boolean'::text, 'select'::text])))`
  2. `inventory_requests_status_check` : `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'partially_fulfilled'::text, 'fulfilled'::text, 'declined'::text, 'cancelled'::text])))` *(6 statuts alignés sur `RequestStatus`)*
  3. `locations_type_check` : `CHECK ((type = ANY (ARRAY['warehouse'::text, 'zone'::text, 'aisle'::text, 'shelf'::text, 'bin'::text, 'store'::text, 'other'::text])))`
  4. `notifications_severity_check` : `CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'critical'::text])))`
  5. `purchase_orders_status_check` : `CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'partially_received'::text, 'received'::text, 'cancelled'::text])))`
  6. `stock_movements_type_check` : `CHECK ((type = ANY (ARRAY['received'::text, 'dispensed'::text, 'transferred'::text, 'adjusted'::text, 'returned'::text, 'damaged'::text])))`

---

### 7.6 Contrôle des index (`pg_indexes`)

**Requête exécutée :**
```sql
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;
```

**Résultat (`47` index dans `public`, dont les index critiques vérifiés ci-dessous) :**
- `categories_name_lower_idx` : `CREATE UNIQUE INDEX categories_name_lower_idx ON public.categories USING btree (lower(TRIM(BOTH FROM name)))`
- `idx_email_verification_token_hash` : `CREATE INDEX idx_email_verification_token_hash ON public.email_verification_tracking USING btree (token_hash)`
- `idx_inventory_requests_approved_by` *(ajouté par `20260807000000`)* : `CREATE INDEX idx_inventory_requests_approved_by ON public.inventory_requests USING btree (approved_by)`
- `idx_purchase_orders_created_by` *(ajouté par `20260807000000`)* : `CREATE INDEX idx_purchase_orders_created_by ON public.purchase_orders USING btree (created_by)`
- `idx_stock_movements_from_location` *(ajouté par `20260807000000`)* : `CREATE INDEX idx_stock_movements_from_location ON public.stock_movements USING btree (from_location_id)`
- `idx_stock_movements_to_location` *(ajouté par `20260807000000`)* : `CREATE INDEX idx_stock_movements_to_location ON public.stock_movements USING btree (to_location_id)`
- `user_roles_user_id_key` : `CREATE UNIQUE INDEX user_roles_user_id_key ON public.user_roles USING btree (user_id)`

---

### 7.7 Contrôle des politiques RLS et absence de doublons (`pg_policies`)

**Requêtes exécutées :**
```sql
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, cmd, policyname;

SELECT tablename, cmd, count(*)::int AS policy_count, array_agg(policyname ORDER BY policyname) AS policies
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename, cmd
HAVING count(*) > 1
ORDER BY tablename, cmd;
```

**Résultat (`49` politiques RLS réparties sur 13 tables ; `0` politique sur `email_verification_tracking`) :**
- **Politiques sur `public.categories` (`4` politiques exactement, `0` doublon) :**
  1. `SELECT` : `"Authenticated users can read categories"` (`qual: true`, `roles: {authenticated}`)
  2. `INSERT` : `"Admins and managers can insert categories"` (`with_check: has_role(ARRAY['admin'::text, 'manager'::text])`, `roles: {authenticated}`)
  3. `UPDATE` : `"Admins and managers can update categories"` (`qual` & `with_check`: `has_role(ARRAY['admin'::text, 'manager'::text])`, `roles: {authenticated}`)
  4. `DELETE` : `"Admins and managers can delete categories"` (`qual: has_role(ARRAY['admin'::text, 'manager'::text])`, `roles: {authenticated}`)
- **Résultat de la requête de détection de doublons (`HAVING count(*) > 1`) :**
  Une seule entrée retournée dans tout le schéma `public`, qui est intentionnelle :
  - `profiles` (`SELECT`, `2` politiques) : `["Admins can read all profiles", "Users can read own profile"]`.
  - **Les anciens doublons sur `categories` (`"Admins can insert/update/delete categories"`) ont bien été éliminés par `20260807000000_consolidate_schema_and_rls.sql`.**

---

### 7.8 Résultats des tests dynamiques d'exécution (Triggers, RPC, Contraintes, RLS)

Tous les tests comportementaux exécutés sur l'instance PostgreSQL 18.6 locale ont réussi :

1. **Trigger `on_auth_user_created` (`handle_new_user()`) :**
   - Insertion d'un utilisateur `11111111-1111-1111-1111-111111111111` (`alice@stockify.local`, `{"full_name": "Alice Test"}`) dans `auth.users`.
   - Vérification automatique dans `public.profiles` : ligne créée avec `email = 'alice@stockify.local'` et `full_name = 'Alice Test'`.
   - Vérification automatique dans `public.user_roles` : ligne créée avec `role = 'requestor'`.
2. **Contrainte `user_roles_user_id_key` (`UNIQUE (user_id)`) :**
   - `INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin') ON CONFLICT (user_id) DO NOTHING` : ignoré sans erreur, un seul rôle conservé.
3. **Fonctions RPC `create_email_verification` & `check_email_confirmed_status` :**
   - Avant confirmation (`email_confirmed_at IS NULL`) : `SELECT public.check_email_confirmed_status('hash_abc_123')` retourne `{"confirmed": false, "expired": false}`.
   - Après `UPDATE auth.users SET email_confirmed_at = now()` : retourne `{"confirmed": true, "expired": false}`.
4. **Surcharges `public.has_role` :**
   - `has_role('11111111-1111-1111-1111-111111111111'::uuid, 'requestor'::public.app_role)` $\rightarrow$ `true`.
   - Sous claim JWT `sub = '11111111-1111-1111-1111-111111111111'` : `has_role(ARRAY['requestor', 'manager'])` $\rightarrow$ `true` ; `has_role(ARRAY['admin', 'manager'])` $\rightarrow$ `false`.
5. **Contrainte `inventory_requests_status_check` (6 statuts) :**
   - Les 6 statuts (`pending`, `approved`, `partially_fulfilled`, `fulfilled`, `declined`, `cancelled`) sont acceptés sans erreur sur `public.inventory_requests`.
   - Un statut invalide (`'invalid_status'`) est immédiatement rejeté avec `SQLSTATE 23514` (`check_violation`).
6. **Index unique fonctionnel `categories_name_lower_idx` :**
   - Après insertion de `'  Electronics  '`, l'insertion de `'electronics'` est immédiatement rejetée avec `SQLSTATE 23505` (`unique_violation`).
7. **Application effective des politiques RLS et des `REVOKE` sous `SET ROLE authenticated` :**
   - Utilisateur `requestor` tentant `INSERT INTO public.categories` $\rightarrow$ **bloqué** (`SQLSTATE 42501: new row violates row-level security policy for table "categories"`).
   - Utilisateur promu `manager` tentant `INSERT INTO public.categories` $\rightarrow$ **autorisé** (`PASS`).
   - Utilisateur `manager` tentant `INSERT INTO public.locations` (réservé `admin`) $\rightarrow$ **bloqué** (`SQLSTATE 42501: new row violates row-level security policy for table "locations"`).
   - Utilisateur promu `admin` tentant `INSERT INTO public.locations` $\rightarrow$ **autorisé** (`PASS`).
   - Rôle `authenticated` tentant `SELECT * FROM public.email_verification_tracking` $\rightarrow$ **bloqué** (`SQLSTATE 42501: permission denied for table email_verification_tracking`).

---

## 8. Erreurs découvertes et corrections appliquées

- **Erreurs dans les migrations SQL du dépôt :** **Aucune (`0`)**. Les 6 migrations de `supabase/migrations/` se sont exécutées du premier coup sans erreur de syntaxe, de dépendance, de type ou de permission sur PostgreSQL 18.6. Aucune retouche des fichiers SQL du dépôt n'a donc été nécessaire.
- **Note méthodologique sur le harnais de test RLS (`verify-rls.mjs`) :** Lors de l'écriture initiale du script de test RLS dans `scratch/pg-validator`, l'utilisation de `SET LOCAL "request.jwt.claim.sub"` en dehors d'un bloc `BEGIN ... COMMIT` réinitialisait le paramètre de session immédiatement après l'instruction `SET LOCAL`. Le script de test a été ajusté pour utiliser `SET "request.jwt.claim.sub"` au niveau de la session courante avant `SET ROLE authenticated`, permettant de valider le comportement exact des politiques RLS.

---

## 9. Résultats des 4 commandes de non-régression

Les 4 commandes de vérification ont été exécutées sur l'arbre de travail :

| Commande | Code de sortie | Résultat détaillé |
|---|---:|---|
| `npm run typecheck` (`tsc --noEmit`) | `0` | **PASS** — `0` erreur TypeScript |
| `npm run lint` (`eslint .`) | `0` | **PASS** — `0` erreur, `10` warnings `react-refresh/only-export-components` préexistants inchangés |
| `npm run build` (`vite build`) | `0` | **PASS** — Build client (`19.88s`, 3671 modules) et build SSR (`17.85s`, 3733 modules) réussis |
| `npm run test:e2e` (`playwright test --workers=2 --reporter=list`) | `0` | **PASS** — `5/5` tests E2E Chromium réussis en `1.4m` (`navigation.spec.ts` [4 tests] + `catalog.spec.ts` [1 test]) |

---

## 10. État des modifications frontend préexistantes

Un contrôle cryptographique automatisé a comparé les empreintes SHA-256 actuelles des fichiers de l'arbre de travail avec le manifeste de référence de la Phase 0 (`C:\Users\agra-\.gemini\antigravity\brain\2c26a8a0-b318-49a2-909c-3ca76ec4df9d\scratch\phase0-backup\manifest-sha256.json`) :

- **Fichiers vérifiés (hors `package.json` et `package-lock.json` mis à jour en Phase 0C) :** `90` fichiers (`67` fichiers suivis modifiés + `23` fichiers non suivis initiaux incluant les 11 fichiers de `docs/migrations/`).
- **Correspondance SHA-256 :** **`90 / 90` (`100 %` identiques, `0` fichier altéré, `0` fichier manquant)**.
- **Empreintes des fichiers de dépendances (inchangés depuis la fin de la Phase 0C) :**
  - `package.json` : `07F48BE9DFC256B601C15B6BF5203779E7B2D6ADC0265D3123546FD1F30AFA7A`
  - `package-lock.json` : `1CC40FE7848EFB2818EAAB1B4594A6E1FD1B46057A9C6ED55ABB37E7DE6F6237`

---

## 11. Limites de validation restantes

Bien que l'exécution SQL réelle sur moteur PostgreSQL (`PGlite` / PostgreSQL 18.6) ait validé l'intégralité du DDL, des fonctions PL/pgSQL, des triggers, des contraintes, des index et des politiques RLS du schéma `public`, deux éléments spécifiques à la pile complète Supabase Docker restent à noter en toute transparence :

1. **Absence du conteneur GoTrue / PostgREST complet :** Le schéma `auth` (`auth.users`, `auth.uid()`, `auth.role()`) et les rôles (`anon`, `authenticated`, `service_role`) ont été émulés localement dans PostgreSQL. Le comportement de bout en bout d'un serveur HTTP GoTrue + PostgREST (`supabase start` sous Docker) n'a pas été exécuté faute de Docker sur la machine hôte.
2. **Migration historique `20260805_enforce_single_role_per_user.sql` non idempotente hors `schema_migrations` :** Comme documenté en Section 6.2, ce fichier historique utilise `ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_key UNIQUE (user_id);` sans bloc `DO $$ IF NOT EXISTS`. Il s'exécute parfaitement sur une base vierge et via Supabase CLI (qui trace chaque version dans `supabase_migrations.schema_migrations`), mais ne doit pas être rejoué manuellement deux fois sur la même base sans filtrage par version.

---

## 12. Verdict

### **`PASS`**

Toutes les migrations de `supabase/migrations/` (`20260524000000` à `20260807000000`) s'exécutent proprement et sans erreur sur une base PostgreSQL locale vierge, tous les contrôles de catalogue et tests comportementaux (triggers, RPC, contraintes `CHECK`/`UNIQUE`, politiques RLS et permissions) passent, les 4 commandes de non-régression réussissent, et 100 % des modifications frontend préexistantes sont intactes.

La couche SQL de base est désormais **validée** et prête pour l'ouverture de la **Phase 2** (architecture multi-tenant, RBAC et authentification) dès votre validation.
