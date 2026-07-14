# Plan de migration DemoStore → Supabase

## Objectif

Remplacer progressivement la source de données en mémoire de DemoStore par Supabase sans casser l’UI React existante.

La stratégie retenue est une migration par couches et par domaine :
- conserver les composants et routes inchangés le plus longtemps possible,
- introduire un adaptateur de données entre les hooks UI et la source de données,
- basculer d’abord sur des lectures, puis sur des écritures, puis sur les features admin/notifications.

---

## État actuel

### Sources de données utilisées aujourd’hui
- DemoStore est la source de vérité principale pour les entités suivantes :
  - items
  - categories
  - suppliers
  - locations
  - stock movements
  - purchase orders
  - inventory requests
  - notifications
  - users / roles / settings

### Points d’entrée UI concernés
- [src/contexts/DemoContext.tsx](src/contexts/DemoContext.tsx)
- [src/hooks/useDemo.ts](src/hooks/useDemo.ts)
- [src/hooks/useInventoryData.ts](src/hooks/useInventoryData.ts)
- [src/hooks/useInventoryMutations.ts](src/hooks/useInventoryMutations.ts)
- [src/hooks/useLocations.ts](src/hooks/useLocations.ts)
- [src/hooks/useNotifications.ts](src/hooks/useNotifications.ts)
- [src/hooks/useStockAlertGenerator.ts](src/hooks/useStockAlertGenerator.ts)
- [src/routes/app.dashboard.tsx](src/routes/app.dashboard.tsx)
- [src/routes/app.ai-insights.tsx](src/routes/app.ai-insights.tsx)
- [src/routes/app.requests.tsx](src/routes/app.requests.tsx)
- [src/components/settings](src/components/settings)
- [src/components/requests](src/components/requests)
- [src/components/notifications](src/components/notifications)

### Scaffold Supabase déjà en place
- [src/lib/supabase/client.ts](src/lib/supabase/client.ts)
- [src/lib/supabase/categories.ts](src/lib/supabase/categories.ts)
- [src/lib/supabase/suppliers.ts](src/lib/supabase/suppliers.ts)
- [src/lib/supabase/items.ts](src/lib/supabase/items.ts)
- [src/lib/supabase/locations.ts](src/lib/supabase/locations.ts)
- [src/lib/supabase/stockMovements.ts](src/lib/supabase/stockMovements.ts)
- [src/lib/supabase/purchaseOrders.ts](src/lib/supabase/purchaseOrders.ts)
- [src/lib/supabase/inventoryRequests.ts](src/lib/supabase/inventoryRequests.ts)
- [src/lib/supabase/notifications.ts](src/lib/supabase/notifications.ts)
- [src/lib/supabase/profiles.ts](src/lib/supabase/profiles.ts)
- [src/lib/supabase/userRoles.ts](src/lib/supabase/userRoles.ts)

---

## Contraintes techniques importantes

1. Les composants UI attendent des types TypeScript définis dans [src/types/inventory.ts](src/types/inventory.ts).
2. Le schéma Supabase utilisé par le projet diffère légèrement des noms de champs du modèle actuel :
   - items : currentStock ↔ quantity_on_hand
   - items : reorderPoint ↔ reorder_threshold
   - suppliers : contactName ↔ contact_person
   - purchase_orders : expectedDelivery ↔ expected_delivery_date
   - stock_movements : type ↔ movement_type, plus direction
3. Les hooks actuels sont fortement couplés à DemoStore et à l’état de demo mode.
4. La migration doit être progressive et ne pas provoquer de rupture UX.

---

## Approche recommandée

### Phase 0 — Introduire une couche d’abstraction de données

Créer une couche de façade commune, par exemple un service de repository ou un provider de données, qui expose des méthodes cohérentes pour :
- lire les entités,
- créer/mettre à jour/supprimer,
- exposer l’état de chargement/erreur,
- notifier les hooks de changement.

Objectif :
- garder les hooks existants tels quels au départ,
- permettre de basculer entre DemoStore et Supabase sans toucher aux routes et composants.

#### Actions concrètes
- ajouter un nouveau module, par exemple [src/lib/data-source.ts](src/lib/data-source.ts) ou [src/lib/repository.ts](src/lib/repository.ts),
- définir une interface commune comme :
  - getItems(filters)
  - getItemById(id)
  - createItem(item)
  - updateItem(id, updates)
  - deleteItem(id)
