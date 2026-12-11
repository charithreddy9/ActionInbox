import CommitmentDashboard from './CommitmentDashboard';
import React, {useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Inbox,LayoutDashboard,FlaskConical,ShieldCheck,CalendarDays,Check,ArrowRight,RotateCcw,Trash2,Plus,ClipboardList,AlertTriangle,FileUp,ArrowUpRight,CopyCheck,Clock3,Search,CheckCircle2,Download,Tag,ChevronRight,Mail,Activity,Layers,FileText} from 'lucide-react';
import './style.css';
const EXAMPLE=`Subject: A few things for next week\n\nHi Alex,\nPlease pay the internet bill by November 8.\nCould you upload the signed lease form by Friday?\nPlease confirm our dentist appointment for November 12.\nThanks for taking care of these!`;
const CAT={payment:'Payment',meeting:'Meeting',document:'Documents',reply:'Reply',other:'Other'};
const ICON={payment:'💳',meeting:'📅',document:'📄',reply:'↩',other:'•'};
const color={payment:'#e9b78b',meeting:'#a58aff',document:'#62ccc1',reply:'#80b9ff',other:'#b6bac9'};
const fmt=d=>!d?'No due date':new Date(d+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const validISO=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'');
async function api(path,options={}) {const res=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}}); const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(typeof data.detail==='string'?data.detail:`Request failed (${res.status})`);return data;}
function Category({category}) {return <span className="category" style={{'--tag-color':color[category]||color.other}}>{ICON[category]||'•'} {CAT[category]||'Other'}</span>}
function App(){
  const [tab,setTab]=useState('analyze');
  const [text,setText]=useState(EXAMPLE),[format,setFormat]=useState('text');
  const [review,setReview]=useState(null),[drafts,setDrafts]=useState([]),[tasks,setTasks]=useState([]),[evaluation,setEvaluation]=useState(null);
  const [running,setRunning]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[filter,setFilter]=useState('active'),[search,setSearch]=useState('');
  const [saving,setSaving]=useState('');
  const [gmailStatus,setGmailStatus]=useState(null),[gmailQuery,setGmailQuery]=useState('in:inbox newer_than:14d'),[gmailRows,setGmailRows]=useState([]),[gmailMessage,setGmailMessage]=useState(null),[gmailBusy,setGmailBusy]=useState(false),[gmailSubject,setGmailSubject]=useState('');
  const [gmailReferenceDate,setGmailReferenceDate]=useState(null);
  const [radar,setRadar]=useState(null),[radarBusy,setRadarBusy]=useState(false),[radarFilter,setRadarFilter]=useState('all'),[gmailPreset,setGmailPreset]=useState('all');
  const [radarScanCategory,setRadarScanCategory]=useState('all');
  const [aiStatus,setAiStatus]=useState(null),[aiBusy,setAiBusy]=useState(false),[aiResult,setAiResult]=useState(null),[selectedGmail,setSelectedGmail]=useState([]),[aiDrafts,setAiDrafts]=useState([]),[aiSaving,setAiSaving]=useState('');
  const PRESETS={all:'in:inbox newer_than:14d',payments:'newer_than:90d (invoice OR "payment due" OR "bill due" OR "amount due")',subscriptions:'newer_than:90d (subscription OR renewal OR "will renew" OR membership)',trials:'newer_than:90d ("trial ends" OR "trial expires" OR "free trial")'};
  async function runRadar(){setRadarBusy(true);setError('');try{const result=await api('/gmail/smart-radar?'+new URLSearchParams({limit:'20',category:radarScanCategory}));setRadar(result);setRadarFilter(radarScanCategory);flash(result.partial?'Partial scan completed. Some Gmail requests failed; see details below.':'Checked '+result.scanned+' messages. Review reminders before acting.')}catch(e){setError(e.message)}finally{setRadarBusy(false)}}
  const radarItems=(radar?.items||[]).filter(i=>radarFilter==='all'||i.type===radarFilter);

  async function refreshAI(){try{setAiStatus(await api('/ai/status'))}catch(e){setError(e.message)}}
  async function analyzeGmailWithAI(){setAiBusy(true);setError('');setAiResult(null);setAiDrafts([]);try{
    const r=await api('/ai/gmail',{method:'POST',body:JSON.stringify({message_ids:selectedGmail})});
    setAiResult(r);setAiDrafts(r.suggestions);flash('Local AI found '+r.task_count+' reviewable tasks in '+r.source_count+' emails. Nothing saved.');
  }catch(e){setError(e.message)}finally{setAiBusy(false)}}
  function updateAiDraft(i,key,value){setAiDrafts(d=>d.map((x,k)=>i===k?{...x,[key]:value}:x))}
  function dismissUpdate(u){
    setAiResult(r=>r && {...r, updates:r.updates.filter(x=>x!==u)})
  }
  async function approveUpdate(u){
    setAiSaving(u.task_id);setError('')
    try{
      await api('/tasks/'+u.task_id+'/approve',{method:'POST',body:JSON.stringify(u)})
      dismissUpdate(u)
      await refresh()
      flash('Commitment updated. Review its history on the task board.')
    }catch(e){setError(e.message)}finally{setAiSaving('')}
  }
  async function approveAI(i){const d=aiDrafts[i];setAiSaving(d.id);setError('');try{
    await api('/tasks',{method:'POST',body:JSON.stringify({id:d.id,identity:d.identity,message_hash:d.message_hash,title:d.title,source_excerpt:d.source_excerpt,subject:d.subject,category:d.category,priority:d.priority,due_date:d.due_date||null})});
    setAiDrafts(x=>x.filter((_,k)=>k!==i));await refresh();flash('Approved AI suggestion saved to your task board.');
  }catch(e){setError(e.message)}finally{setAiSaving('')}}
  async function refreshGmail(){try{setGmailStatus(await api('/gmail/status'))}catch(e){setError(e.message)}}
  async function loadGmail(){setGmailBusy(true);setGmailMessage(null);setError('');try{const r=await api('/gmail/messages?'+new URLSearchParams({q:gmailQuery,limit:'10'}));setGmailRows(r.messages);setSelectedGmail([]);setAiResult(null);setAiDrafts([]);flash('Loaded '+r.count+' email headers. No email body was loaded.')}catch(e){setError(e.message)}finally{setGmailBusy(false)}}
  async function pickGmail(id){setGmailBusy(true);setError('');try{setGmailMessage(await api('/gmail/messages/'+encodeURIComponent(id)))}catch(e){setError(e.message)}finally{setGmailBusy(false)}}
  function useGmailMessage(){if(!gmailMessage?.has_text)return;setText(gmailMessage.body);setGmailSubject(gmailMessage.subject);setGmailReferenceDate(gmailMessage.reference_date||null);setFormat('text');setReview(null);setDrafts([]);setTab('analyze');flash('Email loaded for local analysis. Nothing has been saved.')}

  function flash(msg){setNotice(msg);setError('')}
  async function refresh(){try{setTasks(await api('/tasks'))}catch(e){setError(e.message)}}
  useEffect(()=>{refresh();api('/evaluation').then(setEvaluation).catch(()=>{});refreshGmail();refreshAI()},[]);
  const active=tasks.filter(t=>!t.done);const completed=tasks.filter(t=>t.done);
  const high=active.filter(t=>t.priority==='high').length;
  const near=active.filter(t=>t.due_date&& (Date.parse(t.due_date+'T23:59:59')-Date.now())<7*86400000).length;
  const visible=useMemo(()=>tasks.filter(t=>(filter==='all'||(filter==='active'?!t.done:t.done))&&((t.title+' '+t.subject+' '+t.category).toLowerCase().includes(search.toLowerCase()))),[tasks,filter,search]);
  async function analyze(){setRunning(true);setError('');setNotice('');try{const input=text.startsWith('Subject:')&&format==='text'?text.replace(/^Subject:[^\n]*\n\n?/,''):text;const result=await api('/analyze',{method:'POST',body:JSON.stringify({text:input,format,subject:gmailSubject,reference_date:gmailReferenceDate})});setReview(result);setDrafts(result.suggestions);flash(result.suggestions.length?`Found ${result.suggestions.length} possible ${result.suggestions.length===1?'task':'tasks'}. Review each one before saving.`:'No clear action requests found. Nothing was added.')}catch(e){setError(e.message)}finally{setRunning(false)}}
  function updateDraft(i,field,value){setDrafts(list=>list.map((d,k)=>k===i?{...d,[field]:value}:d))}
  async function approve(i){const d=drafts[i];setSaving(d.id);setError('');try{await api('/tasks',{method:'POST',body:JSON.stringify({id:d.id,message_hash:d.message_hash,title:d.title,source_excerpt:d.source_excerpt,subject:d.subject,category:d.category,priority:d.priority,due_date:d.due_date||null})});setDrafts(list=>list.filter((_,k)=>k!==i));await refresh();flash('Task saved. You can edit or complete it from the task board.')}catch(e){setError(e.message)}finally{setSaving('')}}
  async function toggle(t){try{await api('/tasks/'+t.id,{method:'PATCH',body:JSON.stringify({done:!t.done})});await refresh()}catch(e){setError(e.message)}}
  async function remove(t){if(!window.confirm('Remove this task?'))return;try{await api('/tasks/'+t.id,{method:'DELETE'});await refresh()}catch(e){setError(e.message)}}
  async function changeTask(t,field,value){try{await api('/tasks/'+t.id,{method:'PATCH',body:JSON.stringify({[field]:value})});await refresh()}catch(e){setError(e.message)}}
  async function readFile(e){const f=e.target.files?.[0];if(!f)return;setError('');if(f.size>32000){setError('Maximum email size is 32 KB for this version.');return;}if(!/\.(eml|txt)$/i.test(f.name)){setError('Only .eml or .txt files are supported.');return;}setText(await f.text());setGmailSubject('');setGmailReferenceDate(null);setFormat(/\.eml$/i.test(f.name)?'eml':'text');setReview(null);setDrafts([]);flash(`Loaded ${f.name}. Nothing has been saved.`);e.target.value=''}
  function exportCsv(){const cols=['title','category','priority','due_date','done','subject','source_excerpt'];const escape=x=>'"'+String(x??'').replaceAll('"','""')+'"';const csv=[cols.join(','),...tasks.map(t=>cols.map(c=>escape(t[c])).join(','))].join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='actioninbox-tasks.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><Layers size={21}/></div><div><strong>ActionInbox<span>.</span></strong><small>YOUR QUIETER WORKDAY</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <button className={'nav-link '+(tab==='analyze'?'selected':'')} onClick={()=>setTab('analyze')}><Inbox size={19}/> Inbox assistant <ChevronRight size={16} className="nav-arrow"/></button>
      <button className={'nav-link '+(tab==='gmail'?'selected':'')} onClick={()=>{setTab('gmail');refreshGmail()}}><Mail size={19}/> Gmail (optional) <ChevronRight size={16} className="nav-arrow"/></button>
      <button className={'nav-link '+(tab==='tasks'?'selected':'')} onClick={()=>setTab('tasks')}><ClipboardList size={19}/> My task board <span className="nav-count">{active.length}</span></button>
      <button className={'nav-link '+(tab==='evaluation'?'selected':'')} onClick={()=>setTab('evaluation')}><FlaskConical size={19}/> ML evaluation</button>
      <div className="sidebar-spacer"/>
      <div className="privacy"><ShieldCheck size={21}/><strong>Private by default</strong><p>Gmail is optional and read-only. Messages are loaded only on request; tasks are saved only after approval.</p><span>LOCAL-FIRST · NO PAID API</span></div>
      <div className="aside-footer">Built to make busy inboxes feel simpler.</div>
    </aside>
    <main className="main"><div className="top"><div><span className="top-dot"/> LOCAL WORKSPACE</div><span className="top-right"><ShieldCheck size={14}/> No paid cloud AI calls</span></div>
      {notice&&<div role="status" className="message success"><CheckCircle2 size={17}/>{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {error&&<div role="alert" className="message fail"><AlertTriangle size={17}/>{error}<button onClick={()=>setError('')}>×</button></div>}
      {tab==='analyze'&&<div className="content">
        <div className="eyebrow"><span className="tiny-line"/> INBOX INTELLIGENCE</div>
        <h1>Turn your emails into <em>done.</em></h1>
        <p className="lead">Not every message deserves a task. ActionInbox helps you find the important ones, understand what’s due, and stay in control.</p>
        <div className="stats"><div className="stat"><span>OPEN TASKS</span><strong>{active.length.toString().padStart(2,'0')}</strong><small>Ready when you are</small></div><div className="stat"><span>UPCOMING / OVERDUE</span><strong>{near.toString().padStart(2,'0')}</strong><small>Within 7 days or past due</small></div><div className="stat"><span>COMPLETED</span><strong>{completed.length.toString().padStart(2,'0')}</strong><small>Every little win counts</small></div></div>
        <section className="panel"><div className="panel-heading"><div><div className="number">01</div><h2>Bring in a message</h2><p>Paste email text, or import a small .eml / .txt file.</p></div><label className="upload-btn"><FileUp size={17}/> Import file<input type="file" accept=".eml,.txt,text/plain,message/rfc822" onChange={readFile}/></label></div>
          <label className="field-label" htmlFor="email">MESSAGE CONTENT</label>
          <textarea id="email" spellCheck="false" value={text} onChange={e=>{setText(e.target.value);setGmailSubject('');setGmailReferenceDate(null);setFormat('text')}} placeholder="Paste a message asking you to do something…" maxLength={32000}/>
          <div className="panel-actions"><span><ShieldCheck size={15}/> We analyze the text on your computer. Nothing is saved yet.</span><button className="primary" onClick={analyze} disabled={running||!text.trim()}>{running?'Looking for actions…':'Find action items'} <ArrowRight size={17}/></button></div>
        </section>
        {review&&<section className="panel suggestions"><div className="panel-heading"><div><div className="number">02</div><h2>Review what we found</h2><p>These are suggestions, not automatic decisions. Correct anything that looks off.</p></div><span className="pill">{drafts.length} TO REVIEW</span></div>
          {!drafts.length&&<div className="empty"><CopyCheck size={25}/><h3>Nothing left to review</h3><p>You can try another message or open the task board.</p><button className="secondary" onClick={()=>setTab('tasks')}>View tasks <ArrowUpRight size={15}/></button></div>}
          {drafts.map((d,i)=><article className="suggestion" key={d.id}><div className="suggest-top"><Category category={d.category}/><span className={'priority '+d.priority}>{d.priority.toUpperCase()} PRIORITY</span></div><label className="field-label">SUGGESTED TASK <span>EDITABLE</span></label><input className="title-input" value={d.title} onChange={e=>updateDraft(i,'title',e.target.value)}/><blockquote>“{d.source_excerpt}”</blockquote>
             <div className="edit-row"><label>Category<select value={d.category} onChange={e=>updateDraft(i,'category',e.target.value)}>{Object.keys(CAT).map(k=><option value={k} key={k}>{CAT[k]}</option>)}</select></label><label>Due date<input type="date" value={d.due_date||''} onChange={e=>updateDraft(i,'due_date',e.target.value||null)}/></label><label>Priority<select value={d.priority} onChange={e=>updateDraft(i,'priority',e.target.value)}>{['normal','medium','high'].map(k=><option key={k}>{k}</option>)}</select></label></div>
             <div className="suggest-footer"><span><ShieldCheck size={14}/> {d.reasons.join(' · ')} · Model score is not correctness probability</span><div><button className="quiet" onClick={()=>setDrafts(list=>list.filter((_,k)=>k!==i))}>Dismiss</button><button className="approve" disabled={saving===d.id||d.title.trim().length<2} onClick={()=>approve(i)}><Plus size={16}/> {saving===d.id?'Saving…':'Approve task'}</button></div></div></article>)}
        </section>}
        <div className="hint"><div><Mail size={19}/><strong>Start with the example above.</strong></div><p>It includes three separate requests. Try changing the wording or adding deadlines to see how the extraction behaves. For real emails, review everything before approving.</p></div>
      </div>}
      {tab==='gmail'&&<div className="content">
        <div className="eyebrow"><span className="tiny-line"/> OPTIONAL GMAIL CONNECTION</div>
        <h1>Your email, <em>your choice.</em></h1>
        <p className="lead">Read-only Gmail access on your own computer. No background inbox scans and no automatic task saving.</p>
        <section className="panel">
          <h2>Connection</h2>
          <p>{gmailStatus?.connected?'A local OAuth token is present.':'Gmail is not connected. Follow the setup guide and authorize through Google in your browser.'}</p>
          <p><a className="gmail-guide" href="https://github.com/charithreddy9/ActionInbox/blob/feature/gmail-readonly/GMAIL_SETUP.md" target="_blank" rel="noreferrer">Gmail setup instructions</a></p>
          <button className="secondary" onClick={refreshGmail}><RotateCcw size={15}/> Refresh status</button>
        </section>
        {gmailStatus?.connected&&<section className="panel">
          <h2>Smart Inbox Radar</h2>
          <p>Find possible deadlines across bills, subscriptions, free trials, luggage pickups, flights, appointments, deliveries and documents. Scans are manual: all-category scans check up to 10 emails per category, while focused scans check up to 20. Nothing is saved automatically.</p>
          <div className="radar-actions"><label>Scan category <select aria-label="Scan category" value={radarScanCategory} onChange={e=>setRadarScanCategory(e.target.value)}><option value="all">All categories (up to 10 each)</option><option value="travel">Travel & luggage pickups</option><option value="flight">Flights</option><option value="appointment">Appointments</option><option value="delivery">Package pickups</option><option value="document">Document deadlines</option><option value="payment">Payments</option><option value="subscription">Subscriptions</option><option value="trial">Free trials</option></select></label><button className="primary" disabled={radarBusy} onClick={runRadar}>{radarBusy?'Scanning…':'Scan for reminders'} <Search size={16}/></button>{radar&&<span>Scanned {radar.scanned} emails · {radar.items.length} dated hints · {(radar.undated||[]).length} notices to review</span>}</div>{radar?.partial&&<p className="radar-error" role="alert">Partial results: {radar.errors.length} Gmail requests or messages could not be processed. Details: {[...new Set(radar.errors.map(e=>e.category+' ('+e.code+')'))].slice(0,5).join(', ')}. Try scanning one category.</p>}
          {radar&&<><div className="gmail-presets">{[['all','All reminders'],['payment','Payments'],['subscription','Subscriptions'],['trial','Free trials'],['travel','Travel & pickups'],['flight','Flights'],['appointment','Appointments'],['delivery','Packages'],['document','Documents']].map(([k,label])=><button key={k} className={radarFilter===k?'active':''} onClick={()=>setRadarFilter(k)}>{label}</button>)}</div>
          <div className="radar-list">{radarItems.map((item,i)=><article key={item.message_id+'-'+item.due_date+'-'+i} className="radar-item"><div className="radar-meta"><span className={'radar-type '+item.type}>{item.type}</span><span className={'radar-priority '+item.priority}>{item.priority==='overdue'?'Past date':item.priority==='soon'?'Within 7 days':'Upcoming'}</span></div><h3>{item.subject}</h3><p><strong>Possible date: {fmt(item.due_date)}</strong> · {item.sender}</p><blockquote>{item.evidence}</blockquote><small>Needs verification: this is a text-based hint, not proof of a charge.</small><button className="secondary" onClick={()=>pickGmail(item.message_id)} disabled={gmailBusy}>Review original email <ArrowRight size={14}/></button></article>)}</div>
          {!radarItems.length&&<p className="radar-empty">No dated reminders found in this limited scan. Try a different scan category and confirm deadlines with providers.</p>}
          {(radar.undated||[]).filter(x=>radarFilter==='all'||x.type===radarFilter).length>0&&<><h3>Notices needing manual review</h3><p className="radar-empty">Potential time-sensitive notices without a reliably detected date. Promotional and completed delivery emails are filtered where possible.</p><div className="radar-list">{radar.undated.filter(x=>radarFilter==='all'||x.type===radarFilter).map(x=><article key={x.message_id} className="radar-item"><div className="radar-meta"><span className="radar-type">{x.type}</span><span>{x.status==='follow_up'?'Follow-up needed':'Date unknown'}</span></div><h3>{x.subject}</h3><p>{x.sender}</p>{x.status==='follow_up'&&<p>Possible missed pickup — contact the carrier to verify status or arrange a new pickup.</p>}<button className="secondary" disabled={gmailBusy} onClick={()=>pickGmail(x.message_id)}>Review original email <ArrowRight size={14}/></button></article>)}</div></>}</>}
        </section>}
        {gmailStatus?.connected&&<section className="panel">
          <h2>Local AI — Understand selected emails</h2>
          <p>Choose up to five emails below. A local Ollama language model reads the selected messages, extracts separate tasks and dates, groups related events and proposes editable tasks. No keyword category rules, external AI service, or automatic saving.</p>
          <div className="radar-actions"><button className="secondary" onClick={refreshAI}>Check local AI</button><span>{aiStatus?.available?(aiStatus.model_installed?'Installed (inference not yet verified): ':'Model not installed: ')+aiStatus.model:'Ollama not running'}</span></div>
          {!aiStatus?.available&&<p className="radar-empty">Start Ollama on this computer and install the model using <code>ollama pull qwen3:4b</code>.</p>}
          <p className="radar-empty">Selected: {selectedGmail.length}/5. First use Choose an email → Find emails to list candidates.</p>
          <button className="primary" disabled={aiBusy||!selectedGmail.length||!aiStatus?.model_installed} onClick={analyzeGmailWithAI}>{aiBusy?'Analyzing locally…':'Analyze selected emails with local AI'} <ArrowRight size={16}/></button>
          {aiResult&&<div className="ai-summary"><strong>{aiResult.task_count} tasks</strong><span>{aiResult.events_detected} events examined · {aiResult.non_actionable_events} non-actionable · {aiResult.discarded_unsupported} unsupported suggestions rejected</span></div>}
          {aiResult?.conflicts>0&&<p role="alert">Skipped {aiResult.conflicts} conflicting events. Review the original messages.</p>}
          {aiResult?.updates?.map(u=><article className="radar-item" key={u.task_id}>
            <div className="radar-meta"><strong>Proposed change · {u.action}</strong></div>
            <h3>{u.title}</h3>
            <p>{fmt(u.previous)} → {u.due_date ? fmt(u.due_date) : u.action}</p>
            <blockquote>“{u.excerpt}”</blockquote>
            <div className="radar-actions">
              <button className="quiet" onClick={()=>dismissUpdate(u)}>Dismiss</button>
              <button className="approve" disabled={!!aiSaving} onClick={()=>approveUpdate(u)}>Approve change</button>
            </div>
          </article>)}
          {aiDrafts.length>0&&<div className="radar-list">{aiDrafts.map((d,i)=><article className="radar-item" key={d.id}>
            <div className="radar-meta"><span className="radar-type">{d.category.replaceAll('_',' ')}</span><span>{d.status.replaceAll('_',' ')} · {d.source_count} source email(s)</span></div>
            <label className="field-label">SUGGESTED TASK — EDITABLE</label><input className="title-input" value={d.title} maxLength={180} onChange={e=>updateAiDraft(i,'title',e.target.value)}/>
            <blockquote>“{d.source_excerpt}”</blockquote>
            <div className="edit-row">
              <label>Category<input value={d.category} maxLength={40} onChange={e=>updateAiDraft(i,'category',e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,'_'))}/></label>
              <label>Due date<input type="date" value={d.due_date||''} onChange={e=>updateAiDraft(i,'due_date',e.target.value||null)}/></label>
              <label>Priority<select value={d.priority} onChange={e=>updateAiDraft(i,'priority',e.target.value)}>{['normal','medium','high'].map(p=><option key={p} value={p}>{p}</option>)}</select></label>
            </div><p>{d.reasons.join(' · ')}</p>
            <div className="radar-actions"><button className="quiet" onClick={()=>setAiDrafts(ds=>ds.filter((_,k)=>k!==i))}>Dismiss</button><button className="approve" disabled={aiSaving===d.id||d.title.trim().length<3||d.category.length<2} onClick={()=>approveAI(i)}>{aiSaving===d.id?'Saving…':'Approve task'} <Plus size={15}/></button></div>
          </article>)}</div>}
          {aiResult&&aiResult.task_count===0&&!aiResult.updates?.length&&<p className="radar-empty">No supported actionable tasks found. Try another email or review the source manually.</p>}
        </section>}
        {gmailStatus?.connected&&<section className="panel">
          <h2>Choose an email</h2><p>Search up to 10 emails. First we load only their subjects, senders, and dates.</p>
          <div className="gmail-presets">{[['all','Recent'],['payments','Payments'],['subscriptions','Subscriptions'],['trials','Free trials']].map(([id,label])=><button key={id} className={gmailPreset===id?'active':''} onClick={()=>{setGmailPreset(id);setGmailQuery(PRESETS[id]);setGmailRows([]);setGmailMessage(null)}}>{label}</button>)}</div><div className="gmail-search"><input aria-label="Gmail search query" value={gmailQuery} maxLength={120} onChange={e=>setGmailQuery(e.target.value)}/><button className="primary" disabled={gmailBusy} onClick={loadGmail}>{gmailBusy?'Loading…':'Find emails'}</button></div>
          <div className="gmail-results">{gmailRows.map(m=><div className="ai-email-choice" key={m.id}><label><input type="checkbox" checked={selectedGmail.includes(m.id)} disabled={!selectedGmail.includes(m.id)&&selectedGmail.length>=5} onChange={e=>setSelectedGmail(list=>e.target.checked?[...list,m.id]:list.filter(id=>id!==m.id))} aria-label={'Select '+m.subject+' for local AI'}/><span>Select for AI</span></label><button onClick={()=>pickGmail(m.id)} disabled={gmailBusy}><strong>{m.subject}</strong><span>{m.sender} · {m.date}</span></button></div>)}</div>
          {gmailMessage&&<div className="gmail-preview"><h3>{gmailMessage.subject}</h3><p>{gmailMessage.sender}</p><pre>{gmailMessage.body||'No readable text body.'}</pre><button className="primary" onClick={useGmailMessage} disabled={!gmailMessage.has_text}>Analyze this email <ArrowRight size={16}/></button></div>}
        </section>}
      </div>}
      {tab==='tasks'&&<div className="content"><div className="eyebrow"><span className="tiny-line"/> YOUR WORK IN ONE PLACE</div><h1>Less scrolling. <em>More progress.</em></h1><p className="lead">Only tasks you've explicitly approved appear here. You can mark them complete, edit them, or export a copy.</p>
        <div className="board-head"><div className="seg">{[['active','Open'],['done','Completed'],['all','All tasks']].map(([k,label])=><button key={k} className={filter===k?'active':''} onClick={()=>setFilter(k)}>{label}</button>)}</div><div className="board-actions"><label className="search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a task"/></label><button className="export" onClick={exportCsv} disabled={!tasks.length}><Download size={16}/> Export CSV</button></div></div>
        <div className="task-list">{visible.map(t=><article className={'task '+(t.done?'done':'')} key={t.id}><button className={'checkbox '+(t.done?'checked':'')} onClick={()=>toggle(t)} aria-label={t.done?'Mark as not done':'Mark complete'}>{t.done&&<Check size={17}/>}</button><div className="task-body"><input aria-label="Task title" title="Edit task title" value={t.title} onChange={e=>setTasks(list=>list.map(x=>x.id===t.id?{...x,title:e.target.value}:x))} onBlur={e=>{if(e.target.value.trim())changeTask(t,'title',e.target.value);else refresh()}} onKeyDown={e=>{if(e.key==='Enter')e.target.blur()}}/><div className="task-meta"><Category category={t.category}/><span><CalendarDays size={14}/> {fmt(t.due_date)}</span><span className={'priority '+t.priority}>{t.priority}</span></div>{t.history?.length>0&&<details>
          <summary>Commitment history · {t.history.at(-1).action}</summary>
          <ol>{t.history.map((h,i)=><li key={i}>
            <strong>{h.action}</strong> · {new Date(h.at).toLocaleString()} · {fmt(h.due_date)}
            {h.excerpt&&<blockquote>“{h.excerpt}”</blockquote>}
          </li>)}</ol>
        </details>}<details><summary>Where this came from</summary><div className="origin">{t.source_excerpt}{t.subject&&<small>Subject: {t.subject}</small>}<div className="edit-row task-edit"><label>Due date<input type="date" value={t.due_date||""} onChange={e=>changeTask(t,"due_date",e.target.value||null)}/></label><label>Priority<select value={t.priority} onChange={e=>changeTask(t,"priority",e.target.value)}>{["normal","medium","high"].map(p=><option value={p} key={p}>{p}</option>)}</select></label><label>Category<select value={t.category} onChange={e=>changeTask(t,"category",e.target.value)}>{[...new Set([...Object.keys(CAT),t.category])].map(p=><option value={p} key={p}>{CAT[p]||p.replaceAll('_',' ')}</option>)}</select></label></div></div></details></div><button className="delete" onClick={()=>remove(t)} aria-label="Remove task"><Trash2 size={17}/></button></article>)}
          {!visible.length&&<div className="empty large"><ClipboardList size={34}/><h3>{tasks.length?'No tasks match this view':'Your task board is ready'}</h3><p>{tasks.length?'Try a different filter.':'Analyze a message, review the suggestions, and approve the tasks you want to keep.'}</p><button className="primary" onClick={()=>setTab('analyze')}>Find tasks <ArrowRight size={15}/></button></div>}</div>
      </div>}
      {tab==='evaluation'&&<div className="content"><div className="eyebrow"><span className="tiny-line"/> MEASUREMENT BEFORE MARKETING</div><h1>What works. <em>What doesn't.</em></h1><CommitmentDashboard api={api}/><h2>Intent classifier</h2><p className="lead">The category model is a lightweight local baseline. This page shows a small synthetic development check—not a claim about accuracy on real inboxes.</p>
       {evaluation?<><div className="stats"><div className="stat"><span>HELD-OUT INTENT ACCURACY</span><strong>{(evaluation.accuracy*100).toFixed(0)}%</strong><small>On {evaluation.count} hand-written examples</small></div><div className="stat"><span>MACRO-F1</span><strong>{evaluation.macro_f1.toFixed(2)}</strong><small>Average across categories</small></div><div className="stat"><span>DATA PRIVACY</span><strong>Local</strong><small>No remote model required</small></div></div><section className="panel"><div className="panel-heading"><div><h2>Every evaluation example</h2><p>The original text and predicted category are visible for inspection.</p></div></div><div className="eval-list">{evaluation.cases.map((c,i)=><div key={i}><span className={c.passed?'ok':'miss'}>{c.passed?'✓':'!'}</span><span className="eval-text">{c.text}</span><span className="eval-label">{c.predicted}</span></div>)}</div></section><div className="hint"><div><FlaskConical size={20}/><strong>Don't mistake synthetic scores for real-world performance.</strong></div><p>{evaluation.caveat} Dates are extracted through rules and have separate unit tests. There is no production dataset, no blind benchmark, and no guarantee of accurate reminders.</p></div></>:<div className="empty large">No evaluation report yet. Run <code>python -m backend.evaluate</code> to generate one.</div>}
      </div>}
      <footer>ActionInbox · Built for thoughtful follow-through <span>CPU ONLY · PRIVATE-BY-DESIGN PROTOTYPE</span></footer>
    </main>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
