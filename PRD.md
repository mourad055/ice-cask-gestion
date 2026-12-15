# PRD — Ice & Cask · Outil de gestion de cave

Version 1.0 · 14 décembre 2026 · Statut : prêt pour développement (voir §17 pour les points à valider avec le client)

> Document écrit pour être lu par un agent IA de développement. Les identifiants de code (tables, routes, clés de permission) sont en anglais, tout ce que voit l'utilisateur est en français. Quand ce document dit « règle », elle est obligatoire. Quand il dit « décision », elle peut être changée seulement après accord explicite.

---

## 1. Contexte et objectif

Ice & Cask est une cave (vins, champagnes, spiritueux) au Cameroun. Le client dispose d'un prototype fonctionnel : **une page HTML unique (~1 900 lignes) publiée comme artefact claude.ai**, qui stocke ses données dans une base fournie par claude.ai (collections de documents) avec un cache local. Il couvre la caisse, les ventes, le stock, les achats, les clients, les dépenses, la comptabilité simplifiée, les clôtures de caisse et un journal d'audit.

**Objectif** : reconstruire cet outil en application web **autonome, légère et auto-hébergée** (React + Node.js + MySQL), déployable sur un VPS Contabo, en conservant toutes les règles métier du prototype et en corrigeant ses limites connues :

| Limite du prototype | Réponse attendue |
|---|---|
| Droits contrôlés seulement dans le navigateur (contournables) | RBAC appliqué **côté serveur** sur chaque route |
| Dépend de claude.ai (lien public, base tierce) | Application et base hébergées par le client |
| Dernière écriture gagnante, pas de transactions | Transactions SQL, ledger append-only, idempotence |
| Numéro de ticket basé sur l'heure (collision possible) | Unicité garantie en base |
| Journal groupé par jour/appareil dans des documents JSON | Table `audit_log` append-only |
| Un seul prix par produit alors que le catalogue papier a bouteille et carton | Prix unité + prix colis (voir §17, Q1) |
| Impression auto via script PowerShell non testé | Impression navigateur (CSS 80 mm), ESC/POS en V2 |

Le fichier source de référence est `index.html` (fourni). En cas de doute sur une règle, **le comportement du prototype fait foi**, sauf si ce PRD le corrige explicitement.

## 2. Périmètre

**V1 (ce PRD)** : authentification et rôles · produits, catégories, fournisseurs · stock (ledger) · achats et réceptions · caisse (POS) · ventes · clients, comptes et fidélité · clôtures de caisse · dépenses · comptabilité simplifiée · journal d'audit · tableau de bord · documents PDF et tickets · export Excel · sauvegarde/restauration · mode hors-ligne (ventes, dépôts, clôtures) · import des données du prototype.

**Hors périmètre V1 (V2 possible)** : génération du catalogue imprimable / carte A4 / bâche 200×100 cm (scripts Python existants `gen_cat.py`, `gen.py`, `render.py`) · envoi d'e-mails · impression ESC/POS directe (WebUSB) · API Mobile Money · TVA · multi-boutiques · comptabilité SYSCOHADA complète · application mobile native.

## 3. Utilisateurs et volumétrie

5 rôles : Administrateur, Gestionnaire de cave, Gestionnaire de stock, Comptable, Vendeur. Plusieurs appareils en parallèle : caisse (PC), bureau, téléphone du gérant. Volumétrie estimée : ≤ 15 utilisateurs, ≤ 300 ventes/jour, ≤ 500 produits, ≤ 5 000 clients. Une instance MySQL et un processus Node suffisent largement.

## 4. Stack et architecture

