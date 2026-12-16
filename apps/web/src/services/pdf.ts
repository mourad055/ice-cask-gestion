import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatFCFA, formatDateFR, formatDateTimeFR, getDeviceId } from '../utils/cn';

export interface PdfEditorInfo {
  name: string;
  role: string;
}

interface ShopPdfConfig {
  name: string;
  slogan: string;
  address: string;
  phone: string;
  email: string;
  niu: string;
  rccm: string;
  invoiceNote: string;
  ticketNote: string;
}

const DEFAULT_SHOP: ShopPdfConfig = {
  name: 'Ice & Cask',
  slogan: 'Terroirs d’exception · Vins · Champagnes · Spiritueux',
  address: '',
  phone: '',
  email: '',
  niu: '',
  rccm: '',
  invoiceNote: '',
  ticketNote: 'Merci de votre visite !',
};

function getShopConfig(): ShopPdfConfig {
  try {
    const raw = localStorage.getItem('icecask_shop_info');
    if (!raw) return DEFAULT_SHOP;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SHOP, ...parsed };
  } catch {
    return DEFAULT_SHOP;
  }
}

const imageCache: Record<string, string> = {};

async function loadBrandDataUrl(path: string): Promise<string | null> {
  if (imageCache[path]) return imageCache[path];
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });
    imageCache[path] = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Convertit un entier positif en toutes lettres (français, FCFA).
 */
export function numberToFrenchWords(num: number): string {
  const n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'zéro';

  const units = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
  const teens = ['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

  function under100(x: number): string {
    if (x < 10) return units[x] ?? '';
    if (x < 20) return teens[x - 10] ?? '';
    const t = Math.floor(x / 10);
    const u = x % 10;
    if (t === 7 || t === 9) {
      const base = tens[t] ?? '';
      const rem = 10 + u;
      if (rem === 11 && t === 7) return `${base} et onze`;
      return `${base}-${teens[rem - 10] ?? ''}`;
    }
    if (u === 0) return t === 8 ? 'quatre-vingts' : (tens[t] ?? '');
    if (u === 1 && t !== 8) return `${tens[t] ?? ''} et un`;
    return `${tens[t] ?? ''}-${units[u] ?? ''}`;
  }

  function under1000(x: number): string {
    const h = Math.floor(x / 100);
    const rem = x % 100;
    let res = '';
    if (h === 1) res = 'cent';
    else if (h > 1) res = `${units[h]} cent${rem === 0 ? 's' : ''}`;
    if (rem > 0) res = res ? `${res} ${under100(rem)}` : under100(rem);
    return res;
  }

  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;

  if (billions > 0) parts.push(`${under1000(billions)} milliard${billions > 1 ? 's' : ''}`);
  if (millions > 0) parts.push(`${under1000(millions)} million${millions > 1 ? 's' : ''}`);
  if (thousands > 0) parts.push(thousands === 1 ? 'mille' : `${under1000(thousands)} mille`);
  if (rest > 0) parts.push(under1000(rest));

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

async function addHeaderAndFooter(doc: jsPDF, title: string, editor: PdfEditorInfo): Promise<number> {
  const shop = getShopConfig();
  const logoData = await loadBrandDataUrl('/brand/logo.jpg');

  if (logoData) {
    doc.addImage(logoData, 'JPEG', 14, 10, 52, 52 * 0.268);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(26, 26, 26);
    doc.text(shop.name.toUpperCase(), 14, 18);
  }

  let infoY = logoData ? 28 : 24;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(95, 95, 95);
  doc.text(shop.slogan || 'Terroirs d’exception', 14, infoY);
  infoY += 4;

  const contactBits = [shop.address, shop.phone, shop.email].filter(Boolean);
  if (contactBits.length > 0) {
    doc.text(contactBits.join(' · '), 14, infoY);
    infoY += 4;
  }

  const legalBits = [
    shop.niu ? `NIU : ${shop.niu}` : '',
    shop.rccm ? `RCCM : ${shop.rccm}` : '',
  ].filter(Boolean);
  if (legalBits.length > 0) {
    doc.text(legalBits.join(' · '), 14, infoY);
    infoY += 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(169, 130, 54);
  doc.text(title, 196, 17, { align: 'right' });

  const dividerY = Math.max(infoY + 2, 32);
  doc.setDrawColor(220, 220, 220);
  doc.line(14, dividerY, 196, dividerY);

  // Pied de page
  const pageHeight = doc.internal.pageSize.getHeight();
  const now = new Date();
  const dateStr = formatDateFR(now);
  const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const deviceId = getDeviceId().slice(0, 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  doc.text(
    `Document édité par ${editor.name} (${editor.role}) le ${dateStr} à ${timeStr} · appareil ${deviceId}`,
    14,
    pageHeight - 10
  );

  return dividerY + 8;
}

/**
 * Facture A4 pour une vente
 */
export async function generateInvoicePDF(sale: any, editor: PdfEditorInfo) {
  const doc = new jsPDF();
  const shop = getShopConfig();
  const startY = await addHeaderAndFooter(doc, `FACTURE ${sale.number}`, editor);

  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Date : ${formatDateTimeFR(sale.occurredAt)}`, 14, startY);
  doc.text(`Vendeur : ${sale.user?.name || editor.name}`, 14, startY + 6);
  doc.text(`Règlement : ${String(sale.method).toUpperCase()}`, 14, startY + 12);

  if (sale.customer) {
    doc.text(`Client : ${sale.customer.name} (${sale.customer.cardCode})`, 196, startY, {
      align: 'right',
    });
  }

  autoTable(doc, {
    startY: startY + 20,
    head: [['Désignation', 'Qté', 'Prix unit.', 'Total']],
    body: (sale.lines || []).map((l: any) => [
      `${l.nameSnapshot}${l.soldAs === 'pack' ? ` (Colis ${l.unitsPer})` : ''}`,
      String(l.qty),
      formatFCFA(l.unitPrice),
      formatFCFA(Number(l.unitPrice) * l.qty),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [26, 26, 26] },
  });

  let finalY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : 120;

  doc.setFontSize(10);
  doc.text(`Sous-total : ${formatFCFA(sale.subtotal)}`, 196, finalY, { align: 'right' });
  if (Number(sale.customerDiscount) > 0) {
    finalY += 6;
    doc.text(`Remise fidélité : - ${formatFCFA(sale.customerDiscount)}`, 196, finalY, {
      align: 'right',
    });
  }
  if (Number(sale.extraDiscount) > 0) {
    finalY += 6;
    doc.text(`Remise exceptionnelle : - ${formatFCFA(sale.extraDiscount)}`, 196, finalY, {
      align: 'right',
    });
  }

  finalY += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`NET À PAYER : ${formatFCFA(sale.total)}`, 196, finalY, { align: 'right' });

  finalY += 10;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(70, 70, 70);
  const inWords = numberToFrenchWords(Number(sale.total));
  const amountLine = `Arrêtée la présente facture à la somme de : ${inWords} francs CFA.`;
  const wrapped = doc.splitTextToSize(amountLine, 180);
  doc.text(wrapped, 14, finalY);

  if (shop.invoiceNote) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 100, 100);
    doc.text(doc.splitTextToSize(shop.invoiceNote, 180), 14, finalY + wrapped.length * 5 + 4);
  }

  doc.save(`facture-${sale.number}.pdf`);
}

/**
 * Ticket thermique 80 mm pour une vente
 */
export async function generateTicket80mmPDF(sale: any, editor: PdfEditorInfo) {
  const shop = getShopConfig();
  const lines = sale.lines || [];
  const estimatedHeight = Math.max(125, 85 + lines.length * 9);
  const doc = new jsPDF({ unit: 'mm', format: [80, estimatedHeight] });

  const emblemBw = await loadBrandDataUrl('/brand/emblem_bw.png');
  let y = 6;

  if (emblemBw) {
    doc.addImage(emblemBw, 'PNG', 30.5, y, 19, 19);
    y += 22;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(shop.name.toUpperCase(), 40, y, { align: 'center' });
  y += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  if (shop.phone || shop.address) {
    const info = [shop.address, shop.phone].filter(Boolean).join(' · ');
    doc.text(doc.splitTextToSize(info, 72), 40, y, { align: 'center' });
    y += 5;
  }

  doc.line(4, y, 76, y);
  y += 4;

  doc.setFontSize(8);
  doc.text(`Ticket : ${sale.number}`, 4, y);
  y += 4;
  doc.text(`Date : ${formatDateTimeFR(sale.occurredAt)}`, 4, y);
  y += 4;
  doc.text(`Vendeur : ${sale.user?.name || editor.name}`, 4, y);
  y += 4;
  if (sale.customer) {
    doc.text(`Client : ${sale.customer.name} (${sale.customer.cardCode})`, 4, y);
    y += 4;
  }

  doc.line(4, y, 76, y);
  y += 4;

  for (const l of lines) {
    const label = `${l.nameSnapshot}${l.soldAs === 'pack' ? ` (x${l.unitsPer})` : ''}`;
    const lineTotal = formatFCFA(Number(l.unitPrice) * l.qty);
    doc.setFont('helvetica', 'bold');
    doc.text(doc.splitTextToSize(label, 52), 4, y);
    doc.text(lineTotal, 76, y, { align: 'right' });
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`${l.qty} × ${formatFCFA(l.unitPrice)}`, 6, y);
    y += 4.5;
    doc.setFontSize(8);
  }

  doc.line(4, y, 76, y);
  y += 4.5;

  if (Number(sale.customerDiscount) > 0 || Number(sale.extraDiscount) > 0) {
    doc.text('Sous-total', 4, y);
    doc.text(formatFCFA(sale.subtotal), 76, y, { align: 'right' });
    y += 4;
  }
  if (Number(sale.customerDiscount) > 0) {
    doc.text('Remise fidélité', 4, y);
    doc.text(`- ${formatFCFA(sale.customerDiscount)}`, 76, y, { align: 'right' });
    y += 4;
  }
  if (Number(sale.extraDiscount) > 0) {
    doc.text('Remise except.', 4, y);
    doc.text(`- ${formatFCFA(sale.extraDiscount)}`, 76, y, { align: 'right' });
    y += 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL', 4, y);
  doc.text(formatFCFA(sale.total), 76, y, { align: 'right' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Règlement : ${String(sale.method).toUpperCase()}`, 4, y);
  y += 6;

  doc.text(shop.ticketNote || 'Merci de votre visite !', 40, y, { align: 'center' });

  doc.save(`ticket-80mm-${sale.number}.pdf`);
}

/**
 * Relevé compte client A4
 */
export async function generateStatementPDF(statement: any, editor: PdfEditorInfo) {
  const doc = new jsPDF();
  const c = statement.customer;
  const startY = await addHeaderAndFooter(doc, `RELEVÉ CLIENT ${c.cardCode}`, editor);

  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Client : ${c.name}`, 14, startY);
  if (c.phone) doc.text(`Téléphone : ${c.phone}`, 14, startY + 6);
  doc.text(`Solde actuel : ${formatFCFA(statement.closingBalance)}`, 196, startY, { align: 'right' });

  autoTable(doc, {
    startY: startY + 14,
    head: [['Date', 'Type', 'Libellé', 'Montant', 'Solde']],
    body: (statement.entries || []).map((e: any) => [
      formatDateTimeFR(e.occurredAt),
      e.type,
      e.note || '—',
      formatFCFA(e.amount),
      formatFCFA(e.runningBalance),
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [26, 26, 26] },
  });

  doc.save(`releve-${c.cardCode}.pdf`);
}

/**
 * Bon de commande fournisseur A4
 */
export async function generateOrderPDF(order: any, editor: PdfEditorInfo) {
  const doc = new jsPDF();
  const startY = await addHeaderAndFooter(doc, `COMMANDE ${order.number}`, editor);

  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Fournisseur : ${order.supplier?.name || order.supplierName || '—'}`, 14, startY);
  doc.text(`Date : ${formatDateTimeFR(order.orderDate || order.createdAt)}`, 14, startY + 6);
  doc.text(`Statut : ${order.status}`, 196, startY, { align: 'right' });

  autoTable(doc, {
    startY: startY + 14,
    head: [['Produit', 'Qté commandée', 'Qté reçue', 'Coût unit.', 'Total']],
    body: (order.lines || []).map((l: any) => [
      l.product?.name || l.nameSnapshot || `Produit #${l.productId}`,
      String(l.qtyOrdered),
      String(l.qtyReceived ?? 0),
      formatFCFA(l.unitCost),
      formatFCFA(Number(l.unitCost) * Number(l.qtyOrdered)),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [26, 26, 26] },
  });

  const finalY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : 120;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`TOTAL COMMANDE : ${formatFCFA(order.totalOrdered ?? order.totalAmount)}`, 196, finalY, { align: 'right' });

  doc.save(`commande-${order.number}.pdf`);
}

/**
 * Pièce de dépense A4
 */
export async function generateExpensePDF(expense: any, editor: PdfEditorInfo) {
  const doc = new jsPDF();
  const startY = await addHeaderAndFooter(doc, `PIÈCE DE DÉPENSE #${expense.id}`, editor);

  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Date : ${formatDateTimeFR(expense.occurredAt || expense.createdAt)}`, 14, startY);
  doc.text(`Catégorie : ${expense.category?.name || '—'}`, 14, startY + 6);
  doc.text(`Mode : ${String(expense.method || '').toUpperCase()}`, 14, startY + 12);
  doc.text(`Statut : ${expense.status}`, 196, startY, { align: 'right' });

  autoTable(doc, {
    startY: startY + 20,
    head: [['Libellé / Description', 'Montant']],
    body: [[expense.note || expense.description || 'Dépense', formatFCFA(expense.amount)]],
    styles: { fontSize: 10 },
    headStyles: { fillColor: [26, 26, 26] },
  });

  const finalY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : 100;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.text(
    `Arrêtée la présente pièce de dépense à la somme de : ${numberToFrenchWords(Number(expense.amount))} francs CFA.`,
    14,
    finalY
  );

  doc.save(`depense-${expense.id}.pdf`);
}

/**
 * Clôture de caisse Z A4
 */
export async function generateClosurePDF(closure: any, editor: PdfEditorInfo) {
  const doc = new jsPDF();
  const startY = await addHeaderAndFooter(doc, `CLÔTURE ${closure.number}`, editor);

  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Vendeur : ${closure.user?.name || editor.name}`, 14, startY);
  doc.text(`Clôturée le : ${formatDateTimeFR(closure.closedAt)}`, 14, startY + 6);
  doc.text(
    `Période : ${closure.periodFrom ? formatDateTimeFR(closure.periodFrom) : 'Origine'} → ${formatDateTimeFR(closure.periodTo)}`,
    14,
    startY + 12
  );

  autoTable(doc, {
    startY: startY + 20,
    head: [['Indicateur', 'Valeur']],
    body: [
      ['Tickets validés', String(closure.ticketsCount)],
      ['Chiffre d’affaires', formatFCFA(closure.revenue)],
      ['Dépôts clients', formatFCFA(closure.depositsTotal)],
      ['Fond de caisse', formatFCFA(closure.floatAmount)],
      ['Espèces attendues', formatFCFA(closure.cashExpected)],
      ['Espèces comptées', formatFCFA(closure.cashCounted)],
      ['Écart constaté', formatFCFA(closure.variance)],
    ],
    styles: { fontSize: 9.5 },
    headStyles: { fillColor: [26, 26, 26] },
  });

  doc.save(`cloture-${closure.number}.pdf`);
}
