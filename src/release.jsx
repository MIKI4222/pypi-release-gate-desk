import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, RefreshCw, WalletCards } from "lucide-react";
import { checkpoint, connectWallet, explain, feeText, gate, getHistory, loadRelease, makeWriter, observation, quote, submit } from "./chain.js";
import { CONTRACT, EXAMPLES, EXPLORER, FILENAME, HASH, TX_HASH, getDate, minTime, release, releaseUrl } from "./domain.js";
import { Badge, Failure, Heading, Link, TransactionRow, useRoute, useTransactions } from "./ui.jsx";

export function Age({value, onChange, id = "age", disabled}) {
  return <label htmlFor={id}>Maximum checkpoint age<select id={id} value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
    <option value={0}>Any age</option><option value={1}>1 hour</option><option value={24}>24 hours</option><option value={168}>7 days</option>
  </select></label>;
}

function ReleaseHistory({pair, cp}) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function show() {
    setBusy(true);
    setError("");
    try {
      const last = BigInt(cp.sequence);
      const entries = [];
      for (let offset = 0n; offset < 16n && offset < last; offset += 4n) {
        const numbers = Array.from({length: 4}, (_, i) => last - offset - BigInt(i)).filter(n => n > 0n);
        entries.push(...await Promise.all(numbers.map(n => getHistory(pair, n))));
      }
      setRows(entries.filter(Boolean));
    } catch (error) { setError(explain(error)); }
    finally { setBusy(false); }
  }
  return <section className="panel"><div className="section-head"><div><h2>Checkpoint history</h2><p>The contract retains the last 16 observations of each release.</p></div>
    <button type="button" className="secondary" onClick={show} disabled={busy}><ClipboardList size={17}/>{busy ? "Loading…" : "Read history"}</button></div>
    <Failure>{error}</Failure>
    {rows?.length > 0 && <div className="table-wrap"><table><thead><tr><th>Sequence</th><th>Observed</th><th>Status</th><th>File changes</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.sequence}><td>#{row.sequence}</td><td>{getDate(row.checked_at)}</td><td><Badge value={row.state}/></td>
        <td>+{row.changes.added} / −{row.changes.removed} · {row.changes.digest_changed} digest · {row.changes.newly_yanked} yanked · {row.changes.unyanked} restored</td></tr>)}</tbody>
    </table></div>}
    {rows?.length === 0 && <p role="status">The requested checkpoints are no longer retained.</p>}
  </section>;
}

