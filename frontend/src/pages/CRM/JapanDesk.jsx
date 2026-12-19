import { useState } from 'react';
import {
  Plus, Trash2, Users, Send, BellRing, Trophy, X, Search, Building, Handshake, Sparkles, ArrowRight, FileSpreadsheet,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  HOTEL_STATUSES, REQUIREMENT_STATUSES, AGENT_STATUSES, isFollowUpDue, createEnquiry, updateEnquiry, deleteEnquiry,
  addChildren, updateChild, deleteChild, parseContactLines, gmailForCode, gmailForContact, japanSubject, todayISO, addDays,
} from '../../lib/enquiriesStore';
import { convertToCSV, downloadCSV } from '../../utils/exportUtils';
import {
  useEnquiries, StatusSelect, StatusPill, CodeBadge, GmailLink, ThreadLink, CopyButton, InlineField, Stat,
  BackupButtons, ThreadUrlButton, fieldCls, goldBtn, fmtDate, money,
} from './enquiryShared';

const DMC_FOLLOW_UP = 3;
const AGENT_FOLLOW_UP = 5;
const QUOTED = ['quoted', 'negotiating', 'confirmed'];

export const JapanDesk = () => {
  const db = useEnquiries();
  const [tab, setTab] = useState('groups'); // groups | agents
  const [focusGroup, setFocusGroup] = useState(null);

  const dmcRows = db.japanGroups.flatMap((g) => g.dmcs || []);
  const dmcDue = dmcRows.filter((d) => isFollowUpDue(d, HOTEL_STATUSES)).length;
  const agentDue = db.japanAgents.filter((a) => isFollowUpDue(a, AGENT_STATUSES)).length;
  const agentWins = db.japanAgents.filter((a) => a.status === 'enquiry').length;

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4">
        <div>
          <div className="text-xs font-semibold text-secondary uppercase tracking-widest mb-2">Japan desk</div>
          <h1 className="font-serif text-3xl lg:text-4xl font-bold text-primary leading-tight">Japan Tracker</h1>
          <p className="text-sm text-gray-500 mt-2 max-w-2xl">
            Two pipelines: <b>group requests</b> you send to Japan DMCs (compare their quotes side by side), and
            <b> agent partners</b> — Indian travel agents you pitch to send you their Japan enquiries.
          </p>
        </div>
        <BackupButtons />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Group requests" value={db.japanGroups.filter((g) => g.status !== 'lost').length} icon={Building} accent="from-rose-500 to-red-600" onClick={() => setTab('groups')} active={tab === 'groups'} />
        <Stat label="DMC quotes in" value={dmcRows.filter((d) => QUOTED.includes(d.status)).length} sub={`${dmcRows.length} DMCs asked · ${dmcDue} to chase`} icon={Send} accent="from-purple-500 to-pink-500" />
        <Stat label="Agents pitched" value={db.japanAgents.length} sub={`${agentDue} follow-ups due`} icon={Users} accent="from-blue-500 to-indigo-600" onClick={() => setTab('agents')} active={tab === 'agents'} />
        <Stat label="Agents who sent work" value={agentWins} icon={Handshake} accent="from-green-500 to-emerald-600" onClick={() => setTab('agents')} />
      </div>

      <div className="flex gap-1 bg-white rounded-xl p-1 border border-gray-100 w-fit">
        {[['groups', 'Group requests → DMCs'], ['agents', 'Agent partners (India)']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${tab === k ? 'bg-primary text-white' : 'text-gray-500 hover:text-primary'}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'groups'
        ? <GroupsTab groups={db.japanGroups} focusId={focusGroup} setFocusId={setFocusGroup} />
        : <AgentsTab agents={db.japanAgents} onConvert={(id) => { setFocusGroup(id); setTab('groups'); }} />}
    </div>
  );
};

/* ───────────────────────── Group requests → DMC quote comparison ───────────────────────── */

