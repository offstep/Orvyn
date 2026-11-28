import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";
import {
  Activity, ArrowUpRight, Bell, CalendarClock, ChevronRight, CircleHelp,
  Clock3, FileSearch, Fingerprint, FolderLock, Link2, Menu, Plus, Radio,
  Search, Send, ShieldCheck, Sparkles, Trash2, X, ExternalLink,
  ScanSearch, Eye, UserRound, History, FileText, CircleDot
} from "lucide-react";

type Account = { id: string; handle: string; addedAt: string };
type View = "accounts" | "investigation" | "activity";
type DossierTab = "profile" | "signals" | "timeline" | "evidence";

function normalizeHandle(value: string) {
  const cleaned = value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const match = cleaned.match(/(?:t\.me\/)?@?([a-zA-Z0-9_]{5,})\/?$/i);
  return match ? match[1] : null;
}

function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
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
  async function signIn() {
    setSending(true); setNotice("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname, queryParams: { access_type: "offline", prompt: "select_account" } }
    });
    if (error) { setSending(false); setNotice(error.message); }
  }
  if (loading) return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">O</div><p>Initialisation de votre espace sécurisé…</p></div></div>;
  if (!session?.user) return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">O</div><div className="micro-label">ORVYN / TELEGRAM INTELLIGENCE</div><h1>Voir les signaux.<br/><em>Comprendre le contexte.</em></h1><p>Connectez-vous pour accéder à votre espace d’observation des sources publiques Telegram.</p><button className="google-button" onClick={signIn} disabled={sending}><span className="google-g">G</span>{sending ? "Redirection…" : "Continuer avec Google"}</button>{notice && <div className="auth-notice">{notice}</div>}<span className="auth-foot"><ShieldCheck size={14}/> Accès sécurisé · Sources publiques uniquement</span></div></div>;
  return <Workspace userId={session.user.id} email={session.user.email ?? ""}/>;
}

