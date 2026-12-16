import { Router } from 'express';
import { prisma } from '../prisma/client.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

/**
 * GET /api/dashboard
 * Indicateurs clés du jour et du mois (Africa/Douala UTC+1)
 */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const now = new Date();
    // Conversion Africa/Douala (UTC+1)
    const doualaNow = new Date(now.getTime() + 3600 * 1000);
    const y = doualaNow.getUTCFullYear();
    const m = doualaNow.getUTCMonth();
    const d = doualaNow.getUTCDate();

    const startOfDayUtc = new Date(Date.UTC(y, m, d, 0, 0, 0) - 3600 * 1000);
    const startOfMonthUtc = new Date(Date.UTC(y, m, 1, 0, 0, 0) - 3600 * 1000);

    const [
      todaySales,
      monthSales,
      products,
      stockSums,
      pendingOrders,
      pendingExpenses,
      customerBalances,
    ] = await Promise.all([
      prisma.sale.findMany({
        where: { status: 'ok', occurredAt: { gte: startOfDayUtc } },
        select: { total: true },
      }),
      prisma.sale.findMany({
        where: { status: 'ok', occurredAt: { gte: startOfMonthUtc } },
        include: { lines: true },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: { id: true, name: true, avgCost: true, minStock: true },
      }),
      prisma.stockMovement.groupBy({
        by: ['productId'],
        _sum: { qty: true },
      }),
      prisma.purchaseOrder.count({ where: { status: 'ordered' } }),
      prisma.expense.count({ where: { status: 'pending' } }),
      prisma.customerLedger.groupBy({
        by: ['customerId'],
        _sum: { amount: true },
      }),
    ]);

    const todayRevenue = todaySales.reduce((sum, s) => sum + s.total, 0n);
    const monthRevenue = monthSales.reduce((sum, s) => sum + s.total, 0n);

    let monthMargin = 0n;
    const productStats = new Map<string, { name: string; qty: number; margin: bigint }>();

    for (const s of monthSales) {
      let saleCost = 0n;
      for (const l of s.lines) {
        const lineCost = l.unitCost * BigInt(l.qty * l.unitsPer);
        const lineRev = l.unitPrice * BigInt(l.qty);
        saleCost += lineCost;

        const pid = l.productId.toString();
        const prev = productStats.get(pid) || {
          name: l.nameSnapshot,
          qty: 0,
          margin: 0n,
        };
        prev.qty += l.qty * l.unitsPer;
        prev.margin += lineRev - lineCost;
        productStats.set(pid, prev);
      }
      monthMargin += s.total - saleCost;
    }

    const stockMap = new Map(stockSums.map((s) => [s.productId, Number(s._sum.qty || 0)]));
    let stockValue = 0n;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const p of products) {
      const qty = stockMap.get(p.id) || 0;
      const min = p.minStock ?? 2;
      if (qty > 0) {
        stockValue += BigInt(qty) * p.avgCost;
      }
      if (qty <= 0) {
        outOfStockCount++;
      } else if (qty <= min) {
        lowStockCount++;
      }
    }

    let customerDebts = 0n;
    let customerCredits = 0n;
    for (const b of customerBalances) {
      const amt = BigInt(b._sum.amount || 0n);
      if (amt < 0n) customerDebts += -amt;
      else if (amt > 0n) customerCredits += amt;
    }

    const topProducts = Array.from(productStats.entries())
      .map(([productId, st]) => ({
        productId,
        name: st.name,
        qty: st.qty,
        margin: st.margin.toString(),
      }))
      .sort((a, b) => Number(BigInt(b.margin) - BigInt(a.margin)))
      .slice(0, 5);

    res.json({
      data: {
        todayRevenue: todayRevenue.toString(),
        todayTickets: todaySales.length,
        monthRevenue: monthRevenue.toString(),
        monthMargin: monthMargin.toString(),
        stockValue: stockValue.toString(),
        lowStockCount,
        outOfStockCount,
        pendingOrders,
        pendingExpenses,
        customerDebts: customerDebts.toString(),
        customerCredits: customerCredits.toString(),
        topProducts,
      },
    });
  })
);

export default router;
