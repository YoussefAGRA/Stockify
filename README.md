# Stockify

Application web de gestion de stock pour les petites et moyennes équipes. Chaque organisation y gère son catalogue d'articles, ses emplacements, ses mouvements de stock, ses fournisseurs, ses bons de commande et les demandes internes de son équipe. L'interface existe en français, en anglais et en arabe.

La page d'accueil propose un mode démo (« Voir la démo ») qui fonctionne avec des données fictives, sans créer de compte.

## Fonctionnalités

- **Comptes et organisations** : inscription, vérification de l'adresse e-mail, création d'une organisation, invitation de membres par e-mail.
- **Rôles par organisation** : administrateur, gestionnaire et demandeur, chacun avec ses propres droits.
- **Stock** : catalogue d'articles, emplacements, entrées et sorties de stock avec historique.
- **Achats** : fournisseurs et bons de commande.
- **Demandes internes** : un demandeur soumet une demande, un gestionnaire l'approuve ou la refuse.
- **Suivi** : tableau de bord, analyses, notifications et palette de commandes.
- **Isolation des données** : les politiques RLS de PostgreSQL empêchent une organisation de lire les données d'une autre, et des tests SQL le vérifient.

## Stack

| Partie | Technologies |
|---|---|
| Front-end | React 19, TypeScript, TanStack Start, Router et Query, Vite 7, Tailwind CSS 4, composants Radix UI (shadcn/ui), React Hook Form et Zod, i18next, Recharts |
| Back-end | Supabase : PostgreSQL, authentification, politiques RLS, Edge Function en Deno |
| E-mails | Resend, pour les invitations |
| Tests | Playwright (tests de bout en bout), pgTAP (tests de la base) |
| Hébergement | Configuré pour Cloudflare Workers (`wrangler.jsonc`) |

## Installation

### Prérequis

- Node.js 20.19 ou plus récent
- [Supabase CLI](https://supabase.com/docs/guides/cli) et Docker, pour la base locale

### 1. Récupérer le projet

```bash
git clone https://github.com/YoussefAGRA/Stockify.git
cd Stockify
npm install
```

### 2. Lancer Supabase en local

```bash
npx supabase start      # démarre PostgreSQL, l'authentification et l'API (Docker)
npx supabase db reset   # crée le schéma à partir de supabase/migrations
```

`supabase start` affiche l'URL de l'API et la clé publique (*publishable*, parfois appelée *anon*) dont l'étape suivante a besoin.

### 3. Configurer les variables d'environnement

Créez un fichier `.env` à la racine. Il est ignoré par Git, ne le commitez pas.

```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<clé publique affichée par supabase start>
```

### 4. Démarrer l'application

```bash
npm run dev
```

Ouvrez l'adresse que Vite affiche dans le terminal.

### Invitations par e-mail (facultatif)

Les invitations passent par l'Edge Function `invite-member`, qui a besoin d'une clé [Resend](https://resend.com). Copiez `supabase/functions/.env.example` en `supabase/functions/.env`, remplissez-le, puis lancez :

```bash
npx supabase functions serve invite-member --env-file supabase/functions/.env
```

## Tests

```bash
npm run typecheck              # vérification TypeScript
npm run lint                   # ESLint
npx playwright install         # une seule fois : installe les navigateurs de test
npm run test:e2e               # tests de bout en bout Playwright
npx supabase test db           # tests pgTAP de la base (supabase/tests)
```

`npm run validate` enchaîne la vérification des types, le lint, les tests de bout en bout et le build.

## Structure

```
src/
  routes/            pages de l'application (TanStack Router)
  lib/supabase/      accès aux données
  i18n/locales/      traductions (fr, en, ar)
supabase/
  migrations/        schéma PostgreSQL et politiques RLS
  tests/             tests pgTAP
  functions/         Edge Function d'invitation
e2e/                 tests Playwright
```

## Auteur

Youssef Agra : [portfolio](https://youssef-agra.vercel.app) · [LinkedIn](https://www.linkedin.com/in/youssef-agra)
