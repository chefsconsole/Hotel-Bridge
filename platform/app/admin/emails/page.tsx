import Link from 'next/link';
import { Empty, PageHeader, Pill } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/forms';
import { testEmailAction } from '@/app/actions/admin';
import { getDb } from '@/lib/db';
import { formatDateTime } from '@/lib/domain/dates';
import { requireStaff } from '@/lib/session';
import { countEmails, emailConfigured, emailFacets, listEmails } from '@/lib/services/email';

export const metadata = { title: 'Emails' };

type SP = { q?: string; status?: string; kind?: string };

const CAP = 200;

export default async function EmailsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const filter = { q: sp.q, status: sp.status, kind: sp.kind || undefined };
  const db = await getDb();
  const [rows, facets, total] = await Promise.all([
    listEmails(db, { ...filter, limit: CAP }),
    emailFacets(db),
    countEmails(db, filter),
  ]);
  const filtered = !!(sp.q || (sp.status && sp.status !== 'all') || sp.kind);
  const cfg = emailConfigured();
  const qs = (patch: Partial<SP>) => {
    const next = { ...sp, ...patch };
    const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return '/admin/emails' + (q ? `?${q}` : '');
  };
  const pill = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-[0.82rem] ${on ? 'bg-ink text-paper' : 'bg-surface text-muted ring-1 ring-line hover:text-ink'}`;
  const STATUS: [string, string][] = [['all', 'All'], ['sent', 'Sent'], ['failed', 'Failed'], ['not_configured', 'Not sent'], ['sent_elsewhere', 'Sent outside portal']];
  return (
    <>
      <PageHeader eyebrow="Governance" title="Emails" description="Every email the system tried to send, and what really happened. Nothing counts as sent unless the email provider accepted it." />
      <p className={`mb-6 rounded-[var(--radius-md)] px-4 py-3 text-[0.88rem] ${cfg.ok ? 'bg-positive-bg text-positive' : 'bg-pending-bg text-pending'}`}>
        {cfg.ok ? 'Email is connected — messages go out through Resend.' : `Email is not sending: ${cfg.reason}. Messages are recorded here so they can be sent by hand.`}
      </p>
      <ActionForm action={testEmailAction} className="mb-6 flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" variant="secondary" pendingLabel="Sending…">Send test email</SubmitButton>
        <span className="text-[0.82rem] text-muted">Sends a short test to HotelBridge&apos;s own inbox.</span>
      </ActionForm>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS.map(([k, l]) => {
            const n = k === 'all' ? null : facets.statuses.find((s) => s.v === k)?.n ?? 0;
            return <Link key={k} href={qs({ status: k })} className={pill((sp.status ?? 'all') === k)}>{l}{n != null && ` (${n})`}</Link>;
          })}
        </div>
        <form className="flex flex-wrap gap-2">
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
          <select name="kind" defaultValue={sp.kind ?? ''} className="field !w-auto max-w-52 py-2 text-[0.85rem]">
            <option value="">Any type</option>
            {facets.kinds.map((k) => <option key={k.v} value={k.v}>{k.v.replace(/_/g, ' ')} ({k.n})</option>)}
          </select>
          <input name="q" defaultValue={sp.q} placeholder="Recipient or subject" className="field !w-52 py-2 text-[0.85rem]" />
          <button className="rounded-[var(--radius-sm)] bg-ink px-4 text-[0.85rem] text-paper">Search</button>
          {filtered && <Link href="/admin/emails" className="self-center text-[0.82rem] text-muted underline hover:text-ink">Clear</Link>}
        </form>
      </div>

      <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
        {rows.length === 0 ? <Empty title={filtered ? 'No email matches that' : 'No emails yet'} /> : (
          <table className="table">
            <thead><tr><th>When</th><th>To</th><th>Subject</th><th>Type</th><th>Status</th></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id}>
                <td className="text-[0.8rem] whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                <td className="text-[0.85rem]">{m.toName}<p className="text-[0.75rem] text-faint">{m.toEmail}</p></td>
                <td className="max-w-md text-[0.85rem]">
                  <details><summary className="cursor-pointer">{m.subject}</summary><pre className="mt-2 max-h-72 overflow-auto rounded bg-mist p-3 text-[0.75rem] whitespace-pre-wrap">{m.body}</pre></details>
                </td>
                <td className="text-[0.8rem]">{m.kind.replace('_', ' ')}</td>
                <td><Pill tone={m.status === 'sent' ? 'positive' : m.status === 'failed' ? 'negative' : 'pending'}>{m.status === 'not_configured' ? 'Not sent' : m.status === 'sent_elsewhere' ? 'Sent outside portal' : m.status}</Pill>{m.error && <p className="mt-1 max-w-48 text-[0.72rem] text-faint">{m.error}</p>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      {rows.length > 0 && (
        <p className="mt-3 text-[0.78rem] text-faint">
          {total > CAP ? `Showing the latest ${rows.length} of ${total}. Narrow it with the filters above.` : `${total} email${total === 1 ? '' : 's'}${filtered ? ' match' : ''}.`}
        </p>
      )}
    </>
  );
}
