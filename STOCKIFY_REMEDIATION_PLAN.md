# STOCKIFY — PLAN DE REMÉDIATION PRIORITAIRE (PHASE 1)

- **Date d'élaboration** : 16 octobre 2026
- **Référence d'audit** : [STOCKIFY_AUDIT_REPORT.md](file:///c:/Projets/Stockify/STOCKIFY_AUDIT_REPORT.md)
- **Dépôt** : `c:\Projets\Stockify`
- **Branche active** : `feat/frontend-redesign-foundation` (`HEAD` : `8c09e8d`)
- **Statut** : **Planification exclusivement — Aucune modification de code, de migration ou de données n'a été effectuée.**

---

## 1. Vérification de l'état actuel et rapprochement avec l'audit

### 1.1 État de l'arbre Git et des branches locales

La vérification exécutée sur le dépôt (`git status -sb`, `git branch -vv`, `git log`) confirme l'état suivant :
- **Branche active** : `feat/frontend-redesign-foundation` pointant sur le commit `8c09e8d` (*"feat: add deterministic scroll-driven Stockify hero animation"*).
- **Modifications locales non commitées** :
  - **73 fichiers modifiés (`M`)** dans le working tree (`package.json`, `src/styles.css`, `src/contexts/RoleContext.tsx`, `src/hooks/*`, `src/routes/*`, `src/components/*`, `src/i18n/locales/{en,fr,ar}/*`).
  - **2 fichiers temporaires supprimés (`D`)** : `e2e/eval-session.tmp.1773812819578.spec.ts` et `e2e/eval-session.tmp.1773814325509.spec.ts`.
  - **13 fichiers/dossiers non suivis (`??`)** : `STOCKIFY_AUDIT_REPORT.md`, `docs/frontend-audit-phase-{1,2,3}.md`, `e2e/{catalog,navigation}.spec.ts`, `src/components/ui/{field,filter-bar,icon-button,kpi-card,page-header,search-input}.tsx`, `src/lib/analytics/`.

### 1.2 Confirmation des constats de l'audit

