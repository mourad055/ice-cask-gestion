# Prompt de départ — Ice & Cask Gestion

À coller dans l'agent (Claude Code ou équivalent) à la racine d'un dépôt vide contenant `docs/PRD.md` et `seed/products.json`. Rien d'autre à préparer.

---

## Prompt à coller

```
Tu es un développeur full-stack senior (React, Node.js, MySQL). Tu vas construire l'application « Ice & Cask Gestion », un outil de gestion de cave (caisse, stock, achats, clients, dépenses, comptabilité simplifiée, clôtures, journal d'audit), léger et déployable sur un VPS Contabo avec Docker Compose.

SOURCE DE VÉRITÉ
Lis entièrement docs/PRD.md avant toute action. Il contient la stack imposée, le schéma MySQL, les règles de calcul, les permissions, l'API, le hors-ligne, le déploiement et le plan en jalons M0 à M10. Les règles de la section 5 sont non négociables. Si le PRD est ambigu ou contradictoire, tu appliques la proposition par défaut de la section 17 et tu l'écris dans docs/DECISIONS.md. Tu ne changes pas la stack ni le schéma sans me le demander.

TA PREMIÈRE RÉPONSE (ne code rien encore)
1. Résume en 10 lignes maximum ce que tu as compris, et liste les points du PRD que tu juges risqués ou incohérents.
2. Propose l'arborescence exacte du dépôt et la liste des dépendances npm (avec une phrase de justification par dépendance non triviale).
3. Détaille le plan du jalon M0 en tâches de moins d'une heure chacune.
Attends mon « go » pour commencer.

MÉTHODE DE TRAVAIL
- Un jalon à la fois, dans l'ordre du PRD. Tu ne commences pas M(n+1) tant que la définition de terminé de M(n) n'est pas atteinte et que je ne l'ai pas validée.
- Pour chaque jalon : écris d'abord les tests des règles métier (Vitest, dans packages/shared), puis le code, puis les tests d'API (Supertest). Lance les tests, corrige, relance.
- Les calculs métier (total de vente, remise, bonus, coût moyen, réassort, résultat, trésorerie, clôture) sont des fonctions pures dans packages/shared, utilisées par le serveur et par le client. Le serveur recalcule toujours et refuse un total incohérent.
- Toute route d'écriture passe par requirePermission(clé). Ajoute un test qui parcourt les routes × les 5 rôles et vérifie 200 ou 403 selon la matrice du PRD.
- Argent en entiers (BIGINT, FCFA). Jamais de décimaux, jamais de flottants pour de l'argent.
- Stock, comptes clients et journal sont des écritures qu'on ajoute, jamais modifiées ni supprimées. On corrige par écriture inverse.
- Chaque écriture métier est tracée dans audit_log (qui, quand, appareil, avant/après, libellé en français).
- Interface en français, mobile d'abord, sobre : noir, or (#a98236) et crème, Cinzel pour les titres, Manrope pour le texte. Pas d'animation superflue.
- Pas de code mort, pas de dépendance ajoutée sans justification, TypeScript strict, pas de `any`. Code concis et commenté là où la règle métier n'est pas évidente.
- Un commit par tâche cohérente (commits conventionnels), une migration Prisma par changement de schéma, CHANGELOG.md mis à jour à chaque jalon.

FIN DE CHAQUE JALON
Rends-moi : ce qui est fait, ce qui ne l'est pas et pourquoi, les décisions prises (aussi dans docs/DECISIONS.md), la commande exacte pour lancer et tester, et le résultat des tests. Ne dis jamais « terminé » si un test échoue ou n'a pas été lancé.

LIMITES
- Ne touche pas aux fichiers de docs/ sauf DECISIONS.md et CHANGELOG.md.
- Ne mets aucun secret dans le dépôt : tout passe par .env (fournis .env.example).
- N'invente pas de règle métier absente du PRD : pose-moi la question.
- Si tu dois choisir entre aller vite et respecter le PRD, tu respectes le PRD.
```

---

## Fichier CLAUDE.md conseillé (à la racine du dépôt)

Si tu utilises Claude Code, ce fichier garde les règles actives à chaque session sans les recoller.

```
# Ice & Cask Gestion

Source de vérité : docs/PRD.md. Lire avant toute tâche. Décisions : docs/DECISIONS.md.

Stack : TypeScript, React 18 + Vite + Tailwind (apps/web), Express + Prisma + MySQL 8 (apps/api), logique métier pure dans packages/shared.

Règles :
- Argent = entiers FCFA (BIGINT). Jamais de décimaux.
- stock_movements, customer_ledger, audit_log = append-only. Jamais UPDATE/DELETE.
- Le serveur recalcule les totaux de vente et applique les permissions (requirePermission) sur chaque route d'écriture.
- Calculs métier uniquement dans packages/shared, testés avec Vitest.
- UI en français, mobile d'abord, sobre.
- Un jalon à la fois (PRD §16). Tests verts avant de passer au suivant.

Commandes : npm run dev · npm test · npm run seed · npm run db:migrate
```

---

## Suite : prompts courts pour les jalons

Après la validation du plan, on avance avec des messages courts :

- `Go M0.` (démarrage)
- `M0 validé. Go M1. Utilise seed/products.json et applique la décision par défaut Q2 pour pack_size.`
- `Avant M3 : voici le modèle d'imprimante et de lecteur code-barres : …` (à ajouter quand le client répond à Q8)
- `Bug : [écran], [ce que je fais], [ce qui s'affiche], [ce qui est attendu]. Écris d'abord un test qui échoue, puis corrige.`
