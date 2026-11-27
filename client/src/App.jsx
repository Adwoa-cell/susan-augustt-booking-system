import { useEffect, useState } from 'react';
import { CalendarDays, Check, CircleDollarSign, ClipboardList, FileText, Headphones, LayoutDashboard, LogOut, Menu, Music2, Plus, Send, Sparkles, Users, X } from 'lucide-react';
import { api, money } from './api.js';
import { isSupabaseConfigured, supabase } from './supabase.js';

const statusNames = {
  enquiry: 'Enquiry', quoted: 'Quoted', confirmed: 'Confirmed', in_production: 'In production', completed: 'Completed', declined: 'Declined',
  draft: 'Draft', sent: 'Awaiting response', approved: 'Approved', invoiced: 'Invoiced', unpaid: 'Unpaid', partial: 'Part paid', paid: 'Paid'
};
const navItems = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'bookings', label: 'Bookings', icon: CalendarDays },
  { id: 'quotes', label: 'Quotes & invoices', icon: FileText },
  { id: 'preparation', label: 'Event preparation', icon: ClipboardList }
];

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [page, setPage] = useState('dashboard');
  const [prepBookingId, setPrepBookingId] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) { setLoading(false); return undefined; }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) { setSession(data.session); setLoading(false); }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) { setSession(nextSession); setProfile(null); }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    setProfileError('');
    api('/me', session.access_token).then((data) => setProfile(data.profile)).catch((reason) => setProfileError(reason.message));
  }, [session]);

  const message = (text, isError = false) => {
    setError(isError ? text : '');
    setNotice(isError ? '' : text);
    window.setTimeout(() => { setNotice(''); setError(''); }, 5000);
  };
  const logout = async () => { await supabase.auth.signOut(); setPage('dashboard'); };

  if (!isSupabaseConfigured) return <Configuration />;
  if (loading) return <div className="loading-screen"><Music2 /><span>Getting the band together…</span></div>;
  if (session && profileError) return <div className="loading-screen"><Music2 /><span>{profileError} Sign out and apply the database migration if needed.</span><button className="button button-primary" onClick={logout}>Sign out</button></div>;
  if (session && !profile) return <div className="loading-screen"><Music2 /><span>Getting the band together…</span></div>;
  if (!session) return <AuthPage onMessage={message} />;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage('dashboard'); }}>
          <span className="brand-mark"><Music2 size={21} /></span>
          <span>SUSAN AUGUSTT<small>BOOKING & PRODUCTION</small></span>
        </a>
        <div className="nav-caption">WORKSPACE</div>
        <nav>{navItems.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-link ${page === id ? 'active' : ''}`} onClick={() => { setPage(id); setMenuOpen(false); }}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}</nav>
        <div className="sidebar-bottom">
          <div className="profile-chip"><span className="avatar">{(profile?.full_name || profile?.email || 'S').slice(0, 1).toUpperCase()}</span><span className="profile-name">{profile?.full_name || profile?.email}<small>{profile?.role === 'admin' ? 'Administrator' : 'Client portal'}</small></span></div>
          <button className="nav-link logout" onClick={logout}><LogOut size={18} /><span>Sign out</span></button>
        </div>
      </aside>
      {menuOpen && <button aria-label="Close menu" className="mobile-backdrop" onClick={() => setMenuOpen(false)} />}
      <main className="main-area">
        <header className="topbar"><button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Open menu"><Menu /></button><div className="breadcrumb">Workspace <span>/</span> {navItems.find((item) => item.id === page)?.label}</div><div className="top-user"><span className="status-dot" /> {profile?.role === 'admin' ? 'Team workspace' : 'Client portal'}</div></header>
        {(notice || error) && <div className={`toast ${error ? 'toast-error' : ''}`}>{error || notice}<button aria-label="Dismiss" onClick={() => { setNotice(''); setError(''); }}><X size={15} /></button></div>}
        <div className="page-content">
          {page === 'dashboard' && <Dashboard token={session.access_token} profile={profile} onMessage={message} go={setPage} />}
          {page === 'bookings' && <Bookings token={session.access_token} profile={profile} onMessage={message} onPrepare={(id) => { setPrepBookingId(id); setPage('preparation'); }} />}
          {page === 'quotes' && <Quotes token={session.access_token} profile={profile} onMessage={message} />}
          {page === 'preparation' && <Preparation token={session.access_token} profile={profile} onMessage={message} initialBookingId={prepBookingId} />}
        </div>
        <footer className="footer">© {new Date().getFullYear()} Susan Augustt · Adorkor Band</footer>
      </main>
    </div>
  );
}

function Configuration() {
  return <div className="config-screen"><div className="config-card"><div className="brand-mark"><Music2 /></div><p className="eyebrow">SETUP NEEDED</p><h1>Connect your Supabase project</h1><p>This application uses Supabase Authentication and PostgreSQL. Add the public project URL and anon key to <code>client/.env</code>, then configure the server keys as described in the README.</p><div className="setup-list"><span>1</span> Copy <code>client/.env.example</code> to <code>client/.env</code><span>2</span> Add your Supabase project URL and anon key<span>3</span> Restart the development server</div></div></div>;
}

function AuthPage({ onMessage }) {
  const [register, setRegister] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  async function submit(event) {
    event.preventDefault(); setSubmitting(true); setFeedback(''); setFormError('');
    try {
      if (register) {
        const { data, error } = await supabase.auth.signUp({ email: form.email, password: form.password, options: { data: { full_name: form.name } } });
        if (error) throw error;
        if (!data.session) setFeedback('Account created. Check your email to confirm your account.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
        if (error) throw error;
      }
    } catch (reason) { setFormError(reason.message); onMessage(reason.message, true); }
    finally { setSubmitting(false); }
  }
  return <div className="auth-page">
    <div className="auth-art"><div className="art-lines" /><div className="art-content"><div className="brand-mark"><Music2 /></div><p className="eyebrow">MAKE IT A NIGHT TO REMEMBER</p><h1>Good music.<br /><em>Great moments.</em></h1><p>Thoughtful bookings and seamless production with Susan Augustt & Adorkor Band.</p><div className="band-tags"><span>2-PIECE</span><span>4-PIECE</span><span>11-PIECE</span></div></div><div className="auth-art-foot">GHANA · AVAILABLE WORLDWIDE</div></div>
    <div className="auth-panel"><form onSubmit={submit} className="auth-form">
      <p className="eyebrow">{register ? 'JOIN THE EXPERIENCE' : 'WELCOME BACK'}</p><h2>{register ? 'Create your account' : 'Sign in to your account'}</h2><p className="muted">{register ? 'Tell us a little about yourself to get started.' : 'Manage your events and bookings in one place.'}</p>
      {feedback && <div className="auth-feedback">{feedback}</div>}{formError && <div className="auth-error">{formError}</div>}
      {register && <label>Full name<input required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" /></label>}
      <label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" /></label>
      <label>Password<input required type="password" minLength={8} autoComplete={register ? 'new-password' : 'current-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" /></label>
      <button className="button button-primary full-button" disabled={submitting}>{submitting ? 'Please wait…' : register ? 'Create account' : 'Sign in'}<span>→</span></button>
      <p className="auth-switch">{register ? 'Already have an account?' : 'New to Susan Augustt?'} <button type="button" onClick={() => setRegister(!register)}>{register ? 'Sign in' : 'Create an account'}</button></p>
    </form><span className="auth-copyright">© Susan Augustt · Adorkor Band</span></div>
  </div>;
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</div>;
}

function Dashboard({ token, profile, onMessage, go }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => { api('/dashboard', token).then(setData).catch((e) => onMessage(e.message, true)).finally(() => setBusy(false)); }, [token]);
  const stats = data?.stats;
  const cards = profile.role === 'admin'
    ? [['Total bookings', stats?.totalBookings, CalendarDays], ['Pending enquiries', stats?.pendingEnquiries, Send], ['Confirmed events', stats?.confirmedBookings, Check], ['Outstanding', money(stats?.outstandingPayments), CircleDollarSign]]
    : [['My bookings', stats?.totalBookings, CalendarDays], ['Pending enquiries', stats?.pendingEnquiries, Send], ['Confirmed events', stats?.confirmedBookings, Check], ['Outstanding', money(stats?.outstandingPayments), CircleDollarSign]];
  return <>
    <PageHeading eyebrow={profile.role === 'admin' ? 'YOUR CONTROL ROOM' : 'YOUR EVENTS'} title={`Good ${greeting()}, ${profile.full_name?.split(' ')[0] || 'there'}.`} description={profile.role === 'admin' ? 'Here’s what’s happening with the band.' : 'Your booking details, event plans, and documents.'} action={<button className="button button-primary" onClick={() => go('bookings')}><Plus size={17} /> {profile.role === 'admin' ? 'Manage bookings' : 'Book the band'}</button>} />
    {busy ? <div className="loading-inline">Loading your latest data…</div> : <>
      <div className="stat-grid">{cards.map(([label, value, Icon], index) => <div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><Icon size={18} /></div><strong>{value ?? (index === 3 ? money(0) : 0)}</strong><small>{index === 3 ? 'GHS balance remaining' : 'Live from your records'}</small></div>)}</div>
      <div className="dashboard-grid">
        <section className="panel upcoming-panel"><div className="panel-heading"><div><p className="eyebrow">ON THE CALENDAR</p><h2>Upcoming events</h2></div><button className="text-button" onClick={() => go('bookings')}>View all →</button></div>
          {data?.upcoming?.length ? <div className="event-list">{data.upcoming.map((event) => <div className="event-row" key={event.id}><div className="date-box"><strong>{new Date(`${event.event_date}T00:00:00`).getDate()}</strong><small>{new Date(`${event.event_date}T00:00:00`).toLocaleDateString('en', { month: 'short' }).toUpperCase()}</small></div><div className="event-details"><strong>{event.title}</strong><span>{event.venue}</span></div><Status status={event.status} /></div>)}</div> : <EmptyState title="Nothing on the calendar yet" text="New enquiries and confirmed shows will appear here." />}
        </section>
        <section className="panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">{profile.role === 'admin' ? 'TEAM UPDATES' : 'GET STARTED'}</p><h2>{profile.role === 'admin' ? 'Recent activity' : 'Plan your event'}</h2></div><Sparkles size={19} className="lime-icon" /></div>
          {profile.role === 'admin' ? data?.activity?.length ? data.activity.map((item) => <div className="activity-row" key={item.id}><span className="activity-bullet" /><div><strong>{item.description}</strong><small>{item.actor_name || 'Team'} · {new Date(item.created_at).toLocaleDateString()}</small></div></div>) : <EmptyState title="Your activity will show here" text="Activity appears as bookings are received and updated." /> : <><p className="muted">Share your event details, budget, and ideas. We’ll help find the right band setup.</p><button className="button button-outline" onClick={() => go('bookings')}>Start a booking enquiry <span>→</span></button></>}
        </section>
      </div>
      <div className="calendar-strip"><div className="calendar-icon"><CalendarDays /></div><div><strong>Every great event starts with a conversation.</strong><span>Our three band configurations make it easy to find the right fit.</span></div><div className="configuration-tags"><span>Two-piece</span><span>Four-piece</span><span>Eleven-piece</span></div></div>
    </>}
  </>;
}
const greeting = () => { const hour = new Date().getHours(); return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'; };

function Bookings({ token, profile, onMessage, onPrepare }) {
  const admin = profile.role === 'admin';
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editFor, setEditFor] = useState('');
  const [saving, setSaving] = useState(false);
  const [brief, setBrief] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [analysing, setAnalysing] = useState(false);
  const [quoteFor, setQuoteFor] = useState(null);
  const [form, setForm] = useState({ title: '', event_date: '', venue: '', event_type: '', band_configuration: '', performance_duration: '', audience_size: '', budget: '', special_requirements: '' });
  async function refresh() { setLoading(true); try { setBookings((await api('/bookings', token)).bookings); } catch (e) { onMessage(e.message, true); } finally { setLoading(false); } }
  useEffect(() => { refresh(); }, [token]);
  async function createBooking(event) {
    event.preventDefault(); setSaving(true);
    try {
      await api('/bookings', token, { method: 'POST', body: { ...form, audience_size: form.audience_size || null, budget: form.budget || null } });
      setForm({ title: '', event_date: '', venue: '', event_type: '', band_configuration: '', performance_duration: '', audience_size: '', budget: '', special_requirements: '' });
      setShowForm(false); onMessage('Your booking enquiry was submitted.'); await refresh();
    } catch (e) { onMessage(e.message, true); } finally { setSaving(false); }
  }
  async function changeStatus(id, status) {
    try { await api(`/bookings/${id}`, token, { method: 'PATCH', body: { status } }); onMessage('Booking status updated.'); await refresh(); }
    catch (e) { onMessage(e.message, true); }
  }
  async function saveBookingEdit(event, id) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const update = Object.fromEntries(formData.entries());
    try { await api(`/bookings/${id}`, token, { method: 'PATCH', body: { ...update, audience_size: update.audience_size || null, budget: update.budget || null } }); onMessage('Booking details saved.'); setEditFor(''); await refresh(); }
    catch (e) { onMessage(e.message, true); }
  }
  async function interpret() {
    setAnalysing(true);
    try { setAnalysis(await api('/assistant/interpret', token, { method: 'POST', body: { brief } })); }
    catch (e) { onMessage(e.message, true); } finally { setAnalysing(false); }
  }
  const applyAnalysis = () => {
    const extracted = analysis?.extracted || {};
    setForm((current) => ({ ...current, event_date: extracted.eventDate || current.event_date, venue: extracted.venue || current.venue, audience_size: extracted.audienceSize || current.audience_size, budget: extracted.budget || current.budget, event_type: extracted.eventType || current.event_type, band_configuration: analysis.recommendation || current.band_configuration, performance_duration: extracted.performanceDuration || current.performance_duration, special_requirements: extracted.specialRequirements || current.special_requirements }));
    setShowForm(true);
  };
  return <>
    <PageHeading eyebrow="BOOKING MANAGEMENT" title={admin ? 'Bookings & enquiries' : 'Your bookings'} description={admin ? 'Review new enquiries and keep every event moving.' : 'Submit an enquiry and track your event details.'} action={!admin && <button className="button button-primary" onClick={() => setShowForm(!showForm)}><Plus size={17} /> New enquiry</button>} />
    {showForm && !admin && <section className="panel form-panel"><div className="panel-heading"><div><p className="eyebrow">NEW EVENT</p><h2>Tell us about your event</h2></div><button className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={18} /></button></div>
      <div className="assistant-box"><div className="assistant-title"><Sparkles size={17} /> Booking assistant <span>AI-assisted when configured · rules-based fallback available</span></div><div className="assistant-entry"><textarea value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Describe your event in your own words. For example: A wedding in Accra on 2026-12-19 for 150 guests, budget GHS 15,000…" rows="2" /><button className="button button-dark" disabled={!brief.trim() || analysing} onClick={interpret}>{analysing ? 'Thinking…' : 'Interpret brief'}</button></div>
        {analysis && <div className="analysis-result"><div><small>{analysis.mode}</small><strong>Suggested: {analysis.recommendation}</strong><span>{analysis.explanation}</span>{analysis.missingDetails?.length > 0 && <span className="missing">Still needed: {analysis.missingDetails.join(', ')}</span>}</div><button className="button button-outline" onClick={applyAnalysis}>Use details</button></div>}
      </div>
      <form className="form-grid" onSubmit={createBooking}>
        <label className="field-wide">Event name<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Ama & Kofi’s Wedding" /></label>
        <label>Event date<input required type="date" min={new Date().toISOString().slice(0, 10)} value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} /></label>
        <label>Venue / location<input required value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Venue and city" /></label>
        <label>Event type<input value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })} placeholder="Wedding, corporate, festival…" /></label>
        <label>Band configuration<select value={form.band_configuration} onChange={(e) => setForm({ ...form, band_configuration: e.target.value })}><option value="">Let’s discuss</option><option>Two-piece</option><option>Four-piece</option><option>Eleven-piece</option></select></label>
        <label>Performance duration<input value={form.performance_duration} onChange={(e) => setForm({ ...form, performance_duration: e.target.value })} placeholder="e.g. 2 x 45 minutes" /></label>
        <label>Expected audience<input type="number" min="0" value={form.audience_size} onChange={(e) => setForm({ ...form, audience_size: e.target.value })} placeholder="Number of guests" /></label>
        <label>Budget (GHS)<input type="number" min="0" step="0.01" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder="Optional" /></label>
        <label className="field-wide">Special requirements<textarea rows="3" value={form.special_requirements} onChange={(e) => setForm({ ...form, special_requirements: e.target.value })} placeholder="Anything else we should know?" /></label>
        <div className="field-wide form-actions"><button className="button button-primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit enquiry'}<span>→</span></button></div>
      </form>
    </section>}
    {loading ? <div className="loading-inline">Loading bookings…</div> : bookings.length === 0 ? <section className="panel"><EmptyState title="No bookings yet" text={admin ? 'Client enquiries will appear here.' : 'When you submit an enquiry, it will appear here.'} /></section> : <div className="booking-list">{bookings.map((booking) => <article className="panel booking-card" key={booking.id}>
      <div className="booking-head"><div className="event-date"><CalendarDays size={16} />{new Date(`${booking.event_date}T00:00:00`).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' })}</div><Status status={booking.status} /></div>
      <div className="booking-main"><div><h2>{booking.title}</h2><p>{booking.venue} {booking.event_type ? `· ${booking.event_type}` : ''}</p>{admin && booking.profiles && <small className="client-name">{booking.profiles.full_name} · {booking.profiles.email}</small>}</div><div className="booking-side"><small>CLIENT BUDGET</small><strong>{booking.budget ? money(booking.budget) : 'Not specified'}</strong></div></div>
      {(booking.band_configuration || booking.performance_duration || booking.audience_size || booking.special_requirements) && <div className="booking-meta">{booking.band_configuration && <span><Music2 size={14} />{booking.band_configuration}</span>}{booking.performance_duration && <span><Headphones size={14} />{booking.performance_duration}</span>}{booking.audience_size && <span><Users size={14} />{booking.audience_size} guests</span>}{booking.special_requirements && <p>{booking.special_requirements}</p>}</div>}
      {admin && <div className="booking-actions"><label>Update status<select value={booking.status} onChange={(e) => changeStatus(booking.id, e.target.value)}>{['enquiry', 'quoted', 'confirmed', 'in_production', 'completed', 'declined'].map((status) => <option value={status} key={status}>{statusNames[status]}</option>)}</select></label><button className="button button-outline" onClick={() => setEditFor(editFor === booking.id ? '' : booking.id)}>Edit details</button><button className="button button-outline" onClick={() => setQuoteFor(quoteFor === booking.id ? null : booking.id)}><CircleDollarSign size={16} /> Create quotation</button><button className="button button-outline" onClick={() => onPrepare(booking.id)}>Prepare event</button></div>}
      {admin && editFor === booking.id && <form className="quote-form" onSubmit={(event) => saveBookingEdit(event, booking.id)}><p className="eyebrow">EDIT BOOKING</p><div className="form-grid compact-grid">
        <label>Event name<input name="title" defaultValue={booking.title} required /></label><label>Event date<input name="event_date" type="date" defaultValue={booking.event_date} required /></label><label>Venue<input name="venue" defaultValue={booking.venue} required /></label><label>Event type<input name="event_type" defaultValue={booking.event_type || ''} /></label><label>Band configuration<select name="band_configuration" defaultValue={booking.band_configuration || ''}><option value="">Not selected</option><option>Two-piece</option><option>Four-piece</option><option>Eleven-piece</option></select></label><label>Performance duration<input name="performance_duration" defaultValue={booking.performance_duration || ''} /></label><label>Audience size<input name="audience_size" type="number" min="0" defaultValue={booking.audience_size || ''} /></label><label>Budget (GHS)<input name="budget" type="number" min="0" step="0.01" defaultValue={booking.budget || ''} /></label><label className="field-wide">Special requirements<textarea name="special_requirements" defaultValue={booking.special_requirements || ''} rows="2" /></label>
      </div><button className="button button-primary">Save booking</button></form>}
      {quoteFor === booking.id && <QuoteForm token={token} booking={booking} onMessage={onMessage} onCreated={() => setQuoteFor(null)} />}
    </article>)}</div>}
  </>;
}

function QuoteForm({ token, booking, onMessage, onCreated }) {
  const [values, setValues] = useState({ musicianFees: '', rehearsalCosts: '', soundSetup: '', transportation: '', otherExpenses: '', taxRate: '0', depositPercent: '50' });
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true);
    try { await api('/quotations', token, { method: 'POST', body: { booking_id: booking.id, ...values } }); onMessage('Draft quotation created. Find it under Quotes & invoices.'); onCreated(); }
    catch (e) { onMessage(e.message, true); } finally { setBusy(false); }
  }
  return <form className="quote-form" onSubmit={submit}><p className="eyebrow">PRICE THIS EVENT · ALL VALUES IN GHS</p><div className="form-grid compact-grid">
    {[['musicianFees', 'Musician fees'], ['rehearsalCosts', 'Rehearsal costs'], ['soundSetup', 'Sound & setup'], ['transportation', 'Transportation'], ['otherExpenses', 'Other expenses'], ['taxRate', 'Tax rate (%)'], ['depositPercent', 'Deposit (%)']].map(([key, label]) => <label key={key}>{label}<input type="number" min="0" step="0.01" required={key !== 'taxRate'} value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} /></label>)}
  </div><button className="button button-primary" disabled={busy}>{busy ? 'Calculating…' : 'Calculate & create draft'}</button></form>;
}

function Quotes({ token, profile, onMessage }) {
  const admin = profile.role === 'admin';
  const [quotes, setQuotes] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payment, setPayment] = useState(null);
  async function refresh() {
    setLoading(true);
    try {
      const [quoteData, invoiceData] = await Promise.all([api('/quotations', token), api('/invoices', token)]);
      setQuotes(quoteData.quotations); setInvoices(invoiceData.invoices);
    } catch (e) { onMessage(e.message, true); } finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, [token]);
  async function action(path, method = 'POST', body) {
    try { await api(path, token, { method, body }); onMessage('Document updated successfully.'); await refresh(); }
    catch (e) { onMessage(e.message, true); }
  }
  async function recordPayment(event, invoice) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action(`/invoices/${invoice.id}/payments`, 'POST', { amount: form.get('amount'), reference: form.get('reference') });
    setPayment(null);
  }
  return <>
    <PageHeading eyebrow="DOCUMENTS & PAYMENTS" title="Quotes & invoices" description={admin ? 'Review, issue, and track client documents.' : 'Review your approved quotations and invoice balances.'} />
    {loading ? <div className="loading-inline">Loading documents…</div> : <>
      <section className="document-section"><div className="section-title"><h2>Quotations</h2><span>{quotes.length} total</span></div>
        {quotes.length === 0 ? <div className="panel"><EmptyState title="No quotations yet" text={admin ? 'Create a quotation from a booking enquiry.' : 'Your quotations will be shared here once prepared.'} /></div> : quotes.map((quote) => <article className="panel quote-card" key={quote.id}>
          <div className="quote-head"><div><p className="eyebrow">QUOTATION · {quote.id.slice(0, 8).toUpperCase()}</p><h3>{quote.bookings?.title || 'Band booking'}</h3><span>{quote.bookings?.event_date ? new Date(`${quote.bookings.event_date}T00:00:00`).toLocaleDateString() : ''} {quote.bookings?.venue ? `· ${quote.bookings.venue}` : ''}</span></div><Status status={quote.status} /></div>
          <div className="quote-lines">{(quote.items || []).map((item, index) => <div key={index}><span>{item.description}</span><span>{money(item.amount, quote.currency)}</span></div>)}<div><span>Subtotal</span><span>{money(quote.subtotal, quote.currency)}</span></div>{Number(quote.tax) > 0 && <div><span>Tax ({quote.tax_rate}%)</span><span>{money(quote.tax, quote.currency)}</span></div>}<div className="quote-total"><strong>Total</strong><strong>{money(quote.total, quote.currency)}</strong></div><div><span>Deposit ({quote.deposit_percent}%)</span><span>{money(quote.deposit, quote.currency)}</span></div><div><span>Balance</span><span>{money(quote.balance, quote.currency)}</span></div></div>
          <div className="quote-actions"><button className="button button-outline" onClick={() => exportQuotePdf(quote, onMessage)}><FileText size={15} /> Print / Save PDF</button>
            {admin && quote.status === 'draft' && <button className="button button-primary" onClick={() => action(`/quotations/${quote.id}/send`)}><Send size={15} /> Send to client</button>}
            {!admin && quote.status === 'sent' && <><button className="button button-primary" onClick={() => action(`/quotations/${quote.id}/status`, 'PATCH', { status: 'approved' })}><Check size={15} /> Accept</button><button className="button button-outline" onClick={() => action(`/quotations/${quote.id}/status`, 'PATCH', { status: 'declined' })}>Decline</button></>}
            {admin && quote.status === 'approved' && <button className="button button-primary" onClick={() => action(`/quotations/${quote.id}/invoice`)}><Plus size={15} /> Generate invoice</button>}
          </div>
        </article>)}
      </section>
      <section className="document-section"><div className="section-title"><h2>Invoices</h2><span>{invoices.length} total</span></div>
        {invoices.length === 0 ? <div className="panel empty-inline">Invoices appear here when an approved quotation is converted.</div> : invoices.map((invoice) => <article className="panel invoice-card" key={invoice.id}><div><p className="eyebrow">INVOICE · {invoice.id.slice(0, 8).toUpperCase()}</p><h3>{invoice.bookings?.title || 'Band booking'}</h3><span>Issued {new Date(invoice.created_at).toLocaleDateString()}</span></div><div className="invoice-amount"><small>AMOUNT DUE</small><strong>{money(invoice.balance)}</strong><Status status={invoice.status} /></div>{admin && invoice.balance > 0 && <button className="button button-outline" onClick={() => setPayment(payment === invoice.id ? null : invoice.id)}>Record payment</button>}{payment === invoice.id && <form className="payment-form" onSubmit={(e) => recordPayment(e, invoice)}><label>Amount<input name="amount" type="number" min="0.01" max={invoice.balance} step="0.01" required /></label><label>Reference<input name="reference" placeholder="Transaction reference" /></label><button className="button button-primary">Save payment</button></form>}</article>)}
      </section>
    </>}
  </>;
}

function exportQuotePdf(quote, onMessage) {
  const popup = window.open('', '_blank');
  if (!popup) {
    onMessage('The print window was blocked. Allow pop-ups for this site and try again.', true);
    return;
  }
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
  const lines = (quote.items || []).map((item) => `<tr><td>${escapeHtml(item.description)}</td><td>${escapeHtml(money(item.amount, quote.currency))}</td></tr>`).join('');
  const eventTitle = escapeHtml(quote.bookings?.title || 'Band booking');
  const eventDetails = [quote.bookings?.event_date, quote.bookings?.venue].filter(Boolean).map(escapeHtml).join(' · ');
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Quotation - ${eventTitle}</title><style>
    body{font:14px Arial,sans-serif;color:#222;margin:48px auto;max-width:760px;padding:0 28px}
    header{border-bottom:3px solid #c9ef48;padding-bottom:20px;margin-bottom:28px}
    h1{font-size:24px;margin:0 0 7px}small,.muted{color:#777}
    table{width:100%;border-collapse:collapse;margin:24px 0}
    td{padding:10px 4px;border-bottom:1px solid #ddd}td:last-child{text-align:right}
    .totals{max-width:330px;margin-left:auto}.totals p{display:flex;justify-content:space-between}
    .total{font-weight:bold;font-size:17px;border-top:1px solid #999;padding-top:12px}
    footer{margin-top:42px;border-top:1px solid #ddd;padding-top:12px;color:#777;font-size:11px}
    @media print{body{margin:0 auto;padding:20px}}
  </style></head><body><header><small>SUSAN AUGUSTT · ADORKOR BAND</small><h1>Quotation</h1><strong>${eventTitle}</strong><div class="muted">${escapeHtml(eventDetails)}</div><p class="muted">Reference ${escapeHtml(quote.id.slice(0, 8).toUpperCase())} · ${escapeHtml(new Date(quote.created_at).toLocaleDateString())}</p></header>
    <table><thead><tr><th align="left">Description</th><th align="right">Amount</th></tr></thead><tbody>${lines}<tr><td>Subtotal</td><td>${escapeHtml(money(quote.subtotal, quote.currency))}</td></tr>${Number(quote.tax) > 0 ? `<tr><td>Tax (${escapeHtml(quote.tax_rate)}%)</td><td>${escapeHtml(money(quote.tax, quote.currency))}</td></tr>` : ''}</tbody></table>
    <div class="totals"><p class="total"><span>Total</span><span>${escapeHtml(money(quote.total, quote.currency))}</span></p><p><span>Deposit (${escapeHtml(quote.deposit_percent)}%)</span><span>${escapeHtml(money(quote.deposit, quote.currency))}</span></p><p><span>Balance after deposit</span><span>${escapeHtml(money(quote.balance, quote.currency))}</span></p></div>
    <footer>Thank you for considering Susan Augustt & Adorkor Band. Use your browser’s print dialog to save this quotation as a PDF.</footer></body></html>`);
  popup.document.close();
  window.setTimeout(() => { popup.focus(); popup.print(); }, 250);
}