const blankGroup = { title: '', pax: '', rooms: '', nights: '', travelDates: '', flexibility: '', budget: '', currency: 'JPY', sourceAgent: '' };

const GroupsTab = ({ groups, focusId, setFocusId }) => {
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(blankGroup);
  const selected = groups.find((g) => g.id === focusId) || groups[0];

  const create = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const g = createEnquiry('japanGroups', { ...form, status: 'open' }, 'dmcs');
    setForm(blankGroup); setShowNew(false); setFocusId(g.id);
    toast.success(`${g.code} created`);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setShowNew((s) => !s)} className={goldBtn}><Plus className="w-4 h-4" /> New group request</button>
      </div>
      {showNew && (
        <form onSubmit={create} className="bg-white rounded-2xl p-5 border border-gray-100 space-y-3">
          <div className="text-xs font-bold text-gray-500 uppercase tracking-widest">New Japan group request</div>
          <div className="grid md:grid-cols-4 gap-3">
            <input className={`${fieldCls} md:col-span-2`} placeholder="Title (e.g. Japan 9N/10D Sakura)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={fieldCls} placeholder="Travel dates (28 Mar – 6 Apr 2027)" value={form.travelDates} onChange={(e) => setForm({ ...form, travelDates: e.target.value })} />
            <input className={fieldCls} placeholder="Flexibility (e.g. any 25 Mar – 5 Apr)" value={form.flexibility} onChange={(e) => setForm({ ...form, flexibility: e.target.value })} />
            <input className={fieldCls} type="number" placeholder="Guests" value={form.pax} onChange={(e) => setForm({ ...form, pax: e.target.value })} />
            <input className={fieldCls} type="number" placeholder="Rooms" value={form.rooms} onChange={(e) => setForm({ ...form, rooms: e.target.value })} />
            <input className={fieldCls} type="number" placeholder="Nights" value={form.nights} onChange={(e) => setForm({ ...form, nights: e.target.value })} />
            <select className={fieldCls} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {['JPY', 'INR', 'USD', 'EUR'].map((c) => <option key={c} value={c}>Quotes in {c}</option>)}
            </select>
            <input className={`${fieldCls} md:col-span-2`} placeholder="Client budget per guest" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
            <input className={`${fieldCls} md:col-span-2`} placeholder="Came from agent (HB-JA code, optional)" value={form.sourceAgent} onChange={(e) => setForm({ ...form, sourceAgent: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2.5 rounded-xl text-sm text-gray-500">Cancel</button>
            <button type="submit" disabled={!form.title.trim()} className={goldBtn}><Plus className="w-4 h-4" /> Create &amp; get code</button>
          </div>
        </form>
      )}

      {groups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center">
          <Building className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="font-serif text-xl font-bold text-primary mb-2">No Japan group requests yet</h3>
          <p className="text-sm text-gray-500 max-w-sm mx-auto">Create one, then add the DMCs you sent it to and log each quote as it comes in.</p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[300px_1fr] gap-4 items-start">
          <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            {groups.map((g) => {
              const ds = g.dmcs || [];
              return (
                <button key={g.id} type="button" onClick={() => setFocusId(g.id)}
                  className={`w-full text-left p-4 border-b border-gray-50 last:border-0 ${selected?.id === g.id ? 'bg-secondary/10' : 'hover:bg-gray-50'}`}>
                  <div className="flex items-center justify-between gap-2 mb-1"><CodeBadge code={g.code} /><StatusPill value={g.status} statuses={REQUIREMENT_STATUSES} /></div>
                  <div className="text-sm font-semibold text-primary truncate">{g.title}</div>
                  <div className="text-xs text-gray-500">{g.travelDates || '—'} · {ds.filter((d) => QUOTED.includes(d.status)).length}/{ds.length} quoted</div>
                </button>
              );
            })}
          </div>
          {selected && <GroupDetail g={selected} />}
        </div>
      )}
    </div>
  );
};

