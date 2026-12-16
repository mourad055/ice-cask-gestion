import { Router } from 'express';
import ExcelJS from 'exceljs';
import { prisma } from '../prisma/client.js';
import { requireAnyPermission, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { calculatePnL, calculateCashflow } from '@icecask/shared/calculations/pnl.js';
import { PaymentMethod } from '@icecask/shared/constants.js';

const router = Router();
export const exportsRouter = Router();

function getPeriodRange(fromParam?: unknown, toParam?: unknown) {
  const now = new Date();
  const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const defaultTo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

  const from = typeof fromParam === 'string' && fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : defaultFrom;
  const to = typeof toParam === 'string' && toParam ? new Date(`${toParam}T23:59:59.999Z`) : defaultTo;
  return { from: from.toISOString(), to: to.toISOString() };
}

async function loadAccountingInputs(fromISO: string, toISO: string) {
  const fromDate = new Date(fromISO);
  const toDate = new Date(toISO);

  const [sales, expenses, movements, ledger, payments, settingsRow] = await Promise.all([
    prisma.sale.findMany({
      where: { occurredAt: { gte: fromDate, lte: toDate } },
      include: { lines: true },
    }),
    prisma.expense.findMany({
      where: { expenseDate: { gte: fromDate, lte: toDate } },
      include: { category: true },
    }),
    prisma.stockMovement.findMany({
      where: { occurredAt: { gte: fromDate, lte: toDate } },
    }),
    prisma.customerLedger.findMany({
      where: { occurredAt: { gte: fromDate, lte: toDate } },
    }),
    prisma.supplierPayment.findMany({
      where: { paidAt: { gte: fromDate, lte: toDate } },
    }),
    prisma.settings.findUnique({ where: { key: 'app' } }),
  ]);

  const mappedSales = sales.map((s) => ({
    id: Number(s.id),
    number: s.number,
    total: Number(s.total),
    occurredAt: s.occurredAt.toISOString(),
    status: s.status as 'ok' | 'cancelled',
    lines: s.lines.map((l) => ({
      qty: l.qty,
      unitsPer: l.unitsPer,
      unitCost: Number(l.unitCost),
    })),
    method: s.method as PaymentMethod,
    customerId: s.customerId ? Number(s.customerId) : null,
    bonus: Number(s.bonus),
    customerDiscount: Number(s.customerDiscount),
    extraDiscount: Number(s.extraDiscount),
  }));

  const mappedExpenses = expenses.map((e) => ({
    id: Number(e.id),
    amount: Number(e.amount),
    expenseDate: e.expenseDate.toISOString(),
    status: e.status as 'pending' | 'validated' | 'rejected',
    categoryId: Number(e.categoryId),
    categoryLabel: e.category.label,
    categoryAccountCode: e.category.accountCode,
    method: e.method as PaymentMethod,
    label: e.label || '',
  }));

  const mappedMovements = movements.map((m) => ({
    id: Number(m.id),
    productId: Number(m.productId),
    type: m.type,
    reason: m.reason,
    qty: Number(m.qty),
    unitCost: Number(m.unitCost),
    occurredAt: m.occurredAt.toISOString(),
  }));

  const mappedLedger = ledger.map((l) => ({
    id: Number(l.id),
    customerId: Number(l.customerId),
    type: l.type,
    method: l.method as PaymentMethod | null,
    amount: Number(l.amount),
    occurredAt: l.occurredAt.toISOString(),
  }));

  const mappedPayments = payments.map((p) => ({
    id: Number(p.id),
    amount: Number(p.amount),
    method: p.method as PaymentMethod,
    paidAt: p.paidAt.toISOString(),
  }));

  const appSettings = (settingsRow?.value as Record<string, unknown>) || {};
  const openingRaw = (appSettings.openingBalances as Record<string, number>) || {};
  const openingBalances: Record<PaymentMethod, number> = {
    cash: Number(openingRaw.cash || 0),
    momo: Number(openingRaw.momo || 0),
    om: Number(openingRaw.om || 0),
    bank: Number(openingRaw.bank || 0),
    account: 0,
  };

  return {
    mappedSales,
    mappedExpenses,
    mappedMovements,
    mappedLedger,
    mappedPayments,
    openingBalances,
  };
}

/**
 * GET /api/accounting/summary
 */
router.get(
  '/summary',
  requireAnyPermission('export', 'expValidate'),
  asyncHandler(async (req, res) => {
    const { from, to } = getPeriodRange(req.query.from, req.query.to);
    const inputs = await loadAccountingInputs(from, to);

    const pnl = calculatePnL(
      inputs.mappedSales,
      inputs.mappedExpenses,
      inputs.mappedMovements,
      inputs.mappedLedger,
      from,
      to
    );

    res.json({ data: pnl });
  })
);

/**
 * GET /api/accounting/cashflow
 */
router.get(
  '/cashflow',
  requireAnyPermission('export', 'expValidate'),
  asyncHandler(async (req, res) => {
    const { from, to } = getPeriodRange(req.query.from, req.query.to);
    const inputs = await loadAccountingInputs(from, to);

    const cashflow = calculateCashflow(
      inputs.mappedSales,
      inputs.mappedLedger,
      inputs.mappedExpenses,
      inputs.mappedPayments,
      inputs.openingBalances,
      from,
      to
    );

    res.json({ data: cashflow });
  })
);

/**
 * GET /api/exports/xlsx
 */
exportsRouter.get(
  '/xlsx',
  requirePermission('export'),
  asyncHandler(async (req, res) => {
    const { from, to } = getPeriodRange(req.query.from, req.query.to);
    const inputs = await loadAccountingInputs(from, to);

    const pnl = calculatePnL(
      inputs.mappedSales,
      inputs.mappedExpenses,
      inputs.mappedMovements,
      inputs.mappedLedger,
      from,
      to
    );
    const cashflow = calculateCashflow(
      inputs.mappedSales,
      inputs.mappedLedger,
      inputs.mappedExpenses,
      inputs.mappedPayments,
      inputs.openingBalances,
      from,
      to
    );

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Ice & Cask Gestion';

    const pnlSheet = wb.addWorksheet('Résultat');
    pnlSheet.addRow(['Indicateur', 'Montant (FCFA)']);
    pnlSheet.addRow(['Chiffre d’affaires', pnl.revenue]);
    pnlSheet.addRow(['Coût des ventes (COGS)', pnl.costOfGoodsSold]);
    pnlSheet.addRow(['Marge brute', pnl.grossMargin]);
    pnlSheet.addRow(['Écarts de stock', pnl.stockVariances]);
    pnlSheet.addRow(['Charges validées', pnl.expenses]);
    pnlSheet.addRow(['Bonus fidélité', pnl.loyaltyBonus]);
    pnlSheet.addRow(['Résultat net', pnl.netResult]);

    const cashSheet = wb.addWorksheet('Trésorerie');
    cashSheet.addRow(['Moyen', 'Solde ouverture', 'Entrées', 'Sorties', 'Solde clôture']);
    for (const m of ['cash', 'momo', 'om', 'bank'] as const) {
      cashSheet.addRow([
        m.toUpperCase(),
        cashflow.openingBalances[m],
        cashflow.inflows[m],
        cashflow.outflows[m],
        cashflow.closingBalances[m],
      ]);
    }

    const expSheet = wb.addWorksheet('Dépenses');
    expSheet.addRow(['Date', 'Compte', 'Catégorie', 'Libellé', 'Moyen', 'Statut', 'Montant']);
    for (const e of inputs.mappedExpenses) {
      expSheet.addRow([
        e.expenseDate.slice(0, 10),
        e.categoryAccountCode,
        e.categoryLabel,
        e.label,
        e.method,
        e.status,
        e.amount,
      ]);
    }

    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="icecask-compta-${from.slice(0, 10)}_${to.slice(0, 10)}.xlsx"`
    );
    res.send(Buffer.from(buffer));
  })
);

export default router;