function Preparation({ token, profile, onMessage, initialBookingId }) {
  const admin = profile.role === 'admin';
  const [bookings, setBookings] = useState([]);
  const [selected, setSelected] = useState('');
  const [prep, setPrep] = useState({ musicians: '', rehearsal_date: '', production_requirements: '', technical_rider: '' });
  const [checklist, setChecklist] = useState([]);
  const [newItem, setNewItem] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { api('/bookings', token).then(({ bookings: list }) => { setBookings(list); if (list.length) setSelected(initialBookingId && list.some((item) => item.id === initialBookingId) ? initialBookingId : list[0].id); }).catch((e) => onMessage(e.message, true)); }, [token, initialBookingId]);
  useEffect(() => {
    if (!selected) return;
    setLoaded(false);
    api(`/preparation/${selected}`, token).then(({ preparation, checklist: items }) => {
      setPrep({ musicians: (preparation?.musicians || []).join(', '), rehearsal_date: preparation?.rehearsal_date || '', production_requirements: preparation?.production_requirements || '', technical_rider: preparation?.technical_rider || '' });
      setChecklist(items || []);
    }).catch((e) => onMessage(e.message, true)).finally(() => setLoaded(true));
  }, [selected, token]);
  async function savePrep(event) {
    event.preventDefault(); setBusy(true);
    try { await api(`/preparation/${selected}`, token, { method: 'PUT', body: { ...prep, musicians: prep.musicians.split(',').map((s) => s.trim()).filter(Boolean) } }); onMessage('Event preparation saved.'); }
    catch (e) { onMessage(e.message, true); } finally { setBusy(false); }
  }
  async function addItem(event) {
    event.preventDefault();
    try { const result = await api(`/preparation/${selected}/checklist`, token, { method: 'POST', body: { title: newItem } }); setChecklist([...checklist, result.item]); setNewItem(''); }
    catch (e) { onMessage(e.message, true); }
  }
  async function toggleItem(item) {
    try { const result = await api(`/checklist/${item.id}`, token, { method: 'PATCH', body: { completed: !item.completed } }); setChecklist(checklist.map((i) => i.id === item.id ? result.item : i)); }
    catch (e) { onMessage(e.message, true); }
  }
  async function deleteItem(item) {
    try { await api(`/checklist/${item.id}`, token, { method: 'DELETE' }); setChecklist(checklist.filter((i) => i.id !== item.id)); }
    catch (e) { onMessage(e.message, true); }
  }
  return <>
    <PageHeading eyebrow="SHOW DAY, SORTED" title="Event preparation" description="Keep the people, production, and last-minute details in sync." />
    <div className="select-event"><label>Select event<select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">Choose a booking</option>{bookings.map((b) => <option key={b.id} value={b.id}>{b.title} · {new Date(`${b.event_date}T00:00:00`).toLocaleDateString()}</option>)}</select></label>{selected && <Status status={bookings.find((b) => b.id === selected)?.status} />}</div>
    {!bookings.length ? <div className="panel"><EmptyState title="No events to prepare" text="Create a booking first to organize production details." /></div> : !loaded ? <div className="loading-inline">Loading event plan…</div> : <div className="prep-grid">
      <form className="panel prep-panel" onSubmit={savePrep}><div className="panel-heading"><div><p className="eyebrow">PRODUCTION PLAN</p><h2>Event details</h2></div><ClipboardList size={19} className="lime-icon" /></div>
        <label>Assigned musicians <input readOnly={!admin} value={prep.musicians} onChange={(e) => setPrep({ ...prep, musicians: e.target.value })} placeholder="Separate names with commas" /></label>
        <label>Rehearsal date <input readOnly={!admin} type="date" value={prep.rehearsal_date} onChange={(e) => setPrep({ ...prep, rehearsal_date: e.target.value })} /></label>
        <label>Production requirements <textarea readOnly={!admin} rows="4" value={prep.production_requirements} onChange={(e) => setPrep({ ...prep, production_requirements: e.target.value })} placeholder="Sound, staging, setup notes…" /></label>
        <label>Technical rider <textarea readOnly={!admin} rows="4" value={prep.technical_rider} onChange={(e) => setPrep({ ...prep, technical_rider: e.target.value })} placeholder="Inputs, microphones, monitoring…" /></label>
        {admin && <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save event plan'}</button>}
      </form>
      <section className="panel checklist-panel"><div className="panel-heading"><div><p className="eyebrow">READY FOR SHOWTIME</p><h2>Preparation checklist</h2></div><span className="check-count">{checklist.filter((item) => item.completed).length}/{checklist.length}</span></div>
        {admin && <form className="add-checklist" onSubmit={addItem}><input required value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add a production task…" /><button className="button button-dark"><Plus size={16} /> Add</button></form>}
        {checklist.length ? <div className="checklist-items">{checklist.map((item) => <div className={`check-item ${item.completed ? 'checked' : ''}`} key={item.id}><button className="check-box" aria-label="Toggle completed" disabled={!admin} onClick={() => toggleItem(item)}>{item.completed && <Check size={14} />}</button><span>{item.title}</span>{admin && <button className="icon-button delete-item" aria-label="Delete checklist item" onClick={() => deleteItem(item)}><X size={15} /></button>}</div>)}</div> : <EmptyState title="Your checklist is clear" text={admin ? 'Add a task when there is something to prepare.' : 'The team has not added any preparation tasks yet.'} />}
      </section>
    </div>}
  </>;
}

function Status({ status }) { return <span className={`status-badge status-${status || 'unknown'}`}><span />{statusNames[status] || status || 'Unknown'}</span>; }
function EmptyState({ title, text }) { return <div className="empty-state"><span className="empty-icon"><Music2 size={19} /></span><strong>{title}</strong><p>{text}</p></div>; }

export default App;
