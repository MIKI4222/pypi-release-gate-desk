import { useRef, useState } from "react";
import { ClipboardCheck, Download, FileText } from "lucide-react";
import { explain, runBatch } from "./chain.js";
import { CONTRACT, DEMO_LOCK, download, minTime, parseLock, releaseUrl } from "./domain.js";
import { Age } from "./release.jsx";
import { Badge, Failure, Heading, Link } from "./ui.jsx";

export function ScanPage() {
  const [input, setInput] = useState("");
  const [age, setAge] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [report, setReport] = useState(null);
  const fileInput = useRef(null);
  function setText(value) { setInput(value); setReport(null); setError(""); setProgress(""); }
  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 65536) return setError("The lockfile exceeds 64 KiB.");
    try { setText(await file.text()); }
    catch (error) { setError(explain(error)); }
  }
  async function audit(event) {
    event.preventDefault();
    setError("");
    setReport(null);
    setProgress("");
    let pins;
    try { pins = parseLock(input); } catch (error) { setError(explain(error)); return; }
    setBusy(true);
    const minimum = minTime(age);
    try {
      const rows = await runBatch(pins, minimum, done => setProgress(`${done} of ${pins.length} releases checked`));
      const counts = {pass:0, blocked:0, review_required:0};
      for (const row of rows) counts[row.decision]++;
      setReport({schema:"release-gate-lock-review/v1", chainId:61997, contract:CONTRACT, state:"latest-final",
        reviewedAt:new Date().toISOString(), minCheckedAt:minimum, maximumAgeHours:age || null, counts, rows});
    } catch (error) { setError(explain(error)); }
    finally { setBusy(false); }
  }
  return <><Heading eyebrow="DEPENDENCY POLICY" title="Lockfile review">Check every SHA-256 pin against finalized observations from the PyPI Release Gate contract.</Heading>
    <section className="panel scan-input"><div className="section-head"><div><h2>Requirements with hashes</h2>
      <p>Paste a pip-style lockfile or load the two reference cases.</p></div><div className="actions">
        <input type="file" accept=".txt,.lock,.in,text/plain" aria-label="Import lockfile" hidden ref={fileInput} onChange={importFile}/>
        <button type="button" className="secondary" disabled={busy} onClick={() => fileInput.current.click()}><FileText size={16}/>Open file</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => {setText(DEMO_LOCK);setAge(0);}}>Load examples</button>
      </div></div>
      <form className="stack" onSubmit={audit}>
        <label>Lockfile text<textarea value={input} maxLength={65536} disabled={busy} rows={6} placeholder="package==version --hash=sha256:…" onChange={event => setText(event.target.value)}/></label>
        <div className="actions scan-controls"><fieldset disabled={busy}><Age value={age} onChange={value => {setAge(value);setReport(null);setProgress("");}}/></fieldset>
          <button type="submit" className="primary" disabled={busy}><ClipboardCheck size={18}/>{busy ? "Reviewing…" : "Review lockfile"}</button></div>
      </form>
      <Failure>{error}</Failure>{progress && <p role="status" className="mono muted">{progress}</p>}
      <p className="hint">Supports exact pins with SHA-256 hashes. <Link to="/guide">Read the supported format</Link></p>
    </section>
    {report && <section className="panel results"><div className="section-head"><div><h2>Review result</h2>
      <p>Each release passes only if every listed hash matches an approved artifact.</p></div>
      <button className="secondary" onClick={() => download("release-gate-review.json",report)}><Download size={16}/>Export JSON</button></div>
      <div className="stats"><div><span>Passed</span><strong className="success-text">{report.counts.pass}</strong></div>
        <div><span>Blocked</span><strong className="danger-text">{report.counts.blocked}</strong></div>
        <div><span>Needs review</span><strong>{report.counts.review_required}</strong></div></div>
      <div className="scan-results">{report.rows.map(row => <article className="scan-result" key={releaseUrl(row.pair)}>
        <div className="section-head"><div><h3><Link to={releaseUrl(row.pair)}>{row.pair.project} <span className="mono">{row.pair.version}</span></Link></h3>
          <small>{row.cp?.sequence && row.cp.sequence !== "0" ? `Checkpoint #${row.cp.sequence}` : "No checkpoint used"}</small></div><Badge value={row.decision}/></div>
        <Failure>{row.error}</Failure>
        {row.items.map(item => <div className="scan-item" key={item.digest + (item.filename || "")}><div>
          <strong className="break">{item.filename || "Unmatched lockfile hash"}</strong><small className="mono break">{item.digest}</small>
        </div><Badge value={item.decision}/></div>)}
      </article>)}</div>
    </section>}
  </>;
}

