import Link from 'next/link';
import { Empty, PageHeader, Panel } from '@/components/ui';
import { getDb } from '@/lib/db';
import { formatDateTime } from '@/lib/domain/dates';
import { requireStaff } from '@/lib/session';
import { auditFacets, countAudit, listAudit } from '@/lib/services/audit';

export const metadata = { title: 'Audit log' };

type SP = { q?: string; action?: string; entity?: string };

const CAP = 200;

export default async function Audit({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const filter = { q: sp.q, action: sp.action || undefined, entity: sp.entity || undefined };
  const db = await getDb();
  const [rows, facets, total] = await Promise.all([
    listAudit(db, { ...filter, limit: CAP }),
    auditFacets(db),
    countAudit(db, filter),
  ]);
  const filtered = !!(sp.q || sp.action || sp.entity);

  return (
    <>
      <PageHeader eyebrow="Governance" title="Audit log"
        description="Every commercial and account change, who made it and when. Nothing here is editable — it is the record." />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-[0.85rem] text-muted">
          {total > CAP ? `${total} entries match — showing the latest ${rows.length}.` : `${total} entr${total === 1 ? 'y' : 'ies'}${filtered ? ' match' : ''}.`}
        </p>
        <form className="flex flex-wrap gap-2">
          <select name="entity" defaultValue={sp.entity ?? ''} className="field !w-auto max-w-44 py-2 text-[0.85rem]">
            <option value="">Anything</option>
            {facets.entities.map((e) => <option key={e.v} value={e.v}>{e.v} ({e.n})</option>)}
          </select>
          <select name="action" defaultValue={sp.action ?? ''} className="field !w-auto max-w-56 py-2 text-[0.85rem]">
            <option value="">Any action</option>
            {facets.actions.map((a) => <option key={a.v} value={a.v}>{a.v} ({a.n})</option>)}
          </select>
          <input name="q" defaultValue={sp.q} placeholder="Who, what, or any detail" className="field !w-56 py-2 text-[0.85rem]" />
          <button className="rounded-[var(--radius-sm)] bg-ink px-4 text-[0.85rem] text-paper">Search</button>
          {filtered && <Link href="/admin/audit" className="self-center text-[0.82rem] text-muted underline hover:text-ink">Clear</Link>}
        </form>
      </div>

      <Panel padded={false}>
        {rows.length === 0 ? (
          <Empty title="Nothing matches that">Try a shorter search, or clear the filters.</Empty>
        ) : (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td className="text-[0.8rem] whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td className="text-[0.85rem]">{r.actorLabel}</td>
                <td className="font-medium">{r.action}</td>
                <td className="text-[0.8rem]">{r.entity}</td>
                <td className="max-w-md truncate font-mono text-[0.72rem] text-muted" title={JSON.stringify(r.detail)}>{r.detail ? JSON.stringify(r.detail) : ''}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
    </>
  );
}
