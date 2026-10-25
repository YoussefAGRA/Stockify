# Stockify — État réel du projet

> Document de suivi unique. Il remplace, pour l'état du projet, `docs/progress.md`
> et `docs/current-phase.json` (ces fichiers décrivent l'avancement des PRD de
> l'**interface en mode démo**, pas l'état du produit connecté à Supabase).
> Les rapports `STOCKIFY_*_REPORT.md` à la racine restent l'historique détaillé
> des phases précédentes.

- **Dernière mise à jour** : 2026-10-24
- **Branche de travail** : `feat/frontend-redesign-foundation`
- **Base Supabase distante** : injoignable depuis l'environnement de développement
  (`Could not resolve host` sur l'URL du projet, alors que l'accès réseau général
  fonctionne). Projet probablement mis en pause ou supprimé. **Aucune migration
  n'est vérifiée comme appliquée à distance.**

---

## 1. Matrice fonctionnelle (état vérifié dans le code)

Légende : ✅ opérationnel · 🟡 partiel · 🎭 démo uniquement · ❌ absent/cassé

| Domaine | Mode démo | Mode réel (Supabase) | Preuve |
|---|---|---|---|
| Landing, i18n en/fr/ar | ✅ | ✅ | `src/routes/index.tsx`, `src/i18n` |
| Inscription / connexion / vérification email | — | 🟡 (non testé contre un vrai backend) | `src/contexts/AuthContext.tsx`, e2e mockés |
| Organisations, onboarding, invitations (acceptation) | ✅ | 🟡 (SQL + UI, e2e mockés) | `20261018000000_multi_tenant_organizations.sql`, `app.onboarding.tsx` |
| Rôles par organisation | ✅ | 🟡 | `RoleContext.tsx`, `usePermissions.tsx` |
| Articles (catalogue) | ✅ | 🟡 CRUD scopé par organisation (3D-1) ; non testé contre une base réelle | `tenantTable.ts`, `e2e/tenant-data-scoping.spec.ts` |
| Catégories | ✅ | 🟡 CRUD scopé par organisation (3D-1) | idem |
| Fournisseurs | ✅ | 🟡 CRUD scopé ; requiert la migration `20261018100000` | idem |
| Emplacements | ✅ | 🟡 CRUD scopé (3D-2) ; requiert la migration `20261018110000` | `useInventoryData.ts`, `e2e/tenant-data-scoping.spec.ts` |
| Mouvements de stock | ✅ | ❌ lecture mal mappée, création démo uniquement | `useCreateMovement` → `useDemoMutation` |
| Commandes d'achat | ✅ | 🎭 | `usePurchaseOrders` |
| Demandes d'inventaire | ✅ | 🎭 | `useRequests`, `ApprovalActions.tsx` |
| Notifications | ✅ | 🎭 | `useNotifications.ts` |
| Gestion des membres / invitations (admin) | ✅ | 🟡 liste, invitation, rôle, désactivation, révocation, page `/invite` ; e2e mockés + pgTAP ; envoi d'email à configurer | `OrganizationMembersPanel.tsx`, `supabase/functions/invite-member`, `20261025100000` |
| Champs personnalisés, préférences | ✅ | 🎭 | `CustomFieldManager.tsx`, `ReorderDefaults.tsx` |
| Analytique, IA (prévisions, anomalies) | ✅ (calcul local) | 🟡 dépend des données ci-dessus | `src/lib/*-engine.ts` |
| Abonnements / facturation | ❌ | ❌ | page Pricing statique |

---

## 2. Audit — problèmes confirmés

### P0 — Critique

Aucun défaut P0 confirmé dans le code. L'isolation entre organisations repose sur
des politiques RLS `is_org_member` / `has_org_role` sur toutes les tables métier
(migration 3B) ; elle **n'a pas été testée contre une base réelle** (pas de tests
SQL/pgTAP, base distante injoignable). Ce n'est donc pas une garantie prouvée.

### P1 — Élevée