const GroupDetail = ({ g }) => {
  const [paste, setPaste] = useState('');
  const dmcs = g.dmcs || [];
  const cur = g.currency || 'JPY';
  const prices = dmcs.filter((d) => d.price > 0 && d.status !== 'declined').map((d) => d.price);
  const best = prices.length ? Math.min(...prices) : null;
  const sorted = [...dmcs].sort((a, b) => (a.price > 0 ? a.price : 1e15) - (b.price > 0 ? b.price : 1e15));
  const upd = (d, patch) => updateChild('japanGroups', g.id, 'dmcs', d.id, patch);
  const subject = japanSubject(g);

  const add = () => {
    const rows = parseContactLines(paste, 'dmc');
    if (!rows.length) return;
    addChildren('japanGroups', g.id, 'dmcs', rows, DMC_FOLLOW_UP);
    setPaste('');
    toast.success(`${rows.length} DMC${rows.length > 1 ? 's' : ''} added`);
  };

  const exportCSV = () => {
    if (!dmcs.length) return toast.error('No DMCs yet');
    downloadCSV(convertToCSV(sorted.map((d) => ({
      Code: g.code, DMC: d.dmc, Email: d.email, Status: HOTEL_STATUSES[d.status]?.label,
      [`Price per guest (${cur})`]: d.price ?? '', Hotels: d.hotelCategory || '', Inclusions: d.inclusions || '',
      'Valid until': d.validUntil || '', Notes: d.notes,
    }))), `${g.code}-dmc-quotes.csv`);
  };

  return (
    <div className="space-y-4 min-w-0">
      <div className="bg-white rounded-2xl p-5 border border-gray-100 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <CodeBadge code={g.code} />
              {g.sourceAgent && <span className="text-xs text-gray-500">from agent <span className="font-mono font-semibold">{g.sourceAgent}</span></span>}
            </div>
            <h2 className="font-serif text-2xl font-bold text-primary">{g.title}</h2>
            <div className="text-sm text-gray-500 mt-1">
              {[g.pax && `${g.pax} guests`, g.rooms && `${g.rooms} rooms`, g.nights && `${g.nights} nights`, g.travelDates, g.flexibility && `flexible: ${g.flexibility}`, g.budget && `budget ${g.budget}`]
                .filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusSelect value={g.status} statuses={REQUIREMENT_STATUSES} onChange={(v) => updateEnquiry('japanGroups', g.id, { status: v })} />
            <GmailLink href={gmailForCode(g.code)} title={`Search Gmail for "${g.code}"`} />
            <button type="button" onClick={exportCSV} title="Export CSV" className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-600 flex items-center justify-center"><FileSpreadsheet className="w-3.5 h-3.5" /></button>
            <button type="button" title="Delete" onClick={() => window.confirm(`Delete ${g.code}?`) && deleteEnquiry('japanGroups', g.id)}
              className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-red-500 hover:text-white text-red-600 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 shrink-0">Subject</span>
          <span className="text-xs text-gray-700 truncate flex-1 font-mono">{subject}</span>
          <CopyButton text={subject} label="Subject" />
        </div>
        {best && (
          <div className="flex items-center gap-2 text-sm bg-secondary/10 rounded-xl px-3 py-2">
            <Trophy className="w-4 h-4 text-secondary" />
            Lowest quote: <b>{money(best, cur)}</b> per guest
            {g.pax ? <span className="text-gray-500">· ≈ {money(best * g.pax, cur)} for the group</span> : null}
          </div>
        )}
        <textarea key={g.id} defaultValue={g.notes} placeholder="Notes (flight status, client feedback…)"
          onBlur={(e) => e.target.value !== g.notes && updateEnquiry('japanGroups', g.id, { notes: e.target.value })}
          className="w-full rounded-xl border border-gray-200 focus:border-secondary bg-white text-sm p-3 outline-none min-h-[60px]" />
      </div>

      <div className="bg-white rounded-2xl p-5 border border-gray-100 space-y-3">
        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest">Add DMCs you sent this to</div>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)}
          placeholder={'One per line:  DMC name, email, contact\nNexus Travel, info@example.jp, Moto-san'}
          className="w-full rounded-xl border border-gray-200 focus:border-secondary bg-white text-sm p-3 outline-none min-h-[70px] font-mono" />
        <div className="flex justify-end"><button type="button" onClick={add} disabled={!paste.trim()} className={goldBtn}><Plus className="w-4 h-4" /> Add</button></div>
      </div>

      {dmcs.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm min-w-[980px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-gray-400 border-b border-gray-100">
                <th className="text-left font-bold p-3">DMC</th>
                <th className="text-left font-bold p-3">Status</th>
                <th className="text-left font-bold p-3 w-32">{cur} / guest</th>
                <th className="text-left font-bold p-3">Hotels</th>
                <th className="text-left font-bold p-3">Inclusions</th>
                <th className="text-left font-bold p-3 w-36">Follow-up</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((d) => {
                const dueNow = isFollowUpDue(d, HOTEL_STATUSES);
                const isBest = best && d.price === best && d.status !== 'declined';
                return (
                  <tr key={d.id} className={`border-b border-gray-50 last:border-0 ${dueNow ? 'bg-red-50/40' : isBest ? 'bg-secondary/5' : ''}`}>
                    <td className="p-3 align-top">
                      <div className="font-semibold text-primary flex items-center gap-1.5">{d.dmc}{isBest && <Trophy className="w-3.5 h-3.5 text-secondary" />}</div>
                      <div className="text-xs text-gray-500 truncate max-w-[220px]">{[d.contact, d.email].filter(Boolean).join(' · ')}</div>
                      <InlineField value={d.notes} onSave={(v) => upd(d, { notes: v })} placeholder="add note" className="text-xs -ml-2" />
                    </td>
                    <td className="p-3 align-top"><StatusSelect value={d.status} statuses={HOTEL_STATUSES} onChange={(v) => upd(d, { status: v })} /></td>
                    <td className="p-3 align-top">
                      <InlineField type="number" value={d.price} onSave={(v) => upd(d, { price: v, status: ['sent', 'followed_up', 'replied'].includes(d.status) ? 'quoted' : d.status })} />
                      {d.price > 0 && <div className="text-[11px] text-gray-400 px-2">{money(d.price, cur)}</div>}
                    </td>
                    <td className="p-3 align-top"><InlineField value={d.hotelCategory} onSave={(v) => upd(d, { hotelCategory: v })} placeholder="3★ / 4★…" /></td>
                    <td className="p-3 align-top"><InlineField value={d.inclusions} onSave={(v) => upd(d, { inclusions: v })} placeholder="meals, guide, coach…" /></td>
                    <td className="p-3 align-top">
                      <InlineField type="date" value={d.followUp} onSave={(v) => upd(d, { followUp: v })} className={dueNow ? 'text-red-600 font-semibold' : ''} />
                      {dueNow && <button type="button" className="text-[11px] text-red-600 font-semibold px-2 hover:underline"
                        onClick={() => upd(d, { status: 'followed_up', followUp: addDays(todayISO(), DMC_FOLLOW_UP) })}>Mark chased</button>}
                    </td>
                    <td className="p-3 align-top">
                      <div className="flex gap-1 justify-end">
                        <ThreadLink href={d.threadUrl} />
                        {d.email && <GmailLink href={gmailForContact(d.email)} />}
                        <ThreadUrlButton value={d.threadUrl} onSave={(v) => upd(d, { threadUrl: v })} />
                        <button type="button" onClick={() => deleteChild('japanGroups', g.id, 'dmcs', d.id)} className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-red-500 hover:text-white text-red-600 flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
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

/* ───────────────────────── Agent partners (Indian agents → Japan enquiries) ───────────────────────── */

const AgentsTab = ({ agents, onConvert }) => {
  const [paste, setPaste] = useState('');
  const [angle, setAngle] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const add = () => {
    const rows = parseContactLines(paste, 'agency');
    if (!rows.length) return;
    const sentAt = todayISO();
    rows.forEach((r) =>
      createEnquiry('japanAgents', {
        agency: r.agency, email: r.email, city: r.contact, angle, status: 'sent', sentAt,
        followUp: addDays(sentAt, AGENT_FOLLOW_UP), threadUrl: '',
      })
    );
    setPaste(''); setAngle('');
    toast.success(`${rows.length} agent${rows.length > 1 ? 's' : ''} added`);
  };

  const convert = (a) => {
    const g = createEnquiry('japanGroups', {
      title: `Japan enquiry from ${a.agency}`, status: 'open', currency: 'JPY', sourceAgent: a.code,
    }, 'dmcs');
    updateEnquiry('japanAgents', a.id, { status: 'enquiry', groups: [...(a.groups || []), g.code] });
    toast.success(`${g.code} created from ${a.code} — fill in the trip details`);
    onConvert(g.id);
  };

  const counts = Object.fromEntries(Object.keys(AGENT_STATUSES).map((k) => [k, agents.filter((a) => a.status === k).length]));
  const dueCount = agents.filter((a) => isFollowUpDue(a, AGENT_STATUSES)).length;

  const rows = agents
    .filter((a) => (filter === 'all' ? true : filter === 'due' ? isFollowUpDue(a, AGENT_STATUSES) : a.status === filter))
    .filter((a) => !query || `${a.code} ${a.agency} ${a.city} ${a.email} ${a.angle}`.toLowerCase().includes(query.toLowerCase()));

  const exportCSV = () => downloadCSV(convertToCSV(agents.map((a) => ({
    Code: a.code, Agency: a.agency, City: a.city, Email: a.email, 'Email angle': a.angle,
    Status: AGENT_STATUSES[a.status]?.label, Sent: a.sentAt, 'Follow-up': a.followUp, 'Group codes': (a.groups || []).join(' '), Notes: a.notes,
  }))), 'japan-agent-partners.csv');

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl p-5 border border-gray-100 space-y-3">
        <div className="text-xs font-bold text-gray-500 uppercase tracking-widest flex items-center gap-1.5"><Sparkles className="w-3 h-3" /> Log agents you pitched</div>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)}
          placeholder={'One per line:  Agency, email, city\nSkytime Tours, tour@example.com, Kochi'}
          className="w-full rounded-xl border border-gray-200 focus:border-secondary bg-white text-sm p-3 outline-none min-h-[70px] font-mono" />
        <div className="flex flex-col sm:flex-row gap-3">
          <input className={fieldCls} placeholder="Email angle / subject (optional, e.g. 'Your Japan enquiries from Kochi')" value={angle} onChange={(e) => setAngle(e.target.value)} />
          <button type="button" onClick={add} disabled={!paste.trim()} className={`${goldBtn} shrink-0`}><Plus className="w-4 h-4" /> Add agents</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {[['all', 'All', agents.length], ['due', 'Follow-up due', dueCount], ...Object.entries(AGENT_STATUSES).map(([k, v]) => [k, v.label, counts[k]])].map(([k, l, n]) => (
          <button key={k} type="button" onClick={() => setFilter(k)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              filter === k ? 'bg-primary text-white border-primary' : k === 'due' && n ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
            }`}>
            {l} <span className="opacity-70 tabular-nums">{n}</span>
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className={`${fieldCls} pl-9 w-60`} placeholder="Search agents…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button type="button" onClick={exportCSV} title="Export CSV" className="w-10 h-10 rounded-xl border border-gray-200 bg-white hover:border-secondary flex items-center justify-center"><FileSpreadsheet className="w-4 h-4 text-gray-600" /></button>
      </div>

      {agents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-16 text-center">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="font-serif text-xl font-bold text-primary mb-2">No agents logged yet</h3>
          <p className="text-sm text-gray-500 max-w-sm mx-auto">Paste the agencies you emailed above. When one sends a Japan enquiry, hit “→ Group request” to start quoting it.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-gray-400 border-b border-gray-100">
                <th className="text-left font-bold p-3">Agency</th>
                <th className="text-left font-bold p-3">Pitch</th>
                <th className="text-left font-bold p-3">Status</th>
                <th className="text-left font-bold p-3 w-36">Follow-up</th>
                <th className="text-left font-bold p-3">Notes</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const dueNow = isFollowUpDue(a, AGENT_STATUSES);
                return (
                  <tr key={a.id} className={`border-b border-gray-50 last:border-0 ${dueNow ? 'bg-red-50/40' : ''}`}>
                    <td className="p-3 align-top">
                      <div className="flex items-center gap-2"><CodeBadge code={a.code} /><span className="font-semibold text-primary">{a.agency}</span></div>
                      <div className="text-xs text-gray-500 mt-0.5">{[a.city, a.email].filter(Boolean).join(' · ')}</div>
                      {(a.groups || []).length > 0 && <div className="text-[11px] text-green-700 font-semibold mt-0.5">→ {a.groups.join(', ')}</div>}
                    </td>
                    <td className="p-3 align-top text-xs text-gray-600 max-w-[220px]">
                      <InlineField value={a.angle} onSave={(v) => updateEnquiry('japanAgents', a.id, { angle: v })} placeholder="subject / angle" className="text-xs" />
                      <div className="text-[11px] text-gray-400 px-2">sent {fmtDate(a.sentAt)}</div>
                    </td>
                    <td className="p-3 align-top"><StatusSelect value={a.status} statuses={AGENT_STATUSES} onChange={(v) => updateEnquiry('japanAgents', a.id, { status: v })} /></td>
                    <td className="p-3 align-top">
                      <InlineField type="date" value={a.followUp} onSave={(v) => updateEnquiry('japanAgents', a.id, { followUp: v })} className={dueNow ? 'text-red-600 font-semibold' : ''} />
                      {dueNow && <button type="button" className="text-[11px] text-red-600 font-semibold px-2 hover:underline"
                        onClick={() => updateEnquiry('japanAgents', a.id, { status: 'followed_up', followUp: addDays(todayISO(), AGENT_FOLLOW_UP) })}>Mark chased</button>}
                    </td>
                    <td className="p-3 align-top"><InlineField value={a.notes} onSave={(v) => updateEnquiry('japanAgents', a.id, { notes: v })} placeholder="add note" /></td>
                    <td className="p-3 align-top">
                      <div className="flex gap-1 justify-end items-center">
                        <button type="button" onClick={() => convert(a)} title="They sent a Japan enquiry — start a group request"
                          className="h-8 px-2 rounded-lg bg-green-50 hover:bg-green-600 hover:text-white text-green-700 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap">
                          <ArrowRight className="w-3 h-3" /> Group request
                        </button>
                        <ThreadLink href={a.threadUrl} />
                        {a.email && <GmailLink href={gmailForContact(a.email)} />}
                        <ThreadUrlButton value={a.threadUrl} onSave={(v) => updateEnquiry('japanAgents', a.id, { threadUrl: v })} />
                        <button type="button" onClick={() => window.confirm(`Delete ${a.agency}?`) && deleteEnquiry('japanAgents', a.id)}
                          className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-red-500 hover:text-white text-red-600 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <div className="p-10 text-center text-sm text-gray-500">No agents match this filter.</div>}
        </div>
      )}
    </div>
  );
};

export default JapanDesk;
