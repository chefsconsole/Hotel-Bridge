import { useState } from 'react';
import {
  Plus, Trash2, Globe2, Send, MessageSquareReply, BellRing, Hotel, FileSpreadsheet, Search, Trophy, X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  HOTEL_STATUSES, REQUIREMENT_STATUSES, isFollowUpDue, createEnquiry, updateEnquiry, deleteEnquiry,
  addChildren, updateChild, deleteChild, parseContactLines, gmailForCode, gmailForContact, europeSubject, todayISO, addDays,
} from '../../lib/enquiriesStore';
import { convertToCSV, downloadCSV } from '../../utils/exportUtils';
import {
  useEnquiries, StatusSelect, StatusPill, CodeBadge, GmailLink, ThreadLink, CopyButton, InlineField, Stat,
  BackupButtons, ThreadUrlButton, fieldCls, goldBtn, fmtDate, money,
} from './enquiryShared';

const LIST = 'europe';
const CHILD = 'hotels';
const FOLLOW_UP_DAYS = 3;
const REPLIED = ['replied', 'quoted', 'negotiating', 'confirmed', 'declined'];

const blankReq = { title: '', destination: '', rooms: '', departures: '', period: '', budget: '', client: '' };

export const EuropeEnquiries = () => {
  const db = useEnquiries();
  const reqs = db.europe;
  const [selectedId, setSelectedId] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(blankReq);
  const [paste, setPaste] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('all'); // all | due

  const selected = reqs.find((r) => r.id === selectedId) || (view === 'all' ? reqs[0] : null);

  const allHotels = reqs.flatMap((r) => (r.hotels || []).map((h) => ({ ...h, req: r })));
  const due = allHotels.filter((h) => isFollowUpDue(h, HOTEL_STATUSES));
  const replied = allHotels.filter((h) => REPLIED.includes(h.status));
  const openReqs = reqs.filter((r) => r.status === 'open' || r.status === 'shortlist');

  const filteredReqs = reqs.filter((r) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return [r.code, r.title, r.destination, r.client, ...(r.hotels || []).map((h) => `${h.hotel} ${h.email}`)]
      .join(' ').toLowerCase().includes(q);
  });

  const create = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const item = createEnquiry(LIST, { ...form, status: 'open' }, CHILD);
    setForm(blankReq);
    setShowNew(false);
    setSelectedId(item.id);
    setView('all');
    toast.success(`${item.code} created — add it to your email subjects`);
  };

  const addHotels = () => {
    const rows = parseContactLines(paste, 'hotel');
    if (!rows.length || !selected) return;
    addChildren(LIST, selected.id, CHILD, rows, FOLLOW_UP_DAYS);
    setPaste('');
    toast.success(`${rows.length} hotel${rows.length > 1 ? 's' : ''} added · follow-up set for ${fmtDate(addDays(todayISO(), FOLLOW_UP_DAYS))}`);
  };

  const exportCSV = (req) => {
    const rows = (req.hotels || []).map((h) => ({
      Code: req.code, Requirement: req.title, Hotel: h.hotel, Email: h.email, Contact: h.contact,
      Status: HOTEL_STATUSES[h.status]?.label, 'Rate (EUR / room / night)': h.rate ?? '',
      Sent: h.sentAt, 'Follow-up': h.followUp, Notes: h.notes,
    }));
    if (!rows.length) return toast.error('No hotels to export yet');
    downloadCSV(convertToCSV(rows), `${req.code}-hotels.csv`);
  };

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4">
        <div>
          <div className="text-xs font-semibold text-secondary uppercase tracking-widest mb-2">Europe desk</div>
          <h1 className="font-serif text-3xl lg:text-4xl font-bold text-primary leading-tight">Hotel Enquiries</h1>
          <p className="text-sm text-gray-500 mt-2 max-w-2xl">
            One code per group requirement. Put <span className="font-mono text-primary">Ref HB-EU-…</span> in every
            subject line — the Gmail button then pulls up every hotel's thread for that requirement.
          </p>
        </div>
        <div className="flex gap-2">
          <BackupButtons />
          <button type="button" onClick={() => setShowNew((s) => !s)} className={goldBtn}>
            <Plus className="w-4 h-4" /> New requirement
          </button>
        </div>
      </div>

      {/* New requirement */}
      {showNew && (
        <form onSubmit={create} className="bg-white rounded-2xl p-5 border border-gray-100 space-y-3">
          <div className="text-xs font-bold text-gray-500 uppercase tracking-widest">New group requirement</div>
          <div className="grid md:grid-cols-3 gap-3">
            <input className={`${fieldCls} md:col-span-2`} placeholder="Title (e.g. Cologne / Düsseldorf series 2027)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={fieldCls} placeholder="Destination / cities" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} />
            <input className={fieldCls} type="number" placeholder="Rooms per group" value={form.rooms} onChange={(e) => setForm({ ...form, rooms: e.target.value })} />
            <input className={fieldCls} type="number" placeholder="Departures" value={form.departures} onChange={(e) => setForm({ ...form, departures: e.target.value })} />
            <input className={fieldCls} placeholder="Period (e.g. Feb–Jun 2027)" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} />
            <input className={fieldCls} placeholder="Client budget (e.g. €70 / DBL / night)" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
            <input className={fieldCls} placeholder="Client / operator" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2.5 rounded-xl text-sm text-gray-500">Cancel</button>
            <button type="submit" disabled={!form.title.trim()} className={goldBtn}><Plus className="w-4 h-4" /> Create &amp; get code</button>
          </div>
        </form>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Open requirements" value={openReqs.length} icon={Globe2} accent="from-blue-500 to-indigo-600" onClick={() => setView('all')} active={view === 'all'} />
        <Stat label="Hotels contacted" value={allHotels.length} icon={Send} accent="from-gray-500 to-gray-700" />
        <Stat label="Replied" value={replied.length} sub={allHotels.length ? `${Math.round((replied.length / allHotels.length) * 100)}% response rate` : ''} icon={MessageSquareReply} accent="from-green-500 to-emerald-600" />
        <Stat label="Follow-ups due" value={due.length} sub="Click to see who to chase" icon={BellRing} accent="from-red-500 to-orange-600" onClick={() => setView('due')} active={view === 'due'} />
      </div>

      {view === 'due' ? (
        <FollowUpList rows={due} onOpen={(id) => { setSelectedId(id); setView('all'); }} />
      ) : reqs.length === 0 ? (
        <Empty onNew={() => setShowNew(true)} />
      ) : (
        <div className="grid lg:grid-cols-[320px_1fr] gap-4 items-start">
          {/* Requirement list */}
          <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            <div className="p-3 border-b border-gray-50 relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-6 top-1/2 -translate-y-1/2" />
              <input className={`${fieldCls} pl-9`} placeholder="Search code, hotel, city…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {filteredReqs.map((r) => {
              const hs = r.hotels || [];
              const rep = hs.filter((h) => REPLIED.includes(h.status)).length;
              const d = hs.filter((h) => isFollowUpDue(h, HOTEL_STATUSES)).length;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left p-4 border-b border-gray-50 last:border-0 transition-colors ${
                    selected?.id === r.id ? 'bg-secondary/10' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <CodeBadge code={r.code} />
                    <StatusPill value={r.status} statuses={REQUIREMENT_STATUSES} />
                  </div>
                  <div className="text-sm font-semibold text-primary truncate">{r.title}</div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {hs.length} hotels · {rep} replied{d ? <span className="text-red-600 font-semibold"> · {d} to chase</span> : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail */}
          {selected && (
            <RequirementDetail
              req={selected}
              paste={paste}
              setPaste={setPaste}
              addHotels={addHotels}
              exportCSV={() => exportCSV(selected)}
              onDelete={() => {
                if (!window.confirm(`Delete ${selected.code} and all its hotels?`)) return;
                deleteEnquiry(LIST, selected.id);
                setSelectedId(null);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

const RequirementDetail = ({ req, paste, setPaste, addHotels, exportCSV, onDelete }) => {
  const hotels = req.hotels || [];
  const quotedRates = hotels.filter((h) => h.rate > 0 && h.status !== 'declined').map((h) => h.rate);
  const best = quotedRates.length ? Math.min(...quotedRates) : null;

  const rank = (h) => (isFollowUpDue(h, HOTEL_STATUSES) ? 0 : h.status === 'declined' ? 3 : h.rate > 0 ? 1 : 2);
  const sorted = [...hotels].sort((a, b) => rank(a) - rank(b) || (a.rate || 1e9) - (b.rate || 1e9));

  const upd = (h, patch) => updateChild(LIST, req.id, CHILD, h.id, patch);
  const subject = europeSubject(req);

  return (
    <div className="space-y-4 min-w-0">
      <div className="bg-white rounded-2xl p-5 border border-gray-100 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1"><CodeBadge code={req.code} /><span className="text-xs text-gray-400">created {fmtDate(req.createdAt)}</span></div>
            <h2 className="font-serif text-2xl font-bold text-primary">{req.title}</h2>
            <div className="text-sm text-gray-500 mt-1">
              {[req.destination, req.rooms && `${req.rooms} rooms`, req.departures && `${req.departures} departures`, req.period, req.budget && `budget ${req.budget}`, req.client]
                .filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusSelect value={req.status} statuses={REQUIREMENT_STATUSES} onChange={(v) => updateEnquiry(LIST, req.id, { status: v })} />
            <GmailLink href={gmailForCode(req.code)} title={`Search Gmail for "${req.code}"`} />
            <button type="button" onClick={exportCSV} title="Export CSV" className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-600 flex items-center justify-center"><FileSpreadsheet className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={onDelete} title="Delete requirement" className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-red-500 hover:text-white text-red-600 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 shrink-0">Subject</span>
          <span className="text-xs text-gray-700 truncate flex-1 font-mono">{subject}</span>
          <CopyButton text={subject} label="Subject" />
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-center">
          <MiniStat label="Hotels" value={hotels.length} />
          <MiniStat label="Replied" value={hotels.filter((h) => REPLIED.includes(h.status)).length} />
          <MiniStat label="Best rate" value={best ? `${money(best)}` : '—'} highlight={!!best} />
        </div>

        <textarea
          className="w-full rounded-xl border border-gray-200 focus:border-secondary bg-white text-sm p-3 outline-none min-h-[60px]"
          placeholder={'Notes for this requirement (client changes, decisions…)'}
          defaultValue={req.notes}
          key={req.id}
          onBlur={(e) => e.target.value !== req.notes && updateEnquiry(LIST, req.id, { notes: e.target.value })}
        />
      </div>

      {/* Add hotels */}
      <div className="bg-white rounded-2xl p-5 border border-gray-100 space-y-3">
        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest flex items-center gap-1.5"><Hotel className="w-3 h-3" /> Add hotels you sent this to</div>
        <textarea
          className="w-full rounded-xl border border-gray-200 focus:border-secondary bg-white text-sm p-3 outline-none min-h-[80px] font-mono"
          placeholder={'One per line:  Hotel name, email, contact name\nibis Köln Airport, info@example.com\nMercure Düsseldorf Ratingen, sales@example.com, Bastian'}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
        />
        <div className="flex justify-between items-center">
          <span className="text-xs text-gray-400">Status starts as “Sent”, follow-up in {FOLLOW_UP_DAYS} days.</span>
          <button type="button" onClick={addHotels} disabled={!paste.trim()} className={goldBtn}><Plus className="w-4 h-4" /> Add</button>
        </div>
      </div>

      {/* Hotel table */}
      {hotels.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-gray-400 border-b border-gray-100">
                <th className="text-left font-bold p-3">Hotel</th>
                <th className="text-left font-bold p-3">Status</th>
                <th className="text-left font-bold p-3 w-32">Rate € /rm/nt</th>
                <th className="text-left font-bold p-3 w-36">Follow-up</th>
                <th className="text-left font-bold p-3">Notes</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((h) => {
                const dueNow = isFollowUpDue(h, HOTEL_STATUSES);
                const isBest = best && h.rate === best && h.status !== 'declined';
                return (
                  <tr key={h.id} className={`border-b border-gray-50 last:border-0 ${dueNow ? 'bg-red-50/40' : ''}`}>
                    <td className="p-3 align-top">
                      <div className="font-semibold text-primary flex items-center gap-1.5">
                        {h.hotel}{isBest && <Trophy className="w-3.5 h-3.5 text-secondary" title="Best rate" />}
                      </div>
                      <div className="text-xs text-gray-500 truncate max-w-[240px]">{[h.contact, h.email].filter(Boolean).join(' · ')}</div>
                      <div className="text-[11px] text-gray-400">sent {fmtDate(h.sentAt)}</div>
                    </td>
                    <td className="p-3 align-top"><StatusSelect value={h.status} statuses={HOTEL_STATUSES} onChange={(v) => upd(h, { status: v })} /></td>
                    <td className="p-3 align-top"><InlineField type="number" value={h.rate} onSave={(v) => upd(h, { rate: v, status: h.status === 'sent' || h.status === 'followed_up' || h.status === 'replied' ? 'quoted' : h.status })} /></td>
                    <td className="p-3 align-top">
                      <InlineField type="date" value={h.followUp} onSave={(v) => upd(h, { followUp: v })} className={dueNow ? 'text-red-600 font-semibold' : ''} />
                      {dueNow && (
                        <button type="button" className="text-[11px] text-red-600 font-semibold px-2 hover:underline" onClick={() => upd(h, { status: 'followed_up', followUp: addDays(todayISO(), FOLLOW_UP_DAYS) })}>
                          Mark chased
                        </button>
                      )}
                    </td>
                    <td className="p-3 align-top"><InlineField value={h.notes} onSave={(v) => upd(h, { notes: v })} placeholder="add note" /></td>
                    <td className="p-3 align-top">
                      <div className="flex gap-1 justify-end">
                        <ThreadLink href={h.threadUrl} />
                        {h.email && <GmailLink href={gmailForContact(h.email)} title={`All mail with ${h.email}`} />}
                        <CopyButton text={europeSubject(req, h.hotel)} label="Subject" title="Copy subject for this hotel" />
                        <ThreadUrlButton value={h.threadUrl} onSave={(v) => upd(h, { threadUrl: v })} />
                        <button type="button" onClick={() => deleteChild(LIST, req.id, CHILD, h.id)} title="Remove" className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-red-500 hover:text-white text-red-600 flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const MiniStat = ({ label, value, highlight }) => (
  <div className={`rounded-xl p-3 ${highlight ? 'bg-secondary/10' : 'bg-gray-50'}`}>
    <div className="text-[10px] uppercase tracking-widest text-gray-400 font-bold">{label}</div>
    <div className="font-serif text-xl font-bold text-primary tabular-nums">{value}</div>
  </div>
);

const FollowUpList = ({ rows, onOpen }) => (
  <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
    {rows.length === 0 ? (
      <div className="p-12 text-center text-sm text-gray-500">Nobody to chase today. 🎉</div>
    ) : rows.map((h) => (
      <div key={h.id} className="flex items-center gap-3 p-4 border-b border-gray-50 last:border-0">
        <CodeBadge code={h.req.code} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-primary truncate">{h.hotel}</div>
          <div className="text-xs text-gray-500 truncate">{h.req.title} · sent {fmtDate(h.sentAt)} · follow-up was {fmtDate(h.followUp)}</div>
        </div>
        <StatusPill value={h.status} statuses={HOTEL_STATUSES} />
        {h.email && <GmailLink href={gmailForContact(h.email)} />}
        <button type="button" onClick={() => onOpen(h.req.id)} className="text-xs font-semibold text-secondary hover:underline">Open</button>
      </div>
    ))}
  </div>
);

const Empty = ({ onNew }) => (
  <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center">
    <Globe2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
    <h3 className="font-serif text-xl font-bold text-primary mb-2">No Europe enquiries yet</h3>
    <p className="text-sm text-gray-500 max-w-sm mx-auto mb-4">
      Create a requirement to get its HB-EU code, then paste the hotels you emailed. Or use Import to load a backup.
    </p>
    <button type="button" onClick={onNew} className={`${goldBtn} mx-auto`}><Plus className="w-4 h-4" /> New requirement</button>
  </div>
);

export default EuropeEnquiries;
