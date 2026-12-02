import Link from 'next/link';
import { Empty, Money, PageHeader, Pill } from '@/components/ui';
import { getDb } from '@/lib/db';
import { formatDate, formatDateTime } from '@/lib/domain/dates';
import { formatMoney } from '@/lib/domain/money';
import { describeRooms } from '@/lib/domain/occupancy';
import { requireStaff } from '@/lib/session';
import { listStaff } from '@/lib/services/staff';
import { listRateRequests } from '@/lib/services/rate-requests';

export const metadata = { title: 'Best-rate requests' };

type Row = Awaited<ReturnType<typeof listRateRequests>>[number];

/** What the desk has to do next — the list is sorted by it. */
function next(r: Row): { label: string; tone: 'attention' | 'pending' | 'positive' | 'neutral'; rank: number } {
  if (r.state === 'accepted') return { label: 'Accepted — confirm with the hotel', tone: 'attention', rank: 0 };
  if (r.state === 'booked') return { label: 'Booked', tone: 'positive', rank: 4 };
  if (r.toReview) return { label: `${r.toReview} hotel repl${r.toReview === 1 ? 'y' : 'ies'} to check & send`, tone: 'attention', rank: 0 };
  if (r.toQuoteInHouse) return { label: 'Our contract — enter the rate', tone: 'attention', rank: 0 };
  if (r.needsAsking) return { label: r.asked === 0 ? 'New — ask hotels' : 'Agent added a hotel — ask it', tone: 'attention', rank: 0 };
  if (r.state === 'working' && r.waiting === 0) return { label: 'No hotel replies left — ask more or close', tone: 'attention', rank: 0 };
  if (r.state === 'working') return { label: `Waiting for ${r.waiting} hotel${r.waiting === 1 ? '' : 's'}`, tone: 'pending', rank: 1 };
  if (r.state === 'offers') return { label: `${r.offers} offer${r.offers === 1 ? '' : 's'} with the agent`, tone: 'positive', rank: 3 };
  if (r.state === 'no_offer') return { label: 'Closed — no offer', tone: 'neutral', rank: 4 };
  if (r.state === 'expired') return { label: 'Offer expired', tone: 'neutral', rank: 4 };
  return { label: 'Cancelled', tone: 'neutral', rank: 5 };
}

type SP = { show?: string; q?: string; mine?: string };

export default async function AdminRateRequestsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { actor } = await requireStaff();
  const sp = await searchParams;
  const db = await getDb();
  const [rows, staff] = await Promise.all([listRateRequests(db, actor), listStaff(db)]);
  const who = (id: string | null) => staff.find((u) => u.id === id)?.name ?? null;
  const all = rows.map((r) => ({ r, n: next(r) })).sort((a, b) => a.n.rank - b.n.rank || b.r.createdAt.getTime() - a.r.createdAt.getTime());
  const todo = all.filter((x) => x.n.rank === 0).length;

  /* Filtered here rather than in SQL: "needs you" is worked out from the whole
   * family of hotel rows under each request, not from a column. */
  const term = sp.q?.trim().toLowerCase();
  const show = sp.show ?? 'all';
  const sorted = all.filter(({ r, n }) => {
    if (show === 'todo' && n.rank !== 0) return false;
    if (show === 'waiting' && n.rank !== 1) return false;
    if (show === 'open' && n.rank > 3) return false;
    if (show === 'closed' && n.rank < 4) return false;
    if (sp.mine && r.assignedTo !== actor.userId) return false;
    if (term && ![r.hotelName, r.reference, r.agencyName, r.city].some((v) => (v ?? '').toLowerCase().includes(term))) return false;
    return true;
  });
  const filtered = show !== 'all' || !!term || !!sp.mine;
  const qs = (patch: Partial<SP>) => {
    const nextSp = { ...sp, ...patch };
    const q = new URLSearchParams(Object.entries(nextSp).filter(([, v]) => v) as [string, string][]).toString();
    return '/admin/rate-requests' + (q ? `?${q}` : '');
  };
  const pill = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-[0.82rem] ${on ? 'bg-ink text-paper' : 'bg-surface text-muted ring-1 ring-line hover:text-ink'}`;
  const counts = {
    all: all.length,
    todo,
    waiting: all.filter((x) => x.n.rank === 1).length,
    open: all.filter((x) => x.n.rank <= 3).length,
    closed: all.filter((x) => x.n.rank >= 4).length,
  };
  return (
    <>
      <PageHeader eyebrow="Operations" title="Best-rate requests"
        description={`Agents ask, we ask the hotels, check the replies and send the best ones back. Agents never see this side.${todo ? ` ${todo} need${todo === 1 ? 's' : ''} you now.` : ''}`} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {([['todo', 'Needs you'], ['waiting', 'Waiting on hotels'], ['open', 'All open'], ['closed', 'Closed'], ['all', 'Everything']] as [keyof typeof counts, string][]).map(([k, l]) => (
            <Link key={k} href={qs({ show: k })} className={pill(show === k)}>{l} ({counts[k]})</Link>
          ))}
          <Link href={qs({ mine: sp.mine ? '' : '1' })} className={pill(!!sp.mine)}>Mine</Link>
        </div>
        <form className="flex flex-wrap gap-2">
          {show !== 'all' && <input type="hidden" name="show" value={show} />}
          {sp.mine && <input type="hidden" name="mine" value="1" />}
          <input name="q" defaultValue={sp.q} placeholder="Hotel, agency, city or ref" className="field !w-56 py-2 text-[0.85rem]" />
          <button className="rounded-[var(--radius-sm)] bg-ink px-4 text-[0.85rem] text-paper">Search</button>
          {filtered && <Link href="/admin/rate-requests" className="self-center text-[0.82rem] text-muted underline hover:text-ink">Clear</Link>}
        </form>
      </div>

      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
        {rows.length === 0 ? <Empty title="No best-rate requests yet">Mark a hotel “Best rate on request” in Hotels, and agents can ask for it from the hotel page.</Empty> : sorted.length === 0 ? (
          <Empty title="Nothing matches that" action={<Link href="/admin/rate-requests" className="text-[0.85rem] underline">Clear the filters</Link>} />
        ) : (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Request</th><th>Agency</th><th>Stay</th><th>Next step</th><th>Best offer</th><th>Handled by</th></tr></thead>
            <tbody>{sorted.map(({ r, n }) => (
              <tr key={r.id}>
                <td><Link href={`/admin/rate-requests/${r.id}`} className="font-medium hover:underline">{r.hotelName}</Link><p className="text-[0.72rem] text-faint">{r.reference} · {r.city} · {formatDateTime(r.createdAt)}</p></td>
                <td>{r.agencyName}</td>
                <td className="num">{formatDate(r.checkIn)} – {formatDate(r.checkOut)}<p className="text-[0.72rem] text-faint">{describeRooms(r.rooms)}{r.hotels > 1 ? ` · ${r.hotels} hotels` : ''}</p></td>
                <td><Pill tone={n.tone}>{n.label}</Pill></td>
                <td className="text-[0.85rem]">{r.best ? <><Money minor={r.best.sellMinor!} currency={r.best.quoteCurrency!} /><p className="text-[0.72rem] text-faint">{r.best.hotelName} · net {formatMoney(r.best.quoteNetMinor!, r.best.quoteCurrency!)}</p></> : '—'}{r.fit === 'over' && <p className="text-[0.72rem] text-attention">Above budget</p>}</td>
                <td className="text-[0.85rem]">{who(r.assignedTo) ?? <span className="text-faint">Team inbox</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