- implémenter deux backends :
  - DemoBackend (wrapper autour de DemoStore)
  - SupabaseBackend (wrapper autour des modules Supabase)

---

### Phase 1 — Basculer les lectures en priorité

Commencer par les vues read-only, qui sont les plus simples à migrer et les moins risquées.

#### Ordre recommandé
1. Categories
2. Suppliers
3. Locations
4. Items
5. Stock summary
6. Movements
7. Purchase orders
8. Inventory requests

#### Fichiers à convertir en priorité
- [src/hooks/useInventoryData.ts](src/hooks/useInventoryData.ts)
- [src/hooks/useLocations.ts](src/hooks/useLocations.ts)
- [src/hooks/useNotifications.ts](src/hooks/useNotifications.ts)
- [src/routes/app.dashboard.tsx](src/routes/app.dashboard.tsx)
- [src/routes/app.ai-insights.tsx](src/routes/app.ai-insights.tsx)

#### Stratégie
- garder le hook UI inchangé,
- remplacer le retour “demo” par une logique de source de données configurable,
- afficher un état de chargement pendant la première récupération Supabase,
- conserver un fallback vers DemoStore si Supabase n’est pas prêt.

#### Points de vigilance
- adapter les champs de types entre l’UI et Supabase,
- normaliser les dates et statuts,
- gérer les cas où certaines données ne sont pas encore présentes dans la base.

---

### Phase 2 — Migrer les mutations CRUD

Une fois les lectures stables, migrer les opérations d’écriture.

#### Hooks à couvrir
- [src/hooks/useInventoryMutations.ts](src/hooks/useInventoryMutations.ts)
- [src/components/requests/ApprovalActions.tsx](src/components/requests/ApprovalActions.tsx)
- [src/components/settings/CustomFieldManager.tsx](src/components/settings/CustomFieldManager.tsx)
- [src/components/settings/ReorderDefaults.tsx](src/components/settings/ReorderDefaults.tsx)
- [src/components/settings/UserManagement.tsx](src/components/settings/UserManagement.tsx)

#### Priorité
- items
- suppliers
- locations
- categories
- purchase orders
- inventory requests
- stock movements

#### Recommandations
- utiliser des mutations async avec gestion d’erreur,
- conserver l’optimistic UI si besoin,
- invalider les caches de lecture après chaque mutation,
- refléter les changements dans les notifications si nécessaire.

#### Cas complexes à traiter
- createMovement doit aussi mettre à jour le stock courant de l’item,
- approval actions sur les requests doivent créer des movements et changer l’état de la request,
- les write operations doivent respecter les règles de sécurité Supabase.

---

### Phase 3 — Notifications, rôles et settings

Ces modules sont plus sensibles car ils dépendent de l’authentification et des règles d’accès.

#### Domaine à migrer
- notifications
- notification preferences
- user management
- roles
- custom field definitions
- reorder defaults

#### Fichiers impactés
- [src/hooks/useNotifications.ts](src/hooks/useNotifications.ts)
- [src/components/notifications/NotificationPreferences.tsx](src/components/notifications/NotificationPreferences.tsx)
- [src/components/settings/SystemSettings.tsx](src/components/settings/SystemSettings.tsx)
- [src/components/settings/UserManagement.tsx](src/components/settings/UserManagement.tsx)
- [src/components/settings/CustomFieldManager.tsx](src/components/settings/CustomFieldManager.tsx)

#### Recommandations
- démarrer avec la lecture des notifications et préférences,
- ensuite gérer les mutations liées aux préférences,
- finaliser avec les roles et la gestion des users.

---

### Phase 4 — Supprimer DemoStore du runtime

Une fois que toutes les vues et mutations principales utilisent Supabase, supprimer la dépendance à DemoStore.

#### Actions finales
- retirer l’usage de [src/contexts/DemoContext.tsx](src/contexts/DemoContext.tsx) dans le flux principal,
- remplacer le mode demo par un mode “connected” ou “authenticated”,
- supprimer la logique de seed/demo bootstrap,
- retirer les dépendances et les composants de démonstration inutiles.

