# Audit front-end — Phase 3

## Audit initial

Le route tree TanStack, les routes publiques et applicatives, l'AppShell et le mode démo étaient déjà en place. La sidebar dérivait déjà son état principal de l'URL et les routes métier possédaient des titres de document.

Les écarts constatés concernaient surtout la couche d'interaction :

- deux liens de la navbar landing et six actions de cartes Features utilisaient encore `href="#"` ;
- les liens Product, Features, Pricing et FAQ n'étaient pas tous raccordés à une section réelle ;
- plusieurs CTA Demo activaient le contexte sans naviguer vers le dashboard ;
- le footer présentait des destinations ou groupes sans page réelle ;
- les pages Auth contenaient un lien de mot de passe oublié et des liens juridiques sans route ;
- deux liens Movements vers Catalog utilisaient un `<a>` interne au lieu de TanStack Router ;
- la palette de commandes présentait un export sans action et ses commandes `New…` n'ouvraient pas les formulaires existants ;
- les libellés AppShell, notifications, navigation et raccourcis étaient partiellement codés en anglais ;
- les entrées Locations et Help étaient visibles pour certains rôles mais absentes de la table d'accès ;
- le menu utilisateur affichait simultanément Logout et Exit demo ;
- aucune page 404 racine cohérente n'était configurée ;
- la garde de rôle pouvait s'exécuter avant la résolution de l'authentification d'un visiteur.

Les recherches finales ne trouvent plus de `href="#"`, de navigation `setMode`/`setCurrentPage`, ni de `<a>` brut vers une route `/app`. Le seul `window.location.href` restant ouvre explicitement le protocole externe `mailto:` depuis Verify Email.

## Corrections

### Landing et footer

- La navbar utilise les ancres réelles `#product`, `#features`, `#pricing` et `#faq`.
- Les sections correspondantes disposent d'identifiants et d'une marge de scroll adaptée au header fixe.
- Les CTA Login et Start free utilisent `/login` et `/register` via TanStack `Link`.
- Tous les CTA Demo partagent le mécanisme démo existant puis naviguent vers `/app/dashboard`.
- Le menu landing mobile repose sur le `Sheet` existant, se ferme après sélection et conserve le comportement RTL.
- Les fausses actions Learn more et les groupes de footer sans destination ont été retirés ; le footer ne présente que des destinations effectives.
- Aucun mécanisme de scroll JavaScript ni aucune modification du scrollytelling n'a été introduit.

### Auth

- Les logos Login, Register et Verify Email permettent de revenir à `/`.
- Login et Register restent mutuellement accessibles par leurs vraies routes.
- Un utilisateur déjà authentifié qui ouvre `/login` est redirigé vers `/app/dashboard` avec l'API TanStack.
- Le faux lien Forgot password a été retiré en l'absence de route de réinitialisation.
- Les mentions juridiques restent lisibles mais ne simulent plus des liens vers des pages inexistantes.
- La logique Supabase, la création de compte, la confirmation email et les redirections existantes n'ont pas été réécrites.

### Sidebar, mobile et AppShell

- Les libellés de groupes, destinations, rôles, actions communes, notifications et menus utilisent maintenant l'i18n.
- L'état actif est dérivé du pathname ; une route enfant conserve la section parent active.
- La sidebar et le BottomNav utilisent `aria-current="page"`.
- Les Sheets landing et AppShell se ferment après navigation et avec Escape ; Radix conserve focus trap, overlay, scroll lock et retour du focus.
- Le menu utilisateur n'affiche que l'action pertinente : Exit demo en démo, Logout pour une session authentifiée.
- Settings est masqué dans le menu utilisateur lorsque le rôle ne possède pas la permission.
- Le bouton Notifications ouvre toujours un panneau réel et ses actions sont traduites.
- Locations et Help ont été ajoutés à la politique d'accès des rôles qui les voient dans la navigation.

### Navigation interne et actions

- Les liens Movements → Catalog utilisent TanStack `Link` et conservent leur search param produit.
- La palette couvre Dashboard, Catalog, Movements, Locations, Purchase Orders, Requests, Suppliers, Analytics, AI Insights, Settings et Help.
- Les actions New item, New movement, New purchase order, New request et New supplier ouvrent les formulaires déjà existants via des search params validés.
- L'action Export CSV sans comportement a été retirée de la palette ; les exports réels de page sont inchangés.
- Les paramètres existants de Catalog, Requests et Movements ont été préservés.