| Couche | Choix (décision) |
|---|---|
| Langage | TypeScript partout (strict) |
| Frontend | React 18 + Vite, React Router, TanStack Query, Tailwind CSS, react-hook-form + zod |
| PWA | `vite-plugin-pwa` (Workbox) + IndexedDB via Dexie pour le cache et la file d'envoi |
| Backend | Node.js 20 LTS + Express 4, validation zod, pino pour les logs |
| Base de données | **MySQL 8.0** (InnoDB, utf8mb4, `Africa/Douala` géré dans l'app, stockage en UTC) |
| ORM / migrations | Prisma (migrations versionnées) ; SQL brut autorisé pour les agrégats |
| Auth | Mot de passe argon2id, JWT d'accès court + refresh token rotatif en cookie `httpOnly` |
| Temps réel | Server-Sent Events (`GET /api/events`) qui invalide le cache React Query |
| PDF | jsPDF + jspdf-autotable côté navigateur (fonctionne hors-ligne) ; tickets 80 mm en HTML + `@page` |
| Excel | `exceljs` côté serveur |
| Déploiement | Docker Compose : `caddy` (HTTPS auto + fichiers statiques + proxy `/api`), `api`, `db`, `backup` |
| Tests | Vitest (règles métier), Supertest (API, base de test), Playwright (parcours critiques) |

**Structure du dépôt (npm workspaces)**

```
icecask/
  apps/web/            # React
  apps/api/            # Express + Prisma
  packages/shared/     # types, schémas zod, matrice de permissions, fonctions de calcul pures
  docker/              # docker-compose.yml, docker-compose.dev.yml, Caddyfile, backup.sh
  seed/                # products.json, settings.json
  docs/                # PRD.md, cahier des charges
```

**Règle d'architecture** : tous les calculs métier (remises, bonus, PMP, réassort, résultat) sont des **fonctions pures dans `packages/shared`**, testées unitairement, et utilisées à la fois par le serveur (vérité) et le client (aperçu et hors-ligne). Le serveur recalcule toujours les totaux d'une vente à l'enregistrement et rejette un écart.

## 5. Principes non négociables

1. **Argent** : entiers en FCFA (`BIGINT`), jamais de décimaux. Affichage `1 234 FCFA` (espace insécable comme séparateur de milliers).
2. **Le stock n'est jamais saisi directement.** Il vaut la somme du ledger `stock_movements` (réceptions, stock initial, ventes, annulations, ajustements). Il peut devenir négatif ; la vente n'est jamais bloquée par le stock, seulement signalée.
3. **Ledgers append-only** : `stock_movements`, `customer_ledger`, `audit_log`. On corrige par écriture inverse, jamais par `UPDATE`/`DELETE`. L'utilisateur MySQL de l'application n'a que `INSERT`/`SELECT` sur `audit_log`.
4. **Coût figé à la vente** : chaque ligne de vente enregistre le coût moyen pondéré du moment. La marge ne change plus après coup.
5. **Chaque action d'écriture est tracée** (qui, quand, quel appareil, avant/après).
6. **Droits appliqués au serveur** (middleware `requirePermission(key)`), l'interface ne fait que masquer.
7. **Idempotence** : toute création envoyée par le client porte un `clientUuid` ; un rejeu ne crée jamais de doublon.
8. **Jour = jour calendaire `Africa/Douala`** pour tous les regroupements (CA du jour, clôtures, rapports).
9. **Interface en français**, mobile d'abord pour la caisse, utilisable à une main sur téléphone, cibles tactiles ≥ 44 px.

## 6. Rôles et permissions

Clés de permission (`packages/shared/permissions.ts`), source unique pour le serveur et l'interface :

| Clé | Rôles autorisés | Usage |
|---|---|---|
| `sell` | admin, gestionnaire, vendeur | Vendre et encaisser |
| `allSales` | admin, gestionnaire, comptable | Voir les ventes de tous (sinon : les siennes) |
| `cancelSale` | admin, gestionnaire | Annuler une vente |
| `priceEdit` | admin, gestionnaire | Modifier prix de vente, remise exceptionnelle |
| `products` | admin, stock | Créer/modifier/archiver un produit |
| `inventory` | admin, stock | Ajustements de stock, inventaire |
| `receive` | admin, stock | Enregistrer une réception |
| `orders` | admin, gestionnaire, stock | Créer/modifier un bon de commande fournisseur |
| `payOrder` | admin, gestionnaire | Payer un fournisseur |
| `seeCosts` | admin, gestionnaire, comptable, stock | Voir coûts et marges |
| `custTerms` | admin, gestionnaire | Remise client, plafond de découvert, bonus |
| `deposit` | admin, gestionnaire, vendeur | Dépôt sur compte client |
| `withdraw` | admin, gestionnaire | Retrait sur compte client |
| `delPayment` | admin | Supprimer (contre-passer) une opération de compte |
| `expenses` | admin, gestionnaire | Créer une dépense |
| `expValidate` | admin, comptable | Valider ou rejeter une dépense |
| `closuresAll` | admin, gestionnaire, comptable | Voir toutes les clôtures |
| `closuresInbox` | admin, gestionnaire | Recevoir les clôtures (boîte de réception, badge) |
| `reopenAny` | admin, gestionnaire | Rouvrir la caisse de n'importe qui (le vendeur : la sienne) |
| `export` | admin, comptable | Export Excel |
| `logs` | admin | Journal d'audit |
| `users` / `settings` | admin | Utilisateurs, réglages, sauvegardes |

Écrans visibles par rôle (`ROLE_VIEWS`) :

| Rôle | Écrans |
|---|---|
| Administrateur | Accueil, Vendre, Ventes, Stock, Achats, Clients, Dépenses, Comptabilité, Clôtures, Journal, Réglages (11) |
| Gestionnaire de cave | Accueil, Vendre, Ventes, Stock (lecture), Achats, Clients, Dépenses, Clôtures (8) |
| Gestionnaire de stock | Stock, Achats (2) |
| Comptable | Accueil, Ventes, Clients, Dépenses, Comptabilité, Clôtures (6) |
| Vendeur | Vendre, Ventes (les siennes), Clients, Clôtures (« Ma journée ») (4) |

Précisions : le gestionnaire de stock ne touche jamais aux prix ni aux dépenses. Le gestionnaire de cave consulte le stock sans le modifier. Le comptable valide les dépenses sans en créer. Une action refusée renvoie `403` et l'interface affiche « Action réservée » suivi des rôles autorisés.

## 7. Modèle de données (MySQL 8)

Conventions : `id` = `BIGINT UNSIGNED AUTO_INCREMENT` ; dates `DATETIME(3)` en UTC ; montants `BIGINT` ; `client_uuid CHAR(36)` unique sur toute table créée par le client ; `created_at`, `updated_at` partout sauf ledgers (`created_at` seul).

```sql
CREATE TABLE users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  login VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  role ENUM('admin','gestionnaire','stock','comptable','vendeur') NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  recovery_hash VARCHAR(255) NULL,            -- code de secours admin (12 car.), hashé
  active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_count INT NOT NULL DEFAULT 0,
  locked_until DATETIME(3) NULL,
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL
);
CREATE TABLE refresh_tokens (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE, device_id CHAR(36) NOT NULL,
  expires_at DATETIME(3) NOT NULL, revoked_at DATETIME(3) NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE settings (`key` VARCHAR(60) PRIMARY KEY, value JSON NOT NULL, updated_at DATETIME(3) NOT NULL);
-- clés : shop (nom, slogan, adresse, tel, email, niu, rccm), invoiceNote, ticketNote, autoTicket,
--        bonusRate (2), defaultMargin (0.25), minDefault (2), coverDays (30), lockMin (5),
--        float (fond de caisse), opening (soldes de départ par moyen), methods

CREATE TABLE categories (id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, name VARCHAR(80) NOT NULL UNIQUE, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE suppliers  (id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, name VARCHAR(120) NOT NULL UNIQUE, phone VARCHAR(40), note VARCHAR(255), active BOOLEAN NOT NULL DEFAULT TRUE);

CREATE TABLE products (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(160) NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL, supplier_id BIGINT UNSIGNED NULL,
  barcode VARCHAR(64) NULL UNIQUE,
  country CHAR(3) NULL,                          -- ISO alpha-3 (FRA, ITA, PRT, SCO…), pour le catalogue
  unit_label VARCHAR(20) NOT NULL DEFAULT 'Btl', -- unité de vente affichée
  pack_size INT NOT NULL DEFAULT 1,              -- unités par colis à l'achat (carton de 6, de 12…)
  price BIGINT NOT NULL DEFAULT 0,               -- prix de vente à l'unité
  price_pack BIGINT NULL,                        -- prix de vente au colis (optionnel), voir Q1
  ref_cost BIGINT NOT NULL DEFAULT 0,            -- coût de référence par unité
  avg_cost BIGINT NOT NULL DEFAULT 0,            -- coût moyen pondéré par unité (maintenu à chaque réception)
  min_stock INT NULL,                            -- NULL = valeur par défaut des réglages
  note VARCHAR(255), active BOOLEAN NOT NULL DEFAULT TRUE,
  legacy_id VARCHAR(20) NULL,                    -- p01… du prototype, pour la migration
  created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
  FOREIGN KEY (category_id) REFERENCES categories(id), FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  INDEX (name), INDEX (category_id)
);

CREATE TABLE stock_movements (                   -- LEDGER, append-only
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  type ENUM('initial','reception','sale','sale_cancel','adjustment') NOT NULL,
  reason ENUM('casse','offert','vol','inventaire','retour','correction') NULL,  -- pour type=adjustment
  qty INT NOT NULL,                              -- en unités, signé (+ entrée, − sortie)
  unit_cost BIGINT NOT NULL DEFAULT 0,           -- coût unitaire au moment du mouvement
  ref_type VARCHAR(20) NULL, ref_id BIGINT UNSIGNED NULL,   -- sale, purchase_order, reception
  note VARCHAR(255), user_id BIGINT UNSIGNED NOT NULL, device_id CHAR(36) NULL,
  client_uuid CHAR(36) NULL UNIQUE,
  occurred_at DATETIME(3) NOT NULL, created_at DATETIME(3) NOT NULL,
  INDEX (product_id, occurred_at), INDEX (type, occurred_at),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE customers (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL, phone VARCHAR(40), note VARCHAR(255),
  card_code VARCHAR(20) NOT NULL UNIQUE,         -- code-barres de la carte, format C + 6 chiffres
  discount_pct DECIMAL(4,1) NOT NULL DEFAULT 0,  -- 0 à 50
  overdraft_limit BIGINT NOT NULL DEFAULT 0,
  bonus_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE, created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL
);
CREATE TABLE customer_ledger (                   -- LEDGER, solde = SUM(amount)
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  customer_id BIGINT UNSIGNED NOT NULL,
  type ENUM('deposit','withdrawal','account_sale','loyalty_bonus','sale_cancel','reversal') NOT NULL,
  amount BIGINT NOT NULL,                        -- signé : dépôt +, retrait −, achat sur compte −, bonus +
  method ENUM('cash','momo','om','bank') NULL,   -- moyen réel du dépôt/retrait
  sale_id BIGINT UNSIGNED NULL, reverses_id BIGINT UNSIGNED NULL, note VARCHAR(255),
  user_id BIGINT UNSIGNED NOT NULL, device_id CHAR(36), client_uuid CHAR(36) NULL UNIQUE,
  occurred_at DATETIME(3) NOT NULL, created_at DATETIME(3) NOT NULL,
  INDEX (customer_id, occurred_at)
);

CREATE TABLE sales (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  number VARCHAR(30) NOT NULL UNIQUE,            -- V + aammjj-HHMMSS (suffixe -2 si collision)
  occurred_at DATETIME(3) NOT NULL,
  subtotal BIGINT NOT NULL, customer_discount_pct DECIMAL(4,1) NOT NULL DEFAULT 0,
  customer_discount BIGINT NOT NULL DEFAULT 0, extra_discount BIGINT NOT NULL DEFAULT 0,
  total BIGINT NOT NULL,
  method ENUM('cash','momo','om','bank','account') NOT NULL,
  customer_id BIGINT UNSIGNED NULL, bonus BIGINT NOT NULL DEFAULT 0,
  cash_received BIGINT NOT NULL DEFAULT 0, change_given BIGINT NOT NULL DEFAULT 0,
  status ENUM('ok','cancelled') NOT NULL DEFAULT 'ok',
  cancelled_at DATETIME(3) NULL, cancelled_by BIGINT UNSIGNED NULL, cancel_reason VARCHAR(255) NULL,
  user_id BIGINT UNSIGNED NOT NULL, device_id CHAR(36), client_uuid CHAR(36) NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL,
  INDEX (occurred_at), INDEX (user_id, occurred_at), INDEX (customer_id)
);
CREATE TABLE sale_lines (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, sale_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL, name_snapshot VARCHAR(160) NOT NULL,
  sold_as ENUM('unit','pack') NOT NULL DEFAULT 'unit', units_per INT NOT NULL DEFAULT 1,
  qty INT NOT NULL,                              -- dans l'unité vendue
  unit_price BIGINT NOT NULL, unit_cost BIGINT NOT NULL,   -- par unité vendue, coût figé
  FOREIGN KEY (sale_id) REFERENCES sales(id), FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE purchase_orders (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, number VARCHAR(30) NOT NULL UNIQUE,   -- BC + aammjj-XXX
  supplier_id BIGINT UNSIGNED NULL, supplier_name VARCHAR(120) NULL,                  -- texte libre toléré
  order_date DATE NOT NULL, reference VARCHAR(120), note VARCHAR(255),
  status ENUM('draft','ordered','cancelled') NOT NULL DEFAULT 'draft',                -- partial/received dérivés des lignes
  created_by BIGINT UNSIGNED NOT NULL, client_uuid CHAR(36) NULL UNIQUE,
  created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL
);
CREATE TABLE purchase_order_lines (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, po_id BIGINT UNSIGNED NOT NULL, product_id BIGINT UNSIGNED NOT NULL,
  qty_ordered INT NOT NULL,                      -- en colis
  qty_received INT NOT NULL DEFAULT 0,           -- en colis
  unit_cost BIGINT NOT NULL,                     -- prix par colis
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id)
);
CREATE TABLE po_receptions (id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, po_id BIGINT UNSIGNED NOT NULL, received_at DATETIME(3) NOT NULL, user_id BIGINT UNSIGNED NOT NULL);
CREATE TABLE po_reception_items (reception_id BIGINT UNSIGNED NOT NULL, line_id BIGINT UNSIGNED NOT NULL, qty INT NOT NULL);
CREATE TABLE supplier_payments (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, po_id BIGINT UNSIGNED NOT NULL, amount BIGINT NOT NULL,
  method ENUM('cash','momo','om','bank') NOT NULL, paid_at DATETIME(3) NOT NULL, user_id BIGINT UNSIGNED NOT NULL
);

CREATE TABLE expense_categories (id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, label VARCHAR(80) NOT NULL UNIQUE, account_code VARCHAR(10) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE expenses (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, expense_date DATE NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL, label VARCHAR(200), beneficiary VARCHAR(120), reference VARCHAR(60),
  amount BIGINT NOT NULL, method ENUM('cash','momo','om','bank') NOT NULL,
  status ENUM('pending','validated','rejected') NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL, validated_by BIGINT UNSIGNED NULL, validated_at DATETIME(3) NULL,
  reject_reason VARCHAR(255) NULL, rejection_seen_by JSON NULL, client_uuid CHAR(36) NULL UNIQUE,
  created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL
);

CREATE TABLE cash_closures (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  number VARCHAR(40) NOT NULL UNIQUE,            -- Z + aammjj-INITIALES-HHMM, suffixe -n si 2e clôture du jour
  seq INT NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
  period_from DATETIME(3) NULL, period_to DATETIME(3) NOT NULL,
  tickets_count INT NOT NULL, revenue BIGINT NOT NULL,
  by_method JSON NOT NULL, deposits_by_method JSON NOT NULL, deposits_total BIGINT NOT NULL,
  customer_discounts BIGINT NOT NULL, extra_discounts BIGINT NOT NULL, bonus_total BIGINT NOT NULL,
  cancelled_count INT NOT NULL, cancelled_amount BIGINT NOT NULL,
  top_products JSON NOT NULL, tickets JSON NOT NULL,
  float_amount BIGINT NOT NULL, cash_expected BIGINT NOT NULL, cash_counted BIGINT NOT NULL, variance BIGINT NOT NULL,
  note VARCHAR(255), seen_by JSON NULL,
  reopened_at DATETIME(3) NULL, reopened_by BIGINT UNSIGNED NULL, reopen_reason VARCHAR(255) NULL,
  client_uuid CHAR(36) NULL UNIQUE, closed_at DATETIME(3) NOT NULL
);

CREATE TABLE audit_log (                         -- LEDGER, append-only
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, at DATETIME(3) NOT NULL,
  user_id BIGINT UNSIGNED NULL, user_name VARCHAR(120), role VARCHAR(20),
  device_id CHAR(36), device_label VARCHAR(120),           -- ex. « Chrome · Windows »
  kind VARCHAR(30) NOT NULL,                     -- create | update | delete | login | login_fail | lock | unlock | reject_sale | reopen | doc | nav | cart | setting
  entity VARCHAR(40), entity_id BIGINT UNSIGNED NULL,
  message VARCHAR(500) NOT NULL,                 -- libellé français lisible
  changes JSON NULL,                             -- [{field, label, before, after}] — champs modifiés seulement
  INDEX (at), INDEX (user_id, at), INDEX (kind, at)
);
```

Index et vues utiles : vue `v_stock` (`product_id`, `qty = SUM(qty)`), vue `v_customer_balance`. Le champ `products.avg_cost` est maintenu **dans la même transaction** que la réception.

Statut dérivé d'un bon de commande : `annulée` si cancelled ; sinon `reçue` si toutes les lignes sont entièrement reçues ; `partielle` si au moins une réception ; sinon le statut stocké (`brouillon` / `commandée`).

## 8. Règles de calcul (implémenter en fonctions pures + tests)

**Vente (panier)**
- `subtotal = Σ qty × unit_price`.
- `customer_discount = round(subtotal × discount_pct / 100)` si client choisi.
- `extra_discount` : seulement si permission `priceEdit` ; borné entre 0 et `subtotal − customer_discount`.
- `total = subtotal − customer_discount − extra_discount`.
- `bonus = floor(total × bonusRate / 100)` si client avec `bonus_enabled` et `bonusRate > 0`, sinon 0. Taux par défaut 2 %.
- Paiement `account` : exige un client ; autorisé si `solde − total ≥ −overdraft_limit`.
- Paiement `cash` : si `cash_received` est saisi, il doit être ≥ `total` ; `change_given = cash_received − total`.
- Un produit sans prix de vente (> 0) ne peut pas être ajouté au panier (l'interface propose de fixer le prix).
- Le stock insuffisant déclenche un avertissement, jamais un blocage.
- Effets d'une vente validée, dans **une seule transaction** : insertion `sales` + `sale_lines` (avec `unit_cost = avg_cost` du produit à cet instant) ; une ligne `stock_movements` négative par ligne ; si `account` : `customer_ledger.account_sale = −total` ; si bonus : `customer_ledger.loyalty_bonus = +bonus`.
- Annulation (`cancelSale`) : `status = cancelled` + écritures inverses (`stock_movements.sale_cancel` positif, `customer_ledger.sale_cancel` qui annule l'achat sur compte **et** le bonus). Le CA exclut les ventes annulées. Motif obligatoire.

**Stock et coût moyen**
- `stock = SUM(stock_movements.qty)`.
- Réception : `qty_unités = qty_colis × pack_size` ; mouvement `reception` au coût `unit_cost_colis / pack_size`.
- `avg_cost = Σ(qty reçue × coût) / Σ qty reçue` sur toutes les réceptions et les stocks initiaux du produit ; à défaut, `ref_cost`. (Formule du prototype : cumul historique, pas de moyenne glissante après les sorties.)
- Statut d'affichage : `En commande` (stock ≤ 0 et quantité en commande > 0) · `Pas en stock` (jamais de mouvement) · `Rupture` (≤ 0) · `Stock bas` (≤ min) · `OK`. `min = products.min_stock ?? settings.minDefault`.
- Motifs d'ajustement : `casse`, `offert` (offert/dégustation), `vol` (perte/vol), `inventaire`, `retour` (retour fournisseur), `correction`, et le type `initial` pour le stock initial. Toute saisie est une sortie sauf `correction` (signée librement). L'ajustement enregistre le coût moyen du moment.
- Inventaire : l'utilisateur saisit les quantités comptées ; le système crée un ajustement `inventaire` pour chaque écart non nul.

**Réassort** (écran Achats > Réassort)
- Produits concernés : au moins un mouvement et `stock ≤ min`.
- `besoin = ceil(vendus_30j / 30 × coverDays)` ; `cible = max(2 × min, besoin, 1)` ; `suggestion = max(0, cible − stock − en_commande)`. `coverDays = 30` par défaut. Cases à cocher + quantités modifiables → crée un bon de commande brouillon.

**Fournisseurs** : `dette fournisseur = Σ max(0, valeur reçue − payé)` sur les bons hors brouillon.

**Compte de résultat simplifié** (période choisie)
- `CA` = Σ total des ventes non annulées.
- `Coût des ventes` = Σ qty × unit_cost (coût figé).
- `Marge brute = CA − coût des ventes`.
- `Écarts de stock` = Σ (qty × coût) des ajustements hors `initial` (négatif en cas de casse, offert, vol…).
- `Charges` = Σ dépenses **validées**, ventilées par catégorie et compte.
- `Bonus fidélité` = Σ bonus crédités.
- `Résultat net = Marge brute + Écarts de stock − Charges − Bonus fidélité`.
- Alerte si des ventes ont un coût nul (`noCost`) : marge non fiable.

**Trésorerie par moyen** (espèces, MoMo, Orange Money, banque)
- Entrées : ventes non annulées payées hors `account` + dépôts clients. Sorties : retraits clients + dépenses validées + paiements fournisseurs.
- `solde = solde de départ (réglages) + entrées − sorties`.

**Solde client** = `SUM(customer_ledger.amount)`. Positif = crédit (avoir), négatif = découvert. Totaux d'accueil : « clients qui nous doivent » (Σ soldes négatifs) et « avoirs clients » (Σ soldes positifs).

**Clôture de caisse** (par utilisateur, depuis sa dernière clôture)
- Fenêtre `]dernière clôture ; maintenant]`. Contenu : nombre de tickets, CA, CA par moyen (`account` regroupé en « Compte client »), remises fidélité et exceptionnelles, bonus, ventes annulées (nombre, montant), dépôts par moyen, 8 meilleures ventes, liste des tickets.
- `espèces attendues = fond de caisse + ventes espèces + dépôts espèces` ; `écart = comptées − attendues`.
- Numéro `Z{aammjj}-{INITIALES}-{HHMM}` ; si le caissier a déjà clôturé le jour même, `seq` s'incrémente et le numéro prend le suffixe `-{seq}` (clôture complémentaire).
- Une fois clôturée (dernière clôture du jour non rouverte), la caisse refuse toute vente (`409 CASH_CLOSED`) et l'événement est tracé. Le panier est aussi bloqué côté interface.
- Réouverture : motif obligatoire parmi *client arrivé après la clôture · vente oubliée · dépôt client oublié · clôture faite trop tôt · autre* (précision obligatoire pour « autre »). Le vendeur rouvre la sienne ; `reopenAny` rouvre celle de n'importe qui. Tracée avec motif et auteur.
- Rappel : à l'ouverture, avertir le vendeur s'il existe des jours passés avec ventes non clôturées.
- La clôture apparaît dans la boîte « Clôtures reçues » du gestionnaire/admin avec un badge « non vu » (`seen_by`).

**Dépenses**
- Création par `gestionnaire` → `pending` ; par `admin` → `validated` immédiatement. Validation/rejet par `comptable` ou `admin` ; **on ne valide pas sa propre dépense** sauf admin. Rejet : motif obligatoire, le créateur est notifié (badge) jusqu'à ce qu'il l'ait vu.
- Une dépense n'est modifiable que par son auteur tant qu'elle est `pending` ou `rejected` (repasse alors en `pending`), et par l'admin.
- Seules les dépenses `validated` entrent dans le résultat et la trésorerie.
- Catégories par défaut (compte indicatif SYSCOHADA, à valider par le comptable) : Loyer 622 · Électricité/eau 605 · Transport 618 · Salaires 661 · Impôts et taxes 641 · Téléphone/internet 628 · Entretien/réparations 624 · Publicité 627 · Frais bancaires/mobile money 631 · Divers 658.

**Catégories de produits par défaut** (modifiables) : Vin rouge, Vin blanc, Vin rosé, Vin moelleux, Vin mousseux, Champagne, Porto, Vin (assortiment), Whisky, Whisky aromatisé, Whisky français, Rhum, Gin, Vodka, Cognac / Brandy, Liqueur, Coffrets cadeaux, Bière, Soft, Autre.

## 9. Fonctionnalités par écran

Format : **F-xx** · description · *critères d'acceptation*.

### 9.1 Connexion et session
- **F-01 Connexion** par identifiant + mot de passe (pas d'e-mail). *5 échecs → attente de 30 s ; chaque échec est journalisé ; compte désactivé = refus.*
- **F-02 Verrouillage automatique** après `lockMin` minutes (défaut 5) sans souris/clavier/toucher/défilement ; avertissement 30 s avant. *Ne ferme pas la session, ne vide pas le panier ; le mot de passe déverrouille ; « Ce n'est pas moi » permet de changer d'utilisateur ; 5 échecs de déverrouillage = session fermée ; tout est journalisé.*
- **F-03 Première installation** : si aucun utilisateur, assistant de création du premier admin ; génère un **code de secours de 12 caractères affiché une seule fois**. *Le code permet de réinitialiser le mot de passe admin ; l'ancien mot de passe cesse de fonctionner.*
- **F-04 Changer son mot de passe** (écran Compte).
- **F-05 Thème** automatique / clair / sombre, mémorisé par appareil, bouton présent partout (connexion, barre latérale, en-tête mobile, Compte, Réglages).

### 9.2 Accueil (tableau de bord)
- **F-10** Pour admin, gestionnaire, comptable : CA du jour, CA du mois, taux de marge du mois, nombre de tickets ; histogramme du CA sur 14 jours ; top 5 produits du mois par marge ; alertes stock (rupture, stock bas, hors produits déjà en commande, 8 max) ; commandes en cours ; soldes de trésorerie par moyen ; dette fournisseurs ; clients débiteurs ; valeur du stock au coût et au prix. Bouton « Nouvelle vente » si `sell`. *État vide « Bienvenue » avec boutons « Ajouter un produit » / « Restaurer une sauvegarde » quand il n'y a aucun produit.* Les montants de coût et de marge sont masqués sans `seeCosts`.

### 9.3 Vendre (caisse)
- **F-20 Grille et recherche** produits (nom, catégorie, code-barres) avec prix et stock affichés ; filtres par catégorie.
- **F-21 Lecteur code-barres USB** (clavier émulé : saisie rapide terminée par Entrée, globale sur l'écran) : produit connu → ajout au panier ; carte client connue → client sélectionné et solde affiché ; code inconnu → si `products`, proposer de l'associer à un produit sans code ; sinon message demandant au gestionnaire de l'associer. Hors écran Vendre : un produit scanné ouvre sa fiche, une carte ouvre la fiche client (selon droits).
- **F-22 Panier** : quantités +/−, vente à l'unité ou au colis (si `price_pack`), remise exceptionnelle (`priceEdit`), client, moyen de paiement (Espèces, MTN MoMo, Orange Money, Banque/carte, Compte client), montant reçu et monnaie à rendre en espèces. Panier conservé pendant un verrouillage et après rechargement (stockage local).
- **F-23 Validation** : calcule et vérifie les totaux (§8), enregistre, déduit le stock, crédite le bonus, affiche la confirmation avec « rendre X » et ouvre le ticket 80 mm si `autoTicket`. *Doublon impossible (`clientUuid`). Refusée si la caisse est clôturée.*
- **F-24 Création rapide d'un client** depuis le panier.
- **F-25** Chaque ajout/retrait/vidage de panier est tracé dans l'audit (`kind = cart`), y compris « panier vidé sans vente ».

### 9.4 Ventes
- **F-30** Liste filtrable par période (Aujourd'hui, Hier, 7 jours, Ce mois, Tout) et par vendeur (`allSales`) ; sans `allSales` : seulement les siennes et seulement aujourd'hui/hier/7 jours. Totaux par moyen de paiement, nombre de tickets, marge si `seeCosts`. 300 lignes affichées max, pagination serveur.
- **F-31 Détail d'une vente** : lignes, remises, moyen, client, vendeur ; actions : réimprimer le ticket, **copier le reçu en texte** (WhatsApp/SMS), éditer une facture A4 (nom et informations du destinataire saisis à la volée), annuler (`cancelSale`).

### 9.5 Stock
- **F-40 Liste** avec filtres catégorie et fournisseur, tri par nom ou niveau de stock, recherche, statut coloré, valeur du stock. Export Excel de la liste.
- **F-41 Fiche produit** : informations, stock, coût moyen, marge, vendus 30 j, historique des mouvements (date, motif, quantité, auteur).
- **F-42 Créer/modifier produit** (`products`) : nom, catégorie, unité, prix de vente (vide = coût + marge par défaut), prix colis, coût de référence, stock minimum, unités par colis, fournisseur, code-barres (champ qui capte le scan), pays d'origine, stock déjà en cave (→ mouvement `initial`). *Code-barres unique. Archiver = masqué de la caisse et du stock, historique conservé.*
- **F-43 Ajustement** (`inventory`) avec motif et note ; **F-44 Inventaire** (saisie des quantités comptées, écarts créés).
- Le gestionnaire de cave voit le stock sans bouton de modification.

### 9.6 Achats
- **F-50 Bon de commande** : fournisseur, date, référence, lignes (produit, quantité en colis, prix par colis), préremplissage depuis le dernier prix ; statuts brouillon → commandée → partielle → reçue / annulée ; **PDF A4** téléchargeable.
- **F-51 Réception** (`receive`) totale ou partielle par ligne ; met à jour stock et coût moyen ; peut être répétée.
- **F-52 Paiement fournisseur** (`payOrder`) : montant, moyen, date ; historique par bon ; reste dû affiché.
- **F-53 Réassort** : voir §8.
- **F-54** Commande rapide depuis une fiche produit (quantité suggérée).

### 9.7 Clients
- **F-60 Fiche client** : nom, téléphone, note, carte de fidélité (code-barres généré `C######`, modifiable, unique), conditions (remise %, plafond de découvert, bonus oui/non — `custTerms`), solde, historique daté des opérations (dépôt, retrait, achat, bonus).
- **F-61 Dépôt** (`deposit`) avec reçu 80 mm ; **F-62 Retrait** (`withdraw`) ; **F-63 Contre-passation** d'une opération (`delPayment`, admin) ; **F-64 Relevé de compte** PDF à une date.
- Liste avec recherche, tri par solde, filtres débiteurs/créditeurs.

### 9.8 Dépenses
- **F-70** Liste avec filtres (statut, catégorie, période) et badges « à valider » (comptable/admin) et « rejetée » (créateur). **F-71** Création/édition (§8). **F-72** Valider, rejeter (motif obligatoire). **F-73** PDF d'une dépense (catégorie, compte, bénéficiaire, statut, validations).

### 9.9 Comptabilité
- **F-80** Sélecteur de période (mois en cours par défaut, personnalisable) ; compte de résultat, trésorerie par moyen, liste des dépenses validées, **journal des encaissements/décaissements** (les 200 dernières lignes à l'écran, tout dans l'export). **F-81 Export Excel** (`export`) : feuilles Stock, Ventes (une ligne par article + lignes de remise), Achats, Dépenses, Mouvements stock, Clients, Comptes clients, Clôtures, Journal, Résultat (mois et année). *À ne pas confondre avec le journal d'audit.*

### 9.10 Clôtures
- **F-90** « Clôturer ma caisse » : fond de caisse, espèces comptées (obligatoire), note ; génère le numéro, enregistre, ouvre le **ticket 80 mm** et le détail ; PDF A4 disponible. **F-91** Boîte « Clôtures reçues » pour `closuresInbox` avec badge de non-lus. **F-92** Réouverture (§8). Libellé de l'écran pour le vendeur : « Ma journée ».

### 9.11 Journal d'audit (admin)
- **F-100** Quatre indicateurs (opérations sur les données, connexions, échecs de connexion, nombre d'appareils) ; filtres : période (aujourd'hui par défaut), utilisateur, type, recherche libre (produit, n° de vente, appareil), option masquer la navigation ; détail d'une trace avec avant/après champ par champ, libellés français ; export Excel. *Aucune modification ni suppression possible depuis l'application.* Les imports en masse et restaurations ne sont pas journalisés ligne par ligne (une seule trace de synthèse).

### 9.12 Réglages (admin)
- **F-110 Utilisateurs** : créer, modifier, désactiver (jamais supprimer), changer le rôle, réinitialiser le mot de passe. **F-111 Caisse et fidélité** : taux de bonus, fond de caisse, verrouillage, message de ticket, ticket automatique. **F-112 La cave** : nom, adresse, téléphone, e-mail, NIU, RCCM, mention de facture, marge par défaut, stock minimum par défaut, jours de réassort, catégories, soldes de départ par moyen de paiement. **F-113 Sauvegarde** : télécharger un export JSON complet, restaurer depuis un export (compatible avec l'export du prototype, voir §14). **F-114 Import du catalogue** (bouton disponible tant que le catalogue est vide) depuis `seed/products.json`.

## 10. Documents et impressions

Chaque PDF porte en pied : « Document édité par {nom} ({rôle}) le {date} à {heure} · appareil {identifiant} ». Chaque génération est tracée (`kind = doc`). En-tête des A4 : nom de la cave, adresse, téléphone, e-mail, NIU, RCCM, logo.

| Document | Format | Contenu |
|---|---|---|
| Ticket de caisse | 80 mm (HTML + `@page`) | Articles, remises, total, moyen, monnaie, bonus, message de pied |
| Reçu de dépôt client | 80 mm | Montant, nouveau solde |
| Récapitulatif de clôture | 80 mm et A4 | CA, moyens, remises, bonus, annulations, meilleures ventes, tickets, écart, note |
| Facture client | A4 | Lignes, totaux, montant en lettres, mode de règlement, mention de pied |
| Bon de commande fournisseur | A4 | Lignes commandées, quantités, prix d'achat |
| Relevé de compte client | A4 | Mouvements et solde à une date |
| Dépense | A4 | Catégorie, compte, bénéficiaire, statut, validations |

Impression ticket : imprimante thermique USB, pilote installé, papier 80 mm, échelle 100 %. Prévoir une page `/print/ticket/:id` minimale (sans en-tête de l'application) pour l'impression propre et une option « Impression automatique » documentée pour Chrome en mode kiosque (`--kiosk-printing`) afin de remplacer le script PowerShell du prototype.

## 11. Hors-ligne et synchronisation

Objectif : la caisse continue à vendre pendant une coupure d'internet ou de courant.

- **PWA installable** ; l'application s'ouvre sans réseau si elle a été chargée une fois.
- **Cache de référence** (IndexedDB) : produits actifs avec stock et prix, clients avec solde, réglages, utilisateur courant. Rafraîchi à chaque connexion et par SSE.
- **File d'envoi (outbox)** persistante, ordonnée, pour les opérations **ventes, dépôts clients, clôtures** (obligatoire en V1). Les autres écritures exigent le réseau en V1 (à confirmer, Q7). Chaque élément porte `clientUuid`, `userId`, `deviceId`, horodatage de l'opération.
- **Affichage optimiste** : les opérations en attente sont visibles immédiatement (stock, solde, totaux) avec un compteur « N opérations en attente ».
- **Envoi** dans l'ordre, timeout 15 s par requête, nouvel essai toutes les 10 s, `Idempotency` via `clientUuid`. Une opération rejetée par le serveur (règle métier) passe en « erreur » visible avec action manuelle, sans bloquer la suite.
- **Numéros** : le ticket reçoit son numéro côté client (`V` + date + heure) ; le serveur garantit l'unicité (suffixe `-2` en cas de collision).
- **Avertissement** si l'utilisateur quitte la page avec des opérations en attente.
- **Session** : l'utilisateur reste utilisable hors-ligne avec le dernier jeton connu ; à l'envoi, le serveur attribue l'opération à l'utilisateur authentifié **seulement si** son identifiant correspond à `userId` de l'élément ; sinon l'élément attend la reconnexion de son auteur.
- Conflits : les ventes et écritures de ledger sont des ajouts (pas de conflit). Pour les éditions, la dernière écriture reçue l'emporte (cas rare).
- Limite à afficher dans l'aide : sans copie locale préalable, l'outil ne peut pas démarrer hors-ligne.

## 12. API REST (préfixe `/api`, JSON, erreurs `{code, message}`)

Auth : `POST /auth/login` · `/auth/refresh` · `/auth/logout` · `/auth/unlock` · `/auth/recover-admin` · `GET /auth/me` · `PATCH /auth/password` · `POST /setup` (premier admin, une seule fois).
Référentiels : `GET/POST/PATCH /products` (+ `/products/:id/movements`, `/products/:id/adjust`, `/products/inventory`, `POST /products/import`) · `/categories` · `/suppliers` · `/customers` (+ `/customers/:id/ledger`, `/deposit`, `/withdraw`, `/statement?date=`) · `/users` (+ `/users/:id/reset-password`) · `GET/PATCH /settings`.
Ventes : `POST /sales` · `GET /sales?from&to&user` · `GET /sales/:id` · `POST /sales/:id/cancel`.
Achats : `/purchase-orders` (CRUD + `/:id/order`, `/:id/receive`, `/:id/pay`, `/:id/cancel`) · `GET /reorder-suggestions`.
Clôtures : `GET /closures/preview` · `POST /closures` · `GET /closures` · `POST /closures/:id/reopen` · `POST /closures/:id/seen`.
Dépenses : `/expenses` (CRUD) + `/expenses/:id/validate` · `/reject` · `GET /expense-categories`.
Compta : `GET /accounting/summary?from&to` · `/accounting/cashflow` · `/accounting/ledger` · `GET /exports/xlsx`.
Pilotage : `GET /dashboard` · `GET /audit?from&to&user&kind&q` · `GET /events` (SSE) · `GET /backup` · `POST /restore` · `GET /health`.

Règles transverses : pagination `?page&pageSize` (défaut 50, max 300) ; filtrage des champs de coût selon `seeCosts` **dans la réponse serveur** ; codes d'erreur métier stables (`CASH_CLOSED`, `INSUFFICIENT_CREDIT`, `TOTAL_MISMATCH`, `FORBIDDEN`, `DUPLICATE_BARCODE`, `DUPLICATE_CARD`…) ; limitation de débit sur `/auth/*`.

## 13. Sécurité

- Mots de passe : **argon2id** ; minimum 8 caractères ; jamais journalisés.
- Jeton d'accès 15–30 min ; refresh token rotatif 7 jours, haché en base, révocable (déconnexion, désactivation du compte, changement de mot de passe).
- Cookies `Secure`, `httpOnly`, `SameSite=Lax` ; CORS restreint au domaine ; `helmet` ; en-têtes CSP stricts.
- Toute route d'écriture passe par `requirePermission`. Test automatisé : pour chaque route et chaque rôle, vérifier 200/403 selon la matrice.
- Validation zod de toutes les entrées ; requêtes SQL paramétrées.
- Limitation de tentatives : 5 échecs → 30 s (par identifiant et par IP) ; tous les échecs sont tracés.
- L'utilisateur MySQL de l'API n'a pas `UPDATE`/`DELETE` sur `audit_log`, `stock_movements`, `customer_ledger`.
- Données personnelles minimales (nom, téléphone client). Sauvegardes chiffrées au repos si hors serveur.

## 14. Migration depuis le prototype

1. **Catalogue** : `seed/products.json` (80 produits extraits de `index.html`, 76 issus de l'Excel client + 4 de la première commande). Particularités : `pack` vaut 1 partout alors que l'unité contient « Carton (6) », « Carton (12) », « Caisse (6) » ; 10 produits sans prix ; aucun coût renseigné pour 76 produits (le coût viendra de la première réception) ; fournisseurs : GLOBAL WINE (40), SARL CEG IMPORT-EXPORT (17), LE VIGNEREON SARL (12), NET INTERMEDIAIRE SARL (9). Le script d'import doit normaliser `unit` → `unit_label` + `pack_size` (extraire le nombre entre parenthèses) **après validation du client (Q1/Q2)**.
2. **Import des données de production** : commande CLI `npm run import:legacy -- sauvegarde-cave-AAAA-MM-JJ.json` qui lit l'export du prototype (`{app:'cave', version:1, config, products, orders, sales, adjust, expenses, customers, payments, users, closures, logs}`) et le convertit :
   `products → products` · `adjust → stock_movements (adjustment/initial)` · `orders[].lines/receptions/pays → purchase_orders + lignes + réceptions + paiements` (les réceptions génèrent les mouvements) · `sales[].lines → sales + sale_lines (+ mouvements)` · `payments → customer_ledger (deposit/withdrawal)` · ventes sur compte et bonus → `customer_ledger` · `closures → cash_closures` · `expenses` (statuts `en attente/validée/rejetée` → `pending/validated/rejected`) · `users` : **les mots de passe PBKDF2 du prototype ne sont pas repris** ; les comptes sont recréés avec un mot de passe temporaire à changer à la première connexion · `logs → audit_log`.
   Mode `--dry-run` obligatoire (rapport des comptes avant/après), import idempotent via `legacy_id`.
3. Le client est la seule personne à pouvoir produire l'export du prototype : prévoir une procédure en une page (Réglages › Sauvegarde › Télécharger).

## 15. Déploiement (Contabo) et exploitation

- **Serveur** : un VPS Contabo sous Ubuntu 22.04/24.04 (≥ 2 vCPU, ≥ 4 Go de RAM suffisent). Utilisateur non-root, SSH par clé, `ufw` (22, 80, 443), `fail2ban`, mises à jour automatiques de sécurité.
- **DNS** : un enregistrement `A` pour le domaine (ex. `gestion.icecask.cm`) ; HTTPS automatique par Caddy.
- **Docker Compose** (`docker/docker-compose.yml`) : `caddy` (statique `apps/web/dist` + `reverse_proxy /api/* api:3000`, SSE sans mise en tampon), `api` (Node 20-alpine, migrations Prisma au démarrage), `db` (`mysql:8.0`, volume nommé, `--character-set-server=utf8mb4`, `--default-time-zone=+00:00`), `backup` (cron).
- **Variables d'environnement** (`.env`, jamais versionné ; `.env.example` fourni) : `NODE_ENV`, `PORT`, `DATABASE_URL`, `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `JWT_SECRET`, `REFRESH_SECRET`, `APP_ORIGIN`, `TZ=Africa/Douala`.
- **Sauvegardes** : `mysqldump --single-transaction` quotidien à 02:00, compressé, conservé 14 jours + 8 hebdomadaires dans `/var/backups/icecask`, copie hors serveur recommandée (rclone vers un stockage objet). **Test de restauration documenté** et exécuté avant la mise en production.
- **Mise à jour** : script `docker/deploy.sh` (`git pull`, `docker compose build`, `up -d`, migrations, vérification `/api/health`). Retour arrière : image précédente + restauration de la dernière sauvegarde si migration destructive.
- **Surveillance** : `GET /api/health` (API + base), logs `pino` JSON, rotation Docker (`max-size 10m`, `max-file 5`). Alerte simple par ping (UptimeRobot ou équivalent).
- **Développement local** : `docker compose -f docker/docker-compose.dev.yml up -d db`, puis `npm run dev` à la racine (web sur 5173, API sur 3000) ; `npm run seed` crée un admin `admin` / mot de passe affiché et le catalogue de démonstration ; `npm test`.

## 16. Plan de livraison (jalons, dans cet ordre)

Chaque jalon se termine par : tests verts, migration Prisma commitée, démonstration possible, entrée dans `CHANGELOG.md`.

| # | Jalon | Contenu | Définition de terminé |
|---|---|---|---|
| M0 | Socle | Monorepo, Docker dev, Prisma, auth (F-01 à F-05), RBAC, audit, réglages, layout responsive, thèmes | Un admin se connecte, crée un vendeur ; le vendeur reçoit 403 sur une route admin (test) |
| M1 | Catalogue et stock | Produits, catégories, fournisseurs, ledger de stock, ajustements, inventaire, import du seed | Stock = somme du ledger ; import des 80 produits ; test des statuts de stock |
| M2 | Achats | Bons, réceptions, coût moyen, paiements, réassort, PDF du bon | Test PMP sur 3 réceptions ; réception partielle puis totale |
| M3 | Caisse et ventes | POS, scan, panier, remises, moyens de paiement, ticket 80 mm, annulation, liste des ventes | Totaux identiques client/serveur (tests de propriété) ; doublon rejoué = 1 vente |
| M4 | Clients et fidélité | Fiches, ledger, dépôt/retrait, bonus, plafond, relevé | Vente sur compte refusée au-delà du plafond ; annulation restitue achat et bonus |
| M5 | Clôtures | Clôture, écart, réouverture avec motif, boîte du gérant, blocage de la caisse | Vente refusée après clôture, acceptée après réouverture ; numéros -2 |
| M6 | Dépenses et compta | Circuit de validation, résultat, trésorerie, export Excel | Résultat net recalculé à la main sur un jeu de test = valeur de l'écran |
| M7 | Accueil et journal | Tableau de bord, interface d'audit et filtres, export | Chaque écriture des jalons précédents apparaît au journal avec avant/après |
| M8 | Hors-ligne | PWA, cache, outbox, SSE, indicateur de synchronisation | Parcours Playwright : couper le réseau, vendre 3 fois, rétablir : 3 ventes, 0 doublon |
| M9 | Documents | Factures, relevés, dépenses, clôtures A4, mention d'éditeur | Tous les PDF générés avec pied de page et numéro |
| M10 | Migration et mise en production | `import:legacy`, sauvegarde/restauration, déploiement Contabo, doc d'exploitation, recette | Recette signée par le client (§ cahier des charges) |

## 17. Points à valider avec le client (ne pas bloquer le développement : suivre la proposition par défaut)

| # | Question | Proposition par défaut |
|---|---|---|
| Q1 | Le catalogue papier a deux prix (bouteille et carton/caisse), le prototype un seul | Modèle `price` (unité) + `price_pack` (colis, optionnel) ; vente à l'unité ou au colis |
| Q2 | Dans les données importées, `pack = 1` alors que l'unité dit « Carton (6) ». Les prix de la liste sont-ils par bouteille ou par carton ? | À trancher produit par produit ; par défaut : prix = bouteille, `pack_size` extrait du libellé |
| Q3 | 10 produits sans prix de vente, 76 sans coût | Importés avec prix 0 → non vendables tant que non renseignés ; coût = première réception |
| Q4 | Pays d'origine manquant : la fiche annonce 9 produits mais ne nomme que 7 (Cabernet Sauvignon 18, Merlot 18, Terrasses d'Argiles, Amonero, Condelier, Moscato Casalnova, Moscato) | Champ `country` optionnel ; règles de déduction du script `gen_cat.py` reprises à l'import |
| Q5 | TVA sur les factures ? (le prototype n'en gère pas) | Aucune TVA en V1 ; NIU/RCCM en en-tête |
| Q6 | Taux de bonus fidélité compté comme charge dans le résultat : traitement validé par le comptable ? | Conserver la règle du prototype |
| Q7 | Périmètre du hors-ligne | Ventes, dépôts, clôtures ; le reste nécessite le réseau |
| Q8 | Matériel : modèle d'imprimante 80 mm et de lecteur code-barres, nombre d'appareils | À fournir avant M3 pour les tests réels |
| Q9 | Domaine, accès au VPS Contabo, qui administre le serveur | À fournir avant M10 |
| Q10 | Logo : la source fait 872 × 296 px (floue en grand format) | Demander un fichier vectoriel ou ≥ 2 000 px de large |
| Q11 | Données de production à migrer (depuis quelle date ?) | Export JSON du prototype fourni par le client |
| Q12 | Comptes SYSCOHADA indicatifs | À valider par le comptable avant M6 |
| Q13 | Vente autorisée sous stock zéro ? | Oui, avec avertissement (comportement du prototype) |
| Q14 | Mobile Money : simple enregistrement du moyen de paiement, sans API | Oui en V1 |

## 18. Qualité attendue

- Couverture de tests : 100 % des fonctions de `packages/shared` (vente, bonus, PMP, réassort, résultat, trésorerie, clôture) ; tests d'API pour permissions et idempotence ; 5 parcours Playwright (connexion, vente espèces, vente sur compte, clôture + réouverture, vente hors-ligne).
- Performance : écran Vendre interactif en moins de 2 s sur un téléphone d'entrée de gamme en 3G rapide ; recherche produit instantanée (filtrage local) ; poids JS initial < 300 Ko compressé hors PDF/Excel (chargés à la demande).
- Accessibilité : contrastes AA, libellés sur tous les champs, navigation au clavier de la caisse.
- Code : ESLint + Prettier, pas de `any`, commits conventionnels, une migration Prisma par changement de schéma, aucune dépendance ajoutée sans justification.
- Identité visuelle : noir profond, or (accent ≈ `#a98236`) et crème ; titres en Cinzel, texte en Manrope ; logo et emblème fournis dans `assets/`. Sobre : pas d'animations superflues.
