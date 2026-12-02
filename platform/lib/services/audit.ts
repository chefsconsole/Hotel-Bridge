import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { schema, type DB, type Executor } from '@/lib/db';
import { actorId, type Actor } from './actor';

export async function audit(db: Executor, actor: Actor, action: string, entity: string, entityId: string | null, detail?: unknown, agencyId?: string | null) {
  await db.insert(schema.auditLog).values({
    actorId: actorId(actor), actorLabel: actor.label, action, entity, entityId,
    agencyId: agencyId ?? actor.agencyId ?? null, detail: (detail ?? null) as object,
  });
}

/* The audit log is the fastest-growing table in the system — every commercial
 * and account change lands here — so it is never read unfiltered. */
export type AuditFilter = { q?: string; action?: string; entity?: string; limit?: number };

export async function listAudit(db: DB, filter: AuditFilter = {}) {
  const { auditLog } = schema;
  const term = filter.q?.trim();
  return db.select().from(auditLog).where(and(
    filter.action ? eq(auditLog.action, filter.action) : undefined,
    filter.entity ? eq(auditLog.entity, filter.entity) : undefined,
    term ? sql`(${auditLog.actorLabel} ilike ${'%' + term + '%'} or ${auditLog.action} ilike ${'%' + term + '%'} or ${auditLog.entity} ilike ${'%' + term + '%'} or ${auditLog.detail}::text ilike ${'%' + term + '%'})` : undefined,
  )).orderBy(desc(auditLog.createdAt)).limit(filter.limit ?? 200);
}

export async function countAudit(db: DB, filter: AuditFilter = {}): Promise<number> {
  return (await listAudit(db, { ...filter, limit: 100_000 })).length;
}

/** The actions and entities actually present, for the filters. */
export async function auditFacets(db: DB) {
  const { auditLog } = schema;
  const [actions, entities] = await Promise.all([
    db.select({ v: auditLog.action, n: sql<number>`count(*)::int` }).from(auditLog).groupBy(auditLog.action).orderBy(asc(auditLog.action)),
    db.select({ v: auditLog.entity, n: sql<number>`count(*)::int` }).from(auditLog).groupBy(auditLog.entity).orderBy(asc(auditLog.entity)),
  ]);
  return { actions, entities };
}