function Observer({pair, cp, reload}) {
  const {entries, add} = useTransactions();
  const [state, setState] = useState({});
  const finished = useRef("");
  const matched = entries.find(item => item.hash === state.hash);
  const pending = state.hash && !matched?.finalized && !matched?.canceled;
  useEffect(() => {
    if (matched?.success && finished.current !== matched.hash) {
      finished.current = matched.hash;
      void reload();
    }
  }, [matched?.success, matched?.hash, reload]);
  async function prepare() {
    setState({phase: "Connecting wallet"});
    try {
      const provider = window.ethereum;
      const account = await connectWallet(provider);
      const latest = await checkpoint(pair);
      const call = observation(pair, latest.sequence);
      const fees = await quote(makeWriter(account, provider), call);
      setState({provider, account, call, fees, sequence: latest.sequence});
    } catch (error) { setState({error: explain(error)}); }
  }
  async function publish() {
    const data = state;
    setState(previous => ({...previous, phase: "Waiting for wallet signature", error: ""}));
    let sentHash;
    function capture(hash) {
      sentHash = hash;
      add(hash, pair);
      setState(previous => ({...previous, hash, phase: ""}));
    }
    try {
      const [account] = await data.provider.request({method: "eth_accounts"});
      const network = await data.provider.request({method: "eth_chainId"});
      if (account?.toLowerCase() !== data.account.toLowerCase() || Number(network) !== 61997) {
        throw new Error("The wallet account or network changed. Request a new quote.");
      }
      if ((await checkpoint(pair)).sequence !== data.sequence) throw new Error("The checkpoint changed. Request a new quote.");
      const hash = await submit(makeWriter(data.account, data.provider, capture), data.call, data.fees);
      if (TX_HASH.test(hash || "")) capture(hash);
      else if (!sentHash) throw new Error("The wallet did not return a transaction hash.");
    } catch (error) {
      setState(previous => sentHash ? {...previous, phase: ""} : {error: explain(error)});
    }
  }
  return <section className="panel observe"><div className="section-head"><div><h2>Publish an observation</h2>
    <p>Ask GenLayer validators to fetch PyPI again. The write uses the latest finalized sequence and a Studio Dev wallet.</p></div>
    <WalletCards size={24} aria-hidden="true"/></div>
    <p className="mono muted">Current sequence {cp.sequence}</p>
    {state.call && !state.hash && <p role="status">Fee quote <strong>{feeText(state.fees?.feeValue)}</strong> · sequence {state.sequence}</p>}
    {state.phase && <p role="status">{state.phase}…</p>}
    <Failure>{state.error}</Failure>
    <div className="actions">
      <button className={state.call ? "secondary" : "primary"} onClick={prepare} disabled={Boolean(state.phase || pending)}>{state.call ? "Get new quote" : "Connect wallet & estimate"}</button>
      {state.call && !state.hash && <button className="primary" onClick={publish} disabled={Boolean(state.phase)}>Publish observation</button>}
    </div>
    {matched && <TransactionRow entry={matched}/>}
    {state.hash && <Link to="/activity">Open transaction activity</Link>}
  </section>;
}