---

## Mapping méthode par méthode DemoStore → Supabase

| DemoStore method | Domaine | Module Supabase ciblé | Notes |
|---|---|---|---|
| getItems / getItemById / createItem / updateItem / deleteItem | items | [src/lib/supabase/items.ts](src/lib/supabase/items.ts) | mapper currentStock ↔ quantity_on_hand |
| getCategories / createCategory / updateCategory / deleteCategory | categories | [src/lib/supabase/categories.ts](src/lib/supabase/categories.ts) | mapper parentId ↔ parent_id |
| getSuppliers / createSupplier / updateSupplier / deleteSupplier | suppliers | [src/lib/supabase/suppliers.ts](src/lib/supabase/suppliers.ts) | mapper contactName ↔ contact_person |
| getLocations / createLocation / updateLocation / deleteLocation | locations | [src/lib/supabase/locations.ts](src/lib/supabase/locations.ts) | mapper parentId ↔ parent_id |
| getMovements / getRecentMovements / createMovement | stock movements | [src/lib/supabase/stockMovements.ts](src/lib/supabase/stockMovements.ts) | gérer movement_type + direction |
| getPurchaseOrders / createPurchaseOrder / updatePurchaseOrder / deletePurchaseOrder | purchase orders | [src/lib/supabase/purchaseOrders.ts](src/lib/supabase/purchaseOrders.ts) | mapper expectedDelivery |
| getRequests / createRequest / updateRequest | inventory requests | [src/lib/supabase/inventoryRequests.ts](src/lib/supabase/inventoryRequests.ts) | gérer status et items |
| getNotifications / markAsRead / markAllAsRead / dismissNotification | notifications | [src/lib/supabase/notifications.ts](src/lib/supabase/notifications.ts) | filtrer par user_id |
| getUsers / addUser / updateUser / getAdminCount | profiles + roles | [src/lib/supabase/profiles.ts](src/lib/supabase/profiles.ts), [src/lib/supabase/userRoles.ts](src/lib/supabase/userRoles.ts) | dépend de l’auth |
| getNotificationPrefs / setNotificationPrefs | settings | [src/lib/supabase/notifications.ts](src/lib/supabase/notifications.ts) | à confirmer selon le schéma final |

---

## Recommandation d’implémentation technique

### 1. Introduire un adaptateur de mapping

Créer un module de transformation pour convertir entre les types UI et le format Supabase.

Exemples :
- Item UI → row Supabase
- Supplier UI → row Supabase
- StockMovement UI → row Supabase

### 2. Centraliser la logique de chargement

Plutôt que d’appeler directement Supabase dans chaque hook, créer un point d’entrée unique pour chaque domaine.

### 3. Gérer l’état de chargement et d’erreur

Chaque hook doit retourner :
- data
- isLoading
- error

### 4. Prévoir un fallback gracieux

Si la requête Supabase échoue, l’UI doit pouvoir :
- afficher un état d’erreur propre,
- ou revenir à une source de secours pendant la transition.

---

## Critères de succès

La migration sera considérée comme réussie quand :
- les routes principales affichent correctement les données depuis Supabase,
- les mutations CRUD fonctionnent sans casser l’UI,
- les notifications et rôles se mettent à jour depuis Supabase,
- DemoStore n’est plus utilisé dans le runtime principal,
- le mode demo peut être retiré sans refonte UI.

---

## Plan d’exécution recommandé

1. Créer la couche d’abstraction de données et un backend Supabase.
2. Brancher les lectures inventory dans [src/hooks/useInventoryData.ts](src/hooks/useInventoryData.ts).
3. Brancher les mutations dans [src/hooks/useInventoryMutations.ts](src/hooks/useInventoryMutations.ts).
4. Brancher les notifications et préférences.
5. Brancher roles/users et settings.
6. Retirer DemoStore progressivement et vérifier chaque route.

---

## Risques à anticiper

- incohérence de schéma entre les types UI et Supabase,
- règles RLS non encore adaptées à l’UI,
- besoin d’un mapping supplémentaire pour les champs JSON / custom fields,
- dépendance du mode demo à certaines seed data non présentes en base.

La solution la plus sûre reste de migrer par domaine et de garder une isolation claire entre la logique UI et la logique de persistence.
