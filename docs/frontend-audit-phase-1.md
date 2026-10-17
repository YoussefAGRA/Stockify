# Audit front-end Stockify — Phase 1

Date : 21 août 2026

## Périmètre inspecté

- 262 fichiers sous `src`, dont 181 composants/pages TSX.
- 18 fichiers de routes TanStack : landing, authentification, AppShell et 11 écrans applicatifs.
- Contextes d'authentification Supabase, démo et rôles.
- Hooks de lecture/mutation, repositories Supabase et démo.
- Composants UI Radix/shadcn, composants métier, graphiques Recharts et animations Framer Motion.
- Tokens Tailwind/CSS, polices locales Geist, i18n anglais/français/arabe et direction RTL.
- Assets marketing, séquence du scrollytelling et configuration Playwright.

## État architectural confirmé

- Le routing est réel et couvre toutes les routes demandées (`/`, auth, `/app/*`, aide incluse).
- L'AppShell centralise déjà sidebar, header, navigation mobile, bannière démo et palette de commandes.
- La séparation `Page → hooks → repository/service → Supabase` existe globalement.
- Le scrollytelling est actif : canvas, 120 frames WebP, préchargement concurrent, priorité aux frames clés, resize/DPR et `prefers-reduced-motion`.
- Le projet possède déjà une première couche de tokens sémantiques (`background`, `card`, `border`, `foreground`, `primary`, états, sidebar) dans `src/styles.css`.
- Les primitives Radix accessibles sont présentes pour les dialogs, sheets, dropdowns, tooltips, tabs et selects.
- Les fonts Geist sont servies localement avec `font-display: swap`.

## Défauts fonctionnels corrigés pendant la Phase 1

1. La garde `/app` rejetait le mode démo parce qu'elle exigeait toujours un utilisateur Supabase.
2. L'entrée en mode démo pouvait naviguer avant la validation du nouvel état React.
3. Catalog, catégories, fournisseurs, mouvements et KPI interrogeaient encore Supabase en mode démo ; une réponse vide empêchait l'utilisation des seeds.
4. Les mutations Catalog/fournisseurs/catégories ne sélectionnaient pas la source démo.
5. La configuration Playwright dépendait d'un package Lovable absent et ne pouvait lancer aucun test.
6. Deux tests temporaires `eval-session.tmp.*` n'avaient pas d'assertions fiables.
7. Plusieurs hooks utilisaient des snapshots mutables avec des dépendances incomplètes ou trompeuses.
8. Les métadonnées globales contenaient encore un auteur, un compte Twitter et une image distante Lovable, ainsi que des descriptions tronquées.

## Dette confirmée et reportée

### Landing et auth — Phase 4

- Navigation principale : Pricing et Resources utilisent encore `#`.
- Footer : le lien Demo actif utilise encore `#` ; les liens indisponibles sont correctement présentés comme « Soon » mais leurs destinations devront être définies.
- Login/register : trois liens légaux ou d'aide utilisent encore `href="#"`.
- Le CTA démo de `FinalCta` active le store sans naviguer vers le dashboard.
- Plusieurs composants marketing demandent des clés i18n qui ne correspondent pas au schéma JSON (`problems.items.*`, `features.items.*`, `showcase.modules.*`, `howitworks.*`, `pricing.tiers.*`, `cta.*`). Le navigateur affiche donc des clés brutes.

### Design system et AppShell — Phases 2 et 3

- Les tokens existent mais les couleurs Tailwind directes restent fréquentes.
- De nombreuses primitives demandées existent déjà ; il faut consolider leurs usages plutôt que les recréer.
- Sidebar, BottomNav et Header contiennent encore des chaînes anglaises codées en dur ; 16 fichiers TSX seulement sur 181 utilisent `useTranslation`.
- La structure des groupes de navigation diffère légèrement de la taxonomie produit cible.
- L'état actif des liens n'expose pas encore systématiquement `aria-current`.

### Pages métier, responsive et accessibilité — Phases 5 à 7

- Les pages ont des implémentations hétérogènes des tables, filtres, pagination et états asynchrones.
- Plusieurs labels de formulaires ne sont pas reliés par `htmlFor`/`id`.
- Certains boutons icône restent sans nom accessible, notamment la fermeture du tour d'onboarding.
- Les textes à 10/11 px restent présents dans la sidebar, la BottomNav, des badges et certaines métadonnées.
- Les chaînes métier de nombreuses pages ne passent pas encore par i18n.

### Performance — Phase 8

- La séquence active contient 120 WebP pour environ 10,14 Mo.
- Une vidéo WebM legacy de 4,88 Mo est présente mais non référencée.
- Le build final signale un chunk client de 725,05 kB minifié (218,88 kB gzip) et le chunk Recharts `LineChart` à 394,78 kB.
- Les routes sont déjà découpées, mais les dépendances partagées et les graphiques doivent être analysés avant tout `manualChunks`.

## Candidats au nettoyage non supprimés

Ces éléments n'ont aucune référence de code trouvée, mais restent volontairement en place jusqu'à la phase de nettoyage d'assets :

- `src/lib/Visual Studio Code.lnk` ;
- `src/assets/hero-box.png` et `public/hero-box.png` ;
- `public/videos/stockify-box.webm` ;
- anciens fichiers `.asset.json`, dont `ui-screenshot-dashboard.png.asset.json` ;
- doublons potentiels d'images entre `src/assets` et `public`.

Les 120 frames WebP, les trois mockups marketing, la capture auth et les fonts sont confirmés utilisés et ne doivent pas être supprimés.

## Validation de Phase 1

- `npm run typecheck` : succès.
- `npm run lint` : succès, avec 10 avertissements Fast Refresh connus sur des fichiers qui exportent volontairement primitives/variants/contextes.
- `npm run test:e2e` : succès, scénario landing → démo → dashboard → Catalog → recherche → sélection groupée.
- `npm run build` : succès (client et SSR Cloudflare), avec l'avertissement de taille de chunk documenté ci-dessus.

## Limite de phase

Aucun changement de direction artistique, de tokens visuels, de layout métier, de scrollytelling, de schéma Supabase ou de contrat d'authentification n'a été entrepris. Les corrections ci-dessus restaurent et fiabilisent l'existant ; la Phase 2 n'est pas commencée.
