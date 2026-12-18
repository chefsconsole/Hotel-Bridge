import { useEffect, useRef, useState } from 'react';
import { Mail, Copy, Check, Download, Upload, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { exportAll, importAll, load } from '../../lib/enquiriesStore';

// Re-render whenever the store changes (this tab or a CSV/JSON import).
export function useEnquiries() {
  const [db, setDb] = useState(load);
  useEffect(() => {
    const refresh = () => setDb(load());
    window.addEventListener('hotelbridge:enquiries', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('hotelbridge:enquiries', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return db;
}

export const StatusSelect = ({ value, statuses, onChange, className = '' }) => {
  const s = statuses[value] || Object.values(statuses)[0];
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`text-[11px] font-semibold rounded-full border px-2 py-1 outline-none cursor-pointer ${s.color} ${className}`}
    >
      {Object.entries(statuses).map(([k, v]) => (
        <option key={k} value={k}>{v.label}</option>
      ))}
    </select>
  );
};

export const StatusPill = ({ value, statuses }) => {
  const s = statuses[value];
  if (!s) return null;
  return (
    <span className={`inline-flex text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${s.color}`}>
      {s.label}
    </span>
  );
};

export const CodeBadge = ({ code }) => (
  <span className="font-mono text-[11px] font-bold whitespace-nowrap px-2 py-0.5 rounded-md bg-primary/5 text-primary border border-primary/10">
    {code}
  </span>
);

export const IconLink = ({ href, title, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    title={title}
    className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-600 flex items-center justify-center transition-colors shrink-0"
  >
    {children}
  </a>
);

export const GmailLink = ({ href, title = 'Open in Gmail' }) => (
  <IconLink href={href} title={title}><Mail className="w-3.5 h-3.5" /></IconLink>
);

export const ThreadLink = ({ href }) =>
  href ? <IconLink href={href} title="Open saved Gmail thread"><Link2 className="w-3.5 h-3.5" /></IconLink> : null;

export const CopyButton = ({ text, label = 'Copy', title }) => {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      toast.success(`${label} copied`);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error('Could not copy — select the text manually');
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={title || text}
      className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-600 flex items-center justify-center transition-colors shrink-0"
    >
      {done ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
};

// Inline text/number/date field that saves on blur or Enter.
export const InlineField = ({ value, onSave, type = 'text', placeholder = '—', className = '' }) => {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  const commit = () => { if (String(v) !== String(value ?? '')) onSave(type === 'number' && v !== '' ? Number(v) : v); };
  return (
    <input
      type={type}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      title={type === 'text' && v ? String(v) : undefined}
      className={`h-8 rounded-lg border border-transparent hover:border-gray-200 focus:border-secondary bg-transparent focus:bg-white px-2 text-sm outline-none w-full ${className}`}
    />
  );
};

export const Stat = ({ label, value, sub, accent = 'from-gray-500 to-gray-700', icon: Icon, onClick, active }) => (
  <button
    type="button"
    onClick={onClick}
    className={`bg-white rounded-2xl p-4 border flex items-center gap-3 text-left transition-all ${
      active ? 'border-secondary shadow-md' : 'border-gray-100 hover:border-gray-200'
    } ${onClick ? '' : 'cursor-default'}`}
  >
    {Icon && (
      <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${accent} flex items-center justify-center shrink-0`}>
        <Icon className="w-4 h-4 text-white" />
      </div>
    )}
    <div className="min-w-0">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-serif font-bold text-primary tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-gray-400 truncate">{sub}</div>}
    </div>
  </button>
);

export const BackupButtons = () => {
  const fileRef = useRef(null);
  const download = () => {
    const blob = new Blob([exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hotelbridge-enquiries-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const n = importAll(await f.text());
      toast.success(`Imported ${n} enquiries`);
    } catch {
      toast.error('That file is not a HotelBridge enquiries backup');
    }
    e.target.value = '';
  };
  const cls = 'px-3 py-2 rounded-xl border border-gray-200 bg-white hover:border-secondary text-xs font-semibold text-gray-700 flex items-center gap-1.5';
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => fileRef.current?.click()} className={cls}>
        <Upload className="w-3.5 h-3.5" /> Import
      </button>
      <button type="button" onClick={download} className={cls}>
        <Download className="w-3.5 h-3.5" /> Backup
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
    </div>
  );
};

export const fieldCls = 'h-10 rounded-xl border border-gray-200 focus:border-secondary focus:ring-1 focus:ring-secondary/20 bg-white text-sm px-3 outline-none w-full';
export const goldBtn = 'px-4 py-2.5 rounded-xl btn-gold border-0 text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-40';

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—';

export const money = (n, cur = 'EUR') =>
  n === '' || n == null || Number.isNaN(Number(n))
    ? '—'
    : new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(Number(n));

export const ThreadUrlButton = ({ value, onSave }) => (
  <button
    type="button"
    title={value ? 'Change saved Gmail thread link' : 'Paste the Gmail thread link'}
    onClick={() => {
      const v = window.prompt('Paste the Gmail thread URL (open the email → copy the address bar):', value || '');
      if (v !== null) onSave(v.trim());
    }}
    className="h-8 px-2 rounded-lg bg-gray-50 hover:bg-secondary hover:text-white text-gray-500 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap"
  >
    {value ? 'Link ✓' : '+ Link'}
  </button>
);
