import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Check,
  FileImage,
  FileText,
  FolderKanban,
  Gauge,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { adminRequest, uploadMedia } from './api';

type Section =
  | 'overview'
  | 'projects'
  | 'skills'
  | 'experience'
  | 'profile'
  | 'resume'
  | 'messages'
  | 'media'
  | 'settings';

type RecordItem = Record<string, unknown> & { id: string };
type Values = Record<string, string | number | boolean>;
type Field = { key: string; label: string; kind?: 'textarea' | 'checkbox' | 'select' | 'number'; options?: string[] };

const navigation: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'Manage Projects', icon: FolderKanban },
  { id: 'skills', label: 'Manage Skills', icon: Gauge },
  { id: 'experience', label: 'Manage Experience', icon: BriefcaseBusiness },
  { id: 'profile', label: 'Manage Profile', icon: UserRound },
  { id: 'resume', label: 'Resume Manager', icon: FileText },
  { id: 'messages', label: 'Messages', icon: Mail },
  { id: 'media', label: 'Media Manager', icon: FileImage },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const fields: Record<'projects' | 'skills' | 'experience', Field[]> = {
  projects: [
    { key: 'title', label: 'Project title' },
    { key: 'description', label: 'Description', kind: 'textarea' },
    { key: 'category', label: 'Category', kind: 'select', options: ['ecommerce', 'food', 'webapp', 'automation'] },
    { key: 'techStack', label: 'Technologies (comma separated)', kind: 'textarea' },
    { key: 'image', label: 'Thumbnail URL' },
    { key: 'liveUrl', label: 'Live demo URL' },
    { key: 'githubUrl', label: 'GitHub URL' },
    { key: 'order', label: 'Display order', kind: 'number' },
    { key: 'featured', label: 'Featured project', kind: 'checkbox' },
  ],
  skills: [
    { key: 'name', label: 'Skill name' },
    { key: 'category', label: 'Category' },
    { key: 'level', label: 'Skill level (0–100)', kind: 'number' },
    { key: 'experience', label: 'Experience label' },
    { key: 'iconName', label: 'Icon name (Lucide)' },
    { key: 'order', label: 'Display order', kind: 'number' },
  ],
  experience: [
    { key: 'role', label: 'Job title' },
    { key: 'organization', label: 'Company / organization' },
    { key: 'period', label: 'Employment dates' },
    { key: 'location', label: 'Location' },
    { key: 'type', label: 'Entry type', kind: 'select', options: ['experience', 'education'] },
    { key: 'description', label: 'Description', kind: 'textarea' },
    { key: 'achievements', label: 'Achievements (one per line)', kind: 'textarea' },
    { key: 'skills', label: 'Skills (comma separated)', kind: 'textarea' },
    { key: 'order', label: 'Display order', kind: 'number' },
    { key: 'current', label: 'Current employment', kind: 'checkbox' },
  ],
};

const emptyValues: Record<'projects' | 'skills' | 'experience', Values> = {
  projects: {
    title: '',
    description: '',
    category: 'webapp',
    techStack: '',
    image: '',
    liveUrl: '',
    githubUrl: '',
    order: 0,
    featured: false,
  },
  skills: { name: '', category: '', level: 80, experience: '', iconName: 'Code', order: 0 },
  experience: {
    role: '',
    organization: '',
    period: '',
    location: '',
    type: 'experience',
    description: '',
    achievements: '',
    skills: '',
    order: 0,
    current: false,
  },
};

function initialValues(kind: 'projects' | 'skills' | 'experience', item?: RecordItem): Values {
  const values = { ...emptyValues[kind] };
  if (!item) return values;
  for (const field of fields[kind]) {
    const value = item[field.key];
    if (Array.isArray(value)) values[field.key] = value.join(kind === 'experience' && field.key === 'achievements' ? '\n' : ', ');
    else if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      values[field.key] = value;
    }
  }
  return values;
}

