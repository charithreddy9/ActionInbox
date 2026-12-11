import React, {useEffect, useState} from 'react';

function median(times) {
  if (!times.length) return '—';
  const sorted = [...times].sort((a,b)=>a-b);
  const i = Math.floor(sorted.length/2);
  return ((sorted[i]+sorted[Math.floor((sorted.length-1)/2)])/2).toFixed(2)+' s';
}

function Results({report}) {
  const [filter,setFilter] = useState('');
  const [failures,setFailures] = useState(true);
  const rows = report.results;
  const groups = [...new Set(rows.map(r=>r.scenario))];
  const count = items => items.filter(r=>r.passed).length;
  const calls = rows.flatMap(r=>r.analysis_seconds);
  const extras = items => items.reduce((n,r)=>n+r.extra_tasks,0);
  const visible = rows.filter(r=>(!filter || r.scenario===filter) && (!failures || !r.passed));
  const stats = [
    ['Pass rate', (100*count(rows)/rows.length).toFixed(1)+'%', count(rows)+' of '+rows.length+' cases'],
    ['False updates', rows.filter(r=>!r.expected && r.predicted.length).length,'Cases expecting no change'],
    ['Extra tasks',extras(rows),extras(rows.filter(r=>r.scenario==='repeat'))+' on repeat scans'],
    ['Median analysis',median(calls),calls.length+' successful calls'],
    ['Median case',median(rows.map(r=>r.seconds)),'Includes failed cases'],
    ['Errors',rows.filter(r=>r.error).length,'Setup or runtime failures']
  ];
  return <>
    <p>{report.model} · Fictional paired emails. Each case tests one initial task and a follow-up.</p>
    <div className="stats">{stats.map(([label,value,note])=>
      <div className="stat" key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
    <h3>Passed by scenario</h3>
    {groups.map(name=>{
      const group=rows.filter(r=>r.scenario===name);
      return <label className="scenario" key={name}>{name.replaceAll('_',' ')}
        <progress max={group.length} value={count(group)}/>{count(group)} / {group.length}</label>;
    })}
    <div className="case-controls">
      <select aria-label="Scenario" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">All scenarios</option>
        {groups.map(name=><option key={name} value={name}>{name.replaceAll('_',' ')}</option>)}
      </select>
      <label><input type="checkbox" checked={failures} onChange={e=>setFailures(e.target.checked)}/> Failures only</label>
      <span>{visible.length} cases shown</span>
    </div>
    <div className="case-list">{visible.map((r,i)=>
      <details key={r.provider+r.scenario+i}>
        <summary>{r.passed?'Pass':'Fail'} · {r.provider} · {r.scenario.replaceAll('_',' ')} · {r.seconds}s</summary>
        <p>Expected {r.expected || 'no update'} · Predicted {r.predicted.join(', ') || 'no update'} · {r.extra_tasks} extra tasks</p>
        {r.error || r.detail ? <p>{r.error || r.detail}</p> : null}
      </details>)}</div>
  </>;
}

export default function CommitmentDashboard({api}) {
  const [state,setState]=useState({loading:true});
  const [version,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    setState({loading:true});
    api('/evaluation/commitments').then(report=>{if(active)setState({report})})
      .catch(error=>{if(active)setState({error:error.message})});
    return ()=>{active=false};
  },[api,version]);
  return <section className="panel commitment-report">
    <div className="panel-heading"><h2>Commitment intelligence</h2>
      <button className="quiet" disabled={state.loading} onClick={()=>reload(v=>v+1)}>Refresh report</button></div>
    {state.loading ? <p>Loading local report…</p> : state.report ? <Results report={state.report}/> :
      <><p role="status">{state.error || 'No local report yet. Start Ollama, then run this from the project folder and refresh.'}</p>
        <code>python -m backend.evaluate_commitments</code></>}
  </section>;
}
