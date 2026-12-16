import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { offlineDb, flushOutbox } from '../services/offlineDb';

export function useOfflineSync() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshCounts = useCallback(async () => {
    const [pending, errors] = await Promise.all([
      offlineDb.outbox.where('status').equals('pending').count(),
      offlineDb.outbox.where('status').equals('error').count(),
    ]);
    setPendingCount(pending);
    setErrorCount(errors);
  }, []);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine || isSyncing) return;
    setIsSyncing(true);
    try {
      const { synced, failed } = await flushOutbox();
      if (synced > 0) {
        toast.success(`${synced} opération(s) synchronisée(s)`);
        queryClient.invalidateQueries();
      }
      if (failed > 0) {
        toast.error(`${failed} opération(s) en erreur lors de la synchronisation`);
      }
    } finally {
      setIsSyncing(false);
      await refreshCounts();
    }
  }, [isSyncing, queryClient, refreshCounts]);

  useEffect(() => {
    refreshCounts();
    const interval = setInterval(refreshCounts, 5000);

    const handleOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
      toast.warning('Mode hors-ligne activé');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshCounts, syncNow]);

  return {
    isOnline,
    pendingCount,
    errorCount,
    totalQueued: pendingCount + errorCount,
    isSyncing,
    syncNow,
    refreshCounts,
  };
}
