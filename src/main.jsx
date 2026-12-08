import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Archive, CheckCircle2, CircleAlert, FileCheck2, GitCompareArrows, Layers3, ScanSearch, Terminal } from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/400.css";
import { checkpoint, explain, getReceipt } from "./chain.js";
import { CONTRACT, DEPLOY_TX, EXAMPLES, EXPLORER, SOURCE, TX_HASH, getDate, releaseUrl } from "./domain.js";
import { Badge, Failure, Frame, Heading, Link, Router, TransactionProvider, TransactionRow, useRoute, useTransactions } from "./ui.jsx";
import { ReleasePage } from "./release.jsx";
import { ScanPage } from "./scan.jsx";
import "./style.css";

function useReference() {
  const [rows,setRows] = useState([]);
  useEffect(() => {
    let active = true;
    Promise.all(EXAMPLES.map(async pair => {
      try { return {pair, cp:await checkpoint(pair)}; }
      catch (error) { return {pair, error:explain(error)}; }
    })).then(result => { if(active) setRows(result); });
    return () => {active = false;};
  }, []);
  return rows;
}

function Overview() {
  const reference = useReference();
  return <>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> PYTHON DEPENDENCY CHECKS</div>
        <h1>Know what<br/>ships in <em>your build.</em></h1>
        <p>Review hash-pinned Python dependencies using finalized GenLayer observations of PyPI artifacts.</p>
        <div className="actions"><Link className="primary" to="/scan"><FileCheck2 size={19}/> Review a lockfile</Link>
          <Link className="secondary" to="/release"><ScanSearch size={19}/> Inspect a release</Link></div>
      </div>
      <div className="hero-visual" aria-label="Reference PyPI release states">
        <div className="terminal"><div className="terminal-top"><Terminal size={16}/><span>FINALIZED STATE</span><span className="terminal-net">STUDIO DEV</span></div>
          <div className="terminal-content">
            {reference.length === 0 && <p role="status">Reading reference checkpoints…</p>}
            {reference.map(({pair,cp,error}) => <div className="terminal-item" key={pair.version}>
              <div className={cp?.state === "available" ? "term-icon green" : "term-icon amber"}>{cp?.state === "available" ? <CheckCircle2 size={20}/> : <CircleAlert size={20}/>}</div>
              <div><strong className="mono">{pair.project}=={pair.version}</strong>
                <small>{error ? "RPC unavailable" : cp?.sequence === "0" ? "Awaiting observation" : `Checkpoint #${cp?.sequence} · ${cp?.file_count} files`}</small></div>
              {cp && <Badge value={cp.state}/>}
            </div>)}
          </div><div className="terminal-foot"><span className="live-dot"/> Reads use finalized state</div>
        </div>
      </div>
    </section>
    <section className="panel reference"><div className="section-head"><div><h2>Reference releases</h2><p>Inspect a published dependency and its consensus checkpoint.</p></div><span className="mono muted">PYPI · STUDIO DEV</span></div>
      <div className="table-wrap"><table><thead><tr><th>Dependency</th><th>Checkpoint</th><th>Observed</th><th>Release state</th><th>Action</th></tr></thead><tbody>
        {EXAMPLES.map(item => {const row = reference.find(entry => entry.pair.version === item.version); return <tr key={item.version}>
          <td><strong>{item.project}</strong> <span className="mono muted">{item.version}</span></td><td>{row?.cp?.sequence ? `#${row.cp.sequence}` : "—"}</td><td>{getDate(row?.cp?.checked_at)}</td>
          <td>{row?.error ? "RPC unavailable" : <Badge value={row?.cp?.state}/>}</td><td><Link to={releaseUrl(item)}>Inspect {item.version}</Link></td></tr>;})}
      </tbody></table></div>
    </section>
    <div className="feature-grid">
      <section className="panel feature"><GitCompareArrows size={22}/><h2>Match every hash</h2><p>Resolve each lockfile pin to an observed wheel or source archive. Flag missing and yanked artifacts.</p><Link to="/scan">Review dependencies</Link></section>
      <section className="panel feature"><Archive size={22}/><h2>Inspect release changes</h2><p>Compare artifacts and read the contract’s history of yanks, removals and hash changes.</p><Link to="/release">Open inspector</Link></section>
      <section className="panel feature"><Layers3 size={22}/><h2>Track consensus</h2><p>Follow write transactions from submission to finalization and open their explorer receipts.</p><Link to="/activity">View activity</Link></section>
    </div>
  </>;
}

