import { useState } from "react";
import {
  Activity, ArrowUpRight, Bell, ChevronDown, CircleHelp, Clock3, FileSearch,
  Fingerprint, LayoutDashboard, Mail, Menu, Search, Settings, ShieldAlert,
  ShieldCheck, Sparkles, X
} from "lucide-react";

type NavItem = "Overview" | "Email intelligence" | "Investigations" | "Reports" | "Settings";

export default function App() {
  const [active, setActive] = useState<NavItem>("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [showDemo, setShowDemo] = useState(false);

  const nav: { label: NavItem; icon: typeof LayoutDashboard }[] = [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Email intelligence", icon: Mail },
    { label: "Investigations", icon: FileSearch },
    { label: "Reports", icon: Activity },
    { label: "Settings", icon: Settings },
  ];

  function startAnalysis() {
    if (!email.trim() && !message.trim()) return;
    setShowDemo(true);
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">O</div>
          <div><div className="brand-name">ORVYN</div><div className="brand-sub">DIGITAL INTELLIGENCE</div></div>
          <button className="mobile-close icon-button" onClick={() => setMobileOpen(false)} aria-label="Fermer"><X size={18}/></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-switch"><div className="workspace-avatar">P</div><div className="workspace-copy"><strong>Personal workspace</strong><span>Free workspace</span></div><ChevronDown size={15}/></div>
        <div className="nav-label">PLATFORM</div>
        <nav>
          {nav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${active === label ? "active" : ""}`} onClick={() => {setActive(label); setMobileOpen(false);}}>
              <Icon size={17}/><span>{label}</span>{label === "Email intelligence" && <span className="nav-new">NEW</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><strong>Need a hand?</strong><p>Explore the workspace and learn how ORVYN works.</p><button onClick={() => setActive("Reports")}>Explore workspace <ArrowUpRight size={14}/></button></div>
          <div className="profile-row"><div className="profile-avatar">U</div><div className="profile-copy"><strong>Workspace owner</strong><span>Administrator</span></div><Settings size={16}/></div>
        </div>
      </aside>

      {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu"/>}

      <main className="main">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileOpen(true)} aria-label="Ouvrir le menu"><Menu size={20}/></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div>
          <div className="top-actions"><span className="environment"><i/> SYSTEM OPERATIONAL</span><button className="icon-button" aria-label="Notifications"><Bell size={18}/><b className="notification-dot"/></button><div className="top-avatar">U</div></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><div className="eyebrow"><Sparkles size={13}/> INTELLIGENCE WORKSPACE</div><h1>{active === "Overview" ? "Good evening." : active}</h1><p>{active === "Overview" ? "Your digital investigation workspace, at a glance." : "Your ORVYN workspace. More capabilities will be added progressively."}</p></div>
            <div className="date-pill"><Clock3 size={14}/> 27 NOV 2026</div>
          </div>

          <section className="welcome-banner">
            <div className="banner-orb orb-one"/><div className="banner-orb orb-two"/>
            <div className="banner-content"><div className="banner-kicker"><span/> ORVYN 0.1 · EARLY WORKSPACE</div><h2>See beyond<br/><em>the obvious.</em></h2><p>Examine digital signals. Understand suspicious activity.<br className="desktop-break"/> Make decisions with clearer evidence.</p><button className="primary-button" onClick={() => setActive("Email intelligence")}>Start an investigation <ArrowUpRight size={16}/></button></div>
            <div className="banner-art" aria-hidden="true"><div className="scan-ring ring-a"/><div className="scan-ring ring-b"/><div className="scan-ring ring-c"/><div className="scan-core"><Fingerprint size={54} strokeWidth={1}/></div><div className="scan-point point-a"/><div className="scan-point point-b"/><div className="scan-point point-c"/></div>
            <div className="banner-index">01 <span>/</span> 04</div>
          </section>

          <div className="section-heading"><div><h3>Workspace overview</h3><p>A quick look at your investigation activity.</p></div><button className="subtle-button" onClick={() => setActive("Reports")}>View reports <ArrowUpRight size={14}/></button></div>
          <section className="stats-grid">
            <Stat icon={<FileSearch size={17}/>} label="Investigations" value="—" note="No investigations yet"/>
            <Stat icon={<ShieldCheck size={17}/>} label="Analyses completed" value="—" note="Your activity will appear here"/>
            <Stat icon={<ShieldAlert size={17}/>} label="Signals detected" value="—" note="No signals recorded"/>
            <Stat icon={<Activity size={17}/>} label="Workspace status" value="Ready" note="Initial setup complete" status/>
          </section>

          <div className="lower-grid">
            <section className="panel quick-panel">
              <div className="panel-heading"><div><h3>Start an investigation</h3><p>Choose a starting point for your analysis.</p></div><span className="panel-icon"><Search size={17}/></span></div>
              <button className="module-card" onClick={() => setActive("Email intelligence")}><div className="module-icon email-icon"><Mail size={19}/></div><div className="module-text"><strong>Email intelligence</strong><span>Inspect suspicious emails, links and sender signals.</span></div><ArrowUpRight size={17}/></button>
              <div className="module-card disabled-card"><div className="module-icon telegram-icon"><Activity size={19}/></div><div className="module-text"><strong>Telegram intelligence</strong><span>Public-source analysis · Planned module</span></div><span className="coming-soon">PLANNED</span></div>
            </section>
            <section className="panel activity-panel">
              <div className="panel-heading"><div><h3>Recent activity</h3><p>Your latest workspace events.</p></div><span className="live-label"><i/> LIVE</span></div>
              <div className="empty-state"><div className="empty-icon"><Activity size={21}/></div><strong>No activity yet</strong><span>When you run your first analysis, its activity will appear here.</span></div>
            </section>
          </div>
          <footer><span>ORVYN <b>0.1.0</b></span><span>Independent digital intelligence workspace</span><span>Built for clarity. Designed for responsibility.</span></footer>
        </div>
      </main>

      {active === "Email intelligence" && (
        <div className="modal-backdrop" onClick={() => setActive("Overview")}>
          <section className="analysis-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close icon-button" onClick={() => setActive("Overview")} aria-label="Fermer"><X size={18}/></button>
            <div className="eyebrow"><Mail size={13}/> EMAIL INTELLIGENCE</div><h2>Inspect an email.</h2><p className="modal-intro">Start with an email address or paste a suspicious message. This prototype does not send or store your input.</p>
            <label>Email address or sender<input value={email} onChange={e => {setEmail(e.target.value);setShowDemo(false);}} placeholder="name@example.com"/></label>
            <label>Message or email headers <span className="optional">OPTIONAL</span><textarea value={message} onChange={e => {setMessage(e.target.value);setShowDemo(false);}} placeholder="Paste the email content or technical headers here…" rows={5}/></label>
            <div className="privacy-note"><ShieldCheck size={15}/> Prototype interface · No external analysis is performed yet.</div>
            <button className="primary-button modal-submit" onClick={startAnalysis} disabled={!email.trim() && !message.trim()}>Prepare analysis <ArrowUpRight size={16}/></button>
            {showDemo && <div className="demo-notice"><strong>Input received.</strong> The analysis engine is not connected yet. We will build the checks before presenting any risk score.</div>}
          </section>
        </div>
      )}
    </div>
  );
}

function Stat({icon,label,value,note,status=false}:{icon:React.ReactNode;label:string;value:string;note:string;status?:boolean}) {
  return <div className="stat-card"><div className="stat-top"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span></div><div className={`stat-value ${status ? "ready-value" : ""}`}>{value}</div><div className="stat-note">{status && <i/>}{note}</div></div>;
}