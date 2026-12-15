# Ice & Cask Gestion

Outil de gestion de cave (vins, champagnes, spiritueux) pour le Cameroun.
Stack : **React + Node.js + MySQL** · Déploiement **Docker Compose** sur VPS Contabo.

## Fonctionnalités

- 🔐 **Auth & RBAC** : 5 rôles (admin, gestionnaire, stock, comptable, vendeur), JWT + refresh rotatif, verrouillage auto
- 📦 **Catalogue & Stock** : Produits, catégories, fournisseurs, ledger append-only, PMP, ajustements, inventaire
- 🛒 **Achats** : Bons de commande, réceptions (partielles/totales), paiements fournisseurs, réassort automatique
- 💰 **Caisse (POS)** : Grille produits, scan code-barres, panier, remises, 5 moyens de paiement, ticket 80mm, hors-ligne
- 👥 **Clients & Fidélité** : Fiches, ledger, dépôts/retraits, bonus, plafond découvert, relevés
- 🧾 **Dépenses** : Circuit validation (création → validation comptable), catégories SYSCOHADA
- 📊 **Comptabilité** : Résultat simplifié (CA, marge, écarts stock, charges, bonus), trésorerie par moyen, export Excel
- 🔒 **Clôtures** : Z-journal, espèces attendues/comptées, écart, réouverture motivée, blocage caisse
- 📝 **Audit** : Journal append-only (création, modif, suppression, login, verrouillage, documents)
- 📄 **Documents** : Tickets 80mm, factures A4, bons de commande, relevés clients, PDF jsPDF côté client
- 📱 **PWA** : Installable, cache IndexedDB, file d'envoi hors-ligne (ventes, dépôts, clôtures), SSE temps réel

## Architecture

```
icecask/
├── apps/
│   ├── web/          # React 18 + Vite + PWA
│   └── api/          # Express + Prisma + MySQL
├── packages/
│   └── shared/       # Types, Zod schemas, permissions, calculs purs (Vitest)
├── docker/           # Docker Compose (dev/prod), Caddy, backup, deploy
├── seed/             # Données initiales (produits, settings)
├── scripts/          # Import legacy (prototype)
└── docs/             # PRD, DECISIONS, CHANGELOG
```

## Démarrage rapide (développement)

```bash
# 1. Prérequis
# - Node.js 20+
# - Docker & Docker Compose

# 2. Cloner et configurer
git clone <repo>
cd icecask
cp .env.example .env
# Éditer .env avec vos secrets

# 3. Démarrer la base de données
docker compose -f docker/docker-compose.dev.yml up -d

# 4. Installer les dépendances
npm install

# 5. Générer Prisma Client & migrer
npm run db:generate
npm run db:migrate

# 6. Seed (admin + catalogue démo)
npm run db:seed

# 7. Lancer en mode dev (API:3000, Web:5173)
npm run dev
```

### Comptes de test (après seed)

| Rôle | Identifiant | Mot de passe |
|------|-------------|--------------|
| Admin | `admin` | `Admin123!` |

> ⚠️ Le **code de secours** (12 caractères) est affiché une seule fois à la création de l'admin. Notez-le !

## Commandes utiles

```bash
# Tests
npm run test           # Vitest (shared + api)
npm run test:e2e       # Playwright (web)
npm run test:all       # Tous les tests
npm run test:rbac      # Matrice RBAC (api)

# Base de données
npm run db:generate    # Prisma generate
npm run db:migrate     # Migrations dev
npm run db:migrate:prod # Migrations prod (deploy)
npm run db:seed        # Seed développement
npm run db:studio      # Prisma Studio

# Import legacy (prototype)
npm run import:legacy -- sauvegarde-cave-2026-01-15.json

# Build
npm run build          # Build tous les workspaces

# Lint/Format
npm run lint
npm run format
```

## Déploiement production (Contabo VPS)

Voir `docker/deploy.sh` et `docker/docker-compose.yml`.

```bash
# Sur le VPS
./docker/deploy.sh
```

Variables d'environnement requises (`.env`) :
- `DATABASE_URL`, `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`
- `JWT_SECRET`, `REFRESH_SECRET` (min 32 caractères)
- `APP_ORIGIN` (ex: `https://gestion.icecask.cm`)
- `DOMAIN` (ex: `gestion.icecask.cm`)

## Règles métier clés (PRD §5)

1. **Argent** : Entiers FCFA (`BIGINT`), jamais de flottants
2. **Stock** = Σ `stock_movements.qty` (ledger append-only)
3. **Coût figé** à la vente (PMP du moment)
4. **Corrections** = écritures inverses, jamais UPDATE/DELETE sur ledgers
5. **Audit** : Toute écriture tracée (qui, quand, appareil, avant/après)
6. **RBAC** : Côté serveur sur chaque route (`requirePermission`)
7. **Idempotence** : `clientUuid` sur toute création client
8. **Jour** = calendaire `Africa/Douala` pour regroupements

## Tests

- **Vitest** : 100% couverture `packages/shared` (calculs vente, stock, P&L, clôture)
- **Supertest** : API + permissions (matrice routes × rôles)
- **Playwright** : 5 parcours critiques (login, vente cash, vente compte, clôture+réouverture, hors-ligne)

## Licence

Propriétaire — Ice & Cask © 2026