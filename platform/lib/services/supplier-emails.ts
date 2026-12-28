/* ------------------------------------------------------------------ *
 * Emails to suppliers that are not hotels in the catalogue: DMCs, ground
 * operators, transfer companies. Staff write the message; each supplier
 * gets a separate email, so none of them sees who else was asked. Replies
 * go to the HotelBridge inbox, not to the portal.
 *
 * Two rules keep this safe:
 *  - A supplier written to in the last REPEAT_DAYS days is never emailed
 *    again unless the sender says so. One such supplier stops the whole
 *    batch, so nothing goes out half-checked.
 *  - Mail sent outside the portal (from Gmail, say) can be recorded, so the
 *    rule covers it too. It is stored as "sent_elsewhere", never as "sent".
 * ------------------------------------------------------------------ */
import { createHash } from 'node:crypto';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type DB } from '@/lib/db';
import { SUPPORT_EMAIL } from '@/lib/config';
import { addDays, formatDate, isIsoDate, todayIso } from '@/lib/domain/dates';
import { requireStaff, type Actor } from './actor';
import { audit } from './audit';
import { sendEmail } from './email';
import { AppError } from './errors';

const { outboundEmails, groupHotelRequests } = schema;

export const SUPPLIER_KIND = 'supplier_email';
export const MAX_RECIPIENTS = 15;
export const REPEAT_DAYS = 14;
/** The email provider limits requests per second; leave a gap between sends. */
const SEND_GAP_MS = 600;

export type Recipient = { name: string | null; email: string };

/** One supplier per line: "Name <email>", "Name, email" or just the email. */
export function parseRecipients(text: string): Recipient[] {
  const found = new Map<string, Recipient>();
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(?:(.*?)[\s,;]*)?<?([^\s<>,;]+@[^\s<>,;]+)>?$/);
    const email = m?.[2].toLowerCase();
    if (!m || !email || !z.email().safeParse(email).success) throw new AppError(`Can’t read this line: “${line}”. Write one supplier per line, like: Company name <name@company.com>`);
    const name = m[1]?.trim() || null;
    if (name?.includes('@')) throw new AppError(`Put one email address per line: “${line}”`);
    if (!found.has(email)) found.set(email, { name, email });
  }
  return [...found.values()];
}

export const supplierEmailSchema = z.object({
  recipients: z.string().trim().min(1, 'Add at least one supplier'),
  subject: z.string().trim().min(3, 'Write a subject').max(200).refine((s) => !/[\r\n]/.test(s), 'The subject must be one line'),
  body: z.string().trim().min(20, 'Write the message').max(10_000),
  allowRepeat: z.boolean().default(false),
  /** Set when the email already went out from somewhere else: record it, send nothing. */
  sentElsewhereOn: z.string().refine((v) => isIsoDate(v) && v <= todayIso(), 'Choose the day it was sent, today or earlier').nullable().default(null),
});

const fill = (body: string, r: Recipient) => body.replaceAll('{name}', () => r.name ?? '');

/** The last email each address got since a date: sent here, recorded here, or sent as a Group Desk request. */
async function lastContact(db: DB, emails: string[], since: string) {
  const from = new Date(`${since}T00:00:00Z`);
  const [mails, requests] = await Promise.all([
    db.select({ email: outboundEmails.toEmail, subject: outboundEmails.subject, sentAt: outboundEmails.sentAt }).from(outboundEmails).where(and(
      inArray(sql`lower(${outboundEmails.toEmail})`, emails), eq(outboundEmails.kind, SUPPLIER_KIND),
      inArray(outboundEmails.status, ['sent', 'sent_elsewhere']), gte(outboundEmails.sentAt, from),
    )),
    db.select({ email: groupHotelRequests.hotelEmail, subject: groupHotelRequests.subject, sentAt: groupHotelRequests.sentAt }).from(groupHotelRequests).where(and(
      inArray(sql`lower(${groupHotelRequests.hotelEmail})`, emails), gte(groupHotelRequests.sentAt, from),
    )),
  ]);
  const last = new Map<string, { subject: string; sentAt: Date }>();
  for (const { email, subject, sentAt } of [...mails, ...requests]) {
    if (!email || !sentAt) continue;
    const seen = last.get(email.toLowerCase());
    if (!seen || seen.sentAt < sentAt) last.set(email.toLowerCase(), { subject, sentAt });
  }
  return last;
}

export type SupplierSendResult = { sent: string[]; notSent: string[]; recorded: string[] };

export async function sendSupplierEmails(db: DB, actor: Actor, input: z.input<typeof supplierEmailSchema>): Promise<SupplierSendResult> {
  requireStaff(actor, ['admin', 'ops', 'sales']);
  const v = supplierEmailSchema.parse(input);
  const to = parseRecipients(v.recipients);
  if (to.length > MAX_RECIPIENTS) throw new AppError(`At most ${MAX_RECIPIENTS} suppliers at a time`);
  if (v.body.includes('{name}')) {
    const unnamed = to.filter((r) => !r.name).map((r) => r.email);
    if (unnamed.length) throw new AppError(`The message uses {name}, but these have no name: ${unnamed.join(', ')}`);
  }

  const result: SupplierSendResult = { sent: [], notSent: [], recorded: [] };

  if (v.sentElsewhereOn) {
    await db.insert(outboundEmails).values(to.map((r) => ({
      toEmail: r.email, toName: r.name, subject: v.subject, body: fill(v.body, r), kind: SUPPLIER_KIND,
      status: 'sent_elsewhere', sentAt: new Date(`${v.sentElsewhereOn}T12:00:00Z`),
    })));
    result.recorded = to.map((r) => r.email);
  } else {
    if (!v.allowRepeat) {
      const last = await lastContact(db, to.map((r) => r.email), addDays(todayIso(), -REPEAT_DAYS));
      if (last.size) {
        throw new AppError([
          'Nothing was sent. These suppliers were emailed recently:',
          ...[...last].map(([email, m]) => `${email}: “${m.subject}”, ${formatDate(m.sentAt)}`),
          'Remove them, or tick “Email them again” if you mean to.',
        ].join('\n'));
      }
    }
    for (const [i, r] of to.entries()) {
      if (i > 0) await new Promise((ok) => setTimeout(ok, SEND_GAP_MS));
      const body = fill(v.body, r);
      const mail = await sendEmail(db, {
        to: r.email, toName: r.name, subject: v.subject, body, kind: SUPPLIER_KIND, replyTo: SUPPORT_EMAIL, tagline: false,
        // The same message to the same supplier goes out once, even if two people press Send together.
        idempotencyKey: createHash('sha256').update([r.email, v.subject, body].join('\n')).digest('hex'),
      });
      (mail.status === 'sent' ? result.sent : result.notSent).push(r.email);
    }
  }
  await audit(db, actor, v.sentElsewhereOn ? 'supplier_email.recorded' : 'supplier_email.sent', 'outbound_email', null, { subject: v.subject, ...result });
  return result;
}
