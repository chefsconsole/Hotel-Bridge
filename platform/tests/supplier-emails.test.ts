import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@/lib/db';
import { addDays } from '@/lib/domain/dates';
import { listEmails } from '@/lib/services/email';
import { createEnquiry } from '@/lib/services/groups';
import { parseRecipients, sendSupplierEmails } from '@/lib/services/supplier-emails';
import { setup, type Fixture } from './helpers';

let f: Fixture;
let calls: { to: string[]; text: string; html: string; reply_to: string; key: string }[];
let refuse: string | null;

beforeEach(async () => {
  f = await setup();
  calls = [];
  refuse = null;
  vi.stubEnv('RESEND_API_KEY', 'test'); vi.stubEnv('EMAIL_FROM', 'hb@test'); vi.stubEnv('EMAIL_ALLOW_NONPROD', '1');
  vi.stubGlobal('fetch', async (_: string, init: { body: string; headers: Record<string, string> }) => {
    const b = JSON.parse(init.body);
    if (b.to[0] === refuse) return new Response(JSON.stringify({ message: 'Bad address' }), { status: 422 });
    calls.push({ ...b, key: init.headers['Idempotency-Key'] });
    return new Response(JSON.stringify({ id: `m${calls.length}` }), { status: 200 });
  });
});
afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await f?.close(); });

const msg = { subject: 'Net rate request', body: 'Dear {name} team,\n\nPlease send your net package rate.' };

describe('supplier emails', () => {
  it('reads the usual ways of writing an address, once each', () => {
    expect(parseRecipients('One Travel <A@one.test>\nTwo DMC, b@two.test\n\nc@three.test\na@one.test')).toEqual([
      { name: 'One Travel', email: 'a@one.test' }, { name: 'Two DMC', email: 'b@two.test' }, { name: null, email: 'c@three.test' },
    ]);
    expect(() => parseRecipients('One Travel')).toThrow(/Can’t read/);
    expect(() => parseRecipients('a@one.test, b@two.test')).toThrow(/one email address per line/);
  });

  it('sends each supplier a separate email and logs what happened', async () => {
    refuse = 'b@two.test';
    const r = await sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>\nTwo <b@two.test>' });
    expect(r).toEqual({ sent: ['a@one.test'], notSent: ['b@two.test'], recorded: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ to: ['a@one.test'], reply_to: 'info@hotelbridge.co' });
    expect(calls[0].text).toContain('Dear One team');
    expect(calls[0].html).not.toContain('No middleman');
    expect(calls[0].key).toMatch(/^[0-9a-f]{64}$/);
    expect((await listEmails(f.db, { kind: 'supplier_email' })).map((m) => m.status).sort()).toEqual(['failed', 'sent']);
  });

  it('stops the whole batch when one supplier was emailed recently, unless told to repeat', async () => {
    await sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>' });
    await expect(sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <A@one.test>\nTwo <b@two.test>' })).rejects.toThrow(/Nothing was sent[\s\S]*a@one\.test/);
    expect(calls).toHaveLength(1);
    await sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>', allowRepeat: true });
    expect(calls).toHaveLength(2);
  });

  it('records mail sent elsewhere without sending, and counts it as contact', async () => {
    const r = await sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>', sentElsewhereOn: f.today });
    expect(r.recorded).toEqual(['a@one.test']);
    expect(calls).toHaveLength(0);
    expect((await listEmails(f.db, { kind: 'supplier_email' }))[0]).toMatchObject({ status: 'sent_elsewhere', provider: null });
    await expect(sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>' })).rejects.toThrow(/emailed recently/);
    await expect(sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>', sentElsewhereOn: addDays(f.today, 1) })).rejects.toThrow(/today or earlier/);
  });

  it('counts a Group Desk request as contact', async () => {
    const e = await createEnquiry(f.db, f.A, {
      groupName: 'Phuket package', groupType: 'wedding', totalPax: 40, rooms: { single: 0, double: 20, twin: 0, triple: 0 },
      legs: [{ city: 'Phuket', checkIn: addDays(f.today, 60), checkOut: addDays(f.today, 63) }],
      currency: 'EUR', coachParking: false, mealPlan: 'BB', quoteNeededBy: addDays(f.today, 10),
    });
    await f.db.insert(schema.groupHotelRequests).values({ enquiryId: e.id, hotelName: 'One', hotelEmail: 'A@one.test', city: 'Phuket', subject: 'Package rate', body: 'x', status: 'sent', sentAt: new Date() });
    calls = [];
    await expect(sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'One <a@one.test>' })).rejects.toThrow(/Package rate/);
    expect(calls).toHaveLength(0);
  });

  it('is for HotelBridge staff only, and needs a name when the message uses one', async () => {
    await expect(sendSupplierEmails(f.db, f.A, { ...msg, recipients: 'One <a@one.test>' })).rejects.toThrow();
    await expect(sendSupplierEmails(f.db, f.ADMIN, { ...msg, recipients: 'a@one.test' })).rejects.toThrow(/no name/);
    expect(calls).toHaveLength(0);
  });
});
