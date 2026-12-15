# Changelog — Ice & Cask Gestion

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.0.0/), versions semver.

## [0.1.0] - 2026-12-14 — M0 Socle

### Ajouté
- **Monorepo npm workspaces** : `apps/web`, `apps/api`, `packages/shared`
- **Docker Compose** : dev (MySQL), prod (Caddy, API, DB, Backup)
- **Prisma Schema** : Tables complètes selon PRD §7 (users, products, stock_movements, customers, sales, purchase_orders, expenses, cash_closures, audit_log, settings)
- **Auth** : argon2id, JWT accès (15min) + refresh rotatif (7j, httpOnly), rate-limit 5/30s, setup premier admin, code secours 12 char, unlock, recover-admin
- **RBAC Middleware** : `requirePermission(key)`, matrice 22 permissions × 5 rôles, `requireAnyPermission`, `requireAllPermissions`
- **Audit Log** : Extension Prisma + middleware Express, écriture auto sur create/update/delete + login/login_fail/lock/unlock/doc/nav/cart/setting
- **Settings API** : GET/PATCH `/api/settings` avec validation Zod (shop, bonusRate, float, methods, lockMin...)
- **Users CRUD** : Admin seulement, reset password, désactivation (jamais suppression), code secours admin
- **Frontend** : Vite + React 18 + React Router + TanStack Query + Tailwind + shadcn/ui (Radix)
- **Thème** : Noir/Or/Crème, Cinzel (titres) / Manrope (texte), auto/clair/sombre persisté localStorage
- **Layout** : Sidebar desktop (lg+), Drawer mobile (< lg), Header avec thème, user menu, notifications
- **Login/Setup** : Formulaires validés Zod, sélecteur thème, redirection selon rôle
- **PWA** : vite-plugin-pwa (Workbox), manifest, icons, cache stratégies
- **SSE** : `/api/events` pour invalidation cache React Query temps réel
- **Tests** : Vitest (shared calculations 100%), Supertest (API), Playwright (E2E)
- **CI/CD** : GitHub Actions basique, scripts deploy.sh, backup.sh

### Décisions (docs/DECISIONS.md)
- Q1 : Modèle `price` (unité) + `price_pack` (colis optionnel)
- Q2 : Prix = bouteille par défaut, `pack_size` extrait du libellé « Carton (6) »
- Q3 : Produits sans prix → 0 (non vendables), coût = première réception
- Q7 : Hors-ligne = ventes, dépôts, clôtures seulement

---

## [0.2.0] - TBD — M1 Catalogue et Stock

### À venir
- CRUD Produits/Catégories/Fournisseurs (API + UI)
- Ledger stock_movements (initial, reception, sale, sale_cancel, adjustment)
- Ajustements (casse, offert, vol, inventaire, retour, correction)
- Inventaire (saisie quantités → ajustements automatiques)
- Statuts stock (En commande, Pas en stock, Rupture, Stock bas, OK)
- Import `seed/products.json` (normalisation unit/pack)
- Tests statuts stock, PMP sur réceptions multiples

---

## [0.3.0] - TBD — M2 Achats

### À venir
- Bons de commande (brouillon → commandé → partiel → reçu/annulé)
- Réceptions partielles/totales → mise à jour stock + PMP
- Paiements fournisseurs + historique
- Réassort (besoin = ceil(vendus_30j/30 × coverDays))
- PDF Bon de commande A4

---

## [0.4.0] - TBD — M3 Caisse et Ventes

### À venir
- POS : grille, scan, panier, remises, 5 moyens, ticket 80mm
- Validation : recalcul serveur, idempotence clientUuid, stock décrémenté
- Annulation (écritures inverses stock + ledger client + bonus)
- Liste ventes (filtres, pagination, allSales)
- Détail vente + réimprimer/copier/facture/annuler

---

## [0.5.0] - TBD — M4 Clients et Fidélité

### À venir
- Fiches clients (carte C######, remise, découvert, bonus)
- Ledger client (dépôt, retrait, achat compte, bonus, annulation)
- Dépôt/Retrait (ticket 80mm), contre-passation admin
- Plafond découvert + blocage vente compte
- Relevé compte PDF

---

## [0.6.0] - TBD — M5 Clôtures

### À venir
- Clôture caisse (période ]dernière; maintenant], espèces comptées, ticket 80mm + A4)
- Numéro Z{aammjj}-{INITIALES}-{HHMM}[-{seq}]
- Écart espèces = comptées - (fond + ventes cash + dépôts cash)
- Réouverture (motif obligatoire, vendeur/sienne, gestionnaire/toutes)
- Blocage caisse si clôturée (409 CASH_CLOSED)
- Boîte "Clôtures reçues" gestionnaire (badge non-lu)

---

## [0.7.0] - TBD — M6 Dépenses et Compta

### À venir
- Circuit dépenses (création → pending/validated/rejected)
- Validation comptable (pas sa propre dépense)
- Résultat net = Marge brute + Écarts stock - Charges - Bonus
- Trésorerie par moyen (entrées/sorties + soldes ouverture)
- Export Excel multi-feuilles

---

## [0.8.0] - TBD — M7 Accueil et Journal

### À venir
- Dashboard (CA jour/mois, marge, top 5 marge, alertes stock, commandes, trésorerie, dettes, stock value)
- Journal audit (filtres, recherche, avant/après, export Excel)
- Traçabilité complète M0-M6

---

## [0.9.0] - TBD — M8 Hors-ligne

### À venir
- PWA installable + cache IndexedDB (produits, clients, settings, user)
- Outbox (ventes, dépôts, clôtures) + affichage optimiste
- Sync ordonnée, retry, idempotence, erreurs visibles
- DeviceId + userId pour attribution serveur
- Test Playwright : couper réseau → 3 ventes → rétablir = 3 ventes, 0 doublon

---

## [0.10.0] - TBD — M9 Documents

### À venir
- Factures A4 (lignes, total en lettres, mode règlement, mention pied)
- Relevés client A4
- Dépenses A4 (catégorie, compte, bénéficiaire, validations)
- Clôtures A4
- Pied de page : "Document édité par {nom} ({rôle}) le {date} à {heure} · appareil {id}"

---

## [1.0.0] - TBD — M10 Migration & Production

### À venir
- CLI `import:legacy` (prototype JSON → Prisma, idempotent via legacy_id, --dry-run)
- Sauvegarde/RESTAURATION (mysqldump + JSON export)
- Déploiement Contabo (Caddy HTTPS auto, Docker Compose, monitoring)
- Documentation exploitation + recette client