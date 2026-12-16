import Dexie, { Table } from 'dexie';
import { api } from './api';

export interface CachedProduct {
  id: string;
  data: any;
  updatedAt: number;
}

export interface CachedCustomer {
  id: string;
  data: any;
  updatedAt: number;
}

export type OutboxType = 'sale' | 'deposit' | 'closure';
export type OutboxStatus = 'pending' | 'syncing' | 'error' | 'synced';

export interface LocalOutboxItem {
  id: string;
  type: OutboxType;
  payload: any;
  targetId?: string; // ex: customerId pour deposit
  userId: number;
  deviceId: string;
  timestamp: number;
  status: OutboxStatus;
  error?: string;
  retryCount: number;
}

class IceCaskOfflineDB extends Dexie {
  products!: Table<CachedProduct, string>;
  customers!: Table<CachedCustomer, string>;
  outbox!: Table<LocalOutboxItem, string>;

  constructor() {
    super('icecask-offline');
    this.version(1).stores({
      products: 'id, updatedAt',
      customers: 'id, updatedAt',
      outbox: 'id, type, status, timestamp',
    });
  }
}

export const offlineDb = new IceCaskOfflineDB();

export async function cacheProducts(items: any[]): Promise<void> {
  const now = Date.now();
  await offlineDb.products.bulkPut(
    items.map((p) => ({ id: String(p.id), data: p, updatedAt: now }))
  );
}

export async function getCachedProducts(): Promise<any[]> {
  const rows = await offlineDb.products.toArray();
  return rows.map((r) => r.data);
}

export async function cacheCustomers(items: any[]): Promise<void> {
  const now = Date.now();
  await offlineDb.customers.bulkPut(
    items.map((c) => ({ id: String(c.id), data: c, updatedAt: now }))
  );
}

export async function getCachedCustomers(): Promise<any[]> {
  const rows = await offlineDb.customers.toArray();
  return rows.map((r) => r.data);
}

export async function enqueueOutbox(
  type: OutboxType,
  payload: any,
  userId: number,
  deviceId: string,
  targetId?: string
): Promise<LocalOutboxItem> {
  const item: LocalOutboxItem = {
    id: payload.clientUuid || crypto.randomUUID(),
    type,
    payload,
    targetId,
    userId,
    deviceId,
    timestamp: Date.now(),
    status: 'pending',
    retryCount: 0,
  };
  await offlineDb.outbox.put(item);
  return item;
}

export async function flushOutbox(): Promise<{ synced: number; failed: number }> {
  const pending = await offlineDb.outbox
    .where('status')
    .anyOf(['pending', 'error'])
    .sortBy('timestamp');

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    await offlineDb.outbox.update(item.id, { status: 'syncing' });
    try {
      if (item.type === 'sale') {
        await api.createSale(item.payload);
      } else if (item.type === 'deposit' && item.targetId) {
        await api.depositCustomer(item.targetId, item.payload);
      } else if (item.type === 'closure') {
        await api.closeCash(item.payload);
      }
      await offlineDb.outbox.update(item.id, { status: 'synced', error: undefined });
      synced++;
    } catch (err: any) {
      await offlineDb.outbox.update(item.id, {
        status: 'error',
        error: err?.message || 'Erreur synchronisation',
        retryCount: item.retryCount + 1,
      });
      failed++;
    }
  }

  return { synced, failed };
}