Tous les problèmes `STK-001` à `STK-015` documentés dans [STOCKIFY_AUDIT_REPORT.md](file:///c:/Projets/Stockify/STOCKIFY_AUDIT_REPORT.md) sont **confirmés et toujours présents** dans le code actuel de la branche active :
- **`STK-001` (Multi-tenant & RLS)** : 0 colonne `organization_id`/`company_id` dans `docs/migrations/*`, `supabase/migrations/*` et `src/types/database.generated.ts`. Politiques `SELECT` en `USING (true)` sur toutes les tables métier.
- **`STK-002` (RBAC & `RoleContext`)** : [`src/contexts/RoleContext.tsx:51-55`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx#L51-L55) appelle `getAllUserRoles()` ([`src/lib/supabase/userRoles.ts:7-11`](file:///c:/Projets/Stockify/src/lib/supabase/userRoles.ts#L7-L11)) et compare `entry.userId === userId` sur des lignes brutes en `snake_case` (`user_id`), forçant systématiquement `"requestor"`. [`src/routes/app.tsx:26,35`](file:///c:/Projets/Stockify/src/routes/app.tsx#L26-L40) ignore toujours `loading` de `useRole()`.
- **`STK-003` & `STK-004` (Dépendance `DemoStore` & Mappers)** : [`src/hooks/useInventoryData.ts:225,333,340`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L221-L341), [`src/hooks/useLocations.ts:47`](file:///c:/Projets/Stockify/src/hooks/useLocations.ts#L40-L50) et [`src/hooks/useNotifications.ts:13`](file:///c:/Projets/Stockify/src/hooks/useNotifications.ts#L11-L55) retournent `[]` hors démo ; 9 mutations dans [`src/hooks/useInventoryMutations.ts`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L84-L205) utilisent `useDemoMutation` ; [`src/lib/repository/mapper.ts`](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts) et [`src/lib/repository/supabaseRepository.ts`](file:///c:/Projets/Stockify/src/lib/repository/supabaseRepository.ts) comportent toutes les incompatibilités de colonnes signalées.
- **`STK-005` (Migrations scindées)** : 11 fichiers dans `docs/migrations/` et 4 fichiers dans `supabase/migrations/`.
- **`STK-006` à `STK-010`** : Double comptage du stock dans [`src/routes/app.purchase-orders.tsx:191-212`](file:///c:/Projets/Stockify/src/routes/app.purchase-orders.tsx#L191-L212), clés i18n cassées dans `src/components/public/*`, perte de `fullName` dans [`src/routes/register.tsx:89`](file:///c:/Projets/Stockify/src/routes/register.tsx#L89), vulnérabilités `npm audit` et fonctions `SECURITY DEFINER` exposées.

### 1.3 Divergences et précisions complémentaires identifiées lors de la vérification

L'analyse croisée de l'arbre de travail et des autres branches locales a mis en évidence **3 éléments importants** à intégrer au plan de remédiation :

1. **Présence de correctifs partiels non fusionnés sur la branche locale `fix/authentication-flow` (`5414bb5`)** :
   - La branche locale `fix/authentication-flow` contient 4 commits (`08dfacb`, `72e63a6`, `622a8f9`, `cb7e8f0`, `5414bb5`) dont **seules les migrations SQL** (`20260804` et `20260805`) ont été rapatriées sur `main` via la PR `#2` (`5f14429`).
   - Le commit `622a8f9` (*"fix(roles): load and map user roles safely"*) sur `fix/authentication-flow` avait déjà corrigé `src/lib/supabase/userRoles.ts` (ajout de `mapRow` et `getRoleForUser`) et `src/contexts/RoleContext.tsx`, **mais n'a jamais été fusionné dans `main` ni dans `feat/frontend-redesign-foundation`**.
   - **Attention** : Ce commit `622a8f9` (ainsi que `c459eca`) sur `fix/authentication-flow` **ne doit pas être cherry-pické tel quel**, car il supprimait la prise en charge de `isDemo` dans `src/routes/app.tsx` (`if (!authLoading && !user) navigate({ to: "/login" })`), ce qui cassait totalement le mode Démo.
2. **Modification locale de `ssr: false` sur certaines routes** :
   - Dans l'arbre de travail modifié (`M`) de `feat/frontend-redesign-foundation`, la propriété `ssr: false` a été retirée de [`src/routes/app.tsx`](file:///c:/Projets/Stockify/src/routes/app.tsx), [`src/routes/register.tsx`](file:///c:/Projets/Stockify/src/routes/register.tsx) et [`src/routes/verify-email.tsx`](file:///c:/Projets/Stockify/src/routes/verify-email.tsx), alors qu'elle est toujours présente sur d'autres routes (`index.tsx`, `app.dashboard.tsx`, `app.catalog.tsx`, etc.). Cela renforce l'obligation de sécuriser les accès directs à `localStorage`/`sessionStorage` (ex. `useOnboarding.ts:14`, `register-draft.ts`).
3. **Arbre de travail non commité (73 fichiers `M` et 12 fichiers `??`)** :
   - Avant d'entamer la Phase 1 d'implémentation, il sera impératif de figer un point de sauvegarde Git propre de ces travaux d'interface en cours afin de ne mélanger aucune refonte visuelle avec les migrations SQL et les correctifs de sécurité.

---

## 2. Plan de sécurité et Architecture Multi-Tenant (`STK-001`, `STK-010`)

### 2.1 Principes directeurs de l'architecture Multi-Tenant

Une simple addition de colonne `company_id` sur toutes les tables est **insuffisante et dangereuse** si :
1. Un utilisateur peut insérer un article (`items`) dans l'Organisation A tout en le rattachant à un `category_id`, `preferred_supplier_id` ou `location_id` appartenant à l'Organisation B (**corruption référentielle inter-tenants**).
2. Un utilisateur peut insérer une ligne de commande (`purchase_order_items`) ou de demande (`request_items`) référençant un `item_id` d'une autre organisation.
3. Les contraintes d'unicité (`items_sku_key UNIQUE (sku)`, `categories_name_lower_idx UNIQUE (lower(trim(name)))`) restent globales à toute la base PostgreSQL au lieu d'être scopées par entreprise (empêchant l'Entreprise B d'utiliser le même SKU `"SKU-001"` ou la même catégorie `"Electronics"` que l'Entreprise A !).

### 2.2 Modèle de données des Entreprises (`organizations`), Membres et Invitations

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : "emploie"
  ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : "invite"
  PROFILES ||--o{ ORGANIZATION_MEMBERS : "appartient à"
  ORGANIZATIONS ||--o{ CATEGORIES : "possède"
  ORGANIZATIONS ||--o{ SUPPLIERS : "possède"
  ORGANIZATIONS ||--o{ LOCATIONS : "possède"
  ORGANIZATIONS ||--o{ ITEMS : "possède"
  ORGANIZATIONS ||--o{ STOCK_MOVEMENTS : "trace"
  ORGANIZATIONS ||--o{ PURCHASE_ORDERS : "commande"
  ORGANIZATIONS ||--o{ INVENTORY_REQUESTS : "demande"
  ORGANIZATIONS ||--o{ CUSTOM_FIELD_DEFINITIONS : "configure"
  ORGANIZATIONS ||--o{ NOTIFICATIONS : "notifie"

  ORGANIZATIONS {
    uuid id PK
    text name
    text slug UK
    jsonb reorder_defaults
    timestamptz created_at
    timestamptz updated_at
  }

  ORGANIZATION_MEMBERS {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    app_role role
    boolean is_active
    timestamptz joined_at
  }

  ORGANIZATION_INVITATIONS {
    uuid id PK
    uuid organization_id FK
    text email
    app_role role
    text token_hash UK
    uuid invited_by FK
    timestamptz expires_at
    timestamptz accepted_at
  }
```

#### Définition des nouvelles tables structurantes :
1. **`public.organizations`** :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `name text NOT NULL CHECK (char_length(trim(name)) >= 2)`
   - `slug text NOT NULL UNIQUE`
   - `reorder_defaults jsonb NOT NULL DEFAULT '{"reorderPoint": 10, "reorderQuantity": 25, "leadTimeDays": 7}'::jsonb` *(remplace le stockage éphémère de `ReorderDefaults.tsx` dans `DemoStore`)*
   - `created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
2. **`public.organization_members`** *(remplace fonctionnellement la table globale `public.user_roles`)* :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
   - `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `role public.app_role NOT NULL DEFAULT 'requestor'`
   - `is_active boolean NOT NULL DEFAULT true`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `updated_at timestamptz NOT NULL DEFAULT now()`
   - **Contraintes** :
     - `UNIQUE (organization_id, user_id)` : un utilisateur possède un seul rôle par organisation, mais peut appartenir à plusieurs organisations.
     - Index : `idx_org_members_user_org (user_id, organization_id) WHERE is_active = true`.
3. **`public.organization_invitations`** :
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
   - `email text NOT NULL`
   - `role public.app_role NOT NULL DEFAULT 'requestor'`
   - `token_hash text NOT NULL UNIQUE`
   - `invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
   - `status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired'))`
   - `expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - **Contrainte** : Index unique partiel `UNIQUE (organization_id, lower(trim(email))) WHERE status = 'pending'`.
4. **Évolution de `public.profiles`** :
   - Ajout de `email text` (synchronisé depuis `auth.users.email` dans `handle_new_user()`, nécessaire pour `UserManagement.tsx` et `profiles.ts`).
   - Ajout de `active_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL` (permet de mémoriser l'organisation active de l'utilisateur entre ses sessions).
   - Ajout de `notification_preferences jsonb NOT NULL DEFAULT '{"low_stock": true, "zero_stock": true, "po_reminder": true, "po_overdue": true, "request_updates": true}'::jsonb` (persiste les préférences de `NotificationPreferences.tsx`).

### 2.3 Rattachement des ressources métier et intégrité référentielle inter-tables (Clés étrangères composites)

Pour garantir au niveau du moteur PostgreSQL qu'aucune ressource d'une Organisation A ne puisse jamais référencer une ressource d'une Organisation B, chaque table métier reçoit :
1. `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`.
2. Une contrainte `UNIQUE (id, organization_id)` permettant aux tables dépendantes d'utiliser des **clés étrangères composites `(fk_id, organization_id) REFERENCES parent_table(id, organization_id)`** :

| Table | Rattachement `organization_id` | Contraintes d'unicité scopées par Tenant | Clés étrangères composites intra-Tenant (Empêche tout croisement inter-entreprises) |
|---|---|---|---|
| `categories` | `organization_id uuid NOT NULL` | `UNIQUE INDEX (organization_id, lower(trim(name)))` *(remplace l'index global `categories_name_lower_idx`)* ; `UNIQUE (id, organization_id)` | `(parent_id, organization_id) REFERENCES categories(id, organization_id) ON DELETE RESTRICT` *(ou trigger `BEFORE INSERT/UPDATE` si `parent_id` est mis à `NULL`)* |
| `suppliers` | `organization_id uuid NOT NULL` | `UNIQUE (id, organization_id)` | — |
| `locations` | `organization_id uuid NOT NULL` | `UNIQUE (id, organization_id)` | Vérification que `parent_id` appartient au même `organization_id` |
| `items` | `organization_id uuid NOT NULL` | `UNIQUE (organization_id, sku)` *(remplace la contrainte globale `items_sku_key` !)* ; `UNIQUE (id, organization_id)` | Vérification par clés composites / trigger `enforce_item_tenant_integrity()` que `category_id`, `preferred_supplier_id` et `location_id` (lorsque non nuls) ont le même `organization_id` |
| `stock_movements` | `organization_id uuid NOT NULL` | — | `(item_id, organization_id) REFERENCES items(id, organization_id) ON DELETE CASCADE` ; vérification de `from_location_id` et `to_location_id` |
| `purchase_orders` | `organization_id uuid NOT NULL` | `UNIQUE (organization_id, order_number)` ; `UNIQUE (id, organization_id)` | `(supplier_id, organization_id) REFERENCES suppliers(id, organization_id) ON DELETE RESTRICT` |
| `purchase_order_items` | `organization_id uuid NOT NULL` | — | `(purchase_order_id, organization_id) REFERENCES purchase_orders(id, organization_id) ON DELETE CASCADE` ET `(item_id, organization_id) REFERENCES items(id, organization_id) ON DELETE RESTRICT` |
| `inventory_requests` | `organization_id uuid NOT NULL` | `UNIQUE (organization_id, request_number)` ; `UNIQUE (id, organization_id)` | — |
| `request_items` | `organization_id uuid NOT NULL` | — | `(request_id, organization_id) REFERENCES inventory_requests(id, organization_id) ON DELETE CASCADE` ET `(item_id, organization_id) REFERENCES items(id, organization_id) ON DELETE RESTRICT` |
| `custom_field_definitions` | `organization_id uuid NOT NULL` | `UNIQUE (organization_id, lower(trim(name)))` | Vérification que `category_id` (si non nul) appartient au même `organization_id` |
| `notifications` | `organization_id uuid NOT NULL` | — | `user_id` doit être membre de `organization_id` |

### 2.4 Stratégie de migration des données existantes sans perte

Pour migrer une base contenant déjà des utilisateurs ou des données sans violer les contraintes `NOT NULL` :
1. **Étape A (Création des tables `organizations` et `organization_members` et ajout de `organization_id` nullable)** :
   - Créer `public.organizations`, `public.organization_members`, `public.organization_invitations`.
   - Ajouter `organization_id uuid` (**nullable dans un premier temps**) sur toutes les tables métier.
2. **Étape B (Backfill déterministe des données existantes)** :
   - Si des lignes existent dans `auth.users`, `public.profiles`, `public.categories` ou `public.items` :
     - Créer une organisation initiale `"Default Organization"` (`slug = 'default-org'`) rattachée au premier `admin` existant dans `public.user_roles` (ou au premier utilisateur de `auth.users`).
     - Copier toutes les entrées existantes de `public.user_roles` vers `public.organization_members (organization_id, user_id, role)` pour cette organisation initiale (en promouvant le premier utilisateur en `'admin'` si aucun `'admin'` n'existait à cause du bug `20260805`).
     - Mettre à jour `public.profiles SET active_organization_id = <default_org_id>` pour ces utilisateurs.
     - Peupler `SET organization_id = <default_org_id> WHERE organization_id IS NULL` sur toutes les tables métier existantes (`categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `inventory_requests`, `request_items`, `custom_field_definitions`, `notifications`).
3. **Étape C (Verrouillage des contraintes `NOT NULL` et des index scopés)** :
   - Vérifier par assertion SQL (`DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.items WHERE organization_id IS NULL) THEN RAISE EXCEPTION ...`) qu'aucune ligne orpheline ne subsiste.
   - Appliquer `ALTER TABLE ... ALTER COLUMN organization_id SET NOT NULL`.
   - Remplacer la contrainte globale `items_sku_key` par `UNIQUE (organization_id, sku)` et `categories_name_lower_idx` par `UNIQUE (organization_id, lower(trim(name)))`.

### 2.5 Fonctions de sécurité et Politiques RLS garantissant l'isolation

#### Fonctions d'aide RLS (`SECURITY DEFINER` verrouillées) :
```sql
CREATE OR REPLACE FUNCTION public.get_user_org_role(
  p_org_id uuid
)
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT om.role
  FROM public.organization_members om
  WHERE om.organization_id = p_org_id
    AND om.user_id = (SELECT auth.uid())
    AND om.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_user_org_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_org_role(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_org_member(
  p_org_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_org_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_org_role(
  p_org_id uuid,
  p_allowed_roles public.app_role[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.is_active = true
      AND om.role = ANY(p_allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.has_org_role(uuid, public.app_role[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, public.app_role[]) TO authenticated;
```

#### Matrice des Politiques RLS par table (avec séparation `USING` vs `WITH CHECK`) :

| Table | `SELECT` (`USING`) | `INSERT` (`WITH CHECK`) | `UPDATE` (`USING` & `WITH CHECK`) | `DELETE` (`USING`) |
|---|---|---|---|---|
| `organizations` | `public.is_org_member(id)` | via RPC `create_organization` (ou `auth.uid() IS NOT NULL`) | `public.has_org_role(id, ARRAY['admin']::public.app_role[])` | `public.has_org_role(id, ARRAY['admin']::public.app_role[])` |
| `organization_members` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` *(+ trigger empêchant de retirer le dernier admin)* | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `profiles` | `id = auth.uid() OR EXISTS (SELECT 1 FROM public.organization_members m1 JOIN public.organization_members m2 ON m1.organization_id = m2.organization_id WHERE m1.user_id = auth.uid() AND m2.user_id = profiles.id AND m1.is_active AND m2.is_active)` | `id = auth.uid()` | `id = auth.uid()` | Aucune suppression directe client |
| `categories` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `suppliers` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `locations` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `items` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `stock_movements` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[]) AND performed_by = auth.uid()` | Interdit (journal immuable) | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `purchase_orders` & `purchase_order_items` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `inventory_requests` | `public.is_org_member(organization_id) AND (requested_by = auth.uid() OR public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[]))` | `public.is_org_member(organization_id) AND requested_by = auth.uid()` | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[]) OR (requested_by = auth.uid() AND status = 'pending')` *(permet au demandeur d'annuler sa demande en attente)* | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[]) OR (requested_by = auth.uid() AND status = 'pending')` |
| `request_items` | Lié à la visibilité de `inventory_requests` | Demandeur sur demande `'pending'` de son organisation | `public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[])` | Demandeur sur demande `'pending'` ou `'admin'` |
| `custom_field_definitions` | `public.is_org_member(organization_id)` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` | `public.has_org_role(organization_id, ARRAY['admin']::public.app_role[])` |
| `notifications` | `user_id = auth.uid() AND public.is_org_member(organization_id)` | `public.is_org_member(organization_id) AND (user_id = auth.uid() OR public.has_org_role(organization_id, ARRAY['admin', 'manager']::public.app_role[]))` | `user_id = auth.uid() AND public.is_org_member(organization_id)` | `user_id = auth.uid() AND public.is_org_member(organization_id)` |

### 2.6 Durcissement des fonctions SQL, RPC et opérations privilégiées

1. **`public.has_role(_user_id uuid, _role public.app_role)` (`00001_profiles_and_user_roles.sql:64`)** :
   - Remplacer `SET search_path = public` par `SET search_path = ''`.
   - `REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated;`.
   - Restreindre son exécution : si `_user_id <> auth.uid()`, exiger que l'appelant partage une organisation où il est `'admin'`.
2. **`public.update_updated_at_column()` (`00001:8`)** :
   - Ajouter `SET search_path = ''`.
3. **`public.create_email_verification(p_user_id uuid, p_token_hash text)` et `public.check_email_confirmed_status(p_token_hash text)` (`20260731_email_verification_tracking.sql`)** :
   - Dans `create_email_verification` :
     - Vérifier que l'utilisateur cible `p_user_id` n'a pas encore confirmé son email (`email_confirmed_at IS NULL`) et a été créé ou mis à jour récemment.
     - Supprimer les anciens tokens de ce `p_user_id` (`DELETE FROM public.email_verification_tracking WHERE user_id = p_user_id`) avant d'insérer le nouveau token afin d'empêcher tout flooding de table.
   - Dans `check_email_confirmed_status` :
     - Transformer la fonction de `STABLE` en `VOLATILE` et supprimer ou marquer comme consommé le token dès que `confirmed = true` afin d'empêcher le rejeu pendant 24h.

---

## 3. Plan de migrations SQL (`STK-004`, `STK-005`)

### 3.1 Inventaire chronologique et dépendances des 15 migrations existantes

| Ordre | Emplacement actuel | Fichier | Objets créés / modifiés | Dépendances | Problèmes / Conflits identifiés |
|---|---|---|---|---|---|
| 1 | `docs/migrations/` | `00001_profiles_and_user_roles.sql` | Enum `app_role`, `update_updated_at_column()`, table `profiles`, trigger `on_auth_user_created` (`handle_new_user()`), table `user_roles` (`UNIQUE(user_id, role)`), `has_role(uuid, app_role)`, RLS | `auth.users` | Absent de `supabase/migrations/`. `has_role` sans `REVOKE FROM anon` et `search_path = public`. |
| 2 | `docs/migrations/` | `00002_categories.sql` | Table `categories`, index `idx_categories_parent_id`, 4 policies RLS (`"Authenticated can read categories"`, `"Admins can insert/update/delete categories"`) | `has_role(uuid, app_role)` | Absent de `supabase/migrations/`. Pas de colonne `updated_at`. |
| 3 | `docs/migrations/` | `00003_suppliers.sql` | Table `suppliers`, trigger `suppliers_updated_at`, 4 policies RLS | `update_updated_at_column()`, `has_role` | Absent de `supabase/migrations/`. Colonnes `rating` et `is_active` absentes (attendues par `mapper.ts`). |
| 4 | `docs/migrations/` | `00004_locations.sql` | Table `locations`, index `idx_locations_parent_id`, 4 policies RLS | `has_role` | Absent de `supabase/migrations/`. Colonnes `type`, `address`, `is_active`, `updated_at` absentes (attendues par l'UI et `mapper.ts`). |
| 5 | `docs/migrations/` | `00005_items.sql` | Table `items`, trigger `items_updated_at`, 6 index, 4 policies RLS | `categories`, `suppliers`, `locations` | Absent de `supabase/migrations/`. Contrainte `sku UNIQUE` globale au lieu de par entreprise. |
| 6 | `docs/migrations/` | `00006_stock_movements.sql` | Table `stock_movements`, 4 index, 3 policies RLS | `items`, `locations`, `auth.users` | Absent de `supabase/migrations/`. Colonnes `direction`, `movement_type`, `reference_note`, `resulting_quantity` incompatibles avec `mapper.ts` (`type`, `reference`, `notes`). |
| 7 | `docs/migrations/` | `00007_purchase_orders.sql` | Tables `purchase_orders` et `purchase_order_items`, index, 8 policies RLS | `suppliers`, `items`, `auth.users` | Absent de `supabase/migrations/`. Colonnes `order_number` et `total_cost` absentes de `purchase_orders`. |
| 8 | `docs/migrations/` | `00008_inventory_requests.sql` | Tables `inventory_requests` et `request_items`, index, 6 policies RLS | `items`, `auth.users` | Absent de `supabase/migrations/`. Colonnes `request_number`, `title`, `priority`, `decline_reason` absentes ; `CHECK (status)` rejette `'partially_fulfilled'` et `'cancelled'` ; `request_items.notes` absent. |
| 9 | `docs/migrations/` | `00009_custom_field_definitions.sql` | Table `custom_field_definitions`, 4 policies RLS | `categories` | Absent de `supabase/migrations/`. Colonne `sort_order` absente (requise par `CustomFieldManager.tsx:59`). |
| 10 | `docs/migrations/` | `00010_notifications.sql` | Table `notifications`, index `idx_notifications_user_read`, 2 policies RLS (`SELECT`, `UPDATE`) | `auth.users` | Absent de `supabase/migrations/`. Colonne `link` absente ; aucune policy `INSERT` ni `DELETE`. |
| 11 | `docs/migrations/` | `00011_updated_at_triggers.sql` | Commentaires SQL uniquement (`-- No-op migration for documentation purposes`) | `00001`–`00008` | Fichier no-op. |
| 12 | `supabase/migrations/` | `20260731_email_verification_tracking.sql` | Table `email_verification_tracking`, RPC `create_email_verification` et `check_email_confirmed_status` | `auth.users` | Présent dans `supabase/migrations/`. Accordé à `anon` sans purge des anciens tokens par `user_id`. |
| 13 | `supabase/migrations/` | `20260804_assign_default_role_on_signup.sql` | Remplace `handle_new_user()` et recrée `on_auth_user_created` pour insérer `'requestor'` dans `user_roles` | `public.profiles`, `public.user_roles` (`00001`) | **Échoue sur base vierge** si `00001` n'est pas dans `supabase/migrations/`. Utilise `ON CONFLICT (user_id, role)`. |
| 14 | `supabase/migrations/` | `20260805_enforce_single_role_per_user.sql` | Dédoublonne `user_roles`, remplace `UNIQUE(user_id, role)` par `UNIQUE(user_id)`, remplace à nouveau `handle_new_user()` | `public.user_roles` (`00001`, `20260804`) | **Échoue sur base vierge** sans `00001`. Verrouille 100 % des inscrits en `'requestor'`. |
| 15 | `supabase/migrations/` | `20260806100900_categories_rls_and_unique.sql` | Index `categories_name_lower_idx`, surcharge `public.has_role(text[])`, `DROP POLICY IF EXISTS` (noms erronés) + 4 nouvelles policies RLS sur `categories` | `public.categories` (`00002`), `public.user_roles` (`00001`) | **Conflit de noms de policies** : ne supprime pas les 4 policies de `00002`, laissant 8 policies actives sur `categories`. |

### 3.2 Conflits détaillés entre `docs/migrations/` et `supabase/migrations/`

1. **Rupture de la chaîne de migration (`supabase db reset` impossible)** :
   - Supabase CLI lit exclusivement `supabase/migrations/*.sql` par ordre lexicographique de nom de fichier. Comme `00001` à `00011` sont dans `docs/migrations/`, l'exécution de `supabase db reset` démarre à `20260731`, puis échoue immédiatement à `20260804` sur `INSERT INTO public.profiles` (`relation "public.profiles" does not exist`).
2. **Doublon des politiques RLS sur `public.categories`** :
   - `00002_categories.sql` crée `"Authenticated can read categories"`, `"Admins can insert categories"`, `"Admins can update categories"`, `"Admins can delete categories"`.
   - `20260806100900_categories_rls_and_unique.sql` exécute `DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.categories;` (et équivalents), qui ne correspondent pas aux noms de `00002`, puis crée 4 nouvelles politiques `"categories_select_policy"`, `"categories_insert_policy"`, `"categories_update_policy"`, `"categories_delete_policy"`.
3. **Surcharge ambiguë de `public.has_role`** :
   - `00001` définit `public.has_role(_user_id uuid, _role public.app_role)` tandis que `20260806100900` définit `public.has_role(allowed_roles text[])`. Cette seconde signature n'apparaît pas dans `src/types/database.generated.ts`.

### 3.3 Stratégie d'unification et de reconstruction d'une base vierge

1. **Rapatriement des migrations initiales dans `supabase/migrations/` avec horodatage antérieur à `20260731`** :
   - Copier les migrations `00001` à `00010` dans `supabase/migrations/` sous les noms `20260701000001_profiles_and_user_roles.sql` à `20260701000010_notifications.sql` (et archiver `docs/migrations/` en le remplaçant par un `README.md` pointant vers `supabase/migrations/` pour éviter toute double source de vérité).
2. **Ajout des nouvelles migrations de remédiation en fin de séquence (`supabase/migrations/`)** :
   - **Migration `20261017000001_fix_rls_and_security_definer.sql`** :
     - Supprime explicitement les 4 anciennes politiques de `00002_categories.sql` (`DROP POLICY IF EXISTS "Authenticated can read categories" ON public.categories`, etc.).
     - Corrige `search_path = ''` et les privilèges `REVOKE EXECUTE FROM PUBLIC, anon` sur `has_role` et `update_updated_at_column`, et durcit `create_email_verification` / `check_email_confirmed_status`.
   - **Migration `20261017000002_align_domain_schema.sql`** :
     - Aligne les tables PostgreSQL avec le modèle métier complet du frontend (sans aucune suppression de colonne existante) :
       - `public.categories` : ajoute `updated_at timestamptz NOT NULL DEFAULT now()` + trigger `categories_updated_at`.
       - `public.suppliers` : ajoute `rating numeric(2,1) DEFAULT 5.0 CHECK (rating >= 0 AND rating <= 5)` et `is_active boolean NOT NULL DEFAULT true`.
       - `public.locations` : ajoute `type text NOT NULL DEFAULT 'warehouse' CHECK (type IN ('warehouse', 'zone', 'aisle', 'shelf', 'bin'))`, `address text`, `is_active boolean NOT NULL DEFAULT true`, `updated_at timestamptz NOT NULL DEFAULT now()` + trigger.
       - `public.purchase_orders` : ajoute `order_number text NOT NULL` et `total_cost numeric(12,2) NOT NULL DEFAULT 0`.
       - `public.inventory_requests` : ajoute `request_number text NOT NULL`, `title text NOT NULL DEFAULT ''`, `priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent'))`, `decline_reason text`, et met à jour la contrainte `CHECK` de `status` pour autoriser `('pending', 'approved', 'partially_fulfilled', 'fulfilled', 'declined', 'cancelled')`.
       - `public.request_items` : ajoute `quantity_fulfilled integer NOT NULL DEFAULT 0` et `notes text`.
       - `public.custom_field_definitions` : ajoute `sort_order integer NOT NULL DEFAULT 0`.
       - `public.notifications` : ajoute `link text`.
       - `public.profiles` : ajoute `email text` et `notification_preferences jsonb NOT NULL DEFAULT '{"low_stock": true, "zero_stock": true, "po_reminder": true, "po_overdue": true, "request_updates": true}'::jsonb`.
   - **Migration `20261017000003_multi_tenant_organizations_and_rls.sql`** :
     - Crée `public.organizations`, `public.organization_members`, `public.organization_invitations` et `profiles.active_organization_id`.
     - Exécute le backfill sans perte des données existantes (Section 2.4).
     - Ajoute `organization_id NOT NULL`, les contraintes `UNIQUE (id, organization_id)`, les clés étrangères composites intra-tenant et les index scopés (`UNIQUE (organization_id, sku)`, `UNIQUE (organization_id, lower(trim(name)))`).
     - Déploie les fonctions `get_user_org_role`, `is_org_member`, `has_org_role` et remplace toutes les politiques RLS par les politiques multi-tenant isolées (Section 2.5).
   - **Migration `20261017000004_transactional_inventory_rpcs.sql`** :
     - Crée les fonctions RPC atomiques :
       1. `public.create_stock_movement_atomic(...)` : vérifie le rôle (`admin`/`manager`) dans l'organisation, verrouille la ligne `items` (`FOR UPDATE`), calcule `resulting_quantity`, vérifie qu'un mouvement sortant ne rend pas le stock négatif, insère dans `stock_movements`, et met à jour `items.quantity_on_hand` (et `location_id` en cas de transfert) dans la même transaction.
       2. `public.create_purchase_order_atomic(...)` : génère un `order_number` séquentiel par organisation (`PO-YYYY-NNNN`), calcule `total_cost`, et insère l'en-tête `purchase_orders` ainsi que toutes les lignes `purchase_order_items`.
       3. `public.receive_purchase_order_atomic(...)` : verrouille le PO et ses lignes, met à jour `quantity_received` sur chaque ligne, appelle la logique atomique de mouvement de stock (`received` / `in`) une seule fois par ligne reçue (éliminant définitivement le bug de double comptage `STK-006`), et met à jour le statut du PO (`partial` ou `received`).
       4. `public.create_inventory_request_atomic(...)` & `public.review_inventory_request_atomic(...)` : gère la création avec `request_items` et l'approbation/exécution partielle avec génération atomique des mouvements de sortie (`shipped` / `out`).

### 3.4 Contrôles de non-perte de données et régénération des types TypeScript

- **Contrôles avant/après migration** :
  1. Avant migration sur une base existante : réaliser un dump logique (`pg_dump --data-only`) et relever `SELECT count(*) FROM ...` sur les 14 tables.
  2. Toute migration de structure utilise des transactions atomiques (`BEGIN ... COMMIT`) et des vérifications préalables (`IF EXISTS` / assertions sur `organization_id IS NULL`).
  3. Aucune instruction `DROP TABLE` ou `TRUNCATE` n'est utilisée. La table historique `public.user_roles` est conservée en lecture seule pendant la transition après copie intégrale de ses lignes vers `public.organization_members`.
- **Régénération des types TypeScript** :
  1. Exécuter `npx supabase gen types typescript --local > src/types/database.generated.ts` (ou `--linked` après validation).
  2. Dans [`src/lib/supabase/client.ts:10`](file:///c:/Projets/Stockify/src/lib/supabase/client.ts#L10), passer le paramètre générique : `createClient<Database>(supabaseUrl, supabaseAnonKey, ...)`.
  3. Supprimer le script parasite `scratch/fixSupabase.cjs` et corriger toutes les erreurs de typage remontées par `npm run typecheck`.

---

## 4. Plan de réparation de l'authentification et des autorisations (`STK-002`, `STK-009`)

### 4.1 Corrections nécessaires dans `RoleContext.tsx`, `userRoles.ts` et `app.tsx`

1. **`src/lib/supabase/userRoles.ts`** :
   - Remplacer le retour brut non mappé de `getAll()` par un mapping explicite `snake_case -> camelCase` (`user_id -> userId`).
   - Ajouter une fonction dédiée `getRoleForUser(userId: string, organizationId?: string): Promise<UserRoleType | null>` qui interroge directement la ligne de l'utilisateur courant (`.eq("user_id", userId).maybeSingle()`) au lieu de télécharger toute la table `user_roles` de tous les utilisateurs !
2. **`src/contexts/RoleContext.tsx`** :
   - Initialiser `loading` à `true` lorsque `!isDemo` (`const [loading, setLoading] = useState(!isDemo)`), afin d'éviter toute fenêtre temporelle où `authLoading === false` et `roleLoading === false` avant le premier déclenchement de l'effet.
   - Dans `loadUserRole()` (`lignes 49-56`), appeler `getRoleForUser(userId)` (puis le rôle issu de `organization_members` pour l'organisation active) et affecter `setRole(resolvedRole ?? "requestor")`.
3. **`src/routes/app.tsx`** :
   - Récupérer `const { role, loading: roleLoading } = useRole();` à la ligne 26.
   - Dans l'effet de protection de route (`lignes 35-40`), attendre la fin des deux chargements :
     ```tsx
     useEffect(() => {
       if (!loading && !roleLoading && (user || isDemo) && !canAccessRoute(location.pathname, role)) {
         toast.error(t("navigation.accessDenied"));
         navigate({ to: "/app/dashboard", replace: true });
       }
     }, [isDemo, loading, roleLoading, location.pathname, navigate, role, t, user]);
     ```
   - Dans l'état de chargement initial (`ligne 48`), afficher le spinner tant que `!isDemo && (loading || roleLoading || !user)`.
   - Supprimer les `useEffect` de vérification de rôle redondants dans [`src/routes/app.analytics.tsx:35-40`](file:///c:/Projets/Stockify/src/routes/app.analytics.tsx#L35-L40) et [`src/routes/app.settings.tsx:24-29`](file:///c:/Projets/Stockify/src/routes/app.settings.tsx#L24-L29) qui provoquaient des doubles toasts `"Access denied"`.
4. **`src/contexts/AuthContext.tsx` (`handleSignOut`, `lignes 60-65`)** :
   - S'assurer que la déconnexion nettoie tout état de session et les tokens temporaires (`clearVerificationToken()`, `clearRegisterFormDraft()`).
5. **`src/routes/register.tsx` & `src/routes/verify-email.tsx` (`STK-009`)** :
   - Mettre à jour `signUp(email, password, metadata)` dans [`src/lib/supabase/auth.ts:32-36`](file:///c:/Projets/Stockify/src/lib/supabase/auth.ts#L32-L36) pour transmettre `options: { data: { full_name: fullName, organization_name: organizationName }, emailRedirectTo: `${window.location.origin}/verify-email` }`.
   - Vérifier `if (data.user && data.user.identities && data.user.identities.length === 0)` dans `register.tsx:90` pour afficher `t("errors.userAlreadyExists")` lorsqu'un email est déjà inscrit.
   - Corriger `getErrorMessage` dans `register.tsx:59-64` pour traduire correctement l'erreur de règles de mot de passe (`t("errors.weakPassword")`).
   - Dans `verify-email.tsx:220-246` (`handleResend`), régénérer un token, appeler `create_email_verification` et relancer l'intervalle de polling.
   - Dans `verify-email.tsx:348-350`, passer `values={{ email: maskedEmail }}` au composant `<Trans>`.

### 4.2 Règles de création et de promotion des administrateurs

1. **Création d'une nouvelle organisation à l'inscription (Auto-inscription SaaS)** :
   - Lorsqu'un utilisateur s'inscrit directement via `/register` (sans token d'invitation), le trigger `handle_new_user()` :
     1. Crée la ligne `public.profiles (id, email, full_name)`.
     2. Crée une nouvelle organisation dans `public.organizations` (nommée d'après `raw_user_meta_data->>'organization_name'` ou `"<FullName>'s Workspace"`).
     3. Insère l'utilisateur dans `public.organization_members` avec **`role = 'admin'`** sur sa propre organisation (et synchronise `public.user_roles` avec `'admin'` pour rétrocompatibilité).
     4. Définit `profiles.active_organization_id` sur cette nouvelle organisation.
2. **Inscription ou rattachement via Invitation (`organization_invitations`)** :
   - Lorsqu'un utilisateur rejoint une organisation existante via un token d'invitation créé par un `admin` dans `UserManagement.tsx`, il est rattaché à l'organisation invitante avec le rôle exact spécifié dans l'invitation (`'requestor'`, `'manager'` ou `'admin'`).
3. **Règles de promotion, rétrogradation et protection du dernier Administrateur** :
   - Seul un membre ayant `role = 'admin'` dans l'organisation active peut promouvoir ou rétrograder un membre de cette même organisation (`RLS` + vérification RPC).
   - **Invariant de sécurité** : Un trigger PostgreSQL `prevent_last_admin_removal()` sur `public.organization_members` (`BEFORE UPDATE OR DELETE`) bloque toute modification de rôle (`admin -> manager/requestor`), désactivation (`is_active = false`) ou suppression qui laisserait une organisation avec `0` administrateur actif.

### 4.3 Séparation entre contrôles d'interface (UX) et autorisations serveur (Base de données)

| Niveau de contrôle | Rôle architectural | Composants concernés | Garantie de sécurité |
|---|---|---|---|
| **Contrôles d'interface (UX uniquement)** | Masquer les liens, onglets et boutons non pertinents pour éviter la frustration utilisateur. | `canAccessRoute` (`app.tsx`, `Sidebar.tsx`, et **à ajouter dans `BottomNav.tsx` et `CommandPalette.tsx`**), `<PermissionGate>`, `usePermissions()`. | **Aucune garantie de sécurité** (modifiable dans le navigateur). Ne sert qu'à l'ergonomie. |
| **Autorisations Base de données (Véritable barrière de sécurité)** | Bloquer toute lecture ou écriture non autorisée même si un attaquant appelle directement l'API PostgREST/RPC avec son JWT Supabase. | Politiques RLS (`is_org_member`, `has_org_role`), contraintes FK composites intra-tenant, et vérifications de rôle au début de chaque fonction RPC transactionnelle. | **Garantie cryptographique et transactionnelle** imposée par PostgreSQL sur chaque requête. |

### 4.4 Matrice de tests par rôle et par route protégée

| Route / Action | `anon` (Non connecté) | `requestor` (Connecté) | `manager` (Connecté) | `admin` (Connecté) | `admin` d'une autre Organisation B |
|---|---|---|---|---|---|
| `/app/dashboard` | Redirigé vers `/` ou `/login` | Autorisé (Lecture Org A) | Autorisé (Lecture Org A) | Autorisé (Lecture Org A) | Voit uniquement Org B (0 donnée de Org A) |
| `/app/catalog` (Lecture) | Bloqué (RLS 0 ligne) | Autorisé (Lecture Org A) | Autorisé (Lecture Org A) | Autorisé (Lecture Org A) | RLS bloque toute ligne de Org A |
| `/app/catalog` (Créer / Modifier article) | Bloqué (RLS) | Bouton masqué + **RLS `INSERT`/`UPDATE` refusé (`42501`)** | Autorisé (Org A) | Autorisé (Org A) | **RLS `INSERT`/`UPDATE` sur Org A refusé (`42501`)** |
| `/app/catalog` (Supprimer article) | Bloqué (RLS) | Bouton masqué + **RLS `DELETE` refusé** | Bouton masqué + **RLS `DELETE` refusé** | Autorisé (Org A) | **RLS `DELETE` sur Org A refusé** |
| `/app/movements` | Redirigé | Redirigé vers `/app/dashboard` + **RLS `INSERT` refusé** | Autorisé (Lecture + Création Org A) | Autorisé (Lecture + Création Org A) | Isolé sur Org B |
| `/app/locations` | Redirigé | Lecture seule (Org A) ; **RLS `INSERT`/`UPDATE`/`DELETE` refusé** | Lecture + Création/Édition (Org A) ; **`DELETE` refusé** | Lecture + Création/Édition/Suppression (Org A) | Isolé sur Org B |
| `/app/purchase-orders` | Redirigé | Redirigé vers `/app/dashboard` + **RLS `INSERT`/`UPDATE` refusé** | Autorisé (Création, Soumission, Réception Org A) | Autorisé (Complet Org A) | Isolé sur Org B |
| `/app/requests` | Redirigé | Crée ses demandes + annule ses demandes `'pending'` ; **RLS refuse d'approuver** | Approuve / Refuse / Exécute les demandes de Org A | Approuve / Refuse / Supprime les demandes de Org A | Isolé sur Org B |
| `/app/suppliers` | Redirigé | Redirigé vers `/app/dashboard` + **RLS écriture refusée** | Autorisé (Création/Édition Org A) | Autorisé (Complet Org A) | Isolé sur Org B |
| `/app/analytics` & `/app/ai-insights` | Redirigé | Redirigé vers `/app/dashboard` | Autorisé (Données Org A) | Autorisé (Données Org A) | Isolé sur Org B |
| `/app/settings` (Catégories, Champs perso, Seuils, Utilisateurs) | Redirigé | Redirigé vers `/app/dashboard` + **RLS écriture refusée** | Redirigé vers `/app/dashboard` | Autorisé (Complet Org A) | Isolé sur Org B |

---

## 5. Plan de migration de `DemoStore` vers Supabase (`STK-003`, `STK-004`)

### 5.1 Inventaire exhaustif des Hooks de lecture (`src/hooks/*`)

| Fichier & Fonction | Dépendance actuelle | Comportement en mode Démo (`isDemo = true`) | Comportement actuel en mode Supabase (`isDemo = false`) | Comportement cible en mode Supabase & Repository requis | Risques de régression | Tests d'acceptation |
|---|---|---|---|---|---|---|
| [`src/hooks/useInventoryData.ts:21`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L21) — `useItems(filters)` | `useDemo()` + `supabaseRepository.getItems(stableFilters)` | Lit `demoStore.getItems(stableFilters)` (filtré en mémoire). | Appelle `supabaseRepository.getItems(stableFilters)`, mais `SupabaseRepository.getItems(_filters)` (`L42`) **ignore `_filters`** et échoue si une colonne est mal mappée. | Appliquer les filtres (`search`, `categoryId`, `supplierId`, `locationId`, `status`) dans `itemsDb.getFiltered(filters)` / `supabaseRepository.getItems(filters)` et mapper `tags`. | Changement du filtrage client vs serveur sur la recherche plein texte. | `useItems({ status: 'active', categoryId })` retourne uniquement les articles correspondants de l'organisation active. |
| [`src/hooks/useInventoryData.ts:74`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L74) — `useItemById(id)` | `useDemo()` + `supabaseRepository.getItemById(id)` | Lit `demoStore.getItemById(id)`. | Appelle `supabaseRepository.getItemById(id)`. | Conserver l'appel via `supabaseRepository.getItemById(id)` avec mapper corrigé (`tags`, `customFields`). | Gestion d'un `id` non-UUID dans l'URL. | Retourne l'article complet ou `null` si inexistant / autre tenant. |
| [`src/hooks/useInventoryData.ts:125`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L125) — `useCategories()` | `useDemo()` + `supabaseRepository.getCategories()` | Lit `demoStore.getCategories()`. | Appelle `supabaseRepository.getCategories()`. | Mapper `updated_at` depuis la nouvelle colonne SQL `categories.updated_at`. | Aucun. | Retourne l'arbre des catégories de l'organisation active. |
| [`src/hooks/useInventoryData.ts:173`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L173) — `useSuppliers()` | `useDemo()` + `supabaseRepository.getSuppliers()` | Lit `demoStore.getSuppliers()`. | Appelle `supabaseRepository.getSuppliers()` ; `rating` et `isActive` sont `undefined`. | Mapper `rating`, `is_active`, `payment_terms` (`paymentTerms`) et `min_order_qty` (`minOrderQuantity`) dans `mapper.ts`. | Valeurs par défaut si `rating` est `null`. | Retourne les fournisseurs avec `rating`, `isActive`, `paymentTerms`, `minOrderQuantity`. |
| [`src/hooks/useInventoryData.ts:221`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L221) & [`src/hooks/useLocations.ts:40`](file:///c:/Projets/Stockify/src/hooks/useLocations.ts#L40) — `useLocations()` / `useLocationTree()` | `useDemo()` uniquement | Retourne `demoStore.getLocations()` et construit l'arbre. | **Retourne `[]` en dur !** N'appelle jamais `supabaseRepository.getLocations()`. | Supprimer le doublon dans `useInventoryData.ts` (ou ré-exporter celui de `useLocations.ts`). Dans `useLocations.ts`, appeler `supabaseRepository.getLocations()` quand `!isDemo` avec `type`, `address`, `is_active`, `updated_at` alignés en SQL. | Boucles infinies si `parent_id` forme un cycle. | `useLocations()` et `useLocationTree()` chargent et construisent l'arbre à 5 niveaux depuis Supabase. |
| [`src/hooks/useInventoryData.ts:228`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L228) — `useMovements()` | `useDemo()` + `supabaseRepository.getMovements()` | Lit `demoStore.getMovements()`. | Appelle `supabaseRepository.getMovements()`, mais `mapMovementFromSupabase` lit `row.type` et `row.reference` (inexistants en SQL) -> `type: undefined`. | Mapper `row.movement_type -> type`, `row.direction`, `row.reference_note -> reference/notes`, `row.resulting_quantity` et signer `quantity` selon `direction` (`in` = `+`, `out` = `-`). | Incohérence de signe dans les graphiques et tables de mouvements. | `useMovements()` retourne des mouvements avec `type`, `quantity` signée et `reference` valides. |
| [`src/hooks/useInventoryData.ts:276`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L276) — `useStockSummary()` | `useDemo()` + `supabaseRepository.getStockSummary()` | Calcule à partir de `demoStore.getItems()`. | Télécharge tous les items et tous les mouvements via `getItems()` + `getMovements()`. | Optimiser ou conserver via `supabaseRepository.getStockSummary()` avec mouvements correctement mappés. | Temps de réponse sur gros catalogue. | Les 4 KPIs du Dashboard correspondent exactement aux données Supabase. |
| [`src/hooks/useInventoryData.ts:329`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L329) — `usePurchaseOrders()` | `useDemo()` uniquement | Lit `demoStore.getPurchaseOrders()`. | **Retourne `[]` en dur !** | Appeler `supabaseRepository.getPurchaseOrders()`. Dans `purchaseOrdersDb.getAll()`, faire `.select("*, items:purchase_order_items(*)")` et mapper les lignes de commande dans `mapPurchaseOrderFromSupabase`. | Performance si les lignes ne sont pas jointes en une seule requête PostgREST. | `usePurchaseOrders()` retourne les POs avec leur tableau `items` (`PurchaseOrderItem[]`) complet. |
| [`src/hooks/useInventoryData.ts:336`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts#L336) — `useRequests()` | `useDemo()` uniquement | Lit `demoStore.getRequests()`. | **Retourne `[]` en dur !** | Appeler `supabaseRepository.getRequests()`. Dans `inventoryRequestsDb.getAll()`, faire `.select("*, items:request_items(*)")` et mapper `request_number`, `title`, `priority`, `decline_reason`, `items`. | Statuts `'partially_fulfilled'` et `'cancelled'` rejetés si la migration SQL n'est pas appliquée avant. | `useRequests()` retourne les demandes avec leurs lignes `items` (`RequestItem[]`). |
| [`src/hooks/useNotifications.ts:11,19`](file:///c:/Projets/Stockify/src/hooks/useNotifications.ts#L11-L24) — `useNotifications()` & `useUnreadCount()` | `useDemo()` uniquement | Lit `demoStore.getNotifications()` / `getUnreadCount()`. | **Retourne `[]` et `0` en dur !** | Appeler `supabaseRepository.getNotifications()` quand `!isDemo` et calculer `unreadCount` à partir des notifications chargées. | Rafraîchissement après `markAsRead` / `dismiss`. | La cloche et le centre de notifications affichent les notifications Supabase de l'utilisateur. |
| [`src/hooks/useStockAlertGenerator.ts:9`](file:///c:/Projets/Stockify/src/hooks/useStockAlertGenerator.ts#L9) — `useAlertGenerator()` | `useDemo()` uniquement (`if (!isDemo) return`) | Génère les alertes en mémoire au montage. | Ne fait rien hors démo. | Générer les notifications `low_stock` / `zero_stock` / `po_overdue` côté serveur (trigger/RPC) ou via `InventoryRepository.syncStockAlerts()` en respectant `profiles.notification_preferences`. | Doublons de notifications en cas de rechargements multiples (nécessite déduplication SQL sur `(user_id, type, reference_id) WHERE is_read = false`). | Une alerte unique est créée lorsqu'un article passe sous son seuil de réapprovisionnement. |

### 5.2 Inventaire exhaustif des Hooks de mutation (`src/hooks/useInventoryMutations.ts` & `useNotifications.ts`)

| Fichier & Fonction | Dépendance actuelle | Comportement en mode Démo | Comportement actuel en mode Supabase | Repository & RPC cibles | Risques de régression | Tests d'acceptation |
|---|---|---|---|---|---|---|
| [`useInventoryMutations.ts:60`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L60) — `useCreateItem` | `useRepositoryMutation` (`supabaseRepository.createItem`) | Crée dans `demoStore`. | **Échoue (`22P02`)** car `mapItemToSupabase` envoie `id: "item-17..."` non-UUID. | Dans `mapItemToSupabase`, n'inclure `id` que si c'est un UUID valide (sinon laisser PostgreSQL générer `gen_random_uuid()`), et retourner l'article créé avec son vrai UUID pour que le bouton `"Undo"` du toast fonctionne. | Le bouton `"Undo"` dans `app.catalog.tsx:180` doit utiliser l'`id` retourné par `onSuccess(createdItem)`. | Création d'article réussie en base + `"Undo"` supprime bien l'article créé. |
| [`useInventoryMutations.ts:68`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L68) — `useUpdateItem` | `useRepositoryMutation` (`supabaseRepository.updateItem`) | Met à jour dans `demoStore`. | **Échoue (`PGRST204`)** car `updateItem` envoie `updates` en `camelCase` sans mapping. | Créer `mapPartialItemToSupabase(updates: Partial<Item>)` dans `mapper.ts` et l'utiliser dans `supabaseRepository.updateItem`. | Écrasement involontaire de champs `undefined` si non filtrés. | Modification du stock, du prix ou de la catégorie d'un article persistée dans `public.items`. |
| [`useInventoryMutations.ts:78`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L78) — `useDeleteItem` | `useRepositoryMutation` (`supabaseRepository.deleteItem`) | Supprime dans `demoStore`. | Appelle `itemsDb.remove(id)` (échoue si référencé par `purchase_order_items` ou `request_items` avec `ON DELETE RESTRICT`). | Gérer proprement l'erreur de contrainte d'intégrité (`23503`) en proposant l'archivage (`status = 'archived'`) lorsque l'article est lié à des commandes/demandes. | Erreur SQL brute affichée à l'utilisateur. | Suppression d'un article sans historique réussie ; message clair ou archivage si lié à un PO. |
| [`useInventoryMutations.ts:84`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L84) — `useCreateMovement` | **`useDemoMutation`** | Crée le mouvement et met à jour `item.currentStock` dans `demoStore`. | **Lève `Error("Not in demo mode")` !** | Passer à `useRepositoryMutation` -> `supabaseRepository.createMovement` -> RPC atomique `create_stock_movement_atomic` (insère dans `stock_movements` + met à jour `items.quantity_on_hand` et `location_id`). | Désynchronisation entre `stock_movements` et `items.quantity_on_hand` si non atomique. | Créer un mouvement `received` (+10) ou `shipped` (-5) met à jour `items.quantity_on_hand` et ajoute la ligne dans `stock_movements`. |
| [`useInventoryMutations.ts:91,95,101`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L91-L103) — `useCreatePurchaseOrder`, `useUpdatePurchaseOrder`, `useDeletePurchaseOrder` | **`useDemoMutation`** | Mute `demoStore`. | **Lève `Error("Not in demo mode")` !** | Passer à `useRepositoryMutation` -> `supabaseRepository.createPurchaseOrder` (via RPC `create_purchase_order_atomic` insérant `purchase_orders` + `purchase_order_items`), `updatePurchaseOrder` (`mapPartialPurchaseOrderToSupabase`), `deletePurchaseOrder`. + Ajouter `useReceivePurchaseOrder` appelant `receive_purchase_order_atomic`. | Perte des lignes `items` lors de la création ou modification d'un PO. | Création d'un PO avec 3 lignes, soumission, et réception partielle/totale persistées en base sans double comptage du stock. |
| [`useInventoryMutations.ts:153,157,171`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L153-L175) — `useCreateSupplier`, `useUpdateSupplier`, `useDeleteSupplier` | `useRepositoryMutation` | Mute `demoStore`. | **Échoue en SQL** (`rating`/`is_active` absents en DB ; `updateSupplier` non mappé en `snake_case`). | Après ajout de `rating` et `is_active` en SQL, mapper `paymentTerms -> payment_terms` et `minOrderQuantity -> min_order_qty` dans `mapSupplierToSupabase` et `mapPartialSupplierToSupabase`. | Suppression d'un fournisseur lié à un PO (`ON DELETE RESTRICT`). | Création, édition (incluant `paymentTerms` et `minOrderQuantity`) et suppression d'un fournisseur fonctionnelles. |
| [`useInventoryMutations.ts:177,181`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L177-L185) — `useCreateRequest`, `useUpdateRequest` | **`useDemoMutation`** | Mute `demoStore`. | **Lève `Error("Not in demo mode")` !** | Passer à `useRepositoryMutation` -> `supabaseRepository.createRequest` (RPC `create_inventory_request_atomic` avec `request_items`), `updateRequest` / `reviewRequest` (RPC `review_inventory_request_atomic`). | Approbation partielle devant décrémenter le stock de chaque article. | Création d'une demande par un `requestor`, visibilité dans « My Requests », et approbation/refus par un `manager`/`admin` persistés en base. |
| [`useInventoryMutations.ts:187,191,197`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L187-L205) — `useCreateLocation`, `useUpdateLocation`, `useDeleteLocation` | **`useDemoMutation`** | Mute `demoStore`. | **Lève `Error("Not in demo mode")` !** | Passer à `useRepositoryMutation` -> `supabaseRepository.createLocation`, `updateLocation` (`mapPartialLocationToSupabase`), `deleteLocation` (avec réaffectation optionnelle des sous-emplacements/articles avant suppression). | Suppression d'un emplacement parent contenant des enfants. | Création d'un entrepôt/zone/bac, renommage et suppression avec réaffectation fonctionnels en mode Supabase. |
| [`useInventoryMutations.ts:208,216,226`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts#L208-L234) — `useCreateCategory`, `useUpdateCategory`, `useDeleteCategory` | `useRepositoryMutation` | Mute `demoStore`. | Fonctionne (si l'utilisateur a le rôle `admin`/`manager`). | Ajouter `organization_id` automatiquement via le repository / défaut RLS et propager les erreurs dans `CategoryManager.tsx`. | Contrainte d'unicité `(organization_id, lower(trim(name)))`. | CRUD complet des catégories isolé par organisation. |
| [`src/hooks/useNotifications.ts:27,36,45`](file:///c:/Projets/Stockify/src/hooks/useNotifications.ts#L27-L55) — `useMarkAsRead`, `useMarkAllAsRead`, `useDismissNotification` | `useDemo()` uniquement | Mute `demoStore`. | **No-op total hors démo !** Et `SupabaseRepository.markAllAsRead` fait une requête N+1. | Connecter à `supabaseRepository.markAsRead(id)`, `markAllAsRead()` (corrigé en un seul `.update({ is_read: true }).eq("is_read", false).eq("user_id", userId)`), et `dismissNotification(id)` (`notificationsDb.remove(id)`). | Nécessite la politique RLS `DELETE` sur `notifications`. | Marquer une ou toutes les notifications comme lues et supprimer une notification persistent au rechargement. |

### 5.3 Inventaire exhaustif des Routes et Composants accédant directement à `demoStore`

| Fichier & Lignes | Fonction / Composant | Dépendance actuelle | Comportement Démo vs Supabase actuel | Remédiation & Repository requis | Risques de régression | Tests d'acceptation |
|---|---|---|---|---|---|---|
| [`src/routes/app.ai-insights.tsx:41,56-58`](file:///c:/Projets/Stockify/src/routes/app.ai-insights.tsx#L41-L58) | `AIInsightsPage` | `const { demoStore, version } = useDemo()` (`demoStore?.getItems() ?? []`) | Démo : affiche les 3 onglets. Supabase : **toujours `[]` (page vide)** ! | Remplacer `useDemo()` par `useItems()`, `useMovements()` et `useSuppliers()` (comme le fait déjà `app.dashboard.tsx`). | Aucun si `useMovements()` mappe bien `type`. | Un utilisateur authentifié ayant des articles et mouvements voit ses prévisions, suggestions de réapprovisionnement et anomalies sur `/app/ai-insights`. |
| [`src/routes/app.requests.tsx:67,138-139`](file:///c:/Projets/Stockify/src/routes/app.requests.tsx#L67-L145) | `RequestsPage.handleCancel` | `demoStore.updateRequest(cancelTarget.id, ...)` | Démo : annule la demande. Supabase : **no-op (`if (!demoStore) return`)** ! De plus `myRequests` (`L98`) filtre sur `"Bob Martinez"`. | Utiliser le hook `useUpdateRequest()` et filtrer `myRequests` sur `r.requestedBy === user?.id` (ou l'ID démo actif en mode Démo). | Vérifier que la politique RLS `UPDATE` sur `inventory_requests` autorise le `requestor` à passer sa propre demande `'pending'` à `'cancelled'`. | Le demandeur voit ses propres demandes dans « My Requests » et peut annuler une demande en attente en mode Démo et en mode Supabase. |
| [`src/components/requests/ApprovalActions.tsx:64,95-154`](file:///c:/Projets/Stockify/src/components/requests/ApprovalActions.tsx#L64-L154) | `useApprovalActions` (`confirmApprove`, `confirmDecline`, `confirmPartial`) | `if (!isDemo \|\| !demoStore) return; demoStore.updateRequest(...)` | Démo : approuve/refuse. Supabase : **no-op total** ! | Remplacer les appels directs à `demoStore` par un hook de mutation `useReviewRequest()` appelant `supabaseRepository.reviewRequest` (RPC `review_inventory_request_atomic`). Corriger le signe de `quantity` (`-qty` pour les sorties). | Concurrence si le stock d'un article est insuffisant au moment de l'approbation. | L'approbation totale ou partielle d'une demande crée les mouvements de sortie négatifs (`-qty`), décrémente le stock et met à jour le statut de la demande en base. |
| [`src/components/command/CommandPalette.tsx:39,69-81`](file:///c:/Projets/Stockify/src/components/command/CommandPalette.tsx#L39-L81) | `CommandPalette` | `demoStore.getCategories()` et `demoStore.getSuppliers()` | Démo : filtre NL par catégorie/fournisseur. Supabase : **ignore les filtres NL catégorie/fournisseur** ! | Remplacer `demoStore.getCategories()` et `demoStore.getSuppliers()` par les hooks `useCategories()` et `useSuppliers()`, et filtrer `PAGES` / `quickActions` selon `useRole()`. | Aucun. | La recherche `⌘K` `"low stock in Electronics"` filtre correctement par catégorie en mode Supabase et masque les actions interdites aux `requestor`. |
| [`src/components/notifications/NotificationPreferences.tsx:30-46`](file:///c:/Projets/Stockify/src/components/notifications/NotificationPreferences.tsx#L30-L46) | `NotificationPreferences` | `demoStore?.getNotificationPrefs()` / `setNotificationPrefs()` | Démo : sauvegarde en mémoire. Supabase : **affiche un faux toast de succès sans rien sauvegarder** ! | Créer `useNotificationPreferences()` et `useUpdateNotificationPreferences()` lisant/écrivant `public.profiles.notification_preferences` via `InventoryRepository`. | Valeur par défaut si `notification_preferences` est vide. | Les préférences de notification modifiées persistent après rechargement de la page en mode Supabase. |
| [`src/components/settings/CustomFieldManager.tsx:21-66`](file:///c:/Projets/Stockify/src/components/settings/CustomFieldManager.tsx#L21-L66) | `CustomFieldManager` | `demoStore.getCustomFieldDefs()`, `addCustomFieldDef`, `deleteCustomFieldDef`, `reorderCustomFieldDefs` | Démo : CRUD en mémoire. Supabase : **toujours vide et bouton Save inopérant (`if (!demoStore) return`)** ! | Créer `src/lib/supabase/customFieldDefinitions.ts`, ajouter les méthodes dans `InventoryRepository`, créer les hooks `useCustomFieldDefinitions` / mutations, et connecter `CustomFieldManager.tsx` ainsi que `CustomFieldsTab.tsx` et `ItemFormSheet.tsx`. | Conversion entre `options` (`string[]` vs `jsonb`) et `type` (`select` vs `dropdown`). | Un admin crée un champ personnalisé dans Settings, et celui-ci apparaît et est éditable dans la fiche article (`ItemDetailSheet` / `ItemFormSheet`). |
| [`src/components/settings/ReorderDefaults.tsx:12-42`](file:///c:/Projets/Stockify/src/components/settings/ReorderDefaults.tsx#L12-L42) | `ReorderDefaults` | `demoStore?.getReorderDefaults()` / `setReorderDefaults()` | Démo : sauvegarde en mémoire (mais jamais lu ailleurs). Supabase : **faux toast de succès sans persistance** ! | Lire/écrire `public.organizations.reorder_defaults` via `useReorderDefaults()` et pré-remplir `reorderPoint` et `reorderQuantity` dans `ItemFormSheet.tsx` lors de la création d'un nouvel article. | Aucun. | Les seuils par défaut sauvegardés dans Settings persistent en base et pré-remplissent le formulaire « New Item ». |
| [`src/components/settings/UserManagement.tsx:26-90`](file:///c:/Projets/Stockify/src/components/settings/UserManagement.tsx#L26-L90) | `UserManagement` | `demoStore?.getUsers()`, `addUser`, `updateUser` | Démo : liste 4 utilisateurs fictifs. Supabase : **affiche toujours `"No users found"`** (masquant même le bouton Invite) ! | Créer les méthodes de repository listant les membres de l'organisation (`organization_members` joint à `profiles`), modifiant leur rôle/statut (avec protection du dernier admin), et créant des invitations dans `organization_invitations`. | Empêcher l'état vide de masquer le bouton d'invitation si nécessaire, et interdire l'auto-rétrogradation du dernier admin. | L'onglet Users affiche les membres réels de l'organisation courante, permet de changer un rôle et de créer une invitation. |
| [`src/routes/app.purchase-orders.tsx:191-212`](file:///c:/Projets/Stockify/src/routes/app.purchase-orders.tsx#L191-L212) | `handleReceiveConfirm` | Appelle `createMovement.mutate` **puis** `updateItem.mutate` + hardcode `performedBy: "demo-user"` | Démo : **double-compte le stock reçu (`+2×qty`)** ! Supabase : échoue (`useDemoMutation`). | Remplacer par une seule mutation atomique `useReceivePurchaseOrder()` qui met à jour le PO, crée les mouvements de réception et incrémente le stock d'exactement `1×qty` avec `performedBy: user?.id`. | Aucun (corrige un bug P1 critique). | Recevoir 5 unités d'un article ayant un stock de 10 fait passer son stock à 15 (et non 20) en mode Démo comme en mode Supabase. |

---

## 6. Découpage en phases petites et indépendantes

Chaque phase ci-dessous a un objectif unique, des fichiers ciblés, un point de contrôle Git et des critères précis de passage (Go) ou de retour arrière (Rollback).

---

### Phase 0 — Sauvegarde de l'arbre de travail, hygiène du dépôt et remédiation des vulnérabilités critiques (`STK-008`, `STK-015`)

- **Objectif unique** : Sécuriser l'état Git actuel, supprimer les fichiers parasites et les lockfiles concurrents, installer les dépendances de manière reproductible et corriger les vulnérabilités critiques (`@tanstack/react-start`, `seroval`, `vite`).
- **Fichiers susceptibles d'être modifiés** :
  - `package.json`, `package-lock.json`
  - Suppression de `bun.lock`, `bun.lockb`, `scratch/fixSupabase.cjs`, `test-auth.js`, `src/lib/Visual Studio Code.lnk`, et des 2 fichiers `e2e/eval-session.tmp.*.spec.ts` déjà marqués `D`
  - `.gitignore`, `.env.example` (création sans aucun secret)
- **Prérequis** : Aucun.
- **Risques** : Incompatibilité d'API mineure lors de la montée de version patch/mineure de `@tanstack/react-start` / `@tanstack/react-router` et `vite`.
- **Tests à exécuter** :
  - `npm ci`
  - `npm audit --omit=dev`
  - `npm run typecheck`
  - `npm run lint`
  - `npm run build`
- **Critères d'acceptation** :
  1. Les modifications UI en cours sont sauvegardées sur un commit de référence dédié avant toute intervention.
  2. Un seul fichier de verrouillage (`package-lock.json`) subsiste et `node_modules/` est installé proprement.
  3. `npm audit --omit=dev` ne remonte plus aucune vulnérabilité Critique sur `@tanstack/react-start` / `seroval`.
  4. `npm run build`, `npm run typecheck` et `npm run lint` passent avec un code de sortie `0`.
- **Point de contrôle Git** : Branche `chore/phase-0-repo-hygiene-and-security-deps`, tag `checkpoint-phase-0`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : Build, lint et typecheck passent à 100 %.
  - *Rollback* : `git checkout package.json package-lock.json && npm ci` si une mise à jour de dépendance casse le bundling Cloudflare Workers.

---

### Phase 1 — Unification des migrations SQL, alignement du schéma métier et durcissement des fonctions `SECURITY DEFINER` (`STK-004`, `STK-005`, `STK-010`)

- **Objectif unique** : Unifier toutes les migrations dans `supabase/migrations/`, corriger les politiques RLS dupliquées/manquantes et les fonctions `SECURITY DEFINER`, ajouter les colonnes métier manquantes aux tables PostgreSQL, créer les RPC transactionnelles d'inventaire et régénérer `src/types/database.generated.ts`.
- **Fichiers susceptibles d'être modifiés** :
  - `supabase/migrations/*` (rapatriement ordonné de `00001..00010` + ajout de `20261017000001_fix_rls_and_security_definer.sql`, `20261017000002_align_domain_schema.sql`, `20261017000004_transactional_inventory_rpcs.sql`)
  - `docs/migrations/` (archivage / documentation)
  - `src/types/database.generated.ts`
- **Prérequis** : Phase 0 validée.
- **Risques** : Erreur de syntaxe SQL ou d'ordre de dépendance lors de l'exécution séquentielle depuis une base vierge.
- **Tests à exécuter** :
  - Validation de la séquence complète sur une base PostgreSQL/Supabase locale vierge (`npx supabase db reset` ou exécution séquentielle SQL).
  - Vérification des privilèges (`has_function_privilege('anon', 'public.has_role(uuid, public.app_role)', 'EXECUTE') = false`).
  - `npm run typecheck`.
- **Critères d'acceptation** :
  1. 100 % des migrations résident dans `supabase/migrations/` et s'appliquent sans erreur sur une base vierge.
  2. Les tables `categories`, `suppliers`, `locations`, `purchase_orders`, `inventory_requests`, `request_items`, `custom_field_definitions`, `notifications` et `profiles` possèdent toutes les colonnes attendues par le domaine métier.
  3. Les 4 politiques dupliquées sur `categories` sont nettoyées et les politiques manquantes sur `notifications` et `inventory_requests` sont présentes.
  4. `src/types/database.generated.ts` reflète exactement le nouveau schéma et les nouvelles signatures RPC.
- **Point de contrôle Git** : Commit `feat(db): unify migrations, align schema and harden security definer functions`, tag `checkpoint-phase-1`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : Reconstruction complète d'une base vierge réussie + types générés valides.
  - *Rollback* : Restauration de `supabase/migrations/` au tag `checkpoint-phase-0` (aucune migration distante n'étant poussée sans validation locale complète).

---

### Phase 2 — Réparation de l'authentification, de la résolution des rôles (`RoleContext`) et des gardes de routes (`STK-002`, `STK-009`)

- **Objectif unique** : Corriger le bug `entry.userId` vs `user_id` dans `RoleContext.tsx` / `userRoles.ts`, éliminer la condition de course `roleLoading` dans `app.tsx`, corriger la perte de `fullName` et le flux `/register` → `/verify-email`, et filtrer `BottomNav` / `CommandPalette` selon le rôle.
- **Fichiers susceptibles d'être modifiés** :
  - `src/lib/supabase/userRoles.ts`
  - `src/lib/supabase/auth.ts`
  - `src/contexts/RoleContext.tsx`
  - `src/contexts/AuthContext.tsx`
  - `src/routes/app.tsx`, `src/routes/app.analytics.tsx`, `src/routes/app.settings.tsx`
  - `src/routes/register.tsx`, `src/routes/verify-email.tsx`
  - `src/components/layout/BottomNav.tsx`, `src/components/command/CommandPalette.tsx`
- **Prérequis** : Phase 1 validée.
- **Risques** : Régression sur le sélecteur de rôle en mode Démo (`setDemoRole`) si la branche `if (isDemo)` de `RoleContext.tsx` ou `app.tsx` est altérée (écueil identifié sur l'ancienne branche `fix/authentication-flow`).
- **Tests à exécuter** :
  - Tests unitaires sur `RoleContext` (`admin`, `manager`, `requestor` en mode Auth et en mode Démo) et `canAccessRoute`.
  - Tests E2E Playwright (`e2e/navigation.spec.ts` + nouveaux tests `e2e/auth-roles.spec.ts`) couvrant les 3 rôles et toutes les routes protégées.
- **Critères d'acceptation** :
  1. Un utilisateur authentifié ayant `role = 'admin'` ou `'manager'` dans `user_roles` obtient effectivement ce rôle dans `useRole()` et accède à `/app/settings`, `/app/analytics`, `/app/suppliers`, `/app/movements`, `/app/ai-insights` sans redirection intempestive au rafraîchissement (`F5`).
  2. Le mode Démo et son sélecteur de rôle (`Admin` / `Manager` / `Requestor`) continuent de fonctionner à 100 %.
  3. L'inscription sur `/register` transmet `full_name` à Supabase Auth, peuple `public.profiles.full_name`, détecte les emails déjà inscrits et affiche les bons messages d'erreur traduits.
- **Point de contrôle Git** : Commit `fix(auth): resolve user roles accurately and fix signup/verify-email flows`, tag `checkpoint-phase-2`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : Tous les tests de rôles (Auth + Démo) et de routes protégées passent.
  - *Rollback* : `git revert` au tag `checkpoint-phase-1`.

---

### Phase 3 — Mise en place de l'isolation Multi-Tenant (`organizations`, `organization_members`, RLS par tenant) (`STK-001`)

- **Objectif unique** : Introduire le modèle multi-tenant complet en base de données (`organizations`, `organization_members`, `organization_invitations`, `organization_id` et clés étrangères composites sur toutes les tables métier, politiques RLS d'isolation stricte) et dans le contexte applicatif (`OrganizationContext` + attribution automatique du rôle `'admin'` au créateur d'une nouvelle organisation).
- **Fichiers susceptibles d'être modifiés** :
  - `supabase/migrations/20261017000003_multi_tenant_organizations_and_rls.sql`
  - `src/types/database.generated.ts`, `src/types/inventory.ts`
  - `src/lib/supabase/organizations.ts` (nouveau)
  - `src/contexts/OrganizationContext.tsx` (nouveau) & `src/contexts/RoleContext.tsx`
- **Prérequis** : Phases 1 et 2 validées.
- **Risques** : Rejet de requêtes `INSERT` si `organization_id` n'est pas fourni ou n'a pas de valeur par défaut (`DEFAULT public.get_current_user_active_org_id()`). Pour sécuriser la transition, chaque table métier aura `organization_id uuid NOT NULL DEFAULT public.get_current_user_active_org_id()` en plus du passage explicite par le repository.
- **Tests à exécuter** :
  - Tests d'isolation multi-tenant (Création de 2 organisations A et B : vérification qu'aucune lecture, modification, suppression ou référence de clé étrangère croisée n'est possible entre A et B).
  - Test du flux d'inscription d'un nouvel utilisateur : vérification qu'une organisation est créée automatiquement et que l'utilisateur en est `'admin'`.
- **Critères d'acceptation** :
  1. Toutes les tables métier ont `organization_id NOT NULL` et des politiques RLS interdisant tout accès hors des organisations dont `auth.uid()` est membre actif.
  2. Deux entreprises peuvent créer un article avec le même `sku` ou une catégorie avec le même `name` sans conflit d'unicité.
  3. Tout nouvel utilisateur inscrit sans invitation devient automatiquement `'admin'` de sa propre organisation nouvellement créée.
- **Point de contrôle Git** : Commit `feat(multi-tenant): implement organization isolation, composite FKs and tenant RLS`, tag `checkpoint-phase-3`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : 100 % des tests d'isolation RLS entre Organisation A et Organisation B passent.
  - *Rollback* : Retour au tag `checkpoint-phase-2`.

---

### Phase 4 — Typage strict du client Supabase, refonte de `mapper.ts` / `supabaseRepository.ts` et connexion des entités cœur (`Items`, `Categories`, `Suppliers`, `Locations`, `Movements`) (`STK-003`, `STK-004`)

- **Objectif unique** : Activer `createClient<Database>()` dans `src/lib/supabase/client.ts`, corriger tous les mappers (`map*FromSupabase`, `map*ToSupabase`, `mapPartial*ToSupabase`) et connecter intégralement les 5 entités cœur d'inventaire (`Items`, `Categories`, `Suppliers`, `Locations`, `Movements`) à Supabase hors mode Démo.
- **Fichiers susceptibles d'être modifiés** :
  - `src/lib/supabase/client.ts`
  - `src/lib/supabase/{items,categories,suppliers,locations,stockMovements}.ts`
  - `src/lib/repository/{types,mapper,supabaseRepository,demoRepository,index}.ts`
  - `src/hooks/{useInventoryData,useInventoryMutations,useLocations}.ts`
  - `src/routes/app.catalog.tsx`, `src/components/suppliers/SupplierFormSheet.tsx`, `src/components/data/QuickEntryMode.tsx`, `src/components/locations/TransferStockSheet.tsx`, `src/components/movements/MovementFormSheet.tsx`
- **Prérequis** : Phases 1, 2 et 3 validées.
- **Risques** : Erreurs de compilation TypeScript initiales lors de l'activation de `<Database>` sur `createClient` (c'est précisément l'effet recherché pour garantir zéro écart de colonne au runtime).
- **Tests à exécuter** :
  - `npm run typecheck` (avec `createClient<Database>` actif).
  - Tests unitaires de `mapper.ts` (aller-retour complet sur chaque entité et sur chaque `Partial<T>`).
  - Tests d'intégration et E2E sur `/app/catalog`, `/app/suppliers`, `/app/locations` et `/app/movements`.
- **Critères d'acceptation** :
  1. `createClient<Database>` est actif et `npm run typecheck` retourne `0` erreur.
  2. La création, la modification, le filtrage, l'import CSV et le bouton `"Undo"` d'un article fonctionnent en mode Supabase sans erreur `22P02` ni `PGRST204`.
  3. Les fournisseurs sauvegardent et chargent bien `rating`, `isActive`, `paymentTerms` et `minOrderQuantity`.
  4. `/app/locations` charge l'arbre des emplacements depuis Supabase et permet la création, l'édition, la suppression et le transfert de stock.
  5. `/app/movements` et `QuickEntryMode` créent des mouvements via la RPC atomique `create_stock_movement_atomic`, mettent à jour `items.quantity_on_hand` et respectent une convention de signe unique (`+` pour `in`, `-` pour `out`).
- **Point de contrôle Git** : Commit `feat(repository): type Supabase client and connect core inventory modules`, tag `checkpoint-phase-4`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : `typecheck` à 0 erreur + CRUD complet fonctionnel en mode Supabase et en mode Démo sur les 5 entités cœur.
  - *Rollback* : Retour au tag `checkpoint-phase-3`.

---

### Phase 5 — Connexion des modules avancés (`Purchase Orders`, `Requests`, `AI Insights`, `Notifications`, `Settings`) et correction du double comptage de stock (`STK-003`, `STK-006`, `STK-011`)

- **Objectif unique** : Éliminer les dernières dépendances directes à `demoStore` dans les hooks et composants (`Purchase Orders`, `Requests`, `AI Insights`, `Notifications`, `Custom Fields`, `Reorder Defaults`, `User Management`) et corriger le bug critique de double comptage du stock à la réception d'un PO (`STK-006`).
- **Fichiers susceptibles d'être modifiés** :
  - `src/lib/supabase/{purchaseOrders,inventoryRequests,notifications,profiles,customFieldDefinitions}.ts`
  - `src/lib/repository/{types,mapper,supabaseRepository}.ts`
  - `src/hooks/{useInventoryData,useInventoryMutations,useNotifications,useStockAlertGenerator}.ts`
  - `src/routes/{app.purchase-orders,app.requests,app.ai-insights}.tsx`
  - `src/components/requests/{ApprovalActions,RequestFormSheet}.tsx`
  - `src/components/settings/{CustomFieldManager,ReorderDefaults,UserManagement}.tsx`
  - `src/components/catalog/{CustomFieldsTab,ItemFormSheet}.tsx`
  - `src/components/notifications/NotificationPreferences.tsx`
- **Prérequis** : Phase 4 validée.
- **Risques** : Synchronisation de l'état UI après réception partielle d'une commande ou approbation partielle d'une demande.
- **Tests à exécuter** :
  - Test unitaire et E2E de réception de commande d'achat vérifiant que recevoir `N` unités augmente `currentStock` d'exactement `N` (et jamais `2N`) en mode Démo et en mode Supabase.
  - Tests E2E sur `/app/purchase-orders`, `/app/requests` (création par `requestor` + approbation par `admin`), `/app/ai-insights` et `/app/settings` (onglets `Custom Fields`, `Reorder Defaults`, `Users`).
- **Critères d'acceptation** :
  1. Plus aucun hook dans `src/hooks/` ne retourne `[]` en dur lorsque `isDemo === false`, et `useDemoMutation` est totalement supprimé au profit de `useRepositoryMutation`.
  2. Plus aucun composant métier (hors `DemoBanner`, `SystemSettings` et le sélecteur de rôle Démo du `Header`) n'appelle `demoStore` directement.
  3. La réception d'une commande d'achat incrémente le stock d'exactement `1×qty`.
  4. `/app/ai-insights` affiche les prévisions, suggestions et anomalies réelles des utilisateurs connectés.
  5. Les 6 onglets de `/app/settings` sont pleinement fonctionnels en mode Supabase.
- **Point de contrôle Git** : Commit `feat(modules): connect POs, requests, insights, notifications and settings to Supabase`, tag `checkpoint-phase-5`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : Zéro appel direct à `demoStore` dans les composants métier + tests d'acceptation PO/Requests/Insights/Settings au vert.
  - *Rollback* : Retour au tag `checkpoint-phase-4`.

---

### Phase 6 — Correction de l'internationalisation (Landing page & `/app/*`), des bugs UI/UX et de la suite de tests E2E (`STK-007`, `STK-012`, `STK-013`, `STK-014`)

- **Objectif unique** : Corriger les clés i18n cassées sur les 8 sections de la Landing page publique, corriger les bugs visuels et de navigation (`DemoWalkthrough`, `<a href>` rechargeant la page, `StatusBadge`, couleurs `oklch` des graphiques Recharts, accessibilité Radix `<SheetTitle>` et `aria-label`, préchargement différé des 192 frames), et valider l'ensemble par la suite Playwright.
- **Fichiers susceptibles d'être modifiés** :
  - `src/components/public/{ProblemsSolved,Features,ProductShowcase,UseCases,HowItWorks,Pricing,Faq,FinalCta,Footer,StockifyBoxScrollVideo}.tsx`
  - `src/components/onboarding/DemoWalkthrough.tsx`, `src/components/settings/SystemSettings.tsx`, `src/routes/app.tsx`
  - `src/components/catalog/{ItemDetailSheet,MovementTimeline}.tsx`, `src/components/locations/LocationSummary.tsx`
  - `src/components/analytics/{CostByCategoryChart,StockSummaryCards}.tsx`, `src/components/insights/DemandForecastChart.tsx`
  - `e2e/*.spec.ts`
- **Prérequis** : Phases 0 à 5 validées.
- **Risques** : Faibles (modifications purement limitées à la couche de présentation et aux tests E2E).
- **Tests à exécuter** :
  - `npm run typecheck && npm run lint && npm run build`
  - `npm run test:e2e` (couvrant Landing page `en`/`fr`/`ar`, Auth/RBAC, Catalogue, Mouvements, Emplacements, Commandes d'achat, Demandes, Paramètres).
- **Critères d'acceptation** :
  1. Aucune clé de traduction brute n'apparaît sur `/` en anglais, français et arabe.
  2. `DemoWalkthrough` parcourt ses 4 étapes sans se fermer à la navigation vers `/app/catalog`.
  3. Les graphiques `CostByCategoryChart` et `DemandForecastChart` affichent leurs couleurs `oklch` correctement.
  4. Tous les tests unitaires et E2E Playwright passent à 100 %.
- **Point de contrôle Git** : Commit `fix(ui,i18n,e2e): resolve landing i18n keys, chart colors, walkthrough and e2e suite`, tag `checkpoint-phase-6`.
- **Conditions de poursuite (Go) / Retour arrière (Rollback)** :
  - *Go* : Suite complète de tests unitaires, d'intégration et E2E à 100 % verte + `npm run build` réussi.
  - *Rollback* : Retour au tag `checkpoint-phase-5`.

---

## 7. Recommandation : Première phase d'implémentation à lancer

### Phase recommandée en premier : **Phase 0 suivie immédiatement de la Phase 1 (Socle de sécurité, hygiène Git/dépendances et unification des migrations SQL)**

*(Si l'on distingue la préparation de l'environnement [Phase 0] de la première phase d'ingénierie applicative, la première phase à exécuter est le couple **Phase 0 → Phase 1**.)*

### Pourquoi elle doit impérativement précéder toutes les autres :

1. **Impossible de vérifier ou compiler quoi que ce soit sans la Phase 0** :
   - Actuellement, `c:\Projets\Stockify` contient **73 fichiers modifiés non commités**, **3 fichiers de verrouillage concurrents** (`package-lock.json`, `bun.lock`, `bun.lockb`), **aucun dossier `node_modules/` installé** (ce qui empêche l'exécution de `tsc`, `eslint`, `vite` et `playwright`), et **7 vulnérabilités Critiques** dans l'arbre de dépendances. Figer un point de contrôle Git propre et restaurer une chaîne de build saine (`npm ci && npm run typecheck`) est le prérequis mécanique absolu avant de toucher à une seule ligne de code.
2. **La base de données et ses types générés (`Phase 1`) sont la fondation de l'Authentification (`Phase 2`), du Multi-Tenant (`Phase 3`) et des Repositories (`Phases 4 & 5`)** :
   - Tant que les 11 migrations de création des tables restent isolées dans `docs/migrations/` hors de `supabase/migrations/`, il est impossible de reconstruire ou tester la base localement (`supabase db reset`).
   - Tant que les colonnes manquantes (`locations.type`, `suppliers.rating`, `purchase_orders.order_number`, `inventory_requests.request_number`, `profiles.email`, etc.) ne sont pas ajoutées par migration SQL et reflétées dans `src/types/database.generated.ts`, toute tentative de corriger `mapper.ts`, `supabaseRepository.ts` ou les hooks reposera sur des suppositions non vérifiées par le compilateur TypeScript.

---

> [!IMPORTANT]
> **En attente de votre validation explicite** : Conformément aux instructions de cette mission, **aucun fichier source, migration ou configuration n'a été modifié**. Dès votre validation de ce plan, nous pourrons lancer l'exécution contrôlée de la **Phase 0 / Phase 1**.
