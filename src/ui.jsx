import { createContext, useContext, useEffect, useState } from "react";
import { Activity, BookOpen, Box, ClipboardCheck, LayoutDashboard, PackageCheck } from "lucide-react";
import { CONTRACT, EXPLORER, SOURCE, TX_HASH, label, tone } from "./domain.js";
import { getReceipt, explain } from "./chain.js";

const Route = createContext(null);
const Transactions = createContext(null);
const ACTIVE = "release-gate-desk:transactions:v1";
export const useRoute = () => useContext(Route);
export const useTransactions = () => useContext(Transactions);

export function Router({children}) {
  const [location, setLocation] = useState(() => window.location.pathname + window.location.search);
  useEffect(() => {
    const handle = () => setLocation(window.location.pathname + window.location.search);
    window.addEventListener("popstate", handle);
    return () => window.removeEventListener("popstate", handle);
  }, []);
  function go(to) {
    if (to === location) return;
    window.history.pushState(null, "", to);
    setLocation(to);
    window.scrollTo(0, 0);
  }
  return <Route.Provider value={{location, path: location.split("?")[0], go}}>{children}</Route.Provider>;
}

export function Link({to, children, ...rest}) {
  const {go} = useRoute();
  return <a href={to} {...rest} onClick={event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  }}>{children}</a>;
}

export function TransactionProvider({children}) {
  const [entries, setEntries] = useState(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(ACTIVE) || "[]");
      return Array.isArray(stored) ? stored.filter(item => TX_HASH.test(item?.hash || "")) : [];
    } catch {
      return [];
    }
  });
  const pendingKey = entries.filter(item => !item.finalized && !item.canceled).map(item => item.hash).join(",");
  useEffect(() => {
    try { window.localStorage.setItem(ACTIVE, JSON.stringify(entries)); } catch { /* in-memory tracking remains available */ }
  }, [entries]);
  useEffect(() => {
    if (!pendingKey) return undefined;
    let active = true;
    let timer;
    async function poll() {
      const updates = await Promise.all(pendingKey.split(",").map(async hash => {
        try { return [hash, {...await getReceipt(hash), lookupError: ""}]; }
        catch (error) { return [hash, {lookupError: explain(error)}]; }
      }));
      if (!active) return;
      const byHash = new Map(updates);
      setEntries(previous => previous.map(item => ({...item, ...byHash.get(item.hash)})));
      timer = setTimeout(poll, 5000);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [pendingKey]);
  function add(hash, pair) {
    if (!TX_HASH.test(hash)) return;
    hash = hash.toLowerCase();
    setEntries(previous => {
      if (previous.some(item => item.hash === hash)) return previous;
      return [{hash, pair, status: "PENDING", createdAt: new Date().toISOString()}, ...previous].slice(0, 30);
    });
  }
  return <Transactions.Provider value={{entries, add}}>{children}</Transactions.Provider>;
}

const nav = [
  ["/", "Overview", LayoutDashboard], ["/scan", "Lockfile review", ClipboardCheck],
  ["/release", "Release inspector", Box], ["/activity", "Activity", Activity], ["/guide", "Guide", BookOpen],
];

export function Frame({children}) {
  const {path} = useRoute();
  return <div className="shell">
    <a className="skip" href="#main">Skip to content</a>
    <header className="top"><div className="top-inner">
      <Link to="/" className="brand"><span className="brand-icon"><PackageCheck size={22}/></span><span>Release Gate<span className="brand-desk"> / DESK</span></span></Link>
      <span className="network"><span/> GENLAYER STUDIO DEV</span>
    </div></header>
    <nav className="nav" aria-label="Main navigation"><div className="nav-inner">
      {nav.map(([url, title, Icon]) => <Link key={url} to={url} aria-current={path === url ? "page" : undefined}><Icon size={17}/>{title}</Link>)}
    </div></nav>
    <main id="main" className="content">{children}</main>
    <footer className="footer"><span>Release Gate Desk</span><div><a href={SOURCE}>Source code</a><a href={EXPLORER + "/address/" + CONTRACT}>Contract explorer</a></div></footer>
  </div>;
}

export function Heading({eyebrow, title, children}) {
  return <header className="page-heading"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{children}</p></header>;
}

export function Badge({value}) {
  return <span className={`badge ${tone(value)}`}>{label(value)}</span>;
}

export function Failure({children}) {
  return children ? <p className="failure" role="alert">{children}</p> : null;
}

export function TransactionRow({entry}) {
  const status = entry.canceled ? "canceled" : entry.finalized ? (entry.success ? "succeeded" : "failed") : entry.status.toLowerCase();
  return <article className="tx-row"><div><strong>{entry.pair ? `${entry.pair.project} ${entry.pair.version}` : "Tracked transaction"}</strong>
    <a className="mono break" href={EXPLORER + "/tx/" + entry.hash}>{entry.hash}</a>
    {entry.outcome && <small>{entry.outcome}</small>}
    {entry.lookupError && <small role="status">Retrying receipt lookup · {entry.lookupError}</small>}
  </div><Badge value={status}/></article>;
}
