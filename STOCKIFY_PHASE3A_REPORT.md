# STOCKIFY — RAPPORT DE PHASE 3A : AUDIT ET PLAN D'ARCHITECTURE MULTI-TENANT

**Date de l'audit** : 17 octobre 2026  
**Branche auditée** : `feat/frontend-redesign-foundation` (`HEAD` : `8c09e8dfcb61a9179194bbeface143e48ad7083c`)  
**Périmètre** : Audit en lecture seule du schéma PostgreSQL/Supabase, des politiques RLS, des fonctions `SECURITY DEFINER`, de la couche d'accès aux données (`src/lib/supabase/*`, `src/lib/repository/*`, `src/hooks/*`, `src/contexts/*`) et planification complète de l'isolation multi-tenant.  
**Statut d'exécution** : **Lecture seule stricte** — aucun fichier applicatif, SQL, de configuration ou de test n'a été modifié.

---

## 1. Résumé exécutif

L'audit technique de la Phase 3A confirme que le schéma PostgreSQL actuel de Stockify (`supabase/migrations/`) est **intégralement mono-tenant (base partagée sans discriminant d'organisation)** :

1. **Absence totale d'identifiant de tenant (`organization_id`)** : Aucune des 14 tables du schéma `public` ne possède de colonne `organization_id` (ou `company_id` / `tenant_id`).
2. **Fuite inter-entreprises totale en lecture (`SELECT USING (true)`)** : Les tables métier principales (`categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `custom_field_definitions`) ainsi que les tables d'identité (`profiles`, `user_roles`) autorisent la lecture de **100 % des lignes** par n'importe quel utilisateur authentifié (`TO authenticated USING (true)`). Si deux entreprises distinctes créent un compte sur Stockify, elles voient mutuellement leur catalogue, leurs fournisseurs, leurs coûts d'achat, leurs bons de commande, leurs mouvements de stock et la liste complète des utilisateurs inscrits.
3. **Portée globale des rôles (`public.has_role(auth.uid(), role)`)** : La fonction `public.has_role(_user_id, _role)` vérifie un rôle global unique dans `public.user_roles`. Un utilisateur ayant le rôle `admin` ou `manager` peut modifier ou supprimer les articles, catégories, fournisseurs, emplacements et bons de commande de tous les autres utilisateurs de la plateforme.
4. **Contraintes d'unicité globales incompatibles avec un SaaS multi-entreprises** :
   - `public.items` impose `UNIQUE (sku)` à l'échelle de toute la base (`items_sku_key`). Deux entreprises clientes ne peuvent pas utiliser le même code SKU (ex. `SKU-001`).
   - `public.categories` impose un index unique fonctionnel global `categories_name_lower_idx ON public.categories (lower(trim(name)))`. Deux entreprises ne peuvent pas créer chacune une catégorie nommée `"Électronique"`.
   - `public.user_roles` impose `UNIQUE (user_id)`, empêchant un utilisateur (ex. consultant, expert-comptable ou dirigeant multi-sociétés) d'appartenir à plusieurs organisations avec des rôles distincts.
5. **Risque de corruption référentielle inter-tenants (Cross-Tenant Foreign Key Injection)** : Sans clés étrangères composites incluant `organization_id`, une requête cliente manipulée pourrait rattacher un article (`items`) de l'Entreprise A à une catégorie (`category_id`), un fournisseur (`preferred_supplier_id`) ou un emplacement (`location_id`) appartenant à l'Entreprise B, ou insérer un article de l'Entreprise B dans un bon de commande (`purchase_order_items`) ou une demande (`request_items`) de l'Entreprise A.
6. **Couche applicative aveugle au tenant et écarts schéma/mapper** : Aucun appel dans `src/lib/supabase/*.ts` ni `src/lib/repository/supabaseRepository.ts` ne filtre par organisation, et plusieurs modèles de `src/lib/repository/mapper.ts` présentent des écarts de colonnes avec le schéma SQL réel (documentés en section 8).

Ce rapport définit une architecture multi-tenant complète, rétrocompatible et vérifiable reposant sur :
- Trois nouvelles tables structurantes : `public.organizations`, `public.organization_members` et `public.organization_invitations` ;
- L'ajout de `organization_id` et de **clés étrangères composites `(organization_id, id)`** sur toutes les tables métier pour garantir mathématiquement au niveau PostgreSQL qu'aucune relation ne peut traverser la frontière entre deux entreprises ;
- Des fonctions SQL d'autorisation scopées par tenant (`is_org_member`, `has_org_role`) et une refonte complète des politiques RLS ;
- Une stratégie de migration progressive sans perte de données et un découpage d'exécution en sous-phases ordonnées (Phases 3B à 3F).

---

## 2. État Git initial et confirmation d'intégrité

### 2.1 Vérification de la branche et du commit `HEAD`
- **Branche active** : `feat/frontend-redesign-foundation`
- **Commit `HEAD`** : `8c09e8dfcb61a9179194bbeface143e48ad7083c` (`feat: establish light-first public and app shell foundation`)

### 2.2 État de l'arbre de travail (`git status --short`)
Lors du démarrage et à la clôture de la Phase 3A, l'arbre de travail contient exactement :
- **74 fichiers suivis modifiés (`M`)** correspondant à la refonte frontend préexistante et aux correctifs d'authentification/rôles de la Phase 2.
- **4 fichiers suivis supprimés (`D`)** (`bun.lock`, `bun.lockb`, `src/components/public/TestimonialsSection.tsx`, `src/hooks/useRole.ts`).
- **Fichiers non suivis (`??`)** : migrations consolidées de la Phase 1/1D, tests E2E, rapports de phases (`STOCKIFY_AUDIT_REPORT.md`, `STOCKIFY_REMEDIATION_PLAN.md`, `STOCKIFY_PHASE0_REPORT.md`, `STOCKIFY_PHASE0C_REPORT.md`, `STOCKIFY_PHASE1_REPORT.md`, `STOCKIFY_PHASE1D_REPORT.md`, `STOCKIFY_PHASE2_REPORT.md`) et le présent rapport `STOCKIFY_PHASE3A_REPORT.md`.

### 2.3 Confirmation de non-modification
- **Aucun fichier applicatif (`.ts`, `.tsx`, `.css`, `.json`), aucune migration SQL (`supabase/migrations/*.sql`, `docs/migrations/*.sql`), aucune politique RLS et aucun fichier d'environnement (`.env`) n'a été modifié, créé ou supprimé durant la Phase 3A.**
- Seul le présent document d'audit et de planification `STOCKIFY_PHASE3A_REPORT.md` a été ajouté.

---

## 3. Architecture actuelle des données (Étape 1 — Audit du modèle de données)

L'analyse exhaustive des 6 migrations actives dans [`supabase/migrations/`](file:///c:/Projets/Stockify/supabase/migrations) (validées sur PostgreSQL 18.6 via PGlite en Phase 1D) recense **14 tables**, **1 type énuméré (`app_role`)**, **8 fonctions SQL** et **5 triggers**.

### 3.1 Inventaire complet des 14 tables, clés, contraintes et index

| # | Table (`public.*`) | Clé primaire | Clés étrangères (FK) actuelles | Contraintes `UNIQUE` / `CHECK` & Index actuels | Colonnes liées à l'utilisateur / tenant |
|---|---|---|---|---|---|
| 1 | `profiles` | `id uuid` | `id -> auth.users(id) ON DELETE CASCADE` | PK sur `id` | `id` (1:1 avec `auth.users`). Aucune colonne `organization_id`. |
| 2 | `user_roles` | `id uuid` | `user_id -> auth.users(id) ON DELETE CASCADE` | `user_roles_user_id_key UNIQUE (user_id)` (ajoutée en `20260805`). Type `role app_role` (`admin`, `manager`, `requestor`). | `user_id`. Rôle **global** unique par utilisateur. |
| 3 | `email_verification_tracking` | `id uuid` | `user_id -> auth.users(id) ON DELETE CASCADE` | `UNIQUE (token_hash)`, index `idx_evt_token_hash`, `idx_evt_user_id`. | `user_id`. Table technique pré-authentification. |
| 4 | `categories` | `id uuid` | `parent_id -> public.categories(id) ON DELETE SET NULL` | Index unique fonctionnel **global** : `categories_name_lower_idx ON (lower(trim(name)))` (`20260806100900`). | Aucune (`organization_id` absent). |
| 5 | `suppliers` | `id uuid` | Aucune | PK sur `id`. | Aucune (`organization_id` absent). |
| 6 | `locations` | `id uuid` | `parent_id -> public.locations(id) ON DELETE SET NULL` | PK sur `id`. | Aucune (`organization_id` absent). |
| 7 | `items` | `id uuid` | `category_id -> categories(id) ON DELETE SET NULL`<br>`preferred_supplier_id -> suppliers(id) ON DELETE SET NULL`<br>`location_id -> locations(id) ON DELETE SET NULL` | `items_sku_key UNIQUE (sku)` (**global**).<br>`CHECK (status IN ('active', 'archived'))`.<br>Index : `idx_items_category`, `idx_items_supplier`, `idx_items_location`, `idx_items_status`, `idx_items_sku`. | Aucune (`organization_id` absent). |
| 8 | `stock_movements` | `id uuid` | `item_id -> items(id) ON DELETE CASCADE`<br>`performed_by -> auth.users(id)`<br>`from_location_id -> locations(id)`<br>`to_location_id -> locations(id)` | `CHECK (quantity > 0)`<br>`CHECK (direction IN ('in', 'out', 'adjustment'))`<br>`CHECK (movement_type IN ('receive', 'issue', 'transfer', 'count_adjustment', 'damage', 'return', 'initial'))`<br>Index : `idx_movements_item`, `idx_movements_created_at`, `idx_movements_performed_by`. | `performed_by` (`auth.users`). Aucune colonne `organization_id`. |
| 9 | `purchase_orders` | `id uuid` | `supplier_id -> suppliers(id)`<br>`created_by -> auth.users(id)` | `CHECK (status IN ('draft', 'submitted', 'partially_received', 'received', 'cancelled'))`<br>Index : `idx_po_supplier`, `idx_po_status`. | `created_by` (`auth.users`). Aucune colonne `organization_id`. |
| 10 | `purchase_order_items` | `id uuid` | `purchase_order_id -> purchase_orders(id) ON DELETE CASCADE`<br>`item_id -> items(id)` | `CHECK (quantity_ordered > 0)`, `CHECK (quantity_received >= 0)`<br>Index : `idx_poi_po`. | Aucune (`organization_id` absent). |
| 11 | `inventory_requests` | `id uuid` | `requested_by -> auth.users(id)`<br>`reviewed_by -> auth.users(id)` | `CHECK (status IN ('submitted', 'approved', 'declined', 'fulfilled', 'cancelled'))`<br>Index : `idx_requests_user`, `idx_requests_status`. | `requested_by`, `reviewed_by` (`auth.users`). Aucune colonne `organization_id`. |
| 12 | `request_items` | `id uuid` | `request_id -> inventory_requests(id) ON DELETE CASCADE`<br>`item_id -> items(id)` | `CHECK (quantity > 0)`<br>Index : `idx_request_items_request`. | Aucune (`organization_id` absent). |
| 13 | `custom_field_definitions` | `id uuid` | `category_id -> categories(id) ON DELETE SET NULL` | `CHECK (field_type IN ('text', 'number', 'date', 'boolean', 'select'))`. | Aucune (`organization_id` absent). |
| 14 | `notifications` | `id uuid` | `user_id -> auth.users(id) ON DELETE CASCADE` | Index : `idx_notifications_user_read (user_id, is_read)`. | `user_id` (`auth.users`). Aucune colonne `organization_id`. |

### 3.2 Fonctions SQL, RPC et Triggers existants

| Nom de la fonction / trigger | Type & Sécurité | Rôle actuel | Problème en contexte multi-tenant |
|---|---|---|---|
| `public.has_role(_user_id uuid, _role app_role)` | `SQL STABLE SECURITY DEFINER` (`search_path = public`) | Vérifie `EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)`. | **Critique** : Ne prend aucun `_org_id` en paramètre. Donne un pouvoir d'administration transversal sur toutes les entreprises. |
| `public.handle_new_user()` + trigger `on_auth_user_created` | `PL/pgSQL SECURITY DEFINER` (`search_path = public`) | Crée une ligne dans `public.profiles` et attribue `'requestor'` dans `public.user_roles` avec `ON CONFLICT (user_id) DO NOTHING`. | Ne crée ni organisation, ni rattachement à une invitation en attente lors de l'inscription. |
| `public.set_updated_at()` + triggers `trg_*_updated_at` | `PL/pgSQL` (`INVOKER`) | Met à jour `updated_at = now()` sur `profiles`, `suppliers`, `items`, `purchase_orders`, `inventory_requests`. | Sûr, indépendant du tenant. Réutilisable sur les nouvelles tables multi-tenant. |
| `public.create_verification_token(p_user_id, p_token_hash, p_expires_in_hours)` | `PL/pgSQL SECURITY DEFINER` | Crée un jeton de vérification d'email (uniquement à l'inscription récente `< 15 min` ou pour `auth.uid()`). | Global à l'authentification (indépendant du tenant). |
| `public.verify_email_token(p_token_hash)` | `PL/pgSQL SECURITY DEFINER` | Vérifie et consomme un jeton d'email, renseigne `auth.users.email_confirmed_at`. | Global à l'authentification (indépendant du tenant). |
| `public.check_email_Verified(p_user_id)` | `PL/pgSQL SECURITY DEFINER` | Vérifie si `auth.uid() = p_user_id` a confirmé son email. | Global à l'authentification (indépendant du tenant). |
| `public.cleanup_expired_verification_tokens()` | `PL/pgSQL SECURITY DEFINER` (`REVOKE ALL FROM PUBLIC, anon, authenticated`) | Purge les jetons expirés (réservé `service_role`). | Global à l'authentification. |

### 3.3 Audit des politiques RLS actuelles

L'état consolidé après `20260807000000_consolidate_schema_and_rls.sql` présente les failles d'isolation suivantes :
- **Lecture ouverte à tout utilisateur connecté (`USING (true)`)** sur **10 tables sur 14** : `profiles`, `user_roles`, `categories`, `suppliers`, `locations`, `items`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `custom_field_definitions`.
- **Écriture globale par rôle (`has_role(auth.uid(), 'admin')` ou `'manager'`)** sans vérification d'appartenance de la ressource à l'organisation de l'utilisateur sur toutes les tables métier.
- **`notifications` — politique `INSERT` manquante** : Seules `SELECT` et `UPDATE` existent sur `public.notifications` (`user_id = auth.uid()`), aucune politique `INSERT` ou `DELETE` n'est définie.

---

## 4. Classification des tables par appartenance (Étape 1)

Chaque table actuelle et future est classée selon son périmètre d'appartenance :

```mermaid
flowchart TD
    subgraph Global["1. Périmètre Global (Auth & Identité)"]
        AU["auth.users"]
        PR["public.profiles"]
        EVT["public.email_verification_tracking"]
    end

    subgraph TenantCore["2. Périmètre Gouvernance Multi-Tenant"]
        ORG["public.organizations"]
        OM["public.organization_members<br/>(organization_id, user_id, role, status)"]
        OI["public.organization_invitations<br/>(organization_id, email, role, token_hash)"]
    end

    subgraph TenantData["3. Périmètre Métier Scopé par Entreprise (organization_id NOT NULL)"]
        CAT["public.categories"]
        SUP["public.suppliers"]
        LOC["public.locations"]
        ITM["public.items"]
        CFD["public.custom_field_definitions"]
        SM["public.stock_movements"]
        PO["public.purchase_orders"]
        POI["public.purchase_order_items"]
        IR["public.inventory_requests"]
        RI["public.request_items"]
        NOTIF["public.notifications<br/>(organization_id + user_id)"]
    end

    AU --> PR
    AU --> OM
    ORG --> OM
    ORG --> OI
    ORG --> CAT & SUP & LOC & ITM & CFD & SM & PO & POI & IR & RI & NOTIF
```

### 4.1 Tableau de classification détaillée

| Catégorie | Table | Stratégie `organization_id` | Justification architecturale |
|---|---|---|---|
| **A. Globale (Système / Auth)** | `email_verification_tracking` | **Aucun `organization_id`** | Vérification de l'adresse email du compte `auth.users` avant même l'accès applicatif. Isolée via `REVOKE ALL` et RPC `SECURITY DEFINER`. |
| **B. Identité Utilisateur (Globale, visibilité restreinte par co-appartenance)** | `profiles` | **Aucun `organization_id` exclusif** (optionnel : `active_organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL` pour mémoriser le dernier workspace actif) | Un compte `auth.users` possède un seul profil (`full_name`, `avatar_url`), mais peut être membre d'une ou plusieurs entreprises via `organization_members`. En revanche, la politique RLS `SELECT` sur `profiles` doit être restreinte : un utilisateur ne peut lire que son propre profil ou les profils des membres partageant au moins une organisation active avec lui. |
| **C. Gouvernance Multi-Tenant (Nouvelles tables)** | `organizations` | Clé primaire `id` | Représente une entreprise / un tenant isolé. |
| | `organization_members` | `organization_id NOT NULL` | Table pivot liant `organizations(id)` et `auth.users(id)` avec `role app_role` (`admin`, `manager`, `requestor`) et `status` (`active`, `inactive`). Remplace fonctionnellement `user_roles` pour le contrôle d'accès par entreprise. |
| | `organization_invitations` | `organization_id NOT NULL` | Gère les invitations sécurisées par email et jeton haché (`token_hash`) pour rejoindre une entreprise donnée avec un rôle prédéfini. |
| **D. Transitoire / Dépréciée** | `user_roles` | Conservée temporairement en lecture/synchronisation puis dépréciée | Actuellement globale (`UNIQUE(user_id)`). En Phase 3B/3D, la source de vérité des rôles devient `organization_members`. Un trigger ou une vue de compatibilité peut maintenir `user_roles` synchronisé avec l'organisation principale pendant la transition entre Phase 3B et Phase 3D. |
| **E. Métier — Entités racines d'entreprise** | `categories` | `organization_id uuid NOT NULL` | Chaque entreprise gère sa propre arborescence de catégories. |
| | `suppliers` | `organization_id uuid NOT NULL` | Chaque entreprise gère son propre référentiel fournisseurs. |
| | `locations` | `organization_id uuid NOT NULL` | Chaque entreprise gère ses propres entrepôts, zones et étagères. |
| | `items` | `organization_id uuid NOT NULL` | Le catalogue d'articles et les quantités en stock appartiennent strictement à une entreprise. |
| | `custom_field_definitions` | `organization_id uuid NOT NULL` | Les champs personnalisés sont définis par les administrateurs d'une entreprise pour leur catalogue. |
| | `stock_movements` | `organization_id uuid NOT NULL` | Le journal d'audit des mouvements de stock appartient à l'entreprise. |
| | `purchase_orders` | `organization_id uuid NOT NULL` | Les bons de commande fournisseurs appartiennent à l'entreprise. |
| | `inventory_requests` | `organization_id uuid NOT NULL` | Les demandes internes de matériel sont effectuées au sein d'une entreprise. |
| **F. Métier — Tables de lignes / liaison** | `purchase_order_items` | **`organization_id uuid NOT NULL` (recommandé)** | Porter `organization_id` directement sur les lignes de commande permet : (1) des politiques RLS en $O(1)$ sans `EXISTS` coûteux, et (2) une **clé étrangère composite** `(organization_id, purchase_order_id)` et `(organization_id, item_id)` empêchant formellement d'associer un `item_id` d'une autre entreprise à un bon de commande. |
| | `request_items` | **`organization_id uuid NOT NULL` (recommandé)** | Même garantie : les clés étrangères composites `(organization_id, request_id)` et `(organization_id, item_id)` empêchent d'ajouter l'article d'une autre entreprise dans une demande interne, et simplifient la politique RLS. |
| **G. Utilisateur + Entreprise** | `notifications` | `organization_id uuid NOT NULL` + `user_id uuid NOT NULL` | Une notification concerne un utilisateur précis (`user_id`) **à propos d'un événement survenu dans une entreprise précise** (`organization_id`, ex. stock bas ou demande approuvée). Le filtrage par `(organization_id, user_id)` évite d'afficher les alertes de l'Entreprise A lorsque l'utilisateur consulte l'Entreprise B. |

### 4.2 Contraintes d'unicité à transformer en unicité par tenant

| Table | Contrainte / Index actuel (Global) | Nouvelle contrainte / Index (Scopé par `organization_id`) |
|---|---|---|
| `items` | `CONSTRAINT items_sku_key UNIQUE (sku)` | `CONSTRAINT items_org_sku_key UNIQUE (organization_id, sku)` |
| `categories` | `CREATE UNIQUE INDEX categories_name_lower_idx ON public.categories (lower(trim(name)))` | `CREATE UNIQUE INDEX categories_org_name_lower_idx ON public.categories (organization_id, lower(trim(name)))` |
| `locations` | *(Aucune contrainte d'unicité actuelle)* | Optionnel / recommandé : index unique `(organization_id, COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)))` pour éviter les doublons de noms au même niveau d'emplacement au sein d'une même entreprise. |
| `custom_field_definitions` | *(Aucune contrainte d'unicité actuelle)* | `CREATE UNIQUE INDEX custom_fields_org_name_lower_idx ON public.custom_field_definitions (organization_id, lower(trim(name)))` |

### 4.3 Clés étrangères inter-tables et garantie d'intégrité intra-tenant

Un risque classique dans les architectures multi-tenant basées sur `organization_id` est la **référence croisée inter-tenants** : un utilisateur malveillant de l'Organisation A envoie un `INSERT INTO public.items (organization_id, category_id, ...)` où `organization_id = Org_A`, mais `category_id` est l'UUID d'une catégorie appartenant à `Org_B`. Une clé étrangère simple `REFERENCES categories(id)` l'autoriserait !

**Solution architecturale retenue (PostgreSQL natif)** :
Sur chaque table parente (`categories`, `suppliers`, `locations`, `items`, `purchase_orders`, `inventory_requests`), ajouter une contrainte `UNIQUE (organization_id, id)`. Ensuite, remplacer ou doubler les clés étrangères enfants par des **clés étrangères composites** :
1. **`categories`** : `FOREIGN KEY (organization_id, parent_id) REFERENCES public.categories (organization_id, id)`
2. **`locations`** : `FOREIGN KEY (organization_id, parent_id) REFERENCES public.locations (organization_id, id)`
3. **`items`** :
   - `FOREIGN KEY (organization_id, category_id) REFERENCES public.categories (organization_id, id)`
   - `FOREIGN KEY (organization_id, preferred_supplier_id) REFERENCES public.suppliers (organization_id, id)`
   - `FOREIGN KEY (organization_id, location_id) REFERENCES public.locations (organization_id, id)`
4. **`custom_field_definitions`** :
   - `FOREIGN KEY (organization_id, category_id) REFERENCES public.categories (organization_id, id)`
5. **`stock_movements`** :
   - `FOREIGN KEY (organization_id, item_id) REFERENCES public.items (organization_id, id) ON DELETE CASCADE`
   - `FOREIGN KEY (organization_id, from_location_id) REFERENCES public.locations (organization_id, id)`
   - `FOREIGN KEY (organization_id, to_location_id) REFERENCES public.locations (organization_id, id)`
6. **`purchase_orders`** :
   - `FOREIGN KEY (organization_id, supplier_id) REFERENCES public.suppliers (organization_id, id)`
7. **`purchase_order_items`** :
   - `FOREIGN KEY (organization_id, purchase_order_id) REFERENCES public.purchase_orders (organization_id, id) ON DELETE CASCADE`
   - `FOREIGN KEY (organization_id, item_id) REFERENCES public.items (organization_id, id)`
8. **`request_items`** :
   - `FOREIGN KEY (organization_id, request_id) REFERENCES public.inventory_requests (organization_id, id) ON DELETE CASCADE`
   - `FOREIGN KEY (organization_id, item_id) REFERENCES public.items (organization_id, id)`

> [!IMPORTANT]
> Avec PostgreSQL `MATCH SIMPLE` (comportement par défaut des clés étrangères composites), lorsque la colonne optionnelle (`category_id`, `preferred_supplier_id`, `location_id`, `parent_id`, `from_location_id`, `to_location_id`) est `NULL`, la contrainte FK composite est automatiquement satisfaite même si `organization_id` est `NOT NULL`. En revanche, dès que la colonne optionnelle est non nulle, PostgreSQL exige que le couple `(organization_id, target_id)` existe dans la table cible, rendant **mathématiquement impossible** toute liaison entre deux entreprises différentes.
> Attention : pour les colonnes optionnelles avec `ON DELETE SET NULL`, PostgreSQL ne doit mettre à `NULL` que la colonne cible (ex. `ON DELETE SET NULL (category_id)` supporté nativement depuis PostgreSQL 15+), afin de ne jamais tenter de mettre `organization_id` à `NULL`.

---

## 5. Modèle d'organisation recommandé (Étape 2)

### 5.1 Schéma SQL cible des tables d'organisation

#### 1. Table `public.organizations`
```sql
CREATE TABLE public.organizations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug        text NOT NULL,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organizations_slug_key UNIQUE (slug)
);
```

#### 2. Table `public.organization_members`
```sql
CREATE TABLE public.organization_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role            public.app_role NOT NULL DEFAULT 'requestor',
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  invited_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_members_org_user_key UNIQUE (organization_id, user_id)
);

CREATE INDEX idx_org_members_user_active ON public.organization_members (user_id, status);
CREATE INDEX idx_org_members_org_role ON public.organization_members (organization_id, role, status);
```

#### 3. Table `public.organization_invitations`
```sql
CREATE TABLE public.organization_invitations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email           text NOT NULL,
  role            public.app_role NOT NULL DEFAULT 'requestor',
  token_hash      text NOT NULL UNIQUE,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  invited_by      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at      timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at     timestamptz,
  accepted_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Une seule invitation 'pending' par couple (organization_id, lower(trim(email)))
CREATE UNIQUE INDEX idx_org_invitations_pending_email
  ON public.organization_invitations (organization_id, lower(trim(email)))
  WHERE status = 'pending';
```

### 5.2 Cycle de vie complet des entreprises et des membres

1. **Comment une entreprise est créée et comment le premier `admin` est attribué** :
   - **Cas A — Auto-inscription d'une nouvelle entreprise (Self-Serve Signup)** : Lorsqu'un utilisateur s'inscrit sans jeton d'invitation (ou lorsqu'un utilisateur connecté sans organisation complète l'écran d'onboarding d'entreprise), il appelle la fonction RPC atomique `public.create_organization_with_admin(p_name text, p_slug text DEFAULT NULL)` (`SECURITY DEFINER`).
   - Cette fonction :
     1. Vérifie que `auth.uid()` est authentifié ;
     2. Génère un `slug` unique à partir de `p_name` si non fourni ;
     3. Insère la ligne dans `public.organizations` ;
     4. Insère immédiatement le créateur dans `public.organization_members` avec `role = 'admin'` et `status = 'active'` ;
     5. Met à jour `profiles.active_organization_id` vers cette nouvelle organisation ;
     6. Retourne l'organisation créée.
   - **Alternative dès `handle_new_user()`** : Si les métadonnées d'inscription `raw_user_meta_data->>'organization_name'` sont fournies lors de `supabase.auth.signUp()`, `handle_new_user()` peut provisionner directement l'organisation et attribuer le rôle `'admin'` au fondateur, au lieu de lui attribuer `'requestor'` sans organisation !

2. **Comment un utilisateur rejoint une entreprise existante** :
   - Un utilisateur **ne peut jamais** s'ajouter lui-même arbitrairement à une entreprise existante (`INSERT` direct sur `organization_members` interdit aux non-admins de cette entreprise).
   - Il rejoint une entreprise uniquement en acceptant une invitation valide via la RPC atomique `public.accept_organization_invitation(p_token_hash text)`.

3. **Un utilisateur peut-il appartenir à une seule ou à plusieurs entreprises ?** :
   - Le modèle `organization_members` (`UNIQUE (organization_id, user_id)`) **supporte nativement l'appartenance à plusieurs entreprises** (avec un rôle propre dans chacune : ex. `admin` dans l'Entreprise A et `requestor` dans l'Entreprise B), tout en restant 100 % transparent pour le cas majoritaire où un utilisateur n'appartient qu'à une seule entreprise.

4. **Comment l'entreprise active est choisie côté client et vérifiée côté base** :
   - **Côté base de données (Source de vérité de sécurité)** : Les politiques RLS ne font **jamais** confiance aveuglément à un identifiant stocké côté client. Chaque ligne métier possède son propre `organization_id`, et la politique RLS vérifie systématiquement que `auth.uid()` est un membre **actif** (`status = 'active'`) de `row.organization_id` via `public.is_org_member(auth.uid(), organization_id)` ou `public.has_org_role(auth.uid(), organization_id, ...)`.
   - **Côté client (`OrganizationContext` + `profiles.active_organization_id`)** :
     - Au chargement de la session, `OrganizationContext` charge les adhésions actives de l'utilisateur (`SELECT om.*, o.* FROM organization_members om JOIN organizations o ON o.id = om.organization_id WHERE om.user_id = auth.uid() AND om.status = 'active'`).
     - Si l'utilisateur n'a qu'une seule organisation active, elle est sélectionnée automatiquement.
     - S'il en a plusieurs, l'organisation correspondant à `profiles.active_organization_id` (ou `localStorage` validé contre la liste des adhésions actives) est sélectionnée, avec un sélecteur d'organisation dans la barre latérale (`Sidebar`).
     - Toutes les requêtes du `supabaseRepository` filtrent explicitement `.eq('organization_id', activeOrganizationId)` (pour isoler l'affichage au workspace actif même si l'utilisateur appartient à 2 entreprises) et injectent `organization_id: activeOrganizationId` lors des créations (`INSERT`).

5. **Sécurisation des invitations (Empêcher l'usurpation et le rattachement non autorisé)** :
   - Seul un membre actif ayant `role = 'admin'` dans l'organisation `O` peut créer ou révoquer une invitation pour `O`.
   - Le jeton brut (256 bits d'entropie via `crypto.getRandomValues`) n'est jamais stocké en clair en base : seul son condensat SHA-256 (`token_hash`) est enregistré dans `organization_invitations`.
   - Lors de l'appel à `accept_organization_invitation(p_token_hash)` (`SECURITY DEFINER`) :
     1. La fonction recherche l'invitation `WHERE token_hash = p_token_hash AND status = 'pending' AND expires_at > now() FOR UPDATE` ;
     2. Elle vérifie que l'email du compte authentifié (`SELECT lower(trim(email)) FROM auth.users WHERE id = auth.uid()`) **correspond exactement** à `lower(trim(invitation.email))` — empêchant un tiers ayant intercepté un lien d'invitation de l'utiliser avec un autre compte email ;
     3. Elle insère (ou réactive) la ligne dans `organization_members (organization_id, user_id, role, status)` avec le rôle prévu par l'invitation ;
     4. Elle passe l'invitation à `status = 'accepted'`, `accepted_at = now()`, `accepted_by = auth.uid()`.

6. **Départ / Désactivation d'un utilisateur et protection du dernier `admin`** :
   - Un administrateur peut désactiver un membre (`status = 'inactive'`) ou modifier son rôle dans `organization_members`.
   - **Garde-fou SQL obligatoire (Trigger `BEFORE UPDATE OR DELETE ON public.organization_members`)** : Une fonction trigger `public.prevent_last_org_admin_removal()` vérifie que si une opération retire le rôle `'admin'` ou passe `status` à `'inactive'` (ou supprime la ligne) du dernier administrateur actif d'une organisation, PostgreSQL lève une exception (`RAISE EXCEPTION 'Cannot remove or demote the last active admin of an organization'`). Ainsi, même un appel API direct ne peut jamais laisser une entreprise orpheline d'administrateur, exactement comme le prévoit déjà l'UI dans [`UserManagement.tsx`](file:///c:/Projets/Stockify/src/components/settings/UserManagement.tsx#L49-L51).

7. **Gestion des comptes existants créés avant le multi-tenant** :
   - Lors de la migration SQL (voir Section 6), une organisation par défaut est créée si la base contient déjà des utilisateurs ou des données métier, et tous les comptes existants dans `auth.users` / `user_roles` y sont rattachés dans `organization_members` en conservant leur rôle existant (`admin`, `manager` ou `requestor`).
   - Si un compte existant se connecte alors qu'il ne possède aucune organisation (ex. base vide ou invitation expirée), le routeur l'oriente vers un écran d'initialisation d'organisation (`/app/onboarding-organization`) lui permettant de créer sa première entreprise en un clic (et d'en devenir `admin`).

---

## 6. Stratégie de migration et de retour arrière (Étape 3)

La migration vers le schéma multi-tenant doit fonctionner aussi bien sur une base PostgreSQL fraîchement initialisée (0 ligne) que sur une base contenant déjà des utilisateurs et des données d'inventaire.

### 6.1 Stratégie de migration progressive en 6 étapes atomiques (dans une nouvelle migration `20261018000000_multi_tenant_organizations.sql`)

```mermaid
flowchart LR
    S1["Étape 1<br/>Créer organizations,<br/>organization_members,<br/>organization_invitations"] --> S2["Étape 2<br/>Ajouter organization_id<br/>NULLABLE sur les<br/>11 tables métier"]
    S2 --> S3["Étape 3<br/>Backfill : Créer Org par défaut<br/>si données/users existent &<br/>peupler organization_id"]
    S3 --> S4["Étape 4<br/>Passer organization_id<br/>en NOT NULL + UNIQUE<br/>(organization_id, id)"]
    S4 --> S5["Étape 5<br/>Créer FK composites,<br/>index composites &<br/>unicité par tenant"]
    S5 --> S6["Étape 6<br/>Déployer fonctions<br/>is_org_member / has_org_role<br/>& remplacer les RLS"]
```

1. **Étape 1 — Création des tables de gouvernance** :
   - Créer `public.organizations`, `public.organization_members`, `public.organization_invitations`.
   - Ajouter `active_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL` sur `public.profiles`.
2. **Étape 2 — Ajout des colonnes `organization_id` (initialement `NULLABLE`)** :
   - Ajouter `organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE` sur les 11 tables : `categories`, `suppliers`, `locations`, `items`, `custom_field_definitions`, `stock_movements`, `purchase_orders`, `purchase_order_items`, `inventory_requests`, `request_items`, `notifications`.
3. **Étape 3 — Rattrapage (Backfill) des données et comptes existants** :
   - Dans un bloc `DO $$ ... END $$;` :
     - Vérifier s'il existe au moins une ligne dans `auth.users` ou dans l'une des 11 tables métier.
     - Si oui, créer (si elle n'existe pas déjà) une organisation initiale `Default Organization` (`slug = 'default-organization'`), dont `created_by` est le premier utilisateur `admin` (ou à défaut le plus ancien utilisateur).
     - Migrer toutes les entrées existantes de `public.user_roles` vers `public.organization_members (organization_id, user_id, role, status)` pour cette organisation par défaut. S'il n'y avait aucun `admin` dans `user_roles`, promouvoir le premier membre en `admin` pour respecter l'invariant « au moins un admin actif par organisation ».
     - Mettre à jour `organization_id = v_default_org_id` sur toutes les lignes des 11 tables où `organization_id IS NULL` (en propageant l'`organization_id` du parent pour `purchase_order_items` et `request_items`).
4. **Étape 4 — Passage à `NOT NULL` et contraintes `UNIQUE (organization_id, id)`** :
   - Vérifier qu'aucune ligne des 11 tables n'a `organization_id IS NULL`.
   - Exécuter `ALTER TABLE ... ALTER COLUMN organization_id SET NOT NULL` sur les 11 tables.
   - Ajouter `UNIQUE (organization_id, id)` sur `categories`, `suppliers`, `locations`, `items`, `purchase_orders`, `inventory_requests` pour servir de cible aux clés étrangères composites.
5. **Étape 5 — Remplacement des contraintes d'unicité et ajout des clés étrangères composites et index** :
   - Remplacer `items_sku_key` par `items_org_sku_key UNIQUE (organization_id, sku)`.
   - Remplacer l'index `categories_name_lower_idx` par `categories_org_name_lower_idx ON public.categories (organization_id, lower(trim(name)))`.
   - Ajouter les clés étrangères composites intra-tenant listées en Section 4.3.
   - Créer les index de performance commençant par `organization_id` :
     - `idx_categories_org (organization_id)`
     - `idx_suppliers_org (organization_id)`
     - `idx_locations_org (organization_id)`
     - `idx_items_org_status (organization_id, status)`
     - `idx_items_org_category (organization_id, category_id)`
     - `idx_movements_org_created (organization_id, created_at DESC)`
     - `idx_po_org_status (organization_id, status)`
     - `idx_poi_org_po (organization_id, purchase_order_id)`
     - `idx_requests_org_status (organization_id, status)`
     - `idx_request_items_org_req (organization_id, request_id)`
     - `idx_custom_fields_org (organization_id)`
     - `idx_notifications_org_user_read (organization_id, user_id, is_read)`
6. **Étape 6 — Déploiement des fonctions SQL multi-tenant et bascule des politiques RLS** :
   - Créer `public.is_org_member(_user_id uuid, _org_id uuid)` et `public.has_org_role(_user_id uuid, _org_id uuid, _roles public.app_role[])`.
   - Remplacer toutes les politiques RLS existantes par les politiques scopées par `organization_id` (détaillées en Section 7).

### 6.2 Vérifications avant et après migration

- **Pré-vérifications (Pre-flight checks)** :
  - Compter le nombre de lignes dans chacune des 14 tables avant migration.
  - Vérifier l'absence de références orphelines dans `items`, `stock_movements`, `purchase_order_items`, `request_items`.
- **Post-vérifications (Post-flight assertions dans le script de validation PGlite)** :
  - Confirmer que `count(*)` avant et après migration est strictement identique sur les 14 tables existantes.
  - Confirmer que `is_nullable = 'NO'` pour `organization_id` sur les 11 tables métier dans `information_schema.columns`.
  - Confirmer qu'aucune politique RLS dans `pg_policies` n'utilise `qual = 'true'` (`USING (true)`).

### 6.3 Stratégie de retour arrière (Rollback)

En cas d'incident lors du déploiement ou des tests :
1. **Niveau Git / Local** : Les migrations historiques (`20260524` à `20260807`) n'étant jamais modifiées, la suppression du nouveau fichier de migration `20261018000000_multi_tenant_organizations.sql` ramène immédiatement le dépôt à l'état exact validé en Phase 1D/Phase 2.
2. **Script SQL de Rollback explicite (documenté hors `supabase/migrations/`)** :
   - Restaure les politiques RLS de `20260807000000_consolidate_schema_and_rls.sql`.
   - Supprime les clés étrangères composites et contraintes `UNIQUE (organization_id, id)`.
   - Restaure `items_sku_key UNIQUE (sku)` et `categories_name_lower_idx`.
   - Supprime les colonnes `organization_id` des 11 tables métier et `active_organization_id` de `profiles`.
   - Supprime les tables `organization_invitations`, `organization_members`, `organizations` et les fonctions `is_org_member` / `has_org_role`.

### 6.4 Impact sur les données de démonstration vs données réelles

- **Mode Démo (`DemoStore` en mémoire / `localStorage`)** : Le mode démo (`isDemo = true`) fonctionne 100 % en mémoire dans le navigateur sans interroger Supabase. Il continuera de fonctionner sans aucune régression. Une organisation fictive de démonstration (`id: "org-demo-01"`, `name: "Acme Demo Corp"`) pourra être exposée par `OrganizationContext` en mode démo pour uniformiser l'interface.
- **Mode Authentifié (Supabase)** : Toutes les lectures et écritures seront désormais strictement isolées par `organization_id`.

---

## 7. Matrice RLS et Fonctions de Sécurité par Table (Étape 4)

### 7.1 Nouvelles fonctions d'autorisation `SECURITY DEFINER`

Afin d'éviter toute récursion infinie RLS lors de l'interrogation de `organization_members` et d'offrir des vérifications rapides indexées :

```sql
-- 1. Vérifie si un utilisateur est membre actif d'une organisation
CREATE OR REPLACE FUNCTION public.is_org_member(_user_id uuid, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members
    WHERE user_id = _user_id
      AND organization_id = _org_id
      AND status = 'active'
  );
$$;

-- 2. Vérifie si un utilisateur possède l'un des rôles requis (actif) dans une organisation
CREATE OR REPLACE FUNCTION public.has_org_role(_user_id uuid, _org_id uuid, _roles public.app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members
    WHERE user_id = _user_id
      AND organization_id = _org_id
      AND status = 'active'
      AND role = ANY(_roles)
  );
$$;

-- 3. Vérifie si deux utilisateurs partagent au moins une organisation active commune (pour la visibilité des profils)
CREATE OR REPLACE FUNCTION public.shares_active_org(_viewer_id uuid, _target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _viewer_id = _target_user_id
  OR EXISTS (
    SELECT 1
    FROM public.organization_members m1
    JOIN public.organization_members m2
      ON m1.organization_id = m2.organization_id
    WHERE m1.user_id = _viewer_id
      AND m2.user_id = _target_user_id
      AND m1.status = 'active'
      AND m2.status = 'active'
  );
$$;
```

### 7.2 Matrice complète des politiques RLS par table

Dans toutes les politiques ci-dessous, le rôle PostgreSQL cible est `TO authenticated` (aucun accès `anon` n'est autorisé sur aucune table).

| Table | `SELECT` (`USING`) | `INSERT` (`WITH CHECK`) | `UPDATE` (`USING` & `WITH CHECK`) | `DELETE` (`USING`) | Protection contre l'injection d'entités d'une autre entreprise |
|---|---|---|---|---|---|
| **`organizations`** | `is_org_member(auth.uid(), id)` | Via RPC `create_organization_with_admin` (ou `created_by = auth.uid()`) | `has_org_role(auth.uid(), id, ARRAY['admin'::app_role])` | `has_org_role(auth.uid(), id, ARRAY['admin'::app_role])` | Clé primaire `id` vérifiée contre `organization_members`. |
| **`organization_members`** | `user_id = auth.uid() OR is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` (et RPC pour le 1er admin / acceptation d'invitation) | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` + trigger anti-suppression du dernier admin | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role]) OR user_id = auth.uid()` + trigger dernier admin | `organization_id` vérifié dans `USING` et `WITH CHECK`. |
| **`organization_invitations`** | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` (les invités acceptent via RPC par `token_hash`) | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role]) AND invited_by = auth.uid()` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | Seul un `admin` de l'organisation cible peut inviter dans cette organisation. |
| **`profiles`** | `shares_active_org(auth.uid(), id)` *(soi-même ou co-membre d'une même entreprise)* | `id = auth.uid()` | `id = auth.uid()` (avec `WITH CHECK`: si `active_organization_id IS NOT NULL`, `is_org_member(auth.uid(), active_organization_id)`) | *Aucune* (`DELETE` interdit, géré par `ON DELETE CASCADE` depuis `auth.users`) | Empêche l'énumération des profils d'autres entreprises ET empêche de définir un `active_organization_id` dont on n'est pas membre. |
| **`email_verification_tracking`** | *Aucune politique client* (`REVOKE ALL FROM anon, authenticated`) | *Via RPC `SECURITY DEFINER` uniquement* | *Via RPC uniquement* | *Via RPC uniquement* | Table système totalement inaccessible en direct aux clients. |
| **`categories`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | FK composite `(organization_id, parent_id) -> categories(organization_id, id)` : impossible de lier à une catégorie parente d'une autre entreprise. |
| **`suppliers`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | Isolé par `organization_id`. |
| **`locations`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | FK composite `(organization_id, parent_id) -> locations(organization_id, id)` : impossible de rattacher un sous-emplacement à une autre entreprise. |
| **`items`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | 3 FK composites `(organization_id, category_id)`, `(organization_id, preferred_supplier_id)`, `(organization_id, location_id)` garantissant que catégorie, fournisseur et emplacement appartiennent à la même entreprise. |
| **`custom_field_definitions`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role])` | FK composite `(organization_id, category_id) -> categories(organization_id, id)`. |
| **`stock_movements`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role]) AND performed_by = auth.uid()` | *Aucune* (Journal d'audit immuable) | *Aucune* (Journal d'audit immuable) | 3 FK composites `(organization_id, item_id)`, `(organization_id, from_location_id)`, `(organization_id, to_location_id)` + obligation `performed_by = auth.uid()`. |
| **`purchase_orders`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role]) AND created_by = auth.uid()` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role]) AND status = 'draft'` | FK composite `(organization_id, supplier_id) -> suppliers(organization_id, id)`. |
| **`purchase_order_items`** | `is_org_member(auth.uid(), organization_id)` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | 2 FK composites `(organization_id, purchase_order_id)` et `(organization_id, item_id)` : impossible d'insérer un article de l'Entreprise B dans une commande de l'Entreprise A. |
| **`inventory_requests`** | `(requested_by = auth.uid() AND is_org_member(auth.uid(), organization_id)) OR has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `is_org_member(auth.uid(), organization_id) AND requested_by = auth.uid()` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role]) OR (requested_by = auth.uid() AND is_org_member(auth.uid(), organization_id) AND status = 'submitted')` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role]) OR (requested_by = auth.uid() AND is_org_member(auth.uid(), organization_id) AND status = 'submitted')` | Un `requestor` ne voit que ses propres demandes dans son entreprise active ; les `manager`/`admin` ne voient et ne traitent que les demandes de leur entreprise. |
| **`request_items`** | `EXISTS (SELECT 1 FROM public.inventory_requests r WHERE r.id = request_id AND r.organization_id = request_items.organization_id AND ((r.requested_by = auth.uid() AND is_org_member(auth.uid(), r.organization_id)) OR has_org_role(auth.uid(), r.organization_id, ARRAY['admin'::app_role, 'manager'::app_role])))` | `is_org_member(auth.uid(), organization_id) AND EXISTS (SELECT 1 FROM public.inventory_requests r WHERE r.id = request_id AND r.organization_id = request_items.organization_id AND r.requested_by = auth.uid() AND r.status = 'submitted')` | `has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role])` | `is_org_member(auth.uid(), organization_id) AND EXISTS (SELECT 1 FROM public.inventory_requests r WHERE r.id = request_id AND r.organization_id = request_items.organization_id AND r.requested_by = auth.uid() AND r.status = 'submitted')` | 2 FK composites `(organization_id, request_id)` et `(organization_id, item_id)` : un demandeur ne peut demander que des articles appartenant à la même entreprise que sa demande. |
| **`notifications`** | `user_id = auth.uid() AND is_org_member(auth.uid(), organization_id)` | `is_org_member(auth.uid(), organization_id) AND (user_id = auth.uid() OR has_org_role(auth.uid(), organization_id, ARRAY['admin'::app_role, 'manager'::app_role]))` | `user_id = auth.uid() AND is_org_member(auth.uid(), organization_id)` | `user_id = auth.uid() AND is_org_member(auth.uid(), organization_id)` | Empêche la lecture/modification des notifications d'autres utilisateurs et filtre les notifications d'une organisation dont l'utilisateur a été désactivé. |

> [!WARNING]
> **Protection contre le changement d'`organization_id` lors d'un `UPDATE`** :
> En plus des clauses `USING` et `WITH CHECK` ci-dessus, un trigger générique `public.prevent_organization_id_change()` (`BEFORE UPDATE`) sera attaché aux 11 tables métier pour interdire toute modification de `OLD.organization_id <> NEW.organization_id`. Une ressource créée dans une entreprise ne peut jamais être transférée vers une autre entreprise via un `UPDATE`.

---

## 8. Audit de la couche applicative et risques de sécurité classés par priorité (Étape 5)

### 8.1 État des lieux des fichiers applicatifs audités

| Couche / Fichier | Constat actuel | Impact pour le passage au multi-tenant |
|---|---|---|
| [`src/lib/supabase/items.ts`](file:///c:/Projets/Stockify/src/lib/supabase/items.ts), [`categories.ts`](file:///c:/Projets/Stockify/src/lib/supabase/categories.ts), [`suppliers.ts`](file:///c:/Projets/Stockify/src/lib/supabase/suppliers.ts), [`locations.ts`](file:///c:/Projets/Stockify/src/lib/supabase/locations.ts), [`stockMovements.ts`](file:///c:/Projets/Stockify/src/lib/supabase/stockMovements.ts), [`purchaseOrders.ts`](file:///c:/Projets/Stockify/src/lib/supabase/purchaseOrders.ts), [`inventoryRequests.ts`](file:///c:/Projets/Stockify/src/lib/supabase/inventoryRequests.ts), [`notifications.ts`](file:///c:/Projets/Stockify/src/lib/supabase/notifications.ts) | Exécutent `supabase.from("...").select("*")` sans filtre `organization_id`, et `.insert(data)` sans `organization_id`. De plus, à l'exception de `categories.ts`, ces fichiers typent directement les retours Supabase avec les types camelCase de `@/types/inventory` au lieu des types snake_case de `Database["public"]["Tables"]` ! | Doivent recevoir `organizationId: string` ou passer exclusivement par `supabaseRepository` qui injecte et filtre par `organization_id`. |
| [`src/lib/repository/supabaseRepository.ts`](file:///c:/Projets/Stockify/src/lib/repository/supabaseRepository.ts) | Implémente `getItems`, `createItem`, `updateItem`, `deleteItem`, `getCategories`, `createCategory`, `updateCategory`, `deleteCategory`, `getSuppliers`, `createSupplier`, `updateSupplier`, `deleteSupplier`, `getMovements`, `createMovement`, `getDashboardKPIs`. Aucun paramètre `organizationId` n'est passé ni injecté dans les payloads d'`INSERT`. | Toutes les méthodes de `InventoryRepository` (ou l'instance `createSupabaseRepository(organizationId)`) doivent scopper les lectures par `.eq("organization_id", orgId)` et injecter `organization_id: orgId` dans chaque `INSERT`. |
| [`src/lib/repository/mapper.ts`](file:///c:/Projets/Stockify/src/lib/repository/mapper.ts) | Contient des divergences critiques entre les noms de colonnes attendus par le mapper et le schéma SQL réel (`20260524000000_initial_schema_baseline.sql`) :<br>- `mapMovementToRow` écrit `type`, `reference`, `notes` alors que `public.stock_movements` possède `direction`, `movement_type`, `reference_note`, `resulting_quantity`.<br>- `mapSupplierFromRow` lit `row.rating` et `row.is_active` qui n'existent pas dans `public.suppliers` (et ignore `payment_terms`, `lead_time_days`, `min_order_qty`).<br>- `mapLocationFromRow` lit `row.type`, `row.address`, `row.is_active`, `row.updated_at` alors que `public.locations` n'a que `id, name, parent_id, description, created_at`.<br>- `mapPurchaseOrderFromRow` lit `order_number`, `total_cost` absents de `public.purchase_orders`.<br>- `mapRequestFromRow` lit `request_number`, `title`, `priority`, `approved_by`, `decline_reason` alors que `public.inventory_requests` a `reason`, `project_reference`, `reviewed_by`, `reviewed_at`. | Ces écarts doivent être résolus (alignement du schéma SQL et du mapper) lors de l'intégration des modules dans `supabaseRepository`, tout en ajoutant le mappage de `organization_id`. |
| [`src/hooks/useInventoryData.ts`](file:///c:/Projets/Stockify/src/hooks/useInventoryData.ts) & [`src/hooks/useInventoryMutations.ts`](file:///c:/Projets/Stockify/src/hooks/useInventoryMutations.ts) | `useItems`, `useCategories`, `useSuppliers`, `useMovements`, `useStockSummary` appellent `supabaseRepository` en mode authentifié. En revanche, `useLocations`, `usePurchaseOrders`, `useRequests` retournent `[]` hors mode démo, et `useCreateMovement`, `useCreatePurchaseOrder`, `useCreateRequest`, `useCreateLocation` utilisent encore `useDemoMutation` (échouent avec `"Not in demo mode"` pour un utilisateur authentifié). | En Phase 3D/3E, les hooks devront dépendre de `activeOrganizationId` (via `useOrganization()`) dans leurs tableaux de dépendances `useEffect` pour recharger automatiquement les données lors d'un changement d'organisation. |
| [`src/contexts/AuthContext.tsx`](file:///c:/Projets/Stockify/src/contexts/AuthContext.tsx) & [`src/contexts/RoleContext.tsx`](file:///c:/Projets/Stockify/src/contexts/RoleContext.tsx) | `RoleContext` appelle `getUserRoles(user.id)` sur la table globale `public.user_roles`. | En Phase 3D, `RoleContext` résoudra le rôle de l'utilisateur **au sein de l'organisation active** (`organization_members.role` pour `activeOrganizationId`), tout en conservant le pattern synchrone `resolvedForUserId` / `resolvedForOrgId` introduit en Phase 2 pour éviter toute redirection prématurée. |
| [`src/components/settings/UserManagement.tsx`](file:///c:/Projets/Stockify/src/components/settings/UserManagement.tsx) | Lit uniquement `demoStore?.getUsers()` et simule l'invitation avec un `setTimeout` en mémoire. | Devra interroger `organization_members` (joint avec `profiles`) et `organization_invitations` pour l'organisation active. |

### 8.2 Risques de sécurité classés par priorité

| ID | Sévérité | Risque identifié | Mécanisme d'atténuation prévu |
|---|---|---|---|
| **MT-SEC-01** | **CRITIQUE (P0)** | **Fuite totale de données inter-entreprises (`SELECT USING (true)`)** : Tout utilisateur authentifié peut lire l'intégralité des tables métier, des profils et des rôles de toutes les entreprises. | Remplacement de toutes les politiques `SELECT` par `public.is_org_member(auth.uid(), organization_id)` et `public.shares_active_org(auth.uid(), id)` sur `profiles`. |
| **MT-SEC-02** | **CRITIQUE (P0)** | **Élévation de privilèges transversale (`has_role` global)** : Un `admin` ou `manager` de l'Entreprise A possède les droits d'écriture/suppression sur les données de l'Entreprise B. | Remplacement de `public.has_role(auth.uid(), ...)` dans toutes les politiques RLS par `public.has_org_role(auth.uid(), organization_id, ARRAY[...])`. |
| **MT-SEC-03** | **HAUTE (P1)** | **Injection de clés étrangères inter-tenants (Cross-Tenant FK Linking)** : Rattachement d'un `item_id`, `category_id`, `supplier_id` ou `location_id` appartenant à l'Entreprise B dans une ligne de l'Entreprise A. | Contraintes `UNIQUE (organization_id, id)` sur les tables parentes et clés étrangères composites `(organization_id, <fk_col>)` sur toutes les tables enfants + trigger `prevent_organization_id_change()` sur `UPDATE`. |
| **MT-SEC-04** | **HAUTE (P1)** | **Usurpation d'organisation à l'insertion ou à l'invitation** : Un client malveillant tente d'envoyer un `organization_id` arbitraire dans un `INSERT` ou d'accepter une invitation destinée à une autre adresse email. | Clauses `WITH CHECK (has_org_role(auth.uid(), organization_id, ...))` sur chaque `INSERT`, hachage SHA-256 des jetons d'invitation et vérification stricte `lower(auth.users.email) = lower(invitation.email)` dans la RPC `accept_organization_invitation`. |
| **MT-SEC-05** | **MOYENNE (P2)** | **Collisions inter-tenants sur les SKU et noms de catégories** : Une entreprise A bloque la création d'un SKU ou d'un nom de catégorie pour l'entreprise B (et révèle indirectement l'existence de ce SKU/catégorie chez un autre client). | Remplacement de `items_sku_key` par `UNIQUE (organization_id, sku)` et de `categories_name_lower_idx` par un index unique sur `(organization_id, lower(trim(name)))`. |
| **MT-SEC-06** | **MOYENNE (P2)** | **Entreprise orpheline d'administrateur** : Suppression ou rétrogradation du dernier `admin` actif d'une organisation. | Trigger PostgreSQL `BEFORE UPDATE OR DELETE ON public.organization_members` levant une exception si le nombre d'`admin` actifs de l'organisation tombe à `0`. |

---

## 9. Liste ordonnée des futures sous-phases d'implémentation (Étape 6)

Pour garantir zéro régression sur le frontend existant et valider chaque brique avant la suivante, l'implémentation du multi-tenant est découpée en **5 sous-phases séquentielles** :

### Phase 3B — Schéma SQL Multi-Tenant, Clés Composites, RLS & Validation PGlite
- **Objectif** : Créer la migration SQL multi-tenant complète et la valider sur une base PostgreSQL réelle isolée (PGlite).
- **Livrables** :
  1. Nouvelle migration `supabase/migrations/20261018000000_multi_tenant_organizations.sql` incluant :
     - Tables `organizations`, `organization_members`, `organization_invitations` et colonne `profiles.active_organization_id` ;
     - Ajout de `organization_id`, backfill automatique pour les données/comptes existants, passage en `NOT NULL` ;
     - Contraintes `UNIQUE (organization_id, id)` et clés étrangères composites intra-tenant sur les 11 tables métier ;
     - Contraintes d'unicité par tenant (`(organization_id, sku)` sur `items`, `(organization_id, lower(trim(name)))` sur `categories`) ;
     - Fonctions `is_org_member`, `has_org_role`, `shares_active_org`, trigger `prevent_organization_id_change` et trigger `prevent_last_org_admin_removal` ;
     - RPCs `create_organization_with_admin` et `accept_organization_invitation` ;
     - Refonte complète des politiques RLS de toutes les tables.
  2. Synchronisation de `docs/migrations/` et mise à jour de `src/types/database.generated.ts`.
  3. Suite de tests d'intégration SQL/RLS sous PGlite prouvant l'isolation stricte entre `Org A` et `Org B`.

### Phase 3C — Services Supabase d'Organisation & Contexte Multi-Tenant (`OrganizationContext` + `RoleContext`)
- **Objectif** : Connecter l'authentification et la résolution des rôles au modèle `organizations` / `organization_members`.
- **Livrables** :
  1. Création de `src/lib/supabase/organizations.ts` (lecture des organisations de l'utilisateur, création d'organisation, gestion des membres et des invitations).
  2. Création de `src/contexts/OrganizationContext.tsx` (exposition de `organizations`, `activeOrganization`, `activeOrganizationId`, `membershipRole`, `switchOrganization`, `isLoading`).
  3. Mise à jour de `src/contexts/RoleContext.tsx` pour lire le rôle depuis l'adhésion active (`organization_members`) de l'organisation courante (avec fallback sur `demoStore` en mode démo).
  4. Mise à jour de l'inscription (`register.tsx` / onboarding) pour permettre la création de l'entreprise lors de la création d'un nouveau compte ou du premier accès.

### Phase 3D — Adaptation de la Couche Repository, du Mapper et des Hooks aux Organisations
- **Objectif** : Propager automatiquement `activeOrganizationId` dans toutes les lectures et écritures Supabase et corriger les écarts du mapper.
- **Livrables** :
  1. Mise à jour de `src/lib/repository/supabaseRepository.ts` et `src/lib/repository/mapper.ts` pour inclure `organization_id` dans tous les `SELECT` et `INSERT`.
  2. Mise à jour de `src/hooks/useInventoryData.ts` et `src/hooks/useInventoryMutations.ts` pour recharger les données lorsque `activeOrganizationId` change et passer `activeOrganizationId` au repository.

### Phase 3E — Gestion des Membres, Invitations et Sélecteur d'Entreprise dans l'UI
- **Objectif** : Connecter l'interface d'administration (`UserManagement.tsx`, `SystemSettings.tsx`, `Sidebar.tsx`) aux tables `organizations`, `organization_members` et `organization_invitations`.
- **Livrables** :
  1. Connexion de `UserManagement.tsx` aux données réelles de `organization_members` et `organization_invitations` (en mode authentifié) tout en préservant le mode démo.
  2. Ajout du flux d'acceptation d'invitation et du sélecteur d'organisation active.
  3. Tests E2E Playwright du parcours multi-tenant et des rôles par organisation.

---

## 10. Tests nécessaires et critères d'acceptation (Étape 6)

### 10.1 Tests d'intégration PostgreSQL / PGlite (Isolation RLS & Intégrité Référentielle)
Un script de validation automatisé sur PGlite (similaire à celui de la Phase 1D) devra exécuter et vérifier les scénarios suivants avec de vrais contextes JWT (`request.jwt.claim.sub` et `ROLE authenticated`) :
1. **Isolation `SELECT` stricte** :
   - Créer `User A` (Admin de `Org A`) et `User B` (Admin de `Org B`).
   - Insérer des catégories, fournisseurs, emplacements, articles, mouvements, commandes, demandes, champs personnalisés et notifications dans `Org A` et dans `Org B`.
   - Vérifier que `User A` voit **exactement 0 ligne** appartenant à `Org B` sur les 11 tables métier, et inversement.
2. **Isolation `INSERT` / `UPDATE` / `DELETE` inter-entreprises** :
   - Vérifier qu'une tentative de `User A` d'exécuter un `INSERT` avec `organization_id = Org_B` est rejetée par RLS (`new row violates row-level security policy`).
   - Vérifier qu'une tentative de `User A` d'exécuter un `UPDATE` ou `DELETE` sur un UUID de `Org B` affecte `0` ligne.
   - Vérifier qu'une tentative de modifier `organization_id` via `UPDATE` est bloquée par le trigger `prevent_organization_id_change`.
3. **Intégrité référentielle inter-tenants (Clés étrangères composites)** :
   - Vérifier qu'une tentative de `User A` d'insérer un article dans `Org A` en référençant un `category_id`, `preferred_supplier_id` ou `location_id` de `Org B` échoue au niveau de la contrainte FK composite PostgreSQL.
   - Vérifier qu'une tentative d'insérer dans `purchase_order_items` ou `request_items` un `item_id` de `Org B` sur une commande/demande de `Org A` échoue.
4. **Unicité par tenant** :
   - Vérifier que `Org A` et `Org B` peuvent toutes deux créer un article avec `sku = 'SKU-100'` et une catégorie nommée `'Hardware'`, mais qu'un doublon au sein de `Org A` est rejeté.
5. **Respect des rôles au sein d'une même entreprise** :
   - Vérifier qu'un `requestor` de `Org A` peut lire le catalogue de `Org A` et créer une demande dans `Org A`, mais ne peut ni créer/modifier/supprimer un article de `Org A`, ni lire les demandes d'un autre `requestor` de `Org A`.
6. **Protection du dernier administrateur** :
   - Vérifier que la rétrogradation ou désactivation du seul `admin` actif de `Org A` est bloquée par PostgreSQL.

### 10.2 Tests unitaires et E2E Playwright
- `npm run typecheck` : 0 erreur.
- `npm run lint` : 0 erreur.
- `npm run build` : build de production réussi.
- `npm run test:e2e` : 100 % des tests E2E existants (16 tests sur 3 fichiers) + nouveaux tests E2E multi-tenant passent au vert.

---

## 11. Questions bloquantes éventuelles

Aucune question technique ne bloque le démarrage de la **Phase 3B (Schéma SQL & RLS Multi-Tenant)**.

Trois décisions produit/UX mineures sont soumises à validation avec une **option recommandée par défaut** :

1. **Création de l'entreprise à l'inscription (`register.tsx`)** :
   - *Option A (Recommandée)* : Lorsqu'un nouvel utilisateur s'inscrit via le formulaire public `/register`, créer automatiquement son organisation initiale (à partir d'un champ optionnel « Nom de l'entreprise » ou par défaut `<Nom de l'utilisateur>'s Workspace`) et lui attribuer immédiatement le rôle **`admin`** de sa propre entreprise (au lieu de `requestor` sans droits). S'il s'inscrit via un lien d'invitation, le rattacher à l'entreprise invitante avec le rôle choisi par l'inviteur.
   - *Option B* : Laisser l'inscription créer uniquement le compte utilisateur, puis afficher un écran intermédiaire obligatoire « Créer ou rejoindre une entreprise » lors de la première connexion à `/app`.
2. **Rétrocompatibilité de la table `public.user_roles`** :
   - *Recommandation* : Conserver la table `public.user_roles` en Phase 3B (synchronisée par trigger avec `organization_members`) afin de ne casser aucun code existant entre la Phase 3B (SQL) et la Phase 3C (Frontend), puis basculer `RoleContext` sur `organization_members` en Phase 3C.

---

## 12. Verdict

### **VERDICT : `PRÊT POUR IMPLÉMENTATION` (Phase 3B)**

- L'audit du modèle de données, des contraintes d'unicité, des clés étrangères inter-tables, des politiques RLS, des fonctions `SECURITY DEFINER` et de la couche applicative est complet.
- L'intégralité des fichiers applicatifs et SQL a été préservée sans aucune modification durant cette phase d'audit.
- Dès validation de ce plan (et confirmation de l'Option A ou B pour l'inscription en section 11), l'exécution de la **Phase 3B** (création et validation réelle sur PGlite de la migration SQL multi-tenant) peut démarrer immédiatement.