| # | Problème | Preuves | Impact | Correction | Vérification |
|---|---|---|---|---|---|
| P1-1 ✅ | Les écritures n'envoient jamais `organization_id`, devenu `NOT NULL` sans valeur par défaut | `supabaseRepository.ts`, `mapper.ts` (aucune occurrence), migration 3B l.344-355 | Toute création d'article, catégorie, fournisseur échoue (`23502`) une fois la migration 3B appliquée | Repository scopé par organisation active | Test e2e : payload d'insertion contient l'organisation active |
| P1-2 ✅ | Les lectures ne filtrent pas par organisation active | `src/lib/supabase/*.ts` `select("*")` | Un utilisateur membre de 2 organisations voit les données mélangées des deux (RLS autorise les deux) et peut éditer l'une depuis l'autre | `.eq("organization_id", activeOrgId)` + rechargement au changement d'organisation | Test e2e : URL de lecture filtrée + rechargement après changement |
| P1-3 ✅ | Mapping fournisseurs incompatible avec le schéma (`rating`, `is_active` inexistants) | `mapSupplierToSupabase` vs `suppliers` (baseline l.185-198) | Création fournisseur rejetée par PostgREST (`PGRST204`) | Migration additive `rating`, `is_active` + mapping strict | Test unitaire du mapper |
| P1-4 ✅ | Mises à jour d'articles/fournisseurs envoyées en camelCase brut | `updateItem(id, updates as never)` | `PGRST204` sur toute édition / archivage | Mapper partiel camelCase → snake_case | Test unitaire + e2e |
| P1-5 ✅ | Identifiant d'article non UUID (`item-${Date.now()}`) | `app.catalog.tsx` l.157 | Création rejetée (`22P02`) | `crypto.randomUUID()` | Test e2e (payload) |
| P1-6 ✅ | Types générés `organization_id: string \| null` alors que la colonne est `NOT NULL` | `database.generated.ts` | Masque P1-1 au typecheck | Aligner les types | `npm run typecheck` |
| P1-7 | Mouvements de stock : schéma (`direction`, `movement_type`, `reference_note`, `resulting_quantity`) ≠ mapper (`type`, `reference`, `notes`) ; pas de RPC atomique mouvement + quantité | `mapper.ts`, baseline l.363-375 | Historique illisible ; aucune garantie d'intégrité du stock | RPC `record_stock_movement` transactionnelle | Tests SQL + e2e |
| P1-8 | Commandes, demandes, notifications, membres : démo uniquement (emplacements ✅ en 3D-2) | §1 | Produit non utilisable en réel au-delà du catalogue | Brancher progressivement (Phase 3D-2+) | e2e par domaine |
| P1-9 | Base distante injoignable, aucun état de migration prouvé | `curl` → DNS non résolu | Impossible de valider le mode réel | **Action Product Owner** : réactiver/confirmer le projet Supabase | Connexion réelle |

### P2 — Moyenne

| # | Problème | Preuves | Correction recommandée |
|---|---|---|---|
| P2-1 | Un admin peut insérer directement n'importe quel `user_id` dans son organisation (sans invitation ni consentement) et modifier `user_id` d'une ligne de membre | Politiques `Org admins can insert/update members` | Restreindre INSERT au RPC d'invitation ; interdire la modification de `user_id` (trigger d'immuabilité) |
| P2-2 | `quantity_on_hand` modifiable directement par UPDATE client (formulaire article) sans mouvement | `items` UPDATE policy, `ItemFormSheet` | Retirer la quantité des mises à jour génériques ; passer par la RPC de mouvement |
| P2-3 | Pas de tests SQL/RLS automatisés (isolation inter-organisations non prouvée) | aucun test `supabase/tests` | pgTAP ou script SQL avec deux organisations, via Supabase local |
| P2-4 | Pas de runner de tests unitaires : les tests de contrat sont dans Playwright | `e2e/*.spec.ts` | Acceptable à court terme ; envisager Vitest plus tard |
| P2-5 | Cache de données maison (événements `window`) au lieu de `@tanstack/react-query`, pourtant installé | `useInventoryData.ts` | Migration progressive vers React Query |
| P2-6 | `docs/progress.md` déclare « 28 PRD terminés » | `docs/progress.md` | Clarifié : ce suivi fait foi |
| P2-7 | Mode démo et mode réel mélangés dans les composants (`demoStore` dans 7 composants) | `grep demoStore src/components` | Passer par les hooks/repository |