function toPayload(
  kind: 'projects' | 'skills' | 'experience',
  values: Values,
  selected?: RecordItem,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...(selected || {}), ...values };
  for (const field of ['techStack', 'skills', 'achievements']) {
    if (typeof payload[field] === 'string') {
      payload[field] = (payload[field] as string)
        .split(field === 'achievements' ? '\n' : ',')
        .map((value) => value.trim())
        .filter(Boolean);
    }
  }
  for (const field of ['order', 'level']) {
    if (typeof payload[field] === 'string') payload[field] = Number(payload[field]);
  }
  if (kind === 'projects') {
    payload.tagline = payload.tagline || payload.description;
    payload.fullOverview = payload.fullOverview || payload.description;
    payload.keyFeatures = payload.keyFeatures || [];
    payload.metrics = payload.metrics || '';
  }
  if (kind === 'skills') {
    payload.categoryId = (String(payload.category || 'General')).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }
  return payload;
}

function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isNaN(date.valueOf()) ? String(value) : date.toLocaleDateString();
}

export function AdminDashboard() {
  const [section, setSection] = useState<Section>('overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    adminRequest<{ authenticated: boolean }>('auth/session')
      .then(({ authenticated: isValid }) => {
        if (!isValid) window.location.replace('/admin/login');
        else setAuthenticated(true);
      })
      .catch(() => window.location.replace('/admin/login'))
      .finally(() => setAuthLoading(false));
  }, []);

  const signOut = async () => {
    try {
      await adminRequest('auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      window.location.replace('/admin/login');
    }
  };

  if (authLoading || !authenticated) {
    return <main className="min-h-screen bg-[#08080a] p-8 text-sm text-slate-400">Verifying admin session…</main>;
  }

  const active = navigation.find((item) => item.id === section) || navigation[0];
  const ActiveIcon = active.icon;

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {mobileNav && <button aria-label="Close navigation" onClick={() => setMobileNav(false)} className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[270px] flex-col border-r border-white/10 bg-[#0b0d13] px-4 py-5 text-slate-300 transition-transform lg:translate-x-0 ${mobileNav ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-2">
          <a href="/" className="flex items-center gap-3 text-white">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-linear-to-tr from-cyan-500 to-purple-600 p-px">
              <span className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#0d0d12] font-display text-sm font-black text-cyan-400">GA</span>
            </span>
            <span><span className="block font-display font-bold">Gull Abbas</span><span className="text-[10px] font-mono uppercase tracking-[0.18em] text-slate-500">Portfolio admin</span></span>
          </a>
          <button onClick={() => setMobileNav(false)} className="rounded-lg p-2 text-slate-400 lg:hidden" aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="mt-9 px-3 text-[10px] font-mono uppercase tracking-[0.2em] text-slate-600">Workspace</div>
        <nav className="mt-3 flex-1 space-y-1 overflow-y-auto">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => { setSection(id); setMobileNav(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition ${section === id ? 'bg-cyan-400/10 font-medium text-cyan-300 ring-1 ring-cyan-400/15' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="mt-4 border-t border-white/10 pt-4">
          <button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] text-slate-400 transition hover:bg-red-400/10 hover:text-red-300"><LogOut size={16} />Logout</button>
          <a href="/" className="mt-2 flex items-center justify-between rounded-xl px-3 py-2.5 text-xs text-slate-500 hover:bg-white/5 hover:text-white">View portfolio<ArrowUpRight size={14} /></a>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[270px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileNav(true)} aria-label="Open navigation" className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"><Menu size={18} /></button>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-cyan-300"><ActiveIcon size={17} /></div>
            <div><h1 className="text-sm font-semibold text-slate-900">{active.label}</h1><p className="text-[11px] text-slate-500">Portfolio content workspace</p></div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-700 sm:flex"><ShieldCheck size={14} />Secure admin session</div>
        </header>
        <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9">
          {section === 'overview' && <Overview onOpen={setSection} />}
          {['projects', 'skills', 'experience'].includes(section) && (
            <EntityManager key={section} kind={section as 'projects' | 'skills' | 'experience'} />
          )}
          {section === 'profile' && <ProfileManager />}
          {section === 'resume' && <ResumeManager />}
          {section === 'messages' && <MessagesManager />}
          {section === 'media' && <MediaManager />}
          {section === 'settings' && <SettingsPanel />}
        </div>
      </main>
    </div>
  );
}

function PageTitle({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-700">{eyebrow}</p><h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2><p className="mt-1.5 text-sm text-slate-500">{description}</p></div>
      {action}
    </div>
  );
}

function Overview({ onOpen }: { onOpen: (section: Section) => void }) {
  const [data, setData] = useState<{
    counts: Record<string, number>;
    recentMessages: RecordItem[];
    recentProjects: RecordItem[];
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    adminRequest<typeof data>('admin/overview')
      .then((result) => setData(result))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  const metrics = [
    { label: 'Total projects', key: 'projects', icon: FolderKanban, color: 'bg-cyan-50 text-cyan-700' },
    { label: 'Total skills', key: 'skills', icon: Gauge, color: 'bg-violet-50 text-violet-700' },
    { label: 'Experience entries', key: 'experience', icon: BriefcaseBusiness, color: 'bg-amber-50 text-amber-700' },
    { label: 'Contact messages', key: 'messages', icon: Mail, color: 'bg-emerald-50 text-emerald-700' },
  ];

  return (
    <>
      <PageTitle eyebrow="Dashboard" title="Welcome back" description="A quick snapshot of your portfolio content." />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, key, icon: Icon, color }) => (
          <div key={key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-500">{label}</span><span className={`flex h-9 w-9 items-center justify-center rounded-xl ${color}`}><Icon size={17} /></span></div>
            <p className="mt-5 text-3xl font-semibold tracking-tight text-slate-900">{loading ? '…' : data?.counts[key] ?? '—'}</p>
            <p className="mt-1 text-[11px] text-slate-400">Synced with portfolio database</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between"><div><h3 className="text-sm font-semibold">Recent messages</h3><p className="mt-1 text-xs text-slate-500">Latest contact form submissions</p></div><button onClick={() => onOpen('messages')} className="text-xs font-medium text-cyan-700 hover:text-cyan-900">View all →</button></div>
          <div className="divide-y divide-slate-100">
            {loading ? <EmptyState text="Loading messages…" /> : data?.recentMessages.length ? data.recentMessages.map((message) => <div key={message.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{String(message.name || 'Visitor')}<span className="ml-2 text-[11px] font-normal text-slate-500">{String(message.email || '')}</span></p><p className="mt-1 truncate text-xs text-slate-500">{String(message.subject || message.message || '')}</p></div><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${message.isRead ? 'bg-slate-200' : 'bg-cyan-500'}`} /></div>) : <EmptyState text="No contact messages yet." />}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between"><div><h3 className="text-sm font-semibold">Recent projects</h3><p className="mt-1 text-xs text-slate-500">Projects currently in your portfolio</p></div><button onClick={() => onOpen('projects')} className="text-xs font-medium text-cyan-700 hover:text-cyan-900">Manage →</button></div>
          <div className="divide-y divide-slate-100">
            {loading ? <EmptyState text="Loading projects…" /> : data?.recentProjects.length ? data.recentProjects.map((project) => <div key={project.id} className="flex items-center gap-3 py-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><FolderKanban size={15} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{String(project.title || 'Untitled project')}</p><p className="mt-1 truncate text-xs text-slate-500">{String(project.category || 'Project')}</p></div>{project.featured === true && <span className="rounded-full bg-cyan-50 px-2 py-1 text-[10px] text-cyan-700">Featured</span>}</div>) : <EmptyState text="No projects yet." />}
          </div>
        </section>
      </div>
    </>
  );
}

function EntityManager({ kind }: { kind: 'projects' | 'skills' | 'experience' }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [selected, setSelected] = useState<RecordItem | undefined>();
  const [values, setValues] = useState<Values>(emptyValues[kind]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const title = kind === 'projects' ? 'Projects' : kind === 'skills' ? 'Skills' : 'Experience';
  const endpoint = `admin/${kind}`;

  const reload = async () => {
    setLoading(true);
    try {
      const result = await adminRequest<{ items: RecordItem[] }>(endpoint);
      setItems(result.items);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { reload().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load entries.')); }, [endpoint]);

  const begin = (item?: RecordItem) => {
    setSelected(item);
    setValues(initialValues(kind, item));
    setEditing(true);
    setError('');
    setNotice('');
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = toPayload(kind, values, selected);
      await adminRequest(endpoint + (selected ? `/${encodeURIComponent(selected.id)}` : ''), {
        method: selected ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      await reload();
      setEditing(false);
      setNotice(`${title.slice(0, -1)} ${selected ? 'updated' : 'added'} successfully.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save this entry.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (item: RecordItem) => {
    if (!window.confirm(`Delete "${String(item.title || item.name || item.role || 'this entry')}"?`)) return;
    setError('');
    try {
      await adminRequest(`${endpoint}/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setNotice('Entry deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete this entry.');
    }
  };

  return (
    <>
      <PageTitle
        eyebrow="Content management"
        title={`Manage ${title}`}
        description={`Create, update, reorder, and remove ${title.toLowerCase()} shown on your public portfolio.`}
        action={<button onClick={() => begin()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-700"><Plus size={15} />Add {title.slice(0, -1)}</button>}
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {editing && (
        <form onSubmit={save} className="mb-6 rounded-2xl border border-cyan-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center justify-between"><div><h3 className="font-semibold">{selected ? 'Edit entry' : 'New entry'}</h3><p className="mt-1 text-xs text-slate-500">Changes are saved to the portfolio database.</p></div><button type="button" onClick={() => setEditing(false)} aria-label="Close editor" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={17} /></button></div>
          <div className="grid gap-4 md:grid-cols-2">
            {fields[kind].map((field) => <FieldControl key={field.key} field={field} value={values[field.key] ?? ''} onChange={(value) => setValues((current) => ({ ...current, [field.key]: value }))} />)}
            {kind === 'projects' && <ImageField value={String(values.image || '')} onChange={(value, publicId) => setValues((current) => ({ ...current, image: value, imagePublicId: publicId }))} />}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50">Cancel</button><button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"><Save size={14} />{busy ? 'Saving…' : 'Save changes'}</button></div>
        </form>
      )}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <EmptyState text="Loading entries…" /> : items.length ? items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-4 last:border-0 sm:px-5">
            {kind === 'projects' && typeof item.image === 'string' ? <img src={item.image} alt="" className="h-11 w-14 rounded-lg border border-slate-200 object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">{kind === 'skills' ? <Gauge size={17} /> : kind === 'experience' ? <BriefcaseBusiness size={17} /> : <FolderKanban size={17} />}</span>}
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{String(item.title || item.name || item.role || 'Untitled')}</p><p className="mt-1 truncate text-xs text-slate-500">{String(item.category || item.organization || (Array.isArray(item.techStack) ? item.techStack.join(', ') : ''))}</p></div>
            {item.featured === true && <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-[10px] font-medium text-cyan-700">Featured</span>}
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-[10px] text-slate-500">Order {String(item.order ?? 0)}</span>
            <div className="flex gap-1"><button onClick={() => begin(item)} aria-label="Edit entry" className="rounded-lg p-2 text-slate-500 hover:bg-cyan-50 hover:text-cyan-700"><Pencil size={15} /></button><button onClick={() => void remove(item)} aria-label="Delete entry" className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button></div>
          </div>
        )) : <EmptyState text="No entries found. Add your first entry to get started." />}
      </div>
    </>
  );
}

function FieldControl({ field, value, onChange }: { field: Field; value: string | number | boolean; onChange: (value: string | number | boolean) => void }) {
  if (field.kind === 'checkbox') {
    return <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm text-slate-700"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-cyan-700" />{field.label}</label>;
  }
  const className = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-500';
  return (
    <label className={`block space-y-1.5 text-xs font-medium text-slate-600 ${field.kind === 'textarea' ? 'md:col-span-2' : ''}`}>
      {field.label}
      {field.kind === 'textarea' ? <textarea rows={3} value={String(value)} onChange={(event) => onChange(event.target.value)} className={`${className} resize-y`} /> :
        field.kind === 'select' ? <select value={String(value)} onChange={(event) => onChange(event.target.value)} className={className}>{field.options?.map((option) => <option key={option} value={option}>{option}</option>)}</select> :
          <input type={field.kind === 'number' ? 'number' : 'text'} value={String(value)} onChange={(event) => onChange(event.target.value)} className={className} />}
    </label>
  );
}

function ImageField({ value, onChange }: { value: string; onChange: (url: string, publicId: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError('Use a JPG, PNG, WebP, or GIF image up to 3 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const media = await uploadMedia(file);
      onChange(media.url, media.publicId);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload image.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 md:col-span-2">
      <label className="block space-y-1.5 text-xs font-medium text-slate-600">Or upload thumbnail<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => void upload(event.target.files?.[0])} className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" /></label>
      {busy && <p className="text-xs text-slate-500">Uploading securely…</p>}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      {value && <img src={value} alt="Project preview" className="h-28 w-48 rounded-xl border border-slate-200 object-cover" />}
    </div>
  );
}

function ProfileManager() {
  const [profile, setProfile] = useState<RecordItem | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    adminRequest<{ item: RecordItem }>('admin/profile').then(({ item }) => {
      setProfile(item);
      const contact = (item.contact || {}) as Record<string, string>;
      setValues({
        name: String(item.name || ''),
        title: String(item.title || ''),
        tagline: String(item.tagline || ''),
        bio: String(item.bio || ''),
        extendedBio: String(item.extendedBio || ''),
        portraitImage: String(item.portraitImage || ''),
        portraitPublicId: String(item.portraitPublicId || ''),
        email: String(contact.email || ''),
        phone: String(contact.phone || ''),
        rawPhone: String(contact.rawPhone || ''),
        location: String(contact.location || ''),
        shortLocation: String(contact.shortLocation || ''),
        github: String(contact.github || ''),
        linkedin: String(contact.linkedin || ''),
      });
    }).catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load profile.')).finally(() => setLoading(false));
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const previousContact = (profile?.contact || {}) as Record<string, unknown>;
      await adminRequest('admin/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: values.name,
          title: values.title,
          tagline: values.tagline,
          bio: values.bio,
          extendedBio: values.extendedBio,
          portraitImage: values.portraitImage,
          portraitPublicId: values.portraitPublicId,
          contact: { ...previousContact, email: values.email, phone: values.phone, rawPhone: values.rawPhone, location: values.location, shortLocation: values.shortLocation, github: values.github, linkedin: values.linkedin },
        }),
      });
      setNotice('Profile updated. Changes will appear on your public portfolio.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update profile.');
    } finally {
      setBusy(false);
    }
  };
  const set = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <>
      <PageTitle eyebrow="Public details" title="Manage Profile" description="Update your public profile and contact details." />
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {loading && <div className="max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading profile…</div>}
      {profile && <form onSubmit={save} className="max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="grid gap-4 md:grid-cols-2">
          {[
            ['name', 'Full name'],
            ['title', 'Professional title'],
            ['tagline', 'Short tagline'],
            ['email', 'Contact email'],
            ['phone', 'Phone number'],
            ['rawPhone', 'Phone number for links'],
            ['location', 'Location'],
            ['shortLocation', 'Short location'],
            ['github', 'GitHub URL'],
            ['linkedin', 'LinkedIn URL'],
          ].map(([key, label]) => <label key={key} className="space-y-1.5 text-xs font-medium text-slate-600">{label}<input value={values[key] || ''} onChange={(event) => set(key, event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-cyan-500" /></label>)}
          <label className="space-y-1.5 text-xs font-medium text-slate-600 md:col-span-2">Bio<textarea rows={4} value={values.bio || ''} onChange={(event) => set('bio', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-cyan-500" /></label>
          <label className="space-y-1.5 text-xs font-medium text-slate-600 md:col-span-2">About section<textarea rows={4} value={values.extendedBio || ''} onChange={(event) => set('extendedBio', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-cyan-500" /></label>
          <div className="space-y-2 md:col-span-2"><label className="block space-y-1.5 text-xs font-medium text-slate-600">Profile picture URL<input value={values.portraitImage || ''} onChange={(event) => set('portraitImage', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-cyan-500" /></label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 3 * 1024 * 1024) { setError('Use a JPG, PNG, WebP, or GIF image up to 3 MB.'); return; } try { const media = await uploadMedia(file); set('portraitImage', media.url); set('portraitPublicId', media.publicId); } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload profile picture.'); } }} className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" /></div>
        </div>
        <div className="mt-6 flex justify-end"><button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"><Save size={14} />{busy ? 'Saving…' : 'Save profile'}</button></div>
      </form>}
    </>
  );
}

function ResumeManager() {
  const [resume, setResume] = useState<RecordItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    adminRequest<{ item: RecordItem | null }>('admin/resume').then(({ item }) => setResume(item)).catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load resume.')).finally(() => setLoading(false));
  }, []);

  const upload = async (file?: File) => {
    if (!file) return;
    if (file.type !== 'application/pdf' || file.size > 3 * 1024 * 1024) {
      setError('Choose a PDF file up to 3 MB.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const media = await uploadMedia(file);
      await adminRequest('admin/resume', {
        method: 'PUT',
        body: JSON.stringify({ url: media.url, publicId: media.publicId, filename: file.name }),
      });
      setResume({ id: 'current', url: media.url, publicId: media.publicId, filename: file.name });
      setNotice('Resume updated. The public download link now points to the new PDF.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload resume.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageTitle eyebrow="Documents" title="Resume Manager" description="Replace the PDF used by the public Download CV links." />
      {notice && <Notice tone="success">{notice}</Notice>}{error && <Notice tone="error">{error}</Notice>}
      {loading && <p className="mb-3 text-xs text-slate-500">Loading resume…</p>}
      <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-4"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700"><FileText size={22} /></span><div><h3 className="font-semibold text-slate-900">Current resume</h3>        {typeof resume?.url === 'string' ? <><a href={resume.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-cyan-700 hover:underline">{String(resume.filename || 'Open resume')}<ArrowUpRight size={13} /></a><p className="mt-1 text-xs text-slate-500">Uploaded to your Cloudinary media library.</p></> : <p className="mt-1 text-sm text-slate-500">No Cloudinary resume has been uploaded yet; the existing public PDF remains available.</p>}</div></div>
        {typeof resume?.url === 'string' && <iframe title="Current resume preview" src={`${resume.url}#toolbar=0`} className="mt-6 h-[420px] w-full rounded-xl border border-slate-200" />}
        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center transition hover:border-cyan-400 hover:bg-cyan-50/40"><ImagePlus size={21} className="text-cyan-700" /><span className="text-sm font-medium text-slate-700">{busy ? 'Uploading resume…' : 'Choose a PDF to upload or replace'}</span><span className="text-xs text-slate-500">PDF only · Up to 3 MB</span><input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => void upload(event.target.files?.[0])} className="sr-only" /></label>
      </section>
    </>
  );
}

function MessagesManager() {
  const [messages, setMessages] = useState<RecordItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const reload = () => adminRequest<{ items: RecordItem[] }>('admin/messages').then(({ items }) => setMessages(items));
  useEffect(() => { reload().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load messages.')).finally(() => setLoading(false)); }, []);

  const setRead = async (message: RecordItem) => {
    setBusyId(message.id);
    try {
      await adminRequest(`admin/messages/${encodeURIComponent(message.id)}`, { method: 'PUT', body: JSON.stringify({ isRead: !message.isRead }) });
      setMessages((items) => items.map((item) => item.id === message.id ? { ...item, isRead: !message.isRead } : item));
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to update message.'); }
    finally { setBusyId(''); }
  };
  const remove = async (message: RecordItem) => {
    if (!window.confirm('Delete this contact message?')) return;
    try { await adminRequest(`admin/messages/${encodeURIComponent(message.id)}`, { method: 'DELETE' }); setMessages((items) => items.filter((item) => item.id !== message.id)); }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to delete message.'); }
  };

  return (
    <>
      <PageTitle eyebrow="Inbox" title="Contact messages" description="Review messages sent through the public contact form." />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="space-y-3">{messages.map((message) => <article key={message.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${message.isRead ? 'border-slate-200' : 'border-cyan-200'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{String(message.name || 'Visitor')}</h3>{!message.isRead && <span className="rounded-full bg-cyan-50 px-2 py-0.5 text-[10px] font-medium text-cyan-700">Unread</span>}</div><a href={`mailto:${String(message.email || '')}`} className="mt-1 block text-xs text-cyan-700 hover:underline">{String(message.email || '')}</a></div><span className="text-[11px] text-slate-400">{formatDate(message.submittedAt)}</span></div>
        <h4 className="mt-4 text-sm font-medium text-slate-800">{String(message.subject || 'Portfolio inquiry')}</h4><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{String(message.message || '')}</p>
        <div className="mt-4 flex gap-2"><button disabled={busyId === message.id} onClick={() => void setRead(message)} className="rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">{message.isRead ? 'Mark unread' : 'Mark read'}</button><button onClick={() => void remove(message)} className="rounded-lg border border-red-100 px-3 py-2 text-[11px] font-medium text-red-600 hover:bg-red-50">Delete</button></div>
      </article>)}
        {loading && <div className="rounded-2xl border border-slate-200 bg-white"><EmptyState text="Loading messages…" /></div>}
        {!loading && !messages.length && <div className="rounded-2xl border border-slate-200 bg-white"><EmptyState text="No messages yet." /></div>}
      </div>
    </>
  );
}

function MediaManager() {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reload = () => adminRequest<{ items: RecordItem[] }>('admin/media').then(({ items: media }) => setItems(media));
  useEffect(() => { reload().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load media.')).finally(() => setLoading(false)); }, []);
  const add = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError('Use a JPG, PNG, WebP, GIF, or PDF file up to 3 MB.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try { await uploadMedia(file); await reload(); setNotice('Media uploaded successfully.'); }
    catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload media.'); }
    finally { setBusy(false); }
  };
  const remove = async (item: RecordItem) => {
    if (!window.confirm('Delete this media from Cloudinary? Referenced media cannot be deleted.')) return;
    setError('');
    try { await adminRequest(`admin/media/${encodeURIComponent(String(item.publicId || item.id))}`, { method: 'DELETE' }); setItems((list) => list.filter((entry) => entry.id !== item.id)); setNotice('Media deleted.'); }
    catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete media.'); }
  };
  return (
    <>
      <PageTitle eyebrow="Cloudinary library" title="Media Manager" description="Upload, preview, and remove unused portfolio assets." action={<label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700"><Plus size={15} />{busy ? 'Uploading…' : 'Upload media'}<input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(event) => void add(event.target.files?.[0])} className="sr-only" /></label>} />
      {notice && <Notice tone="success">{notice}</Notice>}{error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{items.map((item) => <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {item.resourceType === 'raw' || item.format === 'pdf' ? <a href={String(item.url)} target="_blank" rel="noopener noreferrer" className="flex h-40 items-center justify-center bg-slate-50 text-cyan-700"><FileText size={38} /></a> : <img src={String(item.url)} alt="" className="h-40 w-full bg-slate-100 object-cover" />}
        <div className="p-3"><p className="truncate text-xs font-medium text-slate-700">{String(item.publicId || item.id)}</p><p className="mt-1 text-[10px] text-slate-400">{formatDate(item.uploadedAt)}</p><div className="mt-3 flex justify-between"><a href={String(item.url)} target="_blank" rel="noopener noreferrer" className="text-[11px] font-medium text-cyan-700 hover:underline">Preview</a><button onClick={() => void remove(item)} aria-label="Delete media" className="text-slate-400 hover:text-red-600"><Trash2 size={14} /></button></div></div>
      </article>)}</div>
      {loading && <div className="rounded-2xl border border-slate-200 bg-white"><EmptyState text="Loading media…" /></div>}
      {!loading && !items.length && <div className="rounded-2xl border border-slate-200 bg-white"><EmptyState text="Your Cloudinary media library is empty." /></div>}
    </>
  );
}

function SettingsPanel() {
  const [status, setStatus] = useState<Record<string, boolean> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { adminRequest<{ configured: Record<string, boolean> }>('admin/settings').then((result) => setStatus(result.configured)).catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load settings.')); }, []);
  const checks = useMemo(() => [
    ['Database connection', status?.database],
    ['Admin credentials', status?.admin],
    ['Cloudinary media uploads', status?.cloudinary],
  ] as const, [status]);
  return (
    <>
      <PageTitle eyebrow="Configuration" title="Settings" description="Review integration readiness without exposing private configuration." />
      {error && <Notice tone="error">{error}</Notice>}
      {!status && !error && <p className="mb-3 text-xs text-slate-500">Checking service configuration…</p>}
      <div className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <h3 className="text-sm font-semibold">Service status</h3><p className="mt-1 text-xs text-slate-500">Secrets are only read by server routes and are never shown here.</p>
        <div className="mt-5 divide-y divide-slate-100">{checks.map(([label, ready]) => <div key={label} className="flex items-center justify-between py-3 text-sm"><span>{label}</span><span className={`inline-flex items-center gap-1.5 text-xs ${ready ? 'text-emerald-700' : 'text-amber-700'}`}>{ready ? <Check size={14} /> : <X size={14} />}{ready ? 'Configured' : 'Missing environment variables'}</span></div>)}</div>
        <p className="mt-5 rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-600">Set ADMIN_EMAIL, ADMIN_PASSWORD_HASH, MONGODB_URI, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your local private environment and Vercel Project Settings. Never place secrets in VITE_* variables.</p>
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: 'success' | 'error'; children: React.ReactNode }) {
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`mb-4 rounded-xl border px-4 py-3 text-xs ${tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{children}</p>;
}

function EmptyState({ text }: { text: string }) {
  return <p className="px-4 py-8 text-center text-xs text-slate-400">{text}</p>;
}
