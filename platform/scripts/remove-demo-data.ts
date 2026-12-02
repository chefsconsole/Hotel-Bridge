/* Remove the demo data from the live database.
 *
 * "Demo data" is anything flagged is_sample, plus what hangs off it. Only the
 * demo agency is flagged in practice:
 *
 *   HotelBridge Demo Travels (HB-A0002) — 1 login, 4 best-rate requests,
 *   2 quotes, 14 searches, 3 group enquiries and their messages.
 *
 * It has NO bookings, invoices or ledger entries, which is what makes this
 * safe to delete at all: the ledger is append-only by database trigger, so a
 * demo agency that had ever been charged could not be removed this way and
 * would have to be retired instead. The script re-checks that rather than
 * trusting it, and refuses if money has appeared.
 *
 * Every FK into agencies is ON DELETE NO ACTION, so the order below is not
 * cosmetic — children first, or Postgres refuses. The group tables cascade
 * from group_enquiries, so their messages go with them.
 *
 * KEPT ON PURPOSE: the audit log. Those 11 rows are the record that this
 * agency existed and what was done with it, including this removal. Deleting
 * the evidence along with the data is how you end up unable to explain a gap.
 *
 * All of it runs in ONE transaction: it all goes, or nothing does.
 *
 *   npx tsx scripts/remove-demo-data.ts --dry-run
 *   npx tsx scripts/remove-demo-data.ts --delete
 */
import './env';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { closeDb, getDb, schema } from '@/lib/db';
import { SYSTEM } from '@/lib/services/actor';
import { audit } from '@/lib/services/audit';

(async () => {
  const go = process.argv.includes('--delete');
  const db = await getDb();

  const demoAgencies = await db.select().from(schema.agencies).where(eq(schema.agencies.isSample, true));
  const demoHotels = await db.select({ id: schema.hotels.id, name: schema.hotels.name }).from(schema.hotels).where(eq(schema.hotels.isSample, true));
  if (!demoAgencies.length && !demoHotels.length) { console.log('No demo data left. Nothing to do.'); await closeDb(); return; }
  const agencyIds = demoAgencies.map((a) => a.id);

  const count = async (table: string, where: string) => {
    const [r] = await db.execute(sql.raw(`select count(*)::int as n from "${table}" where ${where}`)) as unknown as { n: number }[];
    return r.n;
  };
  const inAgencies = `agency_id in (${agencyIds.map((i) => `'${i}'`).join(',')})`;

  /* Anything here means real commercial history is attached, and deleting
   * would either fail on the append-only ledger or destroy a money record. */
  const money = {
    bookings: await count('bookings', inAgencies),
    invoices: await count('invoices', inAgencies),
    'ledger entries': await count('ledger_entries', inAgencies),
  };
  const blocking = Object.entries(money).filter(([, n]) => n > 0);

  const scope = {
    agencies: demoAgencies.length,
    'demo hotels': demoHotels.length,
    users: await count('users', inAgencies),
    'rate requests': await count('rate_requests', inAgencies),
    quotes: await count('quotes', inAgencies),
    'search log': await count('search_log', inAgencies),
    'group enquiries': await count('group_enquiries', inAgencies),
    'group messages (cascade)': await count('group_messages', `enquiry_id in (select id from group_enquiries where ${inAgencies})`),
    'clients': await count('clients', inAgencies),
    'trips': await count('trips', inAgencies),
    'support tickets': await count('support_tickets', inAgencies),
    'agency documents': await count('agency_documents', inAgencies),
    'DEMO-tagged emails': await count('outbound_emails', `subject like 'DEMO%'`),
  };

  console.log('DEMO DATA FOUND');
  for (const a of demoAgencies) console.log(`  agency  ${a.name} (${a.code}) — created ${a.createdAt.toISOString().slice(0, 10)}`);
  for (const h of demoHotels) console.log(`  hotel   ${h.name}`);
  console.log('\nWOULD BE DELETED');
  for (const [k, n] of Object.entries(scope)) if (n) console.log(`  ${k.padEnd(26)} ${n}`);
  console.log('\nKEPT');
  console.log(`  audit log entries          ${await count('audit_log', inAgencies)}  (the record that this existed, and that it was removed)`);

  if (blocking.length) {
    console.error(`\nREFUSING: the demo agency now has ${blocking.map(([k, n]) => `${n} ${k}`).join(', ')}.`);
    console.error('That is real commercial history. Retire the agency instead of deleting it.');
    process.exit(1);
  }

  if (!go) { console.log('\n--dry-run: nothing deleted. Re-run with --delete.'); await closeDb(); return; }

  await db.transaction(async (tx) => {
    // Children first: every FK into agencies is NO ACTION, not CASCADE.
    await tx.delete(schema.groupEnquiries).where(inArray(schema.groupEnquiries.agencyId, agencyIds));
    // Child requests before their parents — rate_requests points at itself.
    await tx.delete(schema.rateRequests).where(inArray(schema.rateRequests.agencyId, agencyIds));
    await tx.delete(schema.quotes).where(inArray(schema.quotes.agencyId, agencyIds));
    await tx.delete(schema.searchLog).where(inArray(schema.searchLog.agencyId, agencyIds));
    await tx.delete(schema.clients).where(inArray(schema.clients.agencyId, agencyIds));
    await tx.delete(schema.supportTickets).where(inArray(schema.supportTickets.agencyId, agencyIds));
    await tx.delete(schema.agencyDocuments).where(inArray(schema.agencyDocuments.agencyId, agencyIds));
    await tx.delete(schema.pricingRules).where(inArray(schema.pricingRules.agencyId, agencyIds));
    // Sessions, password links and saved hotels cascade from the user.
    await tx.delete(schema.users).where(inArray(schema.users.agencyId, agencyIds));
    await tx.delete(schema.agencies).where(inArray(schema.agencies.id, agencyIds));
    if (demoHotels.length) await tx.delete(schema.hotels).where(eq(schema.hotels.isSample, true));
    await tx.delete(schema.outboundEmails).where(like(schema.outboundEmails.subject, 'DEMO%'));
  });

  await audit(db, SYSTEM, 'demo_data.removed', 'agency', null, {
    agencies: demoAgencies.map((a) => `${a.name} (${a.code})`), hotels: demoHotels.map((h) => h.name), deleted: scope,
  });

  console.log('\nDone — the demo data is gone. The audit log keeps the record that it was here.');
  await closeDb();
})();
