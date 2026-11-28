import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";
import {
  Activity, ArrowUpRight, Bell, ChevronDown, CircleHelp, Clock3, FileSearch,
  Fingerprint, LayoutDashboard, Mail, Menu, Search, Settings, ShieldAlert,
  ShieldCheck, Sparkles, X, Send, Plus, Radio, Hash, Link2, CalendarDays,
  BarChart3, AtSign, Trash2, ExternalLink
} from "lucide-react";

type Section = "Overview" | "Telegram intelligence" | "Email intelligence" | "Investigations" | "Reports" | "Settings";
type TrackedAccount = { id: string; handle: string; addedAt: string };
type DetailTab = "Overview" | "Posts" | "Mentions" | "History";

const nav: { label: Section; icon: typeof LayoutDashboard; tag?: string }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Telegram intelligence", icon: Send, tag: "MVP" },
  { label: "Email intelligence", icon: Mail },
  { label: "Investigations", icon: FileSearch },
  { label: "Reports", icon: Activity },
  { label: "Settings", icon: Settings },
];

function normalizeTelegramInput(value: string) {
  const cleaned = value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const match = cleaned.match(/(?:t\.me\/)?@?([a-zA-Z0-9_]{5,})\/?$/i);
  return match ? match[1] : null;
}

function Workspace({ userId }: { userId: string }) {
  const [active, setActive] = useState<Section>("Telegram intelligence");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accounts, setAccounts] = useState<TrackedAccount[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [accountInput, setAccountInput] = useState("");
  const [accountError, setAccountError] = useState("");
  const [query, setQuery] = useState("");
  const [detailTab, setDetailTab] = useState<DetailTab>("Overview");
  const [email, setEmail] = useState("");
  const [emailText, setEmailText] = useState("");
  const [emailNotice, setEmailNotice] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadAccounts() {
      const { data, error } = await supabase.from("tracked_accounts").select("id, handle, created_at").eq("user_id", userId).eq("status", "active").order("created_at", { ascending: false });
      if (!active) return;
      if (error) { console.error(error.message); return; }
      const loaded = (data ?? []).map(row => ({ id: row.id, handle: row.handle, addedAt: row.created_at }));
      setAccounts(loaded);
      setSelectedId(current => current && loaded.some(item => item.id === current) ? current : loaded[0]?.id ?? null);
    }
    void loadAccounts();
    return () => { active = false; };
  }, [userId]);

  const selected = accounts.find(a => a.id === selectedId) ?? null;
  const filtered = useMemo(() => accounts.filter(a => a.handle.toLowerCase().includes(query.toLowerCase())), [accounts, query]);

  async function addAccount() {
    const handle = normalizeTelegramInput(accountInput);
    if (!handle) {
      setAccountError("Entre un @username ou un lien public t.me valide.");
      return;
    }
    if (accounts.some(a => a.handle.toLowerCase() === handle.toLowerCase())) {
      setAccountError("Ce compte est déjà dans votre liste.");
      return;
    }
    const { data, error } = await supabase.from("tracked_accounts").insert({ user_id: userId, handle, public_url: "https://t.me/" + handle }).select("id, handle, created_at").single();
    if (error) { setAccountError(error.message.includes("duplicate") ? "Ce compte est déjà dans votre liste." : "Impossible d'enregistrer ce compte. Réessaie."); return; }
    const item = { id: data.id, handle: data.handle, addedAt: data.created_at };
    setAccounts(prev => [item, ...prev]);
    setSelectedId(item.id);
    setAccountInput("");
    setAccountError("");
    setDetailTab("Overview");
  }

  async function removeAccount(id: string) {
    const { error } = await supabase.from("tracked_accounts").delete().eq("id", id).eq("user_id", userId);
    if (error) { console.error(error.message); return; }
    setAccounts(prev => prev.filter(a => a.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark">O</div><div><div className="brand-name">ORVYN</div><div className="brand-sub">DIGITAL INTELLIGENCE</div></div><button className="mobile-close icon-button" onClick={() => setMobileOpen(false)} aria-label="Fermer"><X size={18}/></button></div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-switch"><div className="workspace-avatar">O</div><div className="workspace-copy"><strong>Personal workspace</strong><span>Free workspace</span></div><ChevronDown size={15}/></div>
        <div className="nav-label">PLATFORM</div>
        <nav>{nav.map(({label,icon:Icon,tag}) => <button key={label} className={`nav-item ${active===label?"active":""}`} onClick={()=>{setActive(label);setMobileOpen(false);}}><Icon size={17}/><span>{label}</span>{tag && <span className="nav-new">{tag}</span>}</button>)}</nav>
        <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><strong>Public-source intelligence</strong><p>ORVYN records accessible public signals from the moment monitoring is configured.</p><button onClick={()=>setActive("Reports")}>Explore reports <ArrowUpRight size={14}/></button></div><div className="profile-row"><div className="profile-avatar">O</div><div className="profile-copy"><strong>Workspace owner</strong><span>Administrator</span></div><Settings size={16}/></div></div>
      </aside>
      {mobileOpen && <button className="scrim" onClick={()=>setMobileOpen(false)} aria-label="Fermer le menu"/>}
      <main className="main">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={()=>setMobileOpen(true)} aria-label="Ouvrir le menu"><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div><div className="top-actions"><span className="environment"><i/> WORKSPACE READY</span><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="top-avatar">O</div></div></header>
        <div className="content">
          {active === "Telegram intelligence" ? (
            <>
              <div className="page-heading"><div><div className="eyebrow"><Radio size={13}/> PUBLIC TELEGRAM MONITORING</div><h1>Telegram intelligence</h1><p>Track public accounts, observe activity and build an evidence timeline.</p></div><div className="date-pill"><ShieldCheck size={14}/> PUBLIC SOURCES ONLY</div></div>
              <section className="telegram-hero"><div className="hero-copy"><div className="banner-kicker"><span/> ORVYN · TELEGRAM MODULE</div><h2>Follow the signals.<br/><em>Understand the activity.</em></h2><p>Add a public Telegram username or t.me link to create a tracking record. Data collection will be connected in a later step.</p><div className="hero-pills"><span><ShieldCheck size={13}/> Public information</span><span><Clock3 size={13}/> Observation history</span><span><Bell size={13}/> Activity alerts · planned</span></div></div><div className="hero-symbol"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-core"><Fingerprint size={51}/></div></div></section>
              <div className="section-heading"><div><h3>Tracked accounts</h3><p>Manage the public accounts you want to observe.</p></div><span className="count-pill">{accounts.length} TRACKED</span></div>
              <section className="tracking-layout">
                <div className="panel accounts-panel">
                  <div className="panel-heading"><div><h3>Account list</h3><p>Your monitoring workspace.</p></div><span className="panel-icon"><AtSign size={17}/></span></div>
                  <div className="add-account"><label htmlFor="telegram-handle">Add a public account</label><div className="input-row"><div className="input-wrap"><AtSign size={15}/><input id="telegram-handle" value={accountInput} onChange={e=>{setAccountInput(e.target.value);setAccountError("");}} onKeyDown={e=>e.key==="Enter"&&addAccount()} placeholder="username or t.me/username"/></div><button className="add-button" onClick={addAccount}><Plus size={16}/> Add</button></div>{accountError && <div className="input-error">{accountError}</div>}<div className="field-hint">Public usernames and public t.me links only.</div></div>
                  <div className="list-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search tracked accounts"/></div>
                  <div className="account-list">
                    {filtered.length ? filtered.map(item=><div key={item.id} className={`account-row ${selectedId===item.id?"selected":""}`}><button className="account-select" onClick={()=>{setSelectedId(item.id);setDetailTab("Overview");}}><div className="account-avatar"><Send size={17}/></div><div className="account-name"><strong>@{item.handle}</strong><span>Added {new Date(item.addedAt).toLocaleDateString()}</span></div></button><button className="remove-account" title="Remove account" onClick={()=>removeAccount(item.id)}><Trash2 size={14}/></button></div>) : <div className="account-empty"><div className="empty-icon"><AtSign size={22}/></div><strong>{accounts.length ? "No matching account" : "No accounts tracked"}</strong><span>{accounts.length ? "Try another username." : "Add a public Telegram account to start building your tracking list."}</span></div>}
                  </div>
                </div>
                <div className="panel detail-panel">
                  {selected ? <>
                    <div className="detail-top"><div className="detail-identity"><div className="large-account-avatar"><Send size={22}/></div><div><div className="eyebrow">PUBLIC ACCOUNT RECORD</div><h3>@{selected.handle}</h3><span className="record-status"><i/> Tracking record created</span></div></div><button className="outline-button" onClick={()=>removeAccount(selected.id)}><Trash2 size={14}/> Remove</button></div>
                    <div className="detail-tabs">{(["Overview","Posts","Mentions","History"] as DetailTab[]).map(tab=><button key={tab} className={detailTab===tab?"active":""} onClick={()=>setDetailTab(tab)}>{tab}</button>)}</div>
                    <div className="detail-placeholder"><div className="empty-icon"><Activity size={23}/></div><strong>{detailTab==="Overview"?"No observations collected yet":detailTab==="Posts"?"No public posts indexed":detailTab==="Mentions"?"No public mentions recorded":"Observation history is empty"}</strong><span>{detailTab==="Overview"?"The account record is saved in your ORVYN database. Connect a public data source to begin observing this account.":"This section will populate when a compatible public data source is connected."}</span><span className="not-connected"><i/> DATA SOURCE NOT CONNECTED</span></div>
                    <div className="detail-meta"><span><CalendarDays size={13}/> Added {new Date(selected.addedAt).toLocaleString()}</span><span><Link2 size={13}/> Public username</span></div>
                  </> : <div className="detail-empty"><div className="empty-icon"><Fingerprint size={29}/></div><h3>Select an account</h3><p>Choose an account from your list to view its record, activity timeline, posts and mentions.</p></div>}
                </div>
              </section>
              <section className="scope-note"><ShieldCheck size={17}/><div><strong>Clear scope. Reliable evidence.</strong><p>ORVYN will only report information available from public sources and observations actually collected after tracking begins. It cannot reveal private chats, hidden memberships or inaccessible historical activity.</p></div></section>
            </>
          ) : active === "Overview" ? (
            <><div className="page-heading"><div><div className="eyebrow"><Sparkles size={13}/> INTELLIGENCE WORKSPACE</div><h1>Workspace overview</h1><p>Your digital investigation workspace, at a glance.</p></div></div><section className="welcome-banner"><div className="banner-content"><div className="banner-kicker"><span/> ORVYN 0.1 · EARLY WORKSPACE</div><h2>See beyond<br/><em>the obvious.</em></h2><p>Examine digital signals. Understand suspicious activity.<br/>Make decisions with clearer evidence.</p><button className="primary-button" onClick={()=>setActive("Telegram intelligence")}>Open Telegram intelligence <ArrowUpRight size={16}/></button></div><div className="banner-art"><div className="scan-ring ring-a"/><div className="scan-ring ring-b"/><div className="scan-ring ring-c"/><div className="scan-core"><Fingerprint size={54}/></div></div></section><div className="stats-grid"><Stat icon={<Send size={17}/>} label="Tracked Telegram accounts" value={String(accounts.length)} note="Current browser session"/><Stat icon={<BarChart3 size={17}/>} label="Public observations" value="0" note="Data source not connected"/><Stat icon={<Bell size={17}/>} label="Active alerts" value="0" note="Alerts planned"/><Stat icon={<ShieldCheck size={17}/>} label="Workspace status" value="Ready" note="UI prototype available" status/></div><section className="panel"><div className="panel-heading"><div><h3>Continue your work</h3><p>Open the Telegram public-source tracking module.</p></div></div><button className="module-card" onClick={()=>setActive("Telegram intelligence")}><div className="module-icon telegram-icon"><Send size={19}/></div><div className="module-text"><strong>Telegram intelligence</strong><span>Track public accounts and prepare observation records.</span></div><ArrowUpRight size={17}/></button></section></>
          ) : active === "Email intelligence" ? (
            <><div className="page-heading"><div><div className="eyebrow"><Mail size={13}/> EMAIL INTELLIGENCE</div><h1>Email intelligence</h1><p>Prepare an email for future inspection.</p></div></div><section className="panel email-workspace"><h3>Inspect an email</h3><p className="panel-intro">This interface is a prototype. No external analysis is performed and no risk score is generated.</p><label>Email address or sender<input value={email} onChange={e=>{setEmail(e.target.value);setEmailNotice(false)}} placeholder="name@example.com"/></label><label>Message or email headers<textarea rows={5} value={emailText} onChange={e=>{setEmailText(e.target.value);setEmailNotice(false)}} placeholder="Paste email content or technical headers…"/></label><button className="primary-button" disabled={!email.trim()&&!emailText.trim()} onClick={()=>setEmailNotice(true)}>Prepare analysis <ArrowUpRight size={16}/></button>{emailNotice&&<div className="demo-notice">Input received. The analysis engine is not connected yet.</div>}</section></>
          ) : <><div className="page-heading"><div><div className="eyebrow"><Activity size={13}/> ORVYN WORKSPACE</div><h1>{active}</h1><p>This area will be developed progressively.</p></div></div><section className="panel coming-panel"><div className="empty-icon"><FileSearch size={25}/></div><h3>{active} is being prepared</h3><p>The current priority is the Telegram public-source tracking MVP.</p><button className="outline-button" onClick={()=>setActive("Telegram intelligence")}>Back to Telegram intelligence <ArrowUpRight size={14}/></button></section></>}
          <footer><span>ORVYN <b>0.2.0</b></span><span>Independent digital intelligence workspace</span><span>Built for clarity. Designed for responsibility.</span></footer>
        </div>
      </main>
    </div>
  );
}

function Stat({icon,label,value,note,status=false}:{icon:React.ReactNode;label:string;value:string;note:string;status?:boolean}) {
  return <div className="stat-card"><div className="stat-top"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span></div><div className={`stat-value ${status?"ready-value":""}`}>{value}</div><div className="stat-note">{status&&<i/>}{note}</div></div>;
}

function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setNotice(error.message);
      setSession(data.session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSending(true); setNotice("");
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin + window.location.pathname } });
    setSending(false); setNotice(error ? error.message : "Lien de connexion envoyé. Vérifie ta boîte mail.");
  }
  if (loading) return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">O</div><h1>ORVYN</h1><p>Connexion sécurisée en cours…</p></div></div>;
  if (!session?.user) return <div className="auth-screen"><form className="auth-card" onSubmit={signIn}><div className="brand-mark">O</div><div className="auth-eyebrow">DIGITAL INTELLIGENCE</div><h1>Welcome back.</h1><p>Connecte-toi à ton espace ORVYN avec un lien sécurisé envoyé par e-mail.</p><label htmlFor="orvyn-email">Adresse e-mail</label><input id="orvyn-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com"/><button className="primary-button auth-submit" type="submit" disabled={sending}>{sending ? "Envoi…" : "Recevoir mon lien de connexion"}</button>{notice && <div className="auth-notice">{notice}</div>}<span className="auth-foot">Accès réservé aux comptes autorisés.</span></form></div>;
  return <><div className="auth-session-bar"><span>Connecté : {session.user.email}</span><button onClick={() => supabase.auth.signOut()}>Se déconnecter</button></div><Workspace userId={session.user.id}/></>;
}
export default App;
