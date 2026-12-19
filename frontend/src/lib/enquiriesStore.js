// Enquiry tracker — Europe hotel requests + Japan desk (DMC quotes & agent outreach).
// localStorage-backed like leads/tasks. When Supabase is wired, swap load()/persist()
// for the enquiry tables in supabase/schema.sql.
//
// Every enquiry gets a code (HB-EU-001, HB-JP-001, HB-JA-001). Put the code in the
// email subject ("… | Ref HB-EU-001") and the "Gmail" button finds the whole thread.

const STORAGE_KEY = 'hotelbridge.enquiries.v1';
export const GMAIL_ACCOUNT = 'info@hotelbridge.co';

const empty = () => ({ europe: [], japanGroups: [], japanAgents: [] });

const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const now = () => new Date().toISOString();
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso, n) => {
  const d = iso ? new Date(iso) : new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  } catch {
    return empty();
  }
}

function persist(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  window.dispatchEvent(new Event('hotelbridge:enquiries'));
  return db;
}

// ---------- codes ----------
export const PREFIX = { europe: 'HB-EU', japanGroups: 'HB-JP', japanAgents: 'HB-JA' };

function nextCode(list, prefix) {
  const max = list.reduce((m, x) => {
    const n = parseInt(String(x.code || '').replace(`${prefix}-`, ''), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

// ---------- statuses ----------
// "waiting" statuses are the ones where the ball is in their court → follow-up applies.
export const HOTEL_STATUSES = {
  sent:        { label: 'Sent',          color: 'bg-gray-50 text-gray-700 border-gray-200',       waiting: true },
  followed_up: { label: 'Followed up',   color: 'bg-blue-50 text-blue-700 border-blue-200',       waiting: true },
  replied:     { label: 'Replied',       color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  quoted:      { label: 'Quoted',        color: 'bg-purple-50 text-purple-700 border-purple-200' },
  negotiating: { label: 'Negotiating',   color: 'bg-amber-50 text-amber-700 border-amber-200',    waiting: true },
  confirmed:   { label: 'Confirmed',     color: 'bg-green-50 text-green-700 border-green-200' },
  declined:    { label: 'Declined / full', color: 'bg-red-50 text-red-600 border-red-200' },
};

export const REQUIREMENT_STATUSES = {
  open:       { label: 'Collecting rates', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  shortlist:  { label: 'Shortlisting',     color: 'bg-amber-50 text-amber-700 border-amber-200' },
  confirmed:  { label: 'Confirmed',        color: 'bg-green-50 text-green-700 border-green-200' },
  lost:       { label: 'Lost / dropped',   color: 'bg-red-50 text-red-600 border-red-200' },
};

export const AGENT_STATUSES = {
  sent:           { label: 'Sent',            color: 'bg-gray-50 text-gray-700 border-gray-200',         waiting: true },
  followed_up:    { label: 'Followed up',     color: 'bg-blue-50 text-blue-700 border-blue-200',         waiting: true },
  replied:        { label: 'Replied',         color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  interested:     { label: 'Interested',      color: 'bg-amber-50 text-amber-700 border-amber-200' },
  enquiry:        { label: 'Sent an enquiry', color: 'bg-green-50 text-green-700 border-green-200' },
  not_interested: { label: 'Not interested',  color: 'bg-red-50 text-red-600 border-red-200' },
  bounced:        { label: 'Bounced',         color: 'bg-red-50 text-red-600 border-red-200' },
};

export const isFollowUpDue = (row, statuses) =>
  !!row.followUp && statuses[row.status]?.waiting && row.followUp <= todayISO();

// ---------- generic list helpers ----------
function mutate(listKey, fn) {
  const db = load();
  db[listKey] = fn(db[listKey]);
  persist(db);
  return db;
}

export function createEnquiry(listKey, data, childKey) {
  const db = load();
  const item = {
    id: uid(listKey),
    code: nextCode(db[listKey], PREFIX[listKey]),
    createdAt: now(),
    notes: '',
    ...(childKey ? { [childKey]: [] } : {}),
    ...data,
  };
  db[listKey] = [item, ...db[listKey]];
  persist(db);
  return item;
}

export const updateEnquiry = (listKey, id, patch) =>
  mutate(listKey, (l) => l.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: now() } : x)));

export const deleteEnquiry = (listKey, id) => mutate(listKey, (l) => l.filter((x) => x.id !== id));

// child rows: hotels inside a Europe requirement, DMCs inside a Japan group
export function addChildren(listKey, parentId, childKey, rows, followUpDays) {
  return mutate(listKey, (l) =>
    l.map((p) => {
      if (p.id !== parentId) return p;
      const sentAt = todayISO();
      const added = rows.map((r) => ({
        id: uid('c'),
        status: 'sent',
        sentAt,
        followUp: addDays(sentAt, followUpDays),
        threadUrl: '',
        notes: '',
        ...r,
      }));
      return { ...p, [childKey]: [...(p[childKey] || []), ...added], updatedAt: now() };
    })
  );
}

export const updateChild = (listKey, parentId, childKey, childId, patch) =>
  mutate(listKey, (l) =>
    l.map((p) =>
      p.id !== parentId ? p : {
        ...p,
        updatedAt: now(),
        [childKey]: p[childKey].map((c) => (c.id === childId ? { ...c, ...patch } : c)),
      }
    )
  );

export const deleteChild = (listKey, parentId, childKey, childId) =>
  mutate(listKey, (l) =>
    l.map((p) => (p.id !== parentId ? p : { ...p, [childKey]: p[childKey].filter((c) => c.id !== childId) }))
  );

// "Hotel Name, email@x.com, Contact" per line (comma, tab or semicolon). Email optional.
export function parseContactLines(text, nameKey) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.trim().replace(/^"|"$/g, ''));
      const email = parts.find((p) => /\S+@\S+\.\S+/.test(p)) || '';
      const rest = parts.filter((p) => p !== email);
      return { [nameKey]: rest[0] || email, email, contact: rest[1] || '' };
    });
}

