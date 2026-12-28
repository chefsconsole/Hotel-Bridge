import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { Empty, PageHeader, Panel, Pill } from '@/components/ui';
import { supplierEmailAction } from '@/app/actions/admin';
import { getDb } from '@/lib/db';
import { SUPPORT_EMAIL } from '@/lib/config';
import { formatDate, todayIso } from '@/lib/domain/dates';
import { requireStaff } from '@/lib/session';
import { emailConfigured, listEmails } from '@/lib/services/email';
import { MAX_RECIPIENTS, REPEAT_DAYS, SUPPLIER_KIND } from '@/lib/services/supplier-emails';

export const metadata = { title: 'Supplier emails' };

const STATUS: Record<string, { label: string; tone: 'positive' | 'negative' | 'pending' | 'neutral' }> = {
  sent: { label: 'Sent', tone: 'positive' }, failed: { label: 'Failed', tone: 'negative' },
  not_configured: { label: 'Not sent', tone: 'pending' }, sent_elsewhere: { label: 'Sent outside portal', tone: 'neutral' },
};

export default async function SupplierEmailsPage() {
  const { user } = await requireStaff();
  const rows = await listEmails(await getDb(), { kind: SUPPLIER_KIND, limit: 100 });
  const cfg = emailConfigured();
  return (
    <>
      <PageHeader eyebrow="Operations" title="Supplier emails" description={`Write to DMCs and operators from HotelBridge. Each one gets a separate email and can’t see who else was asked. Replies go to ${SUPPORT_EMAIL}.`} />
      {!cfg.ok && <p className="mb-6 rounded-[var(--radius-md)] bg-pending-bg px-4 py-3 text-[0.88rem] text-pending">Email is not sending: {cfg.reason}. Messages are only recorded.</p>}

      <Panel title="New email" className="mb-8">
        <ActionForm action={supplierEmailAction} className="grid gap-4">
          <Field label="Suppliers" required hint={`One per line, up to ${MAX_RECIPIENTS}: Company name <name@company.com>`}>
            <textarea name="recipients" rows={4} required className="field" placeholder="Company name <name@company.com>" />
          </Field>
          <Field label="Subject" required><input name="subject" required maxLength={200} className="field" /></Field>
          <Field label="Message" required hint="{name} becomes each supplier’s name. Leave out the client’s name, their price and our margin.">
            <textarea name="body" rows={14} required className="field" defaultValue={`Dear {name} team,\n\n\n\nKind regards,\n${user.name}\nHotelBridge`} />
          </Field>
          <label className="flex items-center gap-2 text-[0.88rem]"><input type="checkbox" name="allowRepeat" /> Email them again, even if they were emailed in the last {REPEAT_DAYS} days</label>
          <div><SubmitButton name="op" value="send" pendingLabel="Sending…" confirm="Send this email to every supplier listed?">Send emails</SubmitButton></div>
          <details className="border-t border-line pt-4">
            <summary className="cursor-pointer text-[0.88rem] font-medium">Already sent this from Gmail?</summary>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Field label="Sent on"><input name="sentElsewhereOn" type="date" max={todayIso()} defaultValue={todayIso()} className="field num" /></Field>
              <SubmitButton name="op" value="record" variant="secondary" pendingLabel="Recording…">Record without sending</SubmitButton>
            </div>
            <p className="mt-2 text-[0.78rem] text-faint">Keeps the list below complete, so nobody emails the same supplier twice.</p>
          </details>
        </ActionForm>
      </Panel>

      <Panel title="Recent supplier emails" padded={false}>
        {rows.length === 0 ? <Empty title="No supplier emails yet" /> : (
          <table className="table">
            <thead><tr><th>Date</th><th>Supplier</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id}>
                <td className="text-[0.82rem] whitespace-nowrap">{formatDate(m.sentAt ?? m.createdAt)}</td>
                <td className="text-[0.85rem]">{m.toName}<p className="text-[0.75rem] text-faint">{m.toEmail}</p></td>
                <td className="max-w-md text-[0.85rem]"><details><summary className="cursor-pointer">{m.subject}</summary><pre className="mt-2 max-h-72 overflow-auto rounded bg-mist p-3 text-[0.75rem] whitespace-pre-wrap">{m.body}</pre></details></td>
                <td><Pill tone={STATUS[m.status]?.tone ?? 'neutral'}>{STATUS[m.status]?.label ?? m.status}</Pill>{m.error && <p className="mt-1 max-w-48 text-[0.72rem] text-faint">{m.error}</p>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