function Inspection({pair}) {
  const [data, setData] = useState();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [artifact, setArtifact] = useState({filename: "", digest: ""});
  const [age, setAge] = useState(0);
  const [override, setOverride] = useState(false);
  const [result, setResult] = useState();
  const [gateError, setGateError] = useState("");
  const [checking, setChecking] = useState(false);
  const reload = useCallback(async () => {
    setBusy(true);
    setError("");
    setResult(undefined);
    try { setData(await loadRelease(pair)); }
    catch (error) { setError(explain(error)); }
    finally { setBusy(false); }
  }, [pair]);
  useEffect(() => { void reload(); }, [reload]);
  const cp = data?.cp;
  async function check(event) {
    event.preventDefault();
    setResult(undefined);
    setGateError("");
    const filename = artifact.filename.trim();
    const digest = artifact.digest.trim().toLowerCase();
    if (!FILENAME.test(filename) || !HASH.test(digest)) {
      setGateError("Enter an exact filename and a 64-character SHA-256 digest.");
      return;
    }
    setChecking(true);
    try { setResult({decision: await gate(pair, filename, digest, cp.sequence, minTime(age), override), filename, sequence: cp.sequence}); }
    catch (error) { setGateError(explain(error)); }
    finally { setChecking(false); }
  }
  return <>
    <section className="panel"><div className="section-head"><div><div className="eyebrow">FINALIZED CHECKPOINT</div><h2>{pair.project} <span className="mono muted">{pair.version}</span></h2></div>
      <button className="secondary" onClick={reload} disabled={busy || checking}><RefreshCw size={16}/>{busy ? "Reading…" : "Refresh checkpoint"}</button></div>
      <Failure>{error}</Failure>
      {cp && <><div className="stats"><div><span>Release state</span><Badge value={cp.state}/></div><div><span>Sequence</span><strong>#{cp.sequence}</strong></div>
        <div><span>Observed</span><strong>{getDate(cp.checked_at)}</strong></div><div><span>Files / yanked</span><strong>{cp.file_count ?? "—"} / {cp.yanked_count ?? "—"}</strong></div></div>
        {cp.manifest_sha256 && <p className="mono break muted">Manifest SHA-256 {cp.manifest_sha256}</p>}
        <div className="actions"><a href={`https://pypi.org/pypi/${pair.project}/${encodeURIComponent(pair.version)}/json`}>PyPI release API</a><a href={EXPLORER + "/address/" + CONTRACT}>Contract explorer</a></div>
      </>}
    </section>
    {cp && <>
      <section className="panel"><h2>Artifact manifest</h2>
        {Object.keys(data.files).length ? <div className="table-wrap"><table><thead><tr><th>Filename / SHA-256</th><th>Registry state</th><th>Action</th></tr></thead>
          <tbody>{Object.entries(data.files).map(([name,[digest,yanked]]) => <tr key={name}><td><strong className="break">{name}</strong><small className="mono break">{digest}</small></td>
            <td><Badge value={yanked ? "blocked_yanked" : "available"}/></td><td><button className="secondary compact" disabled={checking} onClick={() => {setArtifact({filename:name,digest}); setResult(undefined);}}>Use file</button></td></tr>)}</tbody></table></div>
          : <p>There are no listed artifacts in this checkpoint.</p>}
      </section>
      <section className="panel"><h2>Evaluate an artifact</h2><p>Call the contract with your own lockfile hash or select a recorded file above.</p>
        <form className="stack" onSubmit={check}>
          <div className="forms"><label>Artifact filename<input required value={artifact.filename} disabled={checking} onChange={event => {setArtifact({...artifact, filename:event.target.value}); setResult(undefined);}}/></label>
            <label>SHA-256<input className="mono" required value={artifact.digest} disabled={checking} onChange={event => {setArtifact({...artifact,digest:event.target.value}); setResult(undefined);}}/></label></div>
          <div className="forms"><Age value={age} disabled={checking} onChange={value => {setAge(value); setResult(undefined);}} id="artifact-age"/>
            <label className="check"><input type="checkbox" checked={override} disabled={checking} onChange={event => {setOverride(event.target.checked); setResult(undefined);}}/> Allow a known yanked artifact with a matching hash</label></div>
          <button className="primary fit" disabled={checking || busy || Boolean(error)}>{checking ? "Evaluating…" : "Evaluate on GenLayer"}</button>
        </form><Failure>{gateError}</Failure>
        {result && <div className="decision" role="status"><Badge value={result.decision}/><span>{result.filename} · checkpoint #{result.sequence}</span></div>}
      </section>
      {cp.sequence !== "0" && <ReleaseHistory key={cp.sequence} pair={pair} cp={cp}/>}
      <Observer pair={pair} cp={cp} reload={reload}/>
    </>}
  </>;
}

export function ReleasePage() {
  const {location, go} = useRoute();
  const search = new URLSearchParams(location.split("?")[1]);
  const project = search.get("project") || "";
  const version = search.get("version") || "";
  const [error, setError] = useState("");
  let pair;
  if (project && version) {
    try { pair = release(project, version); } catch { /* render search for malformed deep links */ }
  }
  // The keyed editor remounts only when the normalized route changes.
  return <><Heading eyebrow="PACKAGE EVIDENCE" title="Release inspector">Read a release checkpoint and evaluate the exact artifact your build expects.</Heading>
    <section className="panel"><form key={location} className="search-form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      try { setError(""); go(releaseUrl(release(String(data.get("project")),String(data.get("version"))))); }
      catch (error) { setError(explain(error)); }
    }}><label>PyPI project<input name="project" placeholder="requests" defaultValue={project} required/></label>
      <label>Exact version<input name="version" placeholder="2.32.3" defaultValue={version} required/></label>
      <button className="primary">Inspect release</button></form><Failure>{error}</Failure>
      <div className="actions examples">{EXAMPLES.map(item => <Link key={item.version} to={releaseUrl(item)}>{item.project} {item.version}</Link>)}</div>
    </section>
    {pair && <StableInspection key={releaseUrl(pair)} project={pair.project} version={pair.version}/>}
  </>;
}

function StableInspection({project, version}) {
  const [pair] = useState({project, version});
  return <Inspection pair={pair}/>;
}