// ---------- Gmail ----------
const gmailBase = `https://mail.google.com/mail/?authuser=${encodeURIComponent(GMAIL_ACCOUNT)}`;
export const gmailSearchUrl = (query) => `${gmailBase}#search/${encodeURIComponent(query)}`;
export const gmailForCode = (code) => gmailSearchUrl(`"${code}"`);
export const gmailForContact = (email) => gmailSearchUrl(`from:${email} OR to:${email}`);

export const europeSubject = (req, hotelName) =>
  ['HotelBridge', req.spec || `Group Requirement – ${req.rooms || '?'} Rooms x ${req.departures || '?'} Departures`,
    hotelName || req.destination, req.period, `Ref ${req.code}`].filter(Boolean).join(' | ');

export const japanSubject = (g) =>
  ['HotelBridge', `Group Requirement – ${g.rooms || '?'} Rooms / ${g.pax || '?'} Guests`,
    g.title, g.travelDates, `Ref ${g.code}`].filter(Boolean).join(' | ');

// ---------- backup ----------
export const exportAll = () => JSON.stringify({ version: 1, exportedAt: now(), ...load() }, null, 2);

// Merges by code: an imported enquiry replaces the local one with the same code.
export function importAll(json) {
  const incoming = typeof json === 'string' ? JSON.parse(json) : json;
  const db = load();
  let count = 0;
  for (const key of Object.keys(PREFIX)) {
    const rows = Array.isArray(incoming[key]) ? incoming[key] : [];
    const added = [];
    for (const row of rows) {
      const item = { id: uid(key), createdAt: now(), notes: '', ...row };
      if (!item.code) item.code = nextCode([...db[key], ...added], PREFIX[key]);
      for (const ck of ['hotels', 'dmcs']) {
        if (Array.isArray(item[ck])) item[ck] = item[ck].map((c) => ({ id: uid('c'), notes: '', threadUrl: '', ...c }));
      }
      added.push(item);
      count++;
    }
    // newest code first, like enquiries created in the app
    added.sort((a, b) => b.code.localeCompare(a.code));
    const codes = new Set(added.map((x) => x.code));
    db[key] = [...added, ...db[key].filter((x) => !codes.has(x.code))].sort((a, b) => b.code.localeCompare(a.code));
  }
  persist(db);
  return count;
}

// ---------- summary for sidebar badges / dashboard ----------
export function followUpsDue() {
  const db = load();
  const eu = db.europe.flatMap((r) => r.hotels || []).filter((h) => isFollowUpDue(h, HOTEL_STATUSES)).length;
  const jp = db.japanGroups.flatMap((g) => g.dmcs || []).filter((d) => isFollowUpDue(d, HOTEL_STATUSES)).length
    + db.japanAgents.filter((a) => isFollowUpDue(a, AGENT_STATUSES)).length;
  return { europe: eu, japan: jp };
}