function Workspace({ userId, email }: { userId: string; email: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [handleInput, setHandleInput] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("accounts");
  const [dossierTab, setDossierTab] = useState<DossierTab>("profile");
  const [dossierOpen, setDossierOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.from("tracked_accounts").select("id, handle, created_at").eq("user_id", userId).eq("status", "active").order("created_at", { ascending: false });
      if (!active) return;
      if (error) { console.error(error.message); return; }
      const rows = (data ?? []).map(row => ({ id: row.id, handle: row.handle, addedAt: row.created_at }));
      setAccounts(rows); setSelectedId(current => current && rows.some(a => a.id === current) ? current : rows[0]?.id ?? null);
    }
    void load(); return () => { active = false; };
  }, [userId]);
  const selected = accounts.find(a => a.id === selectedId) ?? null;
  const filtered = useMemo(() => accounts.filter(a => a.handle.toLowerCase().includes(query.toLowerCase())), [accounts, query]);
  async function addAccount() {
    const handle = normalizeHandle(handleInput);
    if (!handle) { setError("Saisis un @username ou un lien public t.me valide."); return; }
    if (accounts.some(a => a.handle.toLowerCase() === handle.toLowerCase())) { setError("Ce compte figure déjà dans tes dossiers."); return; }
    setBusy(true);
    const { data, error } = await supabase.from("tracked_accounts").insert({ user_id: userId, handle, public_url: "https://t.me/" + handle }).select("id, handle, created_at").single();
    setBusy(false);
    if (error) { setError(error.message.includes("duplicate") ? "Ce compte existe déjà." : "Impossible d’enregistrer ce compte."); return; }
    const item = { id: data.id, handle: data.handle, addedAt: data.created_at };
    setAccounts(prev => [item, ...prev]); setSelectedId(item.id); setHandleInput(""); setError(""); setView("accounts");
  }
  async function removeAccount(id: string) {
    const { error } = await supabase.from("tracked_accounts").delete().eq("id", id).eq("user_id", userId);
    if (error) { setError("Suppression impossible pour le moment."); return; }
    setAccounts(prev => prev.filter(a => a.id !== id));
    if (selectedId === id) setSelectedId(accounts.find(a => a.id !== id)?.id ?? null);
    setDossierOpen(false);
  }
  const openDossier = (id: string) => { setSelectedId(id); setDossierTab("profile"); setDossierOpen(true); };
  return <div className="app-shell">
    <header className="masthead">
      <div className="mast-top"><div className="brand"><div className="brand-mark">O</div><div><strong>ORVYN</strong><span>TELEGRAM INTELLIGENCE</span></div></div><div className="mast-right"><span className="secure-state"><i/> ESPACE SÉCURISÉ</span><button className="user-chip" onClick={() => supabase.auth.signOut()} title="Se déconnecter"><span className="user-dot">{email.slice(0,1).toUpperCase() || "O"}</span><span className="user-email">{email}</span><X size={14}/></button></div></div>
      <div className="mast-copy"><div className="mast-kicker"><span/> OPEN-SOURCE INTELLIGENCE / 01</div><h1>Telegram<span> monitoring.</span></h1><p>Observe les signaux publics. Constitue tes dossiers. Garde une trace vérifiable.</p></div>
      <div className="mast-bottom"><div className="mast-stat"><span>COMPTES SUIVIS</span><strong>{String(accounts.length).padStart(2,"0")}</strong></div><div className="mast-stat"><span>OBSERVATIONS COLLECTÉES</span><strong>—</strong></div><div className="mast-stamp"><ShieldCheck size={15}/> PUBLIC DATA ONLY</div></div>
    </header>
    <main className="content">
      <div className="page-toolbar"><div><div className="eyebrow"><Radio size={13}/> CENTRE DE SURVEILLANCE</div><h2>{view === "accounts" ? "Espace de suivi" : view === "investigation" ? "Dossiers d’investigation" : "Journal d’activité"}</h2><p>Les informations sont limitées aux contenus publics accessibles.</p></div><div className="toolbar-actions"><span className="live-pill"><i/> MODULE ACTIF</span><button className="icon-action" aria-label="Aide"><CircleHelp size={17}/></button></div></div>

      {view === "accounts" && <>
        <section className="intro-grid">
          <div className="intro-card"><div className="intro-icon"><Fingerprint size={22}/></div><div className="micro-label">WORKSPACE / TELEGRAM</div><h3>Un compte.<br/><em>Un dossier complet.</em></h3><p>Ajoute un identifiant public pour créer son dossier ORVYN. Les observations futures seront datées et reliées à leurs sources.</p><div className="intro-foot"><span><ShieldCheck size={13}/> Données publiques</span><span><Clock3 size={13}/> Historique à partir du suivi</span></div><div className="orbital-art"><div/><div/><div/><Fingerprint size={43}/></div></div>
          <div className="add-card"><div className="card-topline"><span className="micro-label">NOUVELLE CIBLE</span><span className="step-number">01 / 03</span></div><h3>Créer un dossier</h3><p>Entre le nom d’utilisateur ou le lien public Telegram.</p><label htmlFor="handle">IDENTIFIANT TELEGRAM</label><div className="handle-field"><span>@</span><input id="handle" value={handleInput} onChange={e => {setHandleInput(e.target.value);setError("");}} onKeyDown={e => e.key === "Enter" && addAccount()} placeholder="username"/></div>{error && <div className="field-error">{error}</div>}<button className="primary-button" onClick={addAccount} disabled={busy}><Plus size={16}/>{busy ? "Enregistrement…" : "Créer le dossier"}<ArrowUpRight size={15}/></button><div className="field-note"><ShieldCheck size={13}/> Comptes et liens publics uniquement.</div></div>
        </section>
        <section className="accounts-section"><div className="section-head"><div><div className="micro-label">BASE DE DONNÉES / 01</div><h3>Comptes enregistrés <span>{accounts.length.toString().padStart(2,"0")}</span></h3></div><div className="search-box"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un compte"/></div></div>
          {filtered.length ? <div className="account-grid">{filtered.map((account, index) => <article className="account-card" key={account.id}><div className="account-card-head"><div className="telegram-avatar"><Send size={19}/></div><span className="case-number">CASE / {String(index + 1).padStart(3,"0")}</span><button className="delete-button" onClick={() => removeAccount(account.id)} aria-label="Supprimer le dossier"><Trash2 size={15}/></button></div><h4>@{account.handle}</h4><p className="account-url"><Link2 size={12}/> t.me/{account.handle}</p><div className="account-card-meta"><span><CalendarClock size={13}/> Ajouté le {new Date(account.addedAt).toLocaleDateString("fr-FR")}</span><span className="record-created"><i/> ENREGISTRÉ</span></div><button className="open-case" onClick={() => openDossier(account.id)}>Ouvrir le dossier <ArrowUpRight size={15}/></button></article>)}</div> : <div className="empty-state"><div className="empty-symbol"><FolderLock size={25}/></div><h3>{accounts.length ? "Aucun résultat" : "Aucun dossier pour le moment"}</h3><p>{accounts.length ? "Essaie un autre identifiant." : "Ajoute un compte Telegram public pour ouvrir ton premier dossier d’observation."}</p></div>}
        </section>
      </>}
      {view === "investigation" && <section className="investigation-empty"><div className="empty-symbol"><FileSearch size={27}/></div><div className="micro-label">INVESTIGATION ROOM / 02</div><h3>Choisis un dossier à examiner.</h3><p>Chaque compte enregistré peut être ouvert dans une fenêtre d’investigation structurée : profil public, signaux observables, chronologie et éléments de preuve.</p><button className="primary-button" onClick={() => setView("accounts")}>Voir les comptes <ArrowUpRight size={15}/></button></section>}
      {view === "activity" && <section className="activity-board"><div className="activity-heading"><div className="micro-label">OBSERVATION LOG / 03</div><h3>Journal des observations</h3><p>Les événements seront affichés ici uniquement lorsqu’une source de collecte sera connectée.</p></div><div className="log-empty"><History size={23}/><strong>Aucune observation collectée</strong><span>Le suivi commence lorsque le collecteur public sera opérationnel.</span></div></section>}
      <section className="integrity-note"><div className="integrity-icon"><ShieldCheck size={17}/></div><div><strong>Cadre de collecte et intégrité des preuves</strong><p>ORVYN ne révèle pas les connexions privées, les discussions, les abonnements cachés ou les statuts masqués. Les heures d’activité ne pourront être estimées qu’à partir d’événements publics réellement observés, avec leur date, leur source et leur niveau de fiabilité.</p></div><span className="integrity-tag">TRANSPARENT BY DESIGN</span></section>
      <footer><span>ORVYN <b>0.3 / TELEGRAM</b></span><span>PUBLIC-SOURCE INTELLIGENCE WORKSPACE</span><span>{email}</span></footer>
    </main>
    <nav className="bottom-nav" aria-label="Navigation principale">
      <button className={view === "accounts" ? "active" : ""} onClick={() => setView("accounts")}><Send size={18}/><span>Comptes</span></button>
      <button className={view === "investigation" ? "active" : ""} onClick={() => setView("investigation")}><ScanSearch size={18}/><span>Investigation</span></button>
      <button className={view === "activity" ? "active" : ""} onClick={() => setView("activity")}><Activity size={18}/><span>Activité</span></button>
    </nav>
    {dossierOpen && selected && <div className="dossier-backdrop" onMouseDown={e => {if (e.target === e.currentTarget) setDossierOpen(false);}}><section className="dossier-window" role="dialog" aria-modal="true" aria-label="Dossier d’investigation Telegram">
      <div className="dossier-top"><div className="dossier-brand"><div className="folder-icon"><FolderLock size={19}/></div><div><span>ORVYN INTELLIGENCE BUREAU</span><strong>DOSSIER D’INVESTIGATION</strong></div></div><button className="close-dossier" onClick={() => setDossierOpen(false)} aria-label="Fermer"><X size={19}/></button></div>
      <div className="dossier-cover"><div className="cover-watermark">CONFIDENTIEL</div><div className="case-stamp"><span>CASE FILE</span><strong>OV-TG-{selected.id.slice(0,6).toUpperCase()}</strong></div><div className="cover-main"><div className="profile-seal"><Send size={25}/></div><div><div className="micro-label">CIBLE / COMPTE TELEGRAM PUBLIC</div><h2>@{selected.handle}</h2><a href={"https://t.me/" + selected.handle} target="_blank" rel="noreferrer">t.me/{selected.handle} <ExternalLink size={12}/></a></div></div><div className="cover-meta"><span>OUVERT LE <b>{new Date(selected.addedAt).toLocaleDateString("fr-FR")}</b></span><span>STATUT <b>ENREGISTRÉ</b></span><span>ACCÈS <b>PUBLIC</b></span></div></div>
      <div className="dossier-tabs">{([{id:"profile",label:"Profil",icon:UserRound},{id:"signals",label:"Signaux",icon:Eye},{id:"timeline",label:"Chronologie",icon:History},{id:"evidence",label:"Preuves",icon:FileText}] as const).map(tab => <button key={tab.id} className={dossierTab === tab.id ? "active" : ""} onClick={() => setDossierTab(tab.id)}><tab.icon size={15}/>{tab.label}</button>)}</div>
      <div className="dossier-content">
        {dossierTab === "profile" && <><div className="dossier-section-title"><div><div className="micro-label">SECTION 01 / IDENTITÉ</div><h3>Fiche d’identité numérique</h3></div><span className="pending-tag">À ENRICHIR</span></div><div className="data-grid"><div><span>IDENTIFIANT</span><strong>@{selected.handle}</strong></div><div><span>PLATEFORME</span><strong>Telegram</strong></div><div><span>URL PUBLIQUE</span><strong>t.me/{selected.handle}</strong></div><div><span>DATE D’AJOUT</span><strong>{new Date(selected.addedAt).toLocaleString("fr-FR")}</strong></div><div><span>DERNIÈRE ACTIVITÉ OBSERVÉE</span><strong className="muted-value">Non disponible</strong></div><div><span>INACTIVITÉ ESTIMÉE</span><strong className="muted-value">Non calculable</strong></div></div><div className="source-warning"><ShieldCheck size={16}/><p>Le profil est enregistré. Aucun enrichissement externe n’a encore été exécuté : ces champs ne sont pas des résultats d’enquête.</p></div></>}
        {dossierTab === "signals" && <><div className="dossier-section-title"><div><div className="micro-label">SECTION 02 / SIGNAUX</div><h3>Activité observable</h3></div><span className="pending-tag">COLLECTEUR REQUIS</span></div><div className="signal-list"><div><Activity/><span><b>Publications publiques</b><small>Indexation des messages et dates accessibles</small></span><em>En attente</em></div><div><AtSignIcon/><span><b>Mentions publiques</b><small>Références publiques repérables</small></span><em>En attente</em></div><div><Clock3/><span><b>Rythme d’activité</b><small>Estimation à partir des événements collectés</small></span><em>En attente</em></div></div><div className="source-warning"><ShieldCheck size={16}/><p>Un statut « en ligne » ou une heure de dernière connexion masquée par Telegram ne peut pas être contourné.</p></div></>}
        {dossierTab === "timeline" && <><div className="dossier-section-title"><div><div className="micro-label">SECTION 03 / TIMELINE</div><h3>Chronologie vérifiable</h3></div><span className="pending-tag">0 ÉVÉNEMENT</span></div><div className="timeline-empty"><div className="timeline-line"/><div className="timeline-node"><CircleDot size={15}/></div><div><strong>Dossier créé</strong><span>{new Date(selected.addedAt).toLocaleString("fr-FR")}</span><p>Enregistrement du compte public dans ORVYN.</p></div></div><div className="timeline-empty muted"><div className="timeline-node"><Clock3 size={15}/></div><div><strong>En attente de la première observation</strong><span>Collecteur non connecté</span><p>Les événements futurs apparaîtront ici avec horodatage et source.</p></div></div></>}
        {dossierTab === "evidence" && <><div className="dossier-section-title"><div><div className="micro-label">SECTION 04 / EVIDENCE</div><h3>Registre des éléments de preuve</h3></div><span className="pending-tag">0 PIÈCE</span></div><div className="evidence-empty"><FileText size={25}/><strong>Aucune pièce versée</strong><span>Les preuves collectées devront conserver l’URL source, la date de capture et une empreinte d’intégrité.</span></div></>}
      </div>
      <div className="dossier-footer"><span><ShieldCheck size={13}/> PÉRIMÈTRE : SOURCES PUBLIQUES</span><button onClick={() => removeAccount(selected.id)}><Trash2 size={13}/> Supprimer ce dossier</button></div>
    </section></div>}
  </div>;
}

function AtSignIcon() { return <span className="at-sign-icon">@</span>; }
export default App;
