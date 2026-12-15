# Décisions techniques — Ice & Cask Gestion

Registre des décisions prises lors du développement, conformément au PRD §17.
Chaque décision référence la question PRD correspondante.

---

## Q1 — Deux prix catalogue (bouteille + carton)
**Question PRD** : Le catalogue papier a deux prix (bouteille et carton/caisse), le prototype un seul.

**Décision** : Modèle `price` (prix unité) + `price_pack` (prix colis, optionnel, `BIGINT NULL`).
- Vente à l'unité (`sold_as = 'unit'`) utilise `price`
- Vente au colis (`sold_as = 'pack'`) utilise `price_pack` si défini, sinon `price × pack_size`
- `pack_size` = unités par colis à l'achat (ex: 6, 12)

**Impact** : Schéma `products`, caisse (choix unité/colis), calculs vente, import catalogue.

**Date** : 2026-12-14 (M0)

---

## Q2 — Pack = 1 mais libellé « Carton (6) »
**Question PRD** : Dans les données importées, `pack = 1` alors que l'unité dit « Carton (6) ». Les prix sont-ils par bouteille ou par carton ?

**Décision** : Par défaut **prix = bouteille**, `pack_size` extrait du libellé (regex `\((\d+)\)` sur `unit`).
- Validation manuelle produit par produit lors de l'import (M1)
- Interface d'import propose la correction avant confirmation

**Impact** : Script d'import `seed/products.json` → normalisation `unit_label` + `pack_size`.

**Date** : 2026-12-14 (M0)

---

## Q3 — 10 produits sans prix, 76 sans coût
**Question PRD** : 10 produits sans prix de vente, 76 sans coût.

**Décision** : Importés avec `price = 0` (non vendables en caisse tant que non renseignés), `ref_cost = 0`, `avg_cost = 0`.
- Le coût réel viendra de la **première réception** (mouvement `reception` → met à jour `avg_cost`)
- Alerte visuelle en caisse : "Prix non défini" si `price = 0`

**Impact** : Import, validation caisse (`price > 0` requis), PMP initialisé à la réception.

**Date** : 2026-12-14 (M0)

---

## Q4 — Pays d'origine manquant
**Question PRD** : Fiche annonce 9 produits mais ne nomme que 7.

**Décision** : Champ `country` (`CHAR(3) NULL`, ISO alpha-3) optionnel.
- Règles de déduction du script `gen_cat.py` reprises à l'import si possible
- Sinon `NULL` → complétion manuelle ultérieure

**Impact** : Import, fiche produit, catalogue imprimé (V2).

**Date** : 2026-12-14 (M0)

---