### P3 — Faible

- Clé Supabase *publishable* présente dans l'historique Git (`2d74b61`) : non secrète par conception, pas d'action urgente.
- Fichiers parasites suivis par Git : `src/lib/Visual Studio Code.lnk`, `scratch/fixSupabase.cjs`, `test-auth.js`, `test-plan.json`.
- 11 warnings ESLint `react-refresh/only-export-components`.

---

## 3. Feuille de route priorisée

| Phase | Objectif | Critères d'acceptation | Statut |
|---|---|---|---|
| **3D-1** | Accès données scopés par organisation et mapping correct pour articles, catégories, fournisseurs (P1-1 à P1-6) | Inserts avec `organization_id` actif ; lectures filtrées ; rechargement au changement d'organisation ; mapping conforme au schéma ; typecheck/lint/build/e2e verts | ✅ `e5fdb04` |
| 3D-2 | Emplacements en mode réel | CRUD via repository scopé, e2e | ✅ `1d5295f` |
| 3D-3 | Mouvements de stock atomiques (RPC SQL + mapping) ; quantité retirée des updates génériques (P1-7, P2-2) | RPC transactionnelle, quantité jamais négative, e2e | À faire |
| 3D-4 | Commandes d'achat et réception (réception = mouvements via RPC) | e2e | À faire |
| 3D-5 | Demandes d'inventaire et approbation | e2e | À faire |
| 3E | Gestion des membres/invitations dans Settings ; durcissement P2-1 | Invitations via RPC, e2e | À faire |
| 3F | Tests RLS multi-organisation sur Supabase local (P2-3) | Accès croisé refusé, prouvé par test | Bloqué : Docker/Supabase CLI à confirmer |
| 4 | Notifications réelles, préférences et champs personnalisés persistés | | À faire |
| 5 | Observabilité, performance, documentation utilisateur, déploiement | | À faire |
| 6 | Essai gratuit, abonnements, facturation | Décision Product Owner requise | À faire |

---

## 4. Journal d'exécution

### 2026-10-18 — Audit et Phase 3D-1