### Guards et 404

- La garde de rôle attend désormais une session résolue ou le contexte démo avant toute redirection. Cela supprime la course visiteur → Dashboard → landing.
- Le mode démo reste autorisé dans `/app/*` sans créer une seconde logique de démo.
- Une route inconnue rend une 404 Stockify minimale avec Return home et, selon le contexte, Go to dashboard.
- Le mécanisme d'erreur TanStack existant n'a pas été remplacé.

## i18n

Les nouvelles clés de navigation ont été ajoutées dans les ressources `common` et `marketing` en français, anglais et arabe. Elles couvrent navbar, groupes et pages AppShell, rôles, menu utilisateur, notifications, palette de commandes, raccourcis, bannière démo et 404.

Le contrôle navigateur en `dir="rtl"` a confirmé :

- ordre logique de la navbar et des actions ;
- côté d'ouverture cohérent des Sheets ;
- fermeture des menus après sélection ;
- état actif traduit dans la sidebar et le BottomNav ;
- absence d'overflow dans Auth et AppShell aux viewports contrôlés.

## Routes testées

Routes publiques vérifiées :

- `/`
- `/login`
- `/register`
- `/verify-email`
- `/this-page-does-not-exist`

Routes applicatives auditées et présentes dans la navigation :

- `/app/dashboard`
- `/app/catalog`
- `/app/movements`
- `/app/locations`
- `/app/purchase-orders`
- `/app/requests`
- `/app/suppliers`
- `/app/analytics`
- `/app/ai-insights`
- `/app/settings`
- `/app/help`

Les parcours vérifiés couvrent l'accès visiteur protégé, l'accès démo, la navigation Dashboard → Catalog → Suppliers → Analytics, Back/Forward, l'état actif, les ancres landing et la fermeture du menu mobile.

## E2E

Le test Catalog Phase 2 est conservé. `e2e/navigation.spec.ts` ajoute quatre scénarios ciblés :

1. landing → login puis landing → register ;
2. landing → demo → dashboard → catalog → suppliers → analytics, avec Back et Forward ;
3. deep link protégé visiteur et route 404 ;
4. navigation mobile landing et AppShell, avec fermeture des Sheets.

Aucune adresse personnelle, aucun secret et aucun compte Supabase réel ne sont utilisés. La soumission réelle du formulaire d'inscription et la confirmation email ne sont pas automatisées, car elles dépendent du service email externe ; seules les parties déterministes du parcours sont couvertes.

## Contrôle visuel

Landing navbar, Login, Register, Dashboard, AppShell et navigation mobile ont été contrôlés à 375, 768, 1024 et 1440 px. La landing, les pages Auth et l'application ont aussi été vérifiées en arabe/RTL. Aucune régression visuelle majeure liée aux changements de navigation n'a été constatée.

Un overflow landing préexistant apparaît encore à certains breakpoints à cause d'éléments marketing/scrollytelling larges. Il est volontairement reporté à la phase Responsive ; aucune logique ou frame du scrollytelling n'a été modifiée pendant cette phase.

## Dette restante

### Fonctionnalités métier non implémentées

- flux Forgot password et pages légales ;
- paiement/billing des plans ;
- pages Profile, Docs et Blog ;
- confirmation email E2E réelle ;
- actions métier absentes qui nécessiteraient un sprint dédié.

Ces destinations ne sont plus présentées comme des actions actives lorsqu'elles n'existent pas.

### Responsive

- audit et correction de l'overflow global de certaines sections landing ;
- adaptation complète des pages métier et tableaux aux breakpoints.

### Accessibilité

- audit clavier exhaustif de toutes les pages métier ;
- audit automatique de contraste et sémantique à l'échelle du produit.

Les interactions de navigation modifiées utilisent toutefois les primitives Radix, focus visible, Escape, `aria-current` et labels accessibles.

### Performance

- chunks shared/Recharts et frames du scrollytelling restent reportés à la Phase 8.

### Landing polish

- traductions marketing historiques manquantes hors navigation ;
- rythme, responsive détaillé et polish visuel restent hors du périmètre Phase 3.

## Validation

- `npm run typecheck` : réussi.
- `npm run lint` : réussi avec exactement les 10 avertissements Fast Refresh historiques, 0 erreur.
- `npm run test:e2e` : réussi, 5 tests Chromium.
- `npm run build` : réussi (client et SSR Cloudflare).
- `git diff --check` : réussi.