## Q5 — TVA sur factures
**Question PRD** : TVA sur les factures ? (prototype n'en gère pas).

**Décision** : **Aucune TVA en V1**. NIU/RCCM en en-tête seulement.
- V2 : TVA si évolution réglementaire

**Impact** : PDF factures, comptabilité, exports.

**Date** : 2026-12-14 (M0)

---

## Q6 — Bonus fidélité = charge dans résultat
**Question PRD** : Traitement validé par le comptable ?

**Décision** : Conserver la règle du prototype : **Bonus = charge** dans le résultat net.
- Formule : `Résultat = Marge brute + Écarts stock - Charges - Bonus fidélité`

**Impact** : Calcul P&L (`packages/shared/calculations/pnl.ts`).

**Date** : 2026-12-14 (M0)

---

## Q7 — Périmètre hors-ligne
**Question PRD** : Quelles opérations hors-ligne ?

**Décision** : **Ventes, dépôts clients, clôtures** seulement (V1).
- Autres écritures (produits, clients, dépenses, achats, utilisateurs) → réseau requis
- File d'envoi (outbox) IndexedDB avec `clientUuid`, `userId`, `deviceId`, timestamp
- Affichage optimiste + compteur "N opérations en attente"

**Impact** : PWA, service worker, hooks `useOfflineSync`, API sync endpoint.

**Date** : 2026-12-14 (M0)

---

## Q8 — Matériel (imprimante 80mm, lecteur code-barres)
**Question PRD** : Modèles et nombre d'appareils.

**Décision** : À fournir par le client avant M3.
- Imprimante : thermique USB 80mm, pilote ESC/POS ou Chrome kiosk printing (`--kiosk-printing`)
- Lecteur : USB HID (émulation clavier, terminaison Entrée)
- Tests réels sur matériel avant M3

**Date** : En attente client (M0)

---

## Q9 — Domaine & VPS Contabo
**Question PRD** : Domaine, accès VPS, administration serveur.

**Décision** : À fournir par le client avant M10.
- DNS `A` vers IP VPS
- SSH clé-only, utilisateur non-root, `ufw` (22, 80, 443), `fail2ban`
- Mises à jour auto sécurité

**Date** : En attente client (M0)

---

## Q10 — Logo
**Question PRD** : Source 872×296px floue en grand.

**Décision** : Demander fichier vectoriel (SVG) ou ≥ 2000px largeur.
- Placeholder temporaire en CSS (texte "Ice & Cask" Cinzel/Or)
- Intégration finale M9 (documents)

**Date** : En attente client (M0)

---

## Q11 — Données production à migrer
**Question PRD** : Depuis quelle date ?

**Décision** : Export JSON complet du prototype fourni par le client (une seule fois).
- CLI `npm run import:legacy -- fichier.json` avec `--dry-run` obligatoire
- Idempotence via `legacy_id` sur produits, clients, ventes, etc.

**Date** : En attente client (M0)

---

## Q12 — Comptes SYSCOHADA
**Question PRD** : Comptes indicatifs à valider.

**Décision** : Valeurs par défaut PRD §8 (Loyer 622, Électricité 605, Transport 618, Salaires 661, Impôts 641, Téléphone 628, Entretien 624, Publicité 627, Frais bancaires 631, Divers 658).
- Validation par le comptable avant M6
- Modifiables dans Réglages > Catégories dépenses

**Date** : 2026-12-14 (M0)

---

## Q13 — Vente sous stock zéro
**Question PRD** : Autorisée ?

**Décision** : **OUI avec avertissement** (comportement prototype).
- Stock = Σ ledger, peut devenir négatif
- Interface : badge "Rupture" / "Stock bas" mais pas de blocage
- Alerte visuelle en caisse, vente possible

**Impact** : Calculs stock, UI caisse, statut affichage.

**Date** : 2026-12-14 (M0)

---

## Q14 — Mobile Money
**Question PRD** : API ou simple enregistrement ?

**Décision** : **Simple enregistrement du moyen** (MTN MoMo / Orange Money) en V1.
- Pas d'API temps réel
- Réconciliation manuelle par le comptable
- V2 : Intégration API si demande

**Impact** : Énumération `PaymentMethod` (`momo`, `om`), trésorerie, clôtures.

**Date** : 2026-12-14 (M0)

---

## Décisions techniques transverses

### D1 — Monorepo npm workspaces (pas Turborepo pour l'instant)
**Raison** : Simplicité, pas de configuration supplémentaire, `concurrently` suffit pour dev.
- `turbo.json` présent pour évolution future

### D2 — TypeScript strict everywhere
**Raison** : PRD §18, pas de `any`, types partagés via `@icecask/shared`
- `tsconfig.json` racine + extends par workspace
- `noUncheckedIndexedAccess`, `noImplicitOverride` activés

### D3 — Argent = BIGINT FCFA (entiers)
**Raison** : PRD §5.1, jamais de flottants pour l'argent
- `BigInt` en TypeScript, `BIGINT` en MySQL
- Formatage affichage : `1 234 FCFA` (espace insécable ` `)

### D4 — Ledgers append-only (stock_movements, customer_ledger, audit_log)
**Raison** : PRD §5.2-3, traçabilité totale
- Corrections = écritures inverses (`sale_cancel`, `reversal`, `adjustment` reason `correction`)
- Utilisateur MySQL API : `INSERT`/`SELECT` seulement sur ces tables

### D5 — PMP = cumul historique (pas moyenne glissante)
**Raison** : PRD §8, formule prototype
- `avg_cost = Σ(qty_reçue × coût) / Σ qty_reçue` sur réceptions + initial
- Sorties (ventes, ajustements) **ne changent pas** le PMP
- Maintenu dans la **même transaction** que la réception

### D6 — Idempotence via clientUuid
**Raison** : PRD §5.7, hors-ligne + rejeu réseau
- Toute création client porte `clientUuid` (UUID v4)
- Serveur vérifie unicité avant insert (contrainte `UNIQUE` en base)
- Rejeu = 1 seule écriture

### D7 — Jour = calendaire Africa/Douala (UTC+1, pas DST)
**Raison** : PRD §5.8, regroupements CA jour, clôtures, rapports
- Stockage en base : UTC (`DATETIME(3)`)
- Calculs : conversion `Africa/Douala` via `date-fns-tz`
- Minuit local = 23h UTC veille

### D8 — PWA Workbox (pas service worker custom)
**Raison** : PRD §11, standard, maintenance réduite
- `vite-plugin-pwa` : pré-cache build, runtime cache API/fonts
- `workbox-window` pour UI mise à jour
- `Dexie` pour IndexedDB typé (cache + outbox)

### D9 — jsPDF + jspdf-autotable côté navigateur (PDF hors-ligne)
**Raison** : PRD §4, §11, fonctionnement hors-ligne requis
- Tickets 80mm : HTML + CSS `@page` + `window.print()`
- Factures A4 : jsPDF programmatiques
- Alternative serveur `pdfkit` pour exports batch

### D10 — Caddy pour HTTPS auto (pas Nginx + Certbot)
**Raison** : PRD §15, simplicité déploiement
- HTTPS automatique (Let's Encrypt/ZeroSSL)
- Reverse proxy `/api/*` → API, `/` → static files
- SSE sans buffering (`flush_interval -1`)

### D11 — Tests : Vitest (unit) + Supertest (API) + Playwright (E2E)
**Raison** : PRD §18, couverture 100% shared, matrice RBAC, 5 parcours critiques
- `vitest` : fonctions pures `packages/shared/calculations/*`
- `supertest` : routes API + permissions + idempotence
- `playwright` : login, vente cash, vente compte, clôture+réouverture, hors-ligne

---

## Historique des décisions

| Date | Décision | Auteur | Statut |
|------|----------|--------|--------|
| 2026-12-14 | Q1-Q7, Q13-Q14, D1-D11 | Dev | Validée |
| 2026-12-14 | Q2 (détail import) | Dev | Validée |
| - | Q8-Q11 | Client | **En attente** |
| 2026-12-14 | Q12 | Dev/Comptable | À valider M6 |

---

*Ce document est mis à jour à chaque jalon. Ne pas modifier sans traçabilité.*