import { Link } from 'react-router-dom';
import { BellRing, Globe2, Plane, ArrowRight, CheckCircle2 } from 'lucide-react';
import { HOTEL_STATUSES, AGENT_STATUSES, isFollowUpDue, gmailForContact } from '../../lib/enquiriesStore';
import { useEnquiries, CodeBadge, GmailLink, fmtDate } from './enquiryShared';

// Dashboard card: everyone whose follow-up date has arrived, across Europe + Japan.
export const ChaseToday = () => {
  const db = useEnquiries();
  const rows = [
    ...db.europe.flatMap((r) => (r.hotels || []).filter((h) => isFollowUpDue(h, HOTEL_STATUSES))
      .map((h) => ({ id: h.id, code: r.code, name: h.hotel, what: r.title, email: h.email, due: h.followUp, to: '/crm/enquiries', region: 'eu' }))),
    ...db.japanGroups.flatMap((g) => (g.dmcs || []).filter((d) => isFollowUpDue(d, HOTEL_STATUSES))
      .map((d) => ({ id: d.id, code: g.code, name: d.dmc, what: g.title, email: d.email, due: d.followUp, to: '/crm/japan', region: 'jp' }))),
    ...db.japanAgents.filter((a) => isFollowUpDue(a, AGENT_STATUSES))
      .map((a) => ({ id: a.id, code: a.code, name: a.agency, what: 'Agent pitch', email: a.email, due: a.followUp, to: '/crm/japan', region: 'jp' })),
  ].sort((a, b) => a.due.localeCompare(b.due));

  const total = db.europe.length + db.japanGroups.length + db.japanAgents.length;
  if (!total) return null;

  const eu = rows.filter((r) => r.region === 'eu').length;
  const jp = rows.length - eu;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 border-b border-gray-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-orange-600 flex items-center justify-center">
            <BellRing className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-primary">Chase today</h2>
            <p className="text-xs text-gray-500">Enquiries where the follow-up date has arrived and they haven't answered.</p>
          </div>
        </div>
        <div className="flex gap-2 text-xs font-semibold">
          <Link to="/crm/enquiries" className="px-3 py-1.5 rounded-full bg-gray-50 hover:bg-secondary/10 flex items-center gap-1.5"><Globe2 className="w-3.5 h-3.5" /> Europe {eu}</Link>
          <Link to="/crm/japan" className="px-3 py-1.5 rounded-full bg-gray-50 hover:bg-secondary/10 flex items-center gap-1.5"><Plane className="w-3.5 h-3.5" /> Japan {jp}</Link>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-gray-500 flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-green-500" /> Nobody to chase today.
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          {rows.slice(0, 50).map((r) => (
            <div key={r.id} className="flex items-center gap-3 px-5 py-3 border-b border-gray-50 last:border-0">
              <CodeBadge code={r.code} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-primary truncate">{r.name}</div>
                <div className="text-xs text-gray-500 truncate">{r.what} · due {fmtDate(r.due)}</div>
              </div>
              {r.email && <GmailLink href={gmailForContact(r.email)} />}
              <Link to={r.to} className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-600 flex items-center justify-center" title="Open">
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
          {rows.length > 50 && <div className="p-3 text-center text-xs text-gray-500">+{rows.length - 50} more — open Europe / Japan to see all</div>}
        </div>
      )}
    </div>
  );
};

export default ChaseToday;