function ActivityPage() {
  const {entries,add} = useTransactions();
  const [references,setReferences] = useState([]);
  const [error,setError] = useState("");
  useEffect(() => {
    let active = true;
    const samples = [...EXAMPLES.map(pair=>({hash:pair.tx,pair})), {hash:DEPLOY_TX,pair:{project:"Contract",version:"deployment"}}];
    async function refresh() {
      const results = await Promise.all(samples.map(async entry => {
        try { return {...entry,...await getReceipt(entry.hash)}; }
        catch (error) { return {...entry,status:"UNAVAILABLE",lookupError:explain(error)}; }
      }));
      if (active) setReferences(results);
    }
    void refresh();
    return () => {active=false;};
  }, []);
  return <><Heading eyebrow="GENLAYER CONSENSUS" title="Transaction activity">Check finality and execution results for observed releases.</Heading>
    <section className="panel"><h2>Track a transaction</h2><form className="search-form two" onSubmit={event => {
      event.preventDefault();
      const hash = String(new FormData(event.currentTarget).get("hash")).trim();
      if (!TX_HASH.test(hash)) return setError("Enter a 32-byte transaction hash beginning with 0x.");
      setError(""); add(hash); event.currentTarget.reset();
    }}><label>Studio Dev transaction hash<input name="hash" className="mono" placeholder="0x…" required/></label><button className="primary">Track hash</button></form><Failure>{error}</Failure></section>
    <section className="panel"><h2>Tracked in this browser</h2>{entries.length ? entries.map(item => <TransactionRow key={item.hash} entry={item}/>)
      : <p>Publish an observation or enter a transaction hash to start tracking.</p>}</section>
    <section className="panel"><h2>Public reference transactions</h2>{references.length ? references.map(item=><TransactionRow key={item.hash} entry={item}/>) : <p role="status">Reading transaction receipts…</p>}</section>
  </>;
}

function Guide() {
  return <><Heading eyebrow="DOCUMENTATION" title="How the gate works">Bring registry evidence into a dependency review your team can reproduce.</Heading>
    <section className="panel docs"><h2>Review a pip lockfile</h2><ol>
      <li>Open <Link to="/scan">Lockfile review</Link> and load the example pins or paste your own.</li>
      <li>Select a maximum checkpoint age. All listed hashes must match artifacts that GenLayer allows.</li>
      <li>Open any release to read the finalized manifest, inspect individual artifact decisions, or publish a new observation.</li>
      <li>Export the JSON report for your build record. Use its checkpoint sequences and timestamps to compare reviews.</li></ol>
      <pre className="code-sample">requests==2.32.3 --hash=sha256:{EXAMPLES[0].digest}</pre>
      <p>Supports exact public PyPI versions, SHA-256 hashes, pip line continuations, comments and the <code>--require-hashes</code> flag. Markers, extras, URLs, nested requirements and other pip directives are rejected with a line number.</p>
      <p>The browser parses the file locally. It requests package names, versions and matched artifact checks from Studio Dev. The raw file is kept in the page.</p>
    </section>
    <section className="panel docs"><h2>What the contract verifies</h2>
      <p>Each validator independently reads PyPI and normalizes filenames, SHA-256 digests and file-yank flags. The app reads finalized manifests, verifies the manifest fingerprint and calls the contract’s artifact gate for each matched hash.</p>
      <p>A successful result describes the selected artifact at the observed checkpoint. Use pip’s own hash-checking mode to verify the bytes at installation.</p>
      <div className="actions"><a href={EXPLORER+"/address/"+CONTRACT}>Deployed contract</a><a href={SOURCE+"/tree/main/contracts"}>Contract source</a>
        <a href="https://pip.pypa.io/en/stable/topics/secure-installs/">pip hash-checking mode</a></div>
    </section>
    <section className="panel docs"><h2>Publish and follow an observation</h2><p>In the release inspector, connect a funded Studio Dev wallet, request a fee estimate and sign. Activity retains the hash in this browser and polls until the transaction finalizes or is canceled. After a successful finalization, the inspector reloads the checkpoint.</p>
      <Link to="/activity">Open transaction activity</Link>
    </section>
  </>;
}

function Pages() {
  const {path} = useRoute();
  const page = {"/":Overview,"/scan":ScanPage,"/release":ReleasePage,"/activity":ActivityPage,"/guide":Guide}[path.replace(/\/$/, "") || "/"];
  const Component = page || (() => <><Heading eyebrow="RELEASE GATE DESK" title="Page not found">Choose a workspace from the navigation.</Heading><Link to="/">Return to overview</Link></>);
  return <Frame><Component/></Frame>;
}

createRoot(document.getElementById("root")).render(<React.StrictMode><Router><TransactionProvider><Pages/></TransactionProvider></Router></React.StrictMode>);