- Contrôles de référence avant modification : `npm run typecheck` 0 erreur ; `npm run lint` 0 erreur, 11 warnings.
- Constat : la suite E2E n'était pas fiable sur un serveur de dev froid (le test « unauthenticated session cannot access private routes » échouait aussi sur `HEAD`). Corrigé par `01df655` (pré-chauffage `e2e/global-setup.ts`, délai d'assertion 15 s, aucune assertion affaiblie).
- Phase 3D-1 terminée : `e5fdb04`. Corrige P1-1 à P1-6, plus deux défauts trouvés en cours de route : édition d'un article sans catégorie/fournisseur/emplacement bloquée silencieusement par la validation, et import CSV qui comptait comme réussies des créations échouées.
- Nouveau test : `e2e/tenant-data-scoping.spec.ts` (contrat du mapper ; lecture/création/édition/changement d'organisation sur deux organisations). Vérifié par mutation : sans le filtre `organization_id`, le test échoue (les données de Beta apparaissent dans Alpha).
- Résultats : `npm run typecheck` 0 erreur · `npm run lint` 0 erreur, 11 warnings (inchangé) · `npm run build` OK · `npm run test:e2e` **18/18** à deux reprises consécutives.
- Limite : tous les tests Supabase sont mockés (Playwright `page.route`). Aucune requête n'a été exécutée contre un vrai PostgreSQL.

### 2026-10-18 — Phase 3D-2 (emplacements)

- Constat : en mode réel, `useLocations` renvoyait toujours `[]` et les mutations échouaient (« Not in demo mode ») ; la table ne possédait ni `type`, ni `address`, ni `is_active`, ni `updated_at` ; les nouveaux emplacements avaient un identifiant non UUID ; deux implémentations de `useLocations` coexistaient.
- Terminé : `1d5295f`. Migration `20261018110000` (additive, idempotente ; `type` des lignes existantes déduit de leur profondeur dans l'arborescence). Une seule implémentation de `useLocations`, scopée par organisation. La suppression d'un emplacement recharge aussi les articles (la base les détache via `ON DELETE SET NULL`).
- Tests : contrat du mapper d'emplacements + scénario e2e lecture/création/suppression sur deux organisations.
- Résultats : `typecheck` 0 erreur · `lint` 0 erreur, 11 warnings · `build` OK · `test:e2e` **19/19**.
- Non fait, à prévoir : la hiérarchie (entrepôt > zone > allée > étagère > casier) n'est validée que par l'interface ; un trigger SQL pourra l'imposer une fois les tests SQL disponibles (3F).
- Dette notée : `useInventoryData.ts`, `mapper.ts` et `tenant-data-scoping.spec.ts` dépassent la limite de 250 lignes fixée par `docs/agents.md` (les deux premiers la dépassaient déjà avant ces phases).

### 2026-10-18 — Découpage par domaine (sans changement de comportement)

- `dd741a9` : `useInventoryData.ts` (395 lignes) et `repository/mapper.ts` (406 lignes) découpés en `src/hooks/inventory/*` et `src/lib/repository/mappers/*` (un module par domaine + `shared`). Plus gros fichier : 166 lignes. Les fichiers d'origine restent des barrels de réexport : aucun import modifié.
- Preuves d'équivalence : lignes de code identiques à `HEAD` (hors imports), noms exportés identiques, `typecheck` 0 erreur, `lint` mêmes 11 warnings préexistants, `test:e2e` **19/19**, `build` OK.
- Reste au-dessus de 250 lignes : `e2e/tenant-data-scoping.spec.ts` (fichier de test, 454 lignes) ; à découper quand le mock Supabase sera mutualisé entre les specs (le même mock d'authentification est aujourd'hui dupliqué dans 3 fichiers).

### 2026-10-18 — Sécurisation du suivi de vérification email

- `9c8fef2`, `2f71ca5`, `bb9514b` : suppression de la RPC `create_email_verification` (appelable par `anon` pour n'importe quel `user_id`), remplacée par un trigger sur `auth.users` dans la transaction d'inscription ; hash retiré de `auth.identities` ; hash inconnu signalé `unknown` et non plus `expired`.
- Tests : `supabase/tests/email_verification_tracking.test.sql` (pgTAP, 41 assertions). **Exécution non prouvée** à ce jour.

### 2026-10-24 — Stabilisation Supabase local

- Audit de reprise : `typecheck` 0 erreur · `lint` 0 erreur, 11 warnings · `test:e2e` 18/19 puis 12/12 en relançant `auth-roles.spec.ts` deux fois (dépassement du délai de 30 s sur serveur froid, pas de régression).
- Migration TRUNCATE renumérotée `20261018150000` (elle était en `120000`, avant deux migrations déjà committées), sans `BEGIN`/`COMMIT` explicites, rollback documenté. Test `supabase/tests/truncate_privileges.test.sql` (pgTAP, 12 assertions).
- `supabase/config.toml` suivi : `site_url` et redirections alignés sur le serveur de dev (`127.0.0.1:8080`), confirmations email activées en local (Mailpit, port 54324) pour exercer le parcours `/verify-email`.
- `.gitignore` : sauvegardes `.env.*`, `supabase/*.backup`, `.supabase-remote-link-backup-*/` et snippets Studio ignorés.
- Reste à faire : `supabase db reset` sur base locale vierge puis `supabase test db` (Docker arrêté au moment de la stabilisation).

### 2026-10-25 — Membres et invitations en mode réel

- Constat : Settings > Users ne lisait que `demoStore` (liste vide en mode réel) ; aucune interface n'appelait `create_organization_invitation` ; aucun email d'invitation ; `anon` pouvait exécuter toutes les fonctions de membre (vérifié sur Supabase local) ; un admin pouvait insérer un `user_id` arbitraire et réassigner une adhésion ; `token_hash` lisible par les admins ; acceptation possible sans email confirmé ; le lien `?invite=` restait dans l'URL et était perdu sans session.
- Migration `20261025100000` (additive, rollback documenté) : retrait d'EXECUTE à `anon`, adhésions créées uniquement par les RPC, mise à jour limitée à `role`/`status` et `user_id` immuable, invitations écrites uniquement par RPC sans lecture de `token_hash`, RPC `revoke_organization_invitation` et `list_organization_members` (admin), email confirmé exigé à l'acceptation.
- Edge Function `invite-member` (Resend) : jeton généré côté serveur, seul son hash est stocké, lien `/invite#token=…` (fragment jamais envoyé au serveur), invitation révoquée et 502 si l'envoi échoue, 503 sans création si l'envoi n'est pas configuré.
- Frontend : `OrganizationMembersPanel` (mode réel, mode démo inchangé dans `DemoUserManagement`), service `src/lib/supabase/members.ts`, hook `useOrganizationMembers`, route `/invite`, reprise après connexion.
- Tests : pgTAP `organization_invitations.test.sql` 55/55, `email_verification_tracking` 41/41 et `truncate_privileges` 12/12, exécutés dans une transaction annulée sur Supabase local avec les migrations `150000` et `20261025100000` (non enregistrées dans l'historique local) ; e2e `organization-members.spec.ts` 6/6 ; suite complète 23/25 puis `auth-roles` 6/6 relancé seul (instabilité de démarrage à froid connue).
- Reste à faire : appliquer les migrations sur une base locale vierge (`db reset`, à décider), configurer Resend et le domaine d'envoi, tester l'envoi réel.

## 5. Migrations

| Fichier | Contenu | Appliquée à distance ? |
|---|---|---|
| `20260524000000_initial_schema_baseline.sql` → `20260807000000_consolidate_schema_and_rls.sql` | Schéma de base, rôles, RLS | Non vérifiable (base injoignable) |
| `20261018000000_multi_tenant_organizations.sql` | Organisations, RLS multi-tenant | Non vérifiable |
| `20261018100000_suppliers_rating_and_active.sql` | Ajout `suppliers.rating`, `suppliers.is_active` (additif, valeurs par défaut, rollback documenté) | **Non appliquée** |
| `20261018110000_locations_type_address_active.sql` | Ajout `locations.type`, `address`, `is_active`, `updated_at` + trigger (additif, idempotent, rollback documenté) | **Non appliquée** |
| `20261018130000_secure_email_verification_tracking.sql` | Trigger de suivi sur `auth.users`, suppression de `create_email_verification`, FK différée | **Non appliquée** |
| `20261018140000_strip_verification_hash_from_identities.sql` | Trigger sur `auth.identities`, statut `unknown` dans `check_email_confirmed_status` | **Non appliquée** |
| `20261018150000_restrict_truncate_privileges.sql` | Retrait de `TRUNCATE` à `anon`/`authenticated` (tables existantes et futures) | **Non appliquée** |
| `20261025100000_harden_organization_membership.sql` | Membres et invitations : RPC seulement, `user_id` immuable, `token_hash` non lisible, révocation, listing admin, email confirmé requis, plus d'EXECUTE pour `anon` | **Non appliquée** |

Tests pgTAP (`supabase/tests/`) : `email_verification_tracking.test.sql` (41), `truncate_privileges.test.sql` (12), `organization_invitations.test.sql` (55). Commande : `npx supabase test db`.

Ordre d'application : ordre lexicographique des fichiers de `supabase/migrations/`, après vérification de la cible.

## 6. Blocages et décisions attendues

1. **Projet Supabase injoignable** : confirmer s'il est en pause, supprimé ou remplacé, et fournir l'URL/clé publique à jour dans `.env` (jamais dans Git).
2. **Supabase local (Docker + CLI)** pour tester les migrations et le RLS : installation en cours par le Product Owner (2026-10-18). Dès disponibilité : `supabase start`, application de toutes les migrations sur une base vierge, puis tests RLS multi-organisation (Phase 3F) avant de reprendre 3D-3 (RPC de mouvements de stock).
