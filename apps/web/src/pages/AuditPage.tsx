import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '../services/api';
import { formatDateTimeFR } from '../utils/cn';
import { AUDIT_KINDS } from '@icecask/shared/constants';

export function AuditPage() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [hideNav, setHideNav] = useState(true);

  const { data: logsRes, isLoading } = useQuery({
    queryKey: ['audit', q, kind, hideNav],
    queryFn: () =>
      api.getAuditLogs({
        q: q || undefined,
        kind: kind || undefined,
        hideNav,
        pageSize: 100,
      }),
  });

  const logs = logsRes?.data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-cinzel text-2xl font-semibold text-black">Journal d'audit</h1>
        <p className="text-sm text-gray-500">Traçabilité complète des opérations (append-only)</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher par message, utilisateur ou entité..."
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        >
          <option value="">Tous les types</option>
          {AUDIT_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 px-2">
          <input
            type="checkbox"
            checked={hideNav}
            onChange={(e) => setHideNav(e.target.checked)}
          />
          Masquer navigation
        </label>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Chargement du journal...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-gray-500">Aucune entrée trouvée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-dark border-b border-gray-200 text-gray-700">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Utilisateur</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Entité</th>
                  <th className="px-4 py-3 font-medium">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map((l: any) => (
                  <tr key={l.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {formatDateTimeFR(l.at)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{l.userName || 'Système'}</span>
                      {l.role && <span className="ml-1 text-xs text-gray-400">({l.role})</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-gray-100 text-xs font-mono">
                        {l.kind}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {l.entity ? `${l.entity}${l.entityId ? ` #${l.entityId}` : ''}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-800">{l.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
