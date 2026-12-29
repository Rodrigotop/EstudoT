/* Atlas • app local-first com sincronização MySQL opcional. Datas usam o fuso local. */
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
const dateKey = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const parseDate = s => new Date(s+'T12:00:00');
const addDays = (s,n) => {const d=parseDate(s);d.setDate(d.getDate()+n);return dateKey(d)};
const monday = s => addDays(s,-((parseDate(s).getDay()+6)%7));
const today = () => dateKey();
const fmt = s => s ? parseDate(s).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}).replace('.','') : '—';
const hours = min => (min/60).toLocaleString('pt-BR',{maximumFractionDigits:1});
const clamp = (v,min,max) => Math.max(min,Math.min(max,Number(v)||0));
const statuses = ['Não iniciado','Em estudo','Revisão','Dominado'];
const colors = ['#38bdf8','#818cf8','#34d399','#fbbf24','#f472b6','#a78bfa'];
let currentUser=null,authMode='login',studySyncReady=false,studyRevision=0,studySyncTimer=null,studySyncBusy=false,studySyncDirty=false,tickTimer=null;
function studyLocalKey(userId){return KEY+'-user-'+userId}
function saveLocalStudyState(){
 const key=currentUser?studyLocalKey(currentUser.id):KEY;
 localStorage.setItem(key,JSON.stringify(state));
 if(currentUser)localStorage.setItem('atlas-account-initialized','1');
}
function prepareLocalStudyState(user){
 try{
  const saved=localStorage.getItem(studyLocalKey(user.id));
  if(saved){state=migrateStudyData(JSON.parse(saved));return}
  if(localStorage.getItem('atlas-account-initialized'))state=migrateStudyData(seed());
 }catch{}
}
function scheduleStudySave(){
 if(!studySyncReady||!currentUser)return;
 clearTimeout(studySyncTimer);studySyncTimer=setTimeout(pushStudyState,900);
}
async function pushStudyState(){
 if(!studySyncReady||!currentUser)return;
 if(studySyncBusy){studySyncDirty=true;return}
 studySyncBusy=true;const snapshot=JSON.stringify(state);
 try{
  const r=await fetch('/api/study',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({payload:JSON.parse(snapshot),revision:studyRevision})});
  if(r.status===409){studySyncReady=false;toast('O MySQL mudou em outra sessão. Recarregue a página antes de continuar sincronizando.');return}
  if(!r.ok)throw Error('sync');
  const result=await r.json();studyRevision=result.revision;
 }catch{toast('Não foi possível sincronizar com MySQL. Os dados continuam salvos neste navegador.')}
 finally{studySyncBusy=false;if(studySyncDirty){studySyncDirty=false;scheduleStudySave()}}
}
async function connectStudyDatabase(){
 if(!currentUser)return;
 studySyncReady=false;const before=JSON.stringify(state);
 try{
  const r=await fetch('/api/study');
  if(!r.ok)throw Error('connect');
  const remote=await r.json(),changed=JSON.stringify(state)!==before;
  studyRevision=Number(remote.revision)||0;
  if(remote.payload&&!changed){
   const old=JSON.stringify(state),next=migrateStudyData({...remote.payload,chat:remote.payload.chat||{},endpoint:remote.payload.endpoint||''});
   if(old!==JSON.stringify(next))try{localStorage.setItem(KEY+'-pre-login-'+currentUser.id,old)}catch{}
   state=next;
  }
  studySyncReady=true;
  try{saveLocalStudyState()}catch{}
  render();
  if(!remote.payload||changed||JSON.stringify(state)!==JSON.stringify(remote.payload))scheduleStudySave();
  toast(remote.payload?'Dados sincronizados com sua conta.':'Dados locais conectados à sua conta.');
 }catch{studySyncReady=false;throw Error('Não foi possível carregar os dados da conta no MySQL.')}
}
function showAuthScreen(mode='login',message=''){
 authMode=mode;currentUser=null;studySyncReady=false;
 const app=$('#appShell'),screen=$('#authScreen');if(app)app.hidden=true;if(!screen)return;screen.hidden=false;
 screen.innerHTML=`<section class="auth-card"><div class="brand-mark">✳</div><div class="eyebrow">Atlas · Workspace de estudos</div><h1>${mode==='register'?'Crie sua conta':'Entre na sua conta'}</h1><p class="muted">Seus assuntos, anotações e cronograma ficam sincronizados na sua conta.</p>
 <div class="auth-tabs"><button type="button" data-auth-mode="login" class="${mode==='login'?'active':''}">Entrar</button><button type="button" data-auth-mode="register" class="${mode==='register'?'active':''}">Registrar</button></div>
 <form id="authForm" class="auth-form">${mode==='register'?'<label>Nome<input name="displayName" maxlength="100" autocomplete="name" placeholder="Como quer aparecer no app"></label>':''}
 <label>Email<input type="email" name="email" maxlength="254" autocomplete="email" required></label>
 <label>Senha<input type="password" name="password" minlength="10" maxlength="256" autocomplete="${mode==='register'?'new-password':'current-password'}" required></label>
 ${mode==='register'?'<p class="muted small">Use uma senha com pelo menos 10 caracteres.</p>':''}
 ${message?`<p class="auth-message" role="alert">${esc(message)}</p>`:''}
 <button type="submit" class="primary">${mode==='register'?'Criar conta':'Entrar'}</button></form>
 <p class="muted small auth-foot">A conexão com MySQL precisa estar configurada no servidor.</p></section>`;
}
async function submitAuthForm(form){
 const fd=new FormData(form),button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{
  const endpoint=authMode==='register'?'/api/auth/register':'/api/auth/login';
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:fd.get('email'),password:fd.get('password'),displayName:fd.get('displayName')||''})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Não foi possível autenticar.');
  await enterAccount(result.user);
 }catch(e){showAuthScreen(authMode,e.message||'Não foi possível conectar ao servidor.')}
}
async function enterAccount(user){
 currentUser=user;
 try{
  prepareLocalStudyState(user);
  await connectStudyDatabase();
  $('#currentUserName').textContent=user.displayName||user.email;
  $('#authScreen').hidden=true;$('#appShell').hidden=false;
  if(state.timer?.running&&timerRemaining()===0)finishTimer();
  render();if(!tickTimer)tickTimer=setInterval(tick,1000);
 }catch(e){showAuthScreen(authMode,e.message||'Não foi possível carregar sua conta.')}
}
async function bootAuth(){
 if(typeof fetch!=='function'){render();if(!tickTimer)tickTimer=setInterval(tick,1000);return}
 try{
  const response=await fetch('/api/auth/me');
  if(response.ok){const result=await response.json();await enterAccount(result.user)}
  else showAuthScreen('login',response.status===503?'O MySQL ainda não está conectado no servidor.':'');
 }catch{showAuthScreen('login','Não foi possível acessar o servidor de contas.')}
}
async function signOut(){
 closeModal();
 try{await fetch('/api/auth/logout',{method:'POST'})}catch{}
 currentUser=null;studySyncReady=false;clearTimeout(studySyncTimer);showAuthScreen('login','Você saiu da sua conta.');
}
const icons = {
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 book:'<path d="M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v13"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 timer:'<circle cx="12" cy="14" r="8"/><path d="M12 10v4l3 2M9 2h6m-3 0v4"/>',
 trophy:'<path d="M8 3h8v6a4 4 0 0 1-8 0V3zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 3h8m-9-3h10"/>',
 note:'<path d="M5 3h11l4 4v14H5zM15 3v5h5M8 12h9m-9 4h7"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 flame:'<path d="M12 22c-5 0-8-3-8-7 0-4 3-6 5-9 0 3 2 4 3 5 2-3 3-6 3-9 4 4 6 9 6 13 0 4-4 7-9 7z"/>',
 play:'<path d="m8 5 11 7-11 7z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 4 2 2v4l4 3 3-1 3 1 4-3v-4l2-2-2-4-3-1-1-3z"/>'
};
const icon = n => '<svg viewBox="0 0 24 24" aria-hidden="true">'+(icons[n]||icons.target)+'</svg>';
const pages = [['overview','Visão geral','overview'],['curriculum','Matérias e assuntos','book'],['schedule','Cronograma','calendar'],['timer','Timer de foco','timer'],['ranking','Conquistas','trophy'],['notes','Caderno digital','note']];
let page='overview', selectedDay=today(), week=monday(today()), filterSubject='', filterStatus='', query='', noteTopic='', chatBusy=false;
const KEY='atlas-study-v1';
function seed(){
 const subjects=[{id:'pt',name:'Português',color:colors[0]},{id:'dc',name:'Direito Constitucional',color:colors[1]},{id:'hi',name:'História',color:colors[2]}];
 const topics=[
  ['t1','pt','Regência Verbal e Nominal','Em estudo',55,14,20],
  ['t2','dc','Direitos e Garantias Fundamentais','Revisão',78,18,20],
  ['t3','hi','Era Vargas','Dominado',100,17,20],
  ['t4','pt','Crase','Revisão',72,12,16],
  ['t5','dc','Organização do Estado','Não iniciado',0,0,0],
  ['t6','hi','República Velha','Em estudo',35,6,10]
 ].map(([id,subject,name,status,mastery,correct,total],i)=>({id,subject,name,status,mastery,correct,total,lastReview:i===4?'':addDays(today(),-i-1),notes:[
  '# Regência verbal e nominal\n- A regência indica a relação entre um termo e seu complemento.\n- Verifique a preposição exigida pelo verbo ou nome.',
  '# Direitos e garantias fundamentais\n- O artigo 5º reúne direitos e deveres individuais e coletivos.\n- Revise a distinção entre direitos e garantias.',
  '# Era Vargas\n- Período de 1930 a 1945.\n- Revise as fases e as características do Estado Novo.',
  '# Crase\n- A crase pode ocorrer na fusão da preposição a com o artigo a.',
  '', ''
 ][i]}));
 const sessions=[0,-1,-2,-3,-4].map((n,i)=>({id:'s'+i,topic:['t1','t2','t3','t4','t6'][i],subject:['pt','dc','hi','pt','hi'][i],date:addDays(today(),n),minutes:[50,75,50,60,45][i]}));
 const blocks=[{id:'b1',topic:'t1',date:today(),minutes:25,done:false},{id:'b2',topic:'t2',date:addDays(today(),1),minutes:50,done:false},{id:'b3',topic:'t6',date:addDays(today(),2),minutes:25,done:false}];
 return {version:1,subjects,topics,sessions,blocks,timer:null,chat:{},endpoint:'',demo:true};
}
function salvarDados(){
 try{saveLocalStudyState();scheduleStudySave();return true}
 catch(e){toast('Não foi possível salvar neste navegador. Verifique o armazenamento.');return false}
}
function load(){
 try{
  const raw=localStorage.getItem(KEY);
  if(raw){
   const s=JSON.parse(raw);
   if(s.version===1&&['subjects','topics','sessions','blocks'].every(k=>Array.isArray(s[k]))){
    const migrated=migrateStudyData({...s,chat:s.chat||{},endpoint:s.endpoint||''});
    try{localStorage.setItem(KEY,JSON.stringify(migrated))}catch(e){}
    return migrated;
   }
  }
 }catch(e){}
 return migrateStudyData(seed());
}
const weekdays=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
const shifts=['Manhã','Tarde','Noite'];
function planCandidates(entry){
 const fixed=topic(entry.topic);
 if(fixed)return [{topic:fixed.id,subject:fixed.subject}];
 const subjects=entry.subject&&entry.subject!=='*'?[subject(entry.subject)].filter(Boolean):state.subjects;
 return subjects.flatMap(s=>state.topics.filter(t=>t.subject===s.id).map(t=>({topic:t.id,subject:s.id})));
}
function planAssignment(entry,previous=[]){
 const candidates=planCandidates(entry);if(!candidates.length)return null;
 if(topic(entry.topic))return {...candidates[0],randomized:false};
 const recent=new Set(previous.slice(-candidates.length));
 const available=candidates.filter(x=>!recent.has(x.topic));
 const chosen=(available.length?available:candidates)[Math.floor(Math.random()*(available.length||candidates.length))];
 return {...chosen,randomized:true};
}
// Cada ocorrência mantém uma chave estável para evitar duplicações ao reabrir a grade.
function syncPlan(){
 const p=state.plan;if(!p?.enabled||!p.start||!p.exam||p.exam<p.start)return;
 let changed=false;
 const keys=new Set([...state.blocks.map(b=>b.occurrence).filter(Boolean),...(p.skipped||[])]);
 for(let d=p.start>today()?p.start:today();d<=p.exam;d=addDays(d,1)){
  const day=(parseDate(d).getDay()+6)%7;
  for(const e of p.entries.filter(e=>e.day===day)){
   const occurrence=e.id+'@'+d;
   if(keys.has(occurrence))continue;
   const previous=state.blocks.filter(b=>b.randomized&&b.occurrence?.startsWith(e.id+'@')&&b.date<d).sort((a,c)=>a.date.localeCompare(c.date)).map(b=>b.topic);
   const assignment=planAssignment(e,previous);if(!assignment)continue;
   state.blocks.push({id:uid(),topic:assignment.topic,slotSubject:assignment.subject,date:d,minutes:e.minutes,shift:e.shift,done:false,occurrence,randomized:assignment.randomized});
   keys.add(occurrence);changed=true;
  }
 }
 if(changed)salvarDados();
}
let state=load(), toastTimeout;
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.remove('show'),3200)}
const subject = id => state.subjects.find(s=>s.id===id);
const topic = id => state.topics.find(t=>t.id===id);
const pct = (a,b) => b ? Math.round(100*a/b) : 0;
const sum = arr => arr.reduce((a,b)=>a+b,0);
const accuracy = ts => pct(sum(ts.map(t=>t.correct)),sum(ts.map(t=>t.total)));
function streak(){
 const days=new Set(state.sessions.filter(s=>s.minutes>0).map(s=>s.date));let d=today(),n=0;
 if(!days.has(d))d=addDays(d,-1);
 while(days.has(d)){n++;d=addDays(d,-1)}return n;
}
function weekMinutes(){const m=monday(today());return sum(state.sessions.filter(s=>s.date>=m&&s.date<=addDays(m,6)).map(s=>s.minutes))}
function priority(t){return (100-t.mastery)+(t.total?100-pct(t.correct,t.total):50)+(t.status==='Revisão'?20:0)}
// Os slots vêm da grade fixa. O recálculo só altera o assunto de slots automáticos.
function rollover(){
 const p=state.plan;
 if(!p?.enabled)return;
 const before=JSON.stringify([state.blocks,state.cyclePending||[]]);
 const entries=new Map(p.entries.map(e=>[e.id,e]));
 const automaticAll=state.blocks.filter(b=>b.occurrence&&!b.detached&&!b.locked&&!b.done&&!b.archived&&b.id!==state.timer?.block);
 for(const b of automaticAll){
  const [entryId,slotDate]=b.occurrence.split('@'),entry=entries.get(entryId);
  b.slotSubject??=subject(topic(entry?.topic)?.subject)?.id||topic(b.topic)?.subject;
  if(!b.slotSubject||!slotDate)continue;
  // Datas antigas movidas pelo mecanismo anterior voltam à posição do slot.
  b.date=slotDate;delete b.originalDate;
  if(b.date<today()&&topic(b.topic)){
   b.archived=true;b.missedTopic=b.topic;b.missedDate=b.date;
  }
 }
 // A grade slot with an automatic topic participates in the same per-subject
 // cascade as the source planner, so later weeks advance through the subject's topics.
 const automatic=automaticAll;
 const studied=new Map();
 const record=(id,date)=>{if(id&&date&&(!studied.has(id)||date>studied.get(id)))studied.set(id,date)};
 for(const t of state.topics){
  if(t.cycleCompletedAt)record(t.id,t.cycleCompletedAt);
  if(t.status==='Dominado'||t.status==='Revisão')record(t.id,t.lastReview||'0000-00-00');
 }
 for(const b of state.blocks)if(b.done)record(b.topic,b.doneAt||b.date);
 const pending=new Map();
 for(const b of state.blocks.filter(b=>b.archived&&b.missedTopic).sort((a,b)=>a.missedDate.localeCompare(b.missedDate))){
  if(!topic(b.missedTopic)||studied.get(b.missedTopic)>=b.missedDate)continue;
  if(!pending.has(b.missedTopic))pending.set(b.missedTopic,{topic:b.missedTopic,date:b.missedDate,subject:topic(b.missedTopic).subject});
 }
 const slots=automatic.filter(b=>!b.archived&&b.slotSubject&&b.date>=today()).sort((a,b)=>a.date.localeCompare(b.date)||shifts.indexOf(a.shift||'Manhã')-shifts.indexOf(b.shift||'Manhã'));
 const unplaced=new Map(pending);
 for(const s of state.subjects){
  const subjectSlots=slots.filter(b=>b.slotSubject===s.id);
  const template=[...p.entries].sort((a,c)=>a.day-c.day||shifts.indexOf(a.shift)-shifts.indexOf(c.shift));
  const order=[...new Set([...template.map(e=>e.topic),...state.topics.map(t=>t.id)])];
  const topics=order.map(topic).filter(t=>t?.subject===s.id);
  const due=[...pending.values()].filter(x=>x.subject===s.id).sort((a,b)=>a.date.localeCompare(b.date));
  const reserved=new Set(state.blocks.filter(b=>b.locked&&!b.done&&b.date>=today()).map(b=>b.topic));
  const fresh=topics.filter(t=>!studied.has(t.id)&&!pending.has(t.id)&&!reserved.has(t.id));
  const queue=[...due.map(x=>({id:x.topic,reason:'delay',from:x.date})),...fresh.map(t=>({id:t.id,reason:'new'}))];
  // Datas projetadas distribuem futuras revisões pelos assuntos mais antigos.
  const virtual=new Map(topics.filter(t=>studied.has(t.id)).map(t=>[t.id,studied.get(t.id)]));
  for(const b of subjectSlots){
   let item=queue.shift();
   if(!item&&virtual.size){
    const oldest=topics.filter(t=>virtual.has(t.id)).sort((a,c)=>virtual.get(a.id).localeCompare(virtual.get(c.id)))[0];
    if(oldest)item={id:oldest.id,reason:'review'};
   }
   if(!item){b.topic=null;delete b.cycleReason;delete b.cycleFrom;continue}
   b.topic=item.id;b.cycleReason=item.reason;
   if(item.from)b.cycleFrom=item.from;else delete b.cycleFrom;
   virtual.set(item.id,b.date);unplaced.delete(item.id);
  }
 }
 state.cyclePending=[...unplaced.values()];
 if(before!==JSON.stringify([state.blocks,state.cyclePending]))salvarDados();
}
function nextBlock(){
 return state.blocks.filter(b=>!b.done&&!b.archived&&b.date>=today()&&topic(b.topic)).sort((a,b)=>a.date.localeCompare(b.date)||priority(topic(b.topic))-priority(topic(a.topic)))[0];
}
function recommendedTopic(){
 return state.topics.filter(t=>t.status!=='Dominado').sort((a,b)=>priority(b)-priority(a))[0];
}
function renderNav(){
 $('#navigation').innerHTML=pages.map(([id,label,ic])=>`<button class="nav-item ${page===id?'active':''}" data-page="${id}" ${page===id?'aria-current="page"':''}>${icon(ic)}${label}</button>`).join('');
 $('#pageName').textContent=pages.find(p=>p[0]===page)[1];
}
function go(p){if(p==='curriculum'||p==='notes')curriculumTopic='';page=p;$('#sidebar').classList.remove('open');render();window.scrollTo(0,0)}
function head(kicker,title,desc,action=''){return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="muted">${desc}</p></div>${action}</div>`}
function btn(label,action,cls='secondary',id=''){return `<button class="${cls}" data-action="${action}" ${id?`data-id="${esc(id)}"`:''}>${label}</button>`}
function bar(value,cl=''){return `<div class="track"><div class="fill ${cl}" style="width:${clamp(value,0,100)}%"></div></div>`}
function dot(s){return `<span class="subject-dot" style="background:${esc(s?.color||colors[0])}"></span>`}
function overview(){
 const b=nextBlock(),t=b?topic(b.topic):recommendedTopic(),s=t&&subject(t.subject), mins=weekMinutes(), done=state.topics.filter(t=>t.status==='Dominado').length, late=new Set([...state.blocks.filter(b=>!b.done&&!b.archived&&(b.originalDate||b.cycleReason==='delay')).map(b=>b.topic),...(state.cyclePending||[]).map(x=>x.topic),...state.topics.filter(t=>t.status==='Revisão'&&t.lastReview&&addDays(t.lastReview,7)<today()).map(t=>t.id)]).size;
 const kpis=[['Horas na semana',hours(mins)+' h','Tempo de foco registrado','clock',''],['Taxa de acerto',state.topics.some(t=>t.total)?accuracy(state.topics)+'%':'—','Questões registradas','target','indigo'],['Assuntos dominados',done+'/'+state.topics.length,late+' assunto(s) em atraso','check','green'],['Ofensiva diária',streak()+' dias','Dias de estudo consecutivos','flame','amber']];
 return head('Painel executivo','Visão geral','Acompanhe seu ritmo e organize o próximo passo.',state.demo?btn('Dados de exemplo · Gerenciar','settings','secondary'):'')+
 `<section class="hero"><div class="hero-copy"><div class="eyebrow">Próximo bloco do ciclo</div><h2>${t?esc(t.name):'Seu ciclo está livre'}</h2><p class="muted">${t?esc(s?.name||'')+' · '+(b?b.minutes:25)+' min · '+(b?(b.date===today()?'Hoje':fmt(b.date)):'Sugestão por domínio e acerto'):'Adicione um bloco ao cronograma para começar.'}</p><div class="hero-actions">${t?btn(icon('play')+' Iniciar foco',b?'start-block':'start-topic','primary',b?b.id:t.id):btn(icon('plus')+' Agendar bloco','new-block','primary')}${btn('Ver cronograma '+icon('arrow'),'go-schedule','secondary')}</div></div><div class="hero-art" aria-hidden="true"><i class="orbit"></i><i class="orbit"></i><i class="orbit"></i><i class="orbit"></i><i class="orbit-dot"></i>${icon('target')}</div></section>
 <div class="kpis">${kpis.map(([l,v,f,ic,c])=>`<div class="card kpi"><div class="kpi-top"><span>${l}</span><span class="kpi-icon ${c}">${icon(ic)}</span></div><div class="kpi-value">${v}</div><div class="kpi-foot">${f}</div></div>`).join('')}</div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h2>Desempenho por matéria</h2><p class="muted">Acertos nas questões registradas</p></div><span class="pill blue">Acertos</span></div>
 ${state.subjects.map((s,i)=>{const ts=state.topics.filter(t=>t.subject===s.id);return `<div class="bar-row"><div class="bar-label"><span class="row">${dot(s)}${esc(s.name)}</span><strong>${ts.some(t=>t.total)?accuracy(ts)+'%':'—'}</strong></div>${bar(accuracy(ts),['','indigo','green'][i%3])}</div>`}).join('')||'<div class="empty">Nenhuma matéria cadastrada.</div>'}</section>
 <section class="panel"><div class="panel-head"><div><h2>Seu currículo</h2><p class="muted">Distribuição por matéria</p></div>${btn('Ver tudo','go-curriculum','link-button')}</div>
 ${state.subjects.map(s=>{const ts=state.topics.filter(t=>t.subject===s.id);return `<div class="subject-row">${dot(s)}<div class="grow"><strong>${esc(s.name)}</strong><div class="muted small">${ts.filter(t=>t.status==='Dominado').length} de ${ts.length} dominados</div></div></div>`}).join('')||'<div class="empty">Sem matérias.</div>'}</section></div>`;
}
function schedule(){
 const p=state.plan, active=!!p?.enabled, days=weekdays.map((_,i)=>addDays(week,i));
 const weekNo=active?Math.round((parseDate(week)-parseDate(monday(p.start)))/604800000)+1:0;
 const totalWeeks=active?Math.round((parseDate(monday(p.exam))-parseDate(monday(p.start)))/604800000)+1:0;
 const dayBlocks=d=>state.blocks.filter(b=>b.date===d&&!b.archived);
 return head('Planejamento','Cronograma semanal','Organize sua grade por período e acompanhe a preparação até a prova.',btn(icon('plus')+' Novo bloco','new-block','primary'))+
 `<section class="plan-banner"><div><strong>Grade fixa até a prova</strong><p class="muted small">${active?'Semana '+weekNo+' de '+totalWeeks+' · Semana 1 em '+fmt(p.start)+' · Prova em '+fmt(p.exam):'Configure uma grade semanal recorrente com data de prova.'}</p></div><div class="row">${active?btn('Ir para a Semana 1','plan-first','secondary')+btn('Restaurar semana','plan-reset','secondary')+btn('Desligar','plan-disable','secondary'):''}${btn(active?'Configurar grade':'Criar grade fixa','plan-config','primary')}</div></section>
 <div class="toolbar section-gap">${btn('← Semana anterior','prev-week')}<strong>${fmt(week)} – ${fmt(addDays(week,6))}</strong>${btn('Próxima semana →','next-week')}${btn('Hoje','this-week','link-button')}</div>
 <div class="day-strip">${days.map((d,i)=>{const bs=dayBlocks(d);return `<button class="day-tab ${selectedDay===d?'active':''}" data-action="select-day" data-id="${d}"><strong>${weekdays[i].slice(0,3)}</strong><span>${fmt(d)}</span><small>${bs.filter(b=>b.done).length}/${bs.length}</small></button>`}).join('')}</div>
 <div class="week-grid schedule-grid">${days.map((d,i)=>{const bs=dayBlocks(d);return `<section class="day-col ${selectedDay===d?'selected':''}"><div class="day-title"><button class="day-heading" data-action="select-day" data-id="${d}"><strong>${weekdays[i]} ${fmt(d)}</strong></button>${d===today()?'<span class="pill blue">Hoje</span>':''}<button class="mini" data-action="new-block" data-id="${d}" aria-label="Adicionar bloco">+</button></div>
 ${shifts.map(shift=>{const list=bs.filter(b=>(b.shift||'Manhã')===shift);return `<div class="shift-label">${shift}</div>${list.map(b=>scheduleBlock(b)).join('')}`}).join('')}
 <button class="add-day" data-action="new-block" data-id="${d}">+ Adicionar</button></section>`}).join('')}</div>
 ${state.cyclePending?.length?`<div class="panel section-gap"><h3>Fila de atrasos sem slot disponível</h3>${state.cyclePending.map(x=>`<div class="subject-row"><span class="grow">${esc(subject(x.subject)?.name)} · ${esc(topic(x.topic)?.name)}</span><span class="pill warn">${fmt(x.date)}</span></div>`).join('')}</div>`:''}
 <div class="panel section-gap"><h3>Ciclo inteligente</h3><p class="muted">A grade fixa distribui assuntos nos próximos slots da mesma matéria. Blocos manuais e concluídos ficam protegidos. Revisões entram após os assuntos inéditos e atrasados.</p></div>`;
}
function scheduleBlock(b){
 const t=topic(b.topic),s=subject(b.slotSubject)||subject(t?.subject);
 return `<article class="block schedule-block ${b.originalDate&&!b.done?'late':''} ${b.done?'completed':''}" style="--subject-color:${esc(s?.color||colors[0])}">
 <div class="block-title"><input type="checkbox" aria-label="Concluir bloco" data-action="toggle-block" data-id="${esc(b.id)}" ${b.done?'checked':''} ${!t?'disabled':''}><strong>${esc(s?.name||'Matéria')}</strong><button class="mini" data-action="edit-block" data-id="${esc(b.id)}" title="Editar bloco">✎</button></div>
 <p>${t?`<button type="button" class="schedule-topic-link" data-action="open-topic-from-schedule" data-id="${esc(t.id)}">${esc(t.name)}</button>`:'Aguardando assunto'}</p>
 ${!b.done&&(b.cycleReason==='delay'||b.originalDate)?`<div class="late-label">↻ Reagendado por atraso (${fmt(b.cycleFrom||b.originalDate)})</div>`:''}
 ${!b.done&&b.cycleReason==='review'?`<div class="review-label">↻ Ciclo de revisão</div>`:''}
 ${b.locked?'<span class="pill">Travado</span>':b.detached?'<span class="pill">Manual</span>':''}
 ${!b.done&&b.date<today()?`<div class="late-label">Atrasado · bloco protegido</div>`:''}
 <div class="block-tools"><span class="pill">${icon('clock')}${b.minutes} min</span>${!b.done&&t?`<button class="mini" data-action="start-block" data-id="${esc(b.id)}" title="Iniciar foco">▷</button>`:''}</div>
 ${t?`<button class="notebook-link" data-action="open-note" data-id="${esc(b.topic)}">▤ Caderno</button>`:''}
 <div class="block-tools block-bottom">${!b.done?`${b.occurrence&&!b.detached?`<button class="link-button small" data-action="lock-block" data-id="${esc(b.id)}">${b.locked?'Destravar':'Travar'}</button>`:''}<button class="mini" data-action="auto-block" data-id="${esc(b.id)}" title="Reagendar para o próximo dia da matéria">↝</button><button class="mini" data-action="up-block" data-id="${esc(b.id)}" title="Mover para cima">↑</button><button class="mini" data-action="down-block" data-id="${esc(b.id)}" title="Mover para baixo">↓</button>`:''}<button class="mini" data-action="delete-block" data-id="${esc(b.id)}" title="Excluir bloco">×</button></div></article>`;
}
const modes={focus25:25,focus50:50,short:5,long:15};
const modeNames={focus25:'Foco 25',focus50:'Foco 50',short:'Pausa curta',long:'Pausa longa'};
let timerMode='focus25', timerTopic='';
function timerRemaining(){const t=state.timer;if(!t)return modes[timerMode]*60;return t.running?Math.max(0,Math.ceil((t.end-Date.now())/1000)):t.remaining}
function timerPage(){
 const t=state.timer, mode=t?.mode||timerMode, id=t?.topic||timerTopic||state.topics[0]?.id||'', selected=topic(id), sub=selected?.subject||'';
 return head('Sessão de estudo','Timer de foco','Uma sessão por vez. O tempo de foco concluído entra no histórico.')+
 `<section class="panel timer-wrap"><div class="timer-modes">${Object.keys(modes).map(k=>btn(modeNames[k],'timer-mode',k===mode?'secondary active':'secondary',k)).join('')}</div>
 <div class="timer-face" id="timerFace"><div class="timer-inner"><div class="time-display" id="timeDisplay"></div><span class="muted small">${mode.startsWith('focus')?'Foco':'Pausa'}</span></div></div>
 <div class="row" style="justify-content:center">${btn(t?.running?'Pausar':t?'Continuar':'Iniciar','timer-toggle','primary')}${btn('Reiniciar','timer-reset')}</div>
 <div class="section-gap" style="display:grid;gap:12px;text-align:left"><label>Matéria<select id="timerSubject" ${t?'disabled':''}>${state.subjects.map(s=>`<option value="${s.id}" ${s.id===sub?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
 <label>Assunto<select id="timerTopic" ${t?'disabled':''}>${state.topics.filter(x=>x.subject===sub).map(x=>`<option value="${x.id}" ${x.id===id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label></div></section>
 <section class="panel section-gap"><h2>Histórico recente</h2>${state.sessions.length?`<div class="table-wrap"><table><thead><tr><th>Data</th><th>Matéria</th><th>Tempo</th></tr></thead><tbody>${[...state.sessions].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10).map(s=>`<tr><td>${fmt(s.date)}</td><td>${esc(subject(s.subject)?.name||'Matéria removida')}</td><td>${s.minutes} min</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhuma sessão registrada.</div>'}</section>`;
}
function updateClock(){
 const display=$('#timeDisplay');if(!display)return;
 const rem=timerRemaining(), mode=state.timer?.mode||timerMode;
 display.textContent=String(Math.floor(rem/60)).padStart(2,'0')+':'+String(rem%60).padStart(2,'0');
 const duration=state.timer?.duration||modes[mode]||25;
 $('#timerFace').style.setProperty('--progress',clamp(100*(1-rem/(duration*60)),0,100)+'%');
}
function xp(){return sum(state.sessions.map(s=>Math.round(s.minutes*2)))}
function rank(){
 const x=xp(), levels=['Iniciante','Focado','Estrategista','Mestre'], level=Math.min(3,Math.floor(x/500));
 const achievements=[['Consistência','Estudar 7 dias seguidos',streak()>=7,'🔥'],['Precisão','Atingir 90% com pelo menos 10 questões',accuracy(state.topics)>=90&&sum(state.topics.map(t=>t.total))>=10,'🎯'],['Maratona','Estudar 10 horas na semana',weekMinutes()>=600,'🏅'],['Primeiro foco','Registrar uma sessão de foco',state.sessions.length>0,'⏱️'],['Domínio','Marcar 3 assuntos como dominados',state.topics.filter(t=>t.status==='Dominado').length>=3,'📚']];
 return head('Gamificação','Conquistas e ranking','Acompanhe suas metas pessoais de estudo.')+
 `<div class="panel"><div class="row between"><h2>${levels[level]}</h2><span class="pill blue">${x} XP</span></div><p class="muted">Nível ${level+1} de 4 · 2 XP por minuto de foco</p><div class="section-gap">${bar(level===3?100:x%500,'indigo')}</div><p class="muted small">${level===3?'Nível máximo atingido':(500-x%500)+' XP para o próximo nível'}</p></div>
 <h2 class="section-gap">Medalhas</h2><div class="achievement-grid section-gap">${achievements.map(([n,d,unlocked,em])=>`<div class="card achievement ${unlocked?'':'locked'}"><div class="medal">${em}</div><h3>${n}</h3><p class="muted small">${d}</p><span class="pill ${unlocked?'good':''}">${unlocked?'Desbloqueada':'Em progresso'}</span></div>`).join('')}</div>
 <section class="panel section-gap"><h2>Ranking semanal pessoal</h2><p class="muted">Semanas recentes ordenadas por minutos de foco.</p><div class="table-wrap"><table><thead><tr><th>Posição</th><th>Semana</th><th>Horas</th><th>XP</th></tr></thead><tbody>${weeklyRanking()}</tbody></table></div></section>`;
}
function weeklyRanking(){
 const groups={};for(const s of state.sessions){const w=monday(s.date);groups[w]=(groups[w]||0)+s.minutes}
 return Object.entries(groups).sort((a,b)=>b[1]-a[1]).map(([w,m],i)=>`<tr><td>#${i+1}</td><td>${fmt(w)} – ${fmt(addDays(w,6))}</td><td>${hours(m)} h</td><td>${m*2}</td></tr>`).join('')||'<tr><td colspan="4">Sem sessões registradas.</td></tr>';
}
function notes(){
 if(!topic(noteTopic))noteTopic=state.topics[0]?.id||'';
 if(!state.chat||typeof state.chat!=='object'||Array.isArray(state.chat))state.chat={};
 const t=topic(noteTopic), messages=(Array.isArray(state.chat[noteTopic])?state.chat[noteTopic]:[]).filter(m=>m&&typeof m==='object'),insideCurriculum=!!curriculumTopic&&curriculumTopic===noteTopic;
 return head(esc(subject(t?.subject)?.name||'Matérias e assuntos'),'Conteúdo do assunto','Escreva e organize o material detalhado deste assunto.',insideCurriculum?'':btn('Configurar dados e API','settings'))+
 `${t?`<section class="note-workspace"><header class="note-workspace-head"><div><div class="eyebrow">${esc(subject(t.subject)?.name||'Matéria')}</div><h2>${esc(t.name)}</h2><p class="muted small">Nota vinculada ao assunto · salva automaticamente</p></div><div class="row note-workspace-actions">${btn('← Voltar para matéria','back-to-subject','secondary',t.subject)}${btn('Bizus e videoaula','open-hub-tools','secondary',t.id)}</div></header>
 <div class="note-workspace-bar">${insideCurriculum?'':`<label class="grow">Abrir outra nota<select id="noteTopic">${state.topics.map(x=>`<option value="${x.id}" ${x.id===noteTopic?'selected':''}>${esc(subject(x.subject)?.name)} · ${esc(x.name)}</option>`).join('')}</select></label>`}<span class="pill ${t.status==='Dominado'?'good':'blue'}">${esc(t.status)}</span><span class="pill">Domínio ${t.mastery}%</span></div>
 <div class="note-edit-grid"><section class="panel note-editor-panel"><div class="panel-head"><div><h2>${insideCurriculum?'Editor do assunto':'Editor da nota'}</h2><p class="muted small">Escreva o conteúdo detalhado · links internos `[[Assunto]]` ou `[[Assunto|apelido]]`</p></div></div><div class="note-format-toolbar" aria-label="Formatação da nota">${[['bold','B'],['italic','I'],['h1','H1'],['h2','H2'],['bullet','• Lista'],['quote','❞'],['code','Código'],['wikilink','[[ Link ]]']].map(([kind,label])=>`<button type="button" class="secondary" data-note-format="${kind}" title="${label}">${label}</button>`).join('')}</div><textarea id="noteEditor" rows="24" placeholder="# ${esc(t.name)}&#10;&#10;Escreva suas anotações aqui...">${esc(t.notes)}</textarea><div class="note-editor-footer"><span class="muted small">Salvamento automático e sincronização com o Caderno.</span>${btn('Editar progresso e questões','edit-topic','link-button',t.id)}</div>${typeof pdfPanel==='function'?pdfPanel():''}</section>
 <aside class="note-preview-column"><section class="panel"><div class="panel-head"><div><h2>Prévia</h2><p class="muted small">Visualização atual da nota</p></div></div><div id="notePreview" class="muted note-preview"></div></section><section class="panel">${backlinksMarkup(t.id)}</section></aside></div>
 <details class="panel note-assistant"><summary class="note-section-title">Assistente de estudo</summary><div class="panel-head"><p class="muted small">${state.endpoint?'API configurada':'Assistente local por modelos de resposta'}</p><span class="pill blue">PrometheAI</span></div><div class="row">${['Resumo','Mapa de erros','Questões'].map(x=>btn(x,'chat-prompt','secondary',x)).join('')}</div><div class="chat-log" id="chatLog" aria-live="polite">${messages.map(m=>`<div class="bubble ${m.role==='user'?'user':''}">${esc(m.text)}</div>`).join('')||'<p class="muted small">Escolha uma ação ou escreva uma pergunta sobre o assunto.</p>'}</div><form id="chatForm" class="chat-form"><textarea id="chatInput" rows="2" placeholder="Pergunte sobre o assunto..." required></textarea><button class="primary" ${chatBusy?'disabled':''}>Enviar</button><span class="muted small">Enter envia · Shift+Enter quebra linha</span></form></details></section>`:'<div class="empty">Cadastre um assunto para usar o caderno.</div>'}`;
}
function normalizeWikiName(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g,' ');
}
function parseWikiSpec(spec){
 const split=String(spec||'').indexOf('|');
 const target=(split<0?spec:String(spec).slice(0,split)).trim();
 const alias=split<0?'':String(spec).slice(split+1).trim();
 return {target,display:alias||target};
}
function resolveWikiTarget(name){
 const key=normalizeWikiName(name);if(!key)return null;
 const matches=state.topics.filter(t=>normalizeWikiName(t.name)===key);
 return matches.length===1?matches[0]:null;
}
function wikiLinkMarkup(spec){
 const {target,display}=parseWikiSpec(spec),found=resolveWikiTarget(target);
 return found?`<button type="button" class="wiki-link" data-action="open-linked-topic" data-id="${esc(found.id)}" title="Abrir ${esc(found.name)}">${esc(display)}</button>`:`<span class="wiki-link unresolved" title="Assunto sem destino: ${esc(target)}">${esc(display)}<span aria-hidden="true">?</span></span>`;
}
function renderWikiMarkdown(text){
 const links=[];
 const marked=String(text||'').replace(/\[\[([^\]\n]+)\]\]/g,(_,spec)=>{
  const token=`\uE000WIKI${links.length}\uE001`;links.push(wikiLinkMarkup(spec));return token;
 });
 const formatted=esc(marked).split('\n').map(line=>line.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*(?!\*)/g,'$1<em>$2</em>').replace(/`([^`]+)`/g,'<code>$1</code>')).join('\n');
 const html=formatted.split('\n').map(line=>line.startsWith('### ')?'<h3>'+line.slice(4)+'</h3>':line.startsWith('## ')?'<h2>'+line.slice(3)+'</h2>':line.startsWith('# ')?'<h2>'+line.slice(2)+'</h2>':line.startsWith('- ')?'<div>• '+line.slice(2)+'</div>':line.startsWith('> ')?'<blockquote>'+line.slice(2)+'</blockquote>':'<div>'+line+'</div>').join('');
 return html.replace(/\uE000WIKI(\d+)\uE001/g,(_,i)=>links[Number(i)]||'');
}
function topicBacklinks(id){
 const result=[],seen=new Set(),target=topic(id);if(!target)return result;
 for(const source of state.topics){
  if(source.id===id||seen.has(source.id))continue;
  const refs=[...String(source.notes||'').matchAll(/\[\[([^\]\n]+)\]\]/g)];
  if(refs.some(([,spec])=>resolveWikiTarget(parseWikiSpec(spec).target)?.id===id)){seen.add(source.id);result.push(source)}
 }
 return result;
}
function backlinksMarkup(id){
 const items=topicBacklinks(id);
 return `<section class="wiki-backlinks" id="hubBacklinks"><h3>Referenciado por</h3>${items.length?`<ul>${items.map(t=>`<li><button type="button" class="wiki-backlink" data-action="open-linked-topic" data-id="${esc(t.id)}">${esc(t.name)} <span>· ${esc(subject(t.subject)?.name||'Matéria')}</span></button></li>`).join('')}</ul>`:'<p class="muted small">Nenhum assunto referencia esta nota ainda.</p>'}</section>`;
}
function preview(){
 const el=$('#notePreview'),t=topic(noteTopic);if(!el||!t)return;
 // Renderização limitada e escapada; só os controles internos gerados acima viram HTML.
 el.innerHTML=renderWikiMarkdown(t.notes);
}
function editableNoteMarkup(value){
 return String(value||'').split(/(\[\[[^\]\n]+\]\])/g).map(part=>{
  const match=part.match(/^\[\[([^\]]+)\]\]$/);
  if(!match)return esc(part).replace(/\n/g,'<br>');
  const source=esc(part),link=wikiLinkMarkup(match[1]);
  return link.replace('<button type="button" class="wiki-link"',`<button type="button" contenteditable="false" data-wiki-source="${source}" class="wiki-link"`)
   .replace('<span class="wiki-link unresolved"',`<span contenteditable="false" data-wiki-source="${source}" class="wiki-link unresolved"`);
 }).join('');
}
function noteEditorValue(el){
 if(el instanceof HTMLTextAreaElement)return el.value;
 const walk=node=>{
  if(node.nodeType===Node.TEXT_NODE)return node.nodeValue||'';
  if(node.nodeType!==Node.ELEMENT_NODE)return '';
  if(node.dataset?.wikiSource)return node.dataset.wikiSource;
  if(node.tagName==='BR')return '\n';
  const block=['DIV','P'].includes(node.tagName);
  return [...node.childNodes].map(walk).join('')+(block?'\n':'');
 };
 return walk(el).replace(/\n$/,'');
}
function render(){
 renderNav();rollover();
 const views={overview,curriculum,schedule,timer:timerPage,ranking:rank,notes};
 try{$('#content').innerHTML=views[page]()}catch(error){
  console.error('Falha ao renderizar a página '+page,error);
  if(page==='notes'){
   const t=topic(noteTopic);
   $('#content').innerHTML=head(esc(subject(t?.subject)?.name||'Matérias e assuntos'),'Conteúdo do assunto',esc(t?.name||'Não foi possível localizar este assunto.'))+
    (t?`<section class="note-workspace"><header class="note-workspace-head"><div><div class="eyebrow">${esc(subject(t.subject)?.name||'Matéria')}</div><h2>${esc(t.name)}</h2><p class="muted small">Nota vinculada ao assunto · salva automaticamente</p></div><div class="row"><button type="button" class="secondary" data-action="back-to-subject" data-id="${esc(t.subject)}">← Voltar para matéria</button></div></header><div class="note-edit-grid"><section class="panel note-editor-panel"><label for="noteEditor">Editor do assunto</label><p class="muted small">Links sublinhados abrem outro assunto · sintaxe salva como [[Nome do assunto]]</p><div id="noteEditor" class="note-editor-content" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Escreva suas anotações aqui...">${editableNoteMarkup(t.notes)}</div>${typeof pdfPanel==='function'?pdfPanel():''}</section><aside class="note-preview-column"><section class="panel"><h2>Prévia da nota</h2><div id="notePreview" class="muted note-preview"></div></section><section class="panel">${backlinksMarkup(t.id)}</section></aside></div></section>`:'<div class="empty">Volte para Matérias e assuntos e tente abrir o assunto novamente.</div>');
  }else $('#content').innerHTML='<div class="empty">Não foi possível carregar esta tela. Tente novamente.</div>';
 }
 $('#content').classList.remove('fade-in');void $('#content').offsetWidth;$('#content').classList.add('fade-in');
 if(page==='timer')updateClock();
 if(page==='curriculum'&&curriculumTopic)preview();
 if(page==='notes'){preview();const log=$('#chatLog');if(log)log.scrollTop=log.scrollHeight}
}
function formatNote(kind){
 const el=$('#noteEditor');if(!el)return;
 const start=el.selectionStart,end=el.selectionEnd,selected=el.value.slice(start,end),lineStart=el.value.lastIndexOf('\n',Math.max(0,start-1))+1;
 let before='',after='',replacement=selected||'texto';
 if(kind==='bold'){before='**';after='**'}
 else if(kind==='italic'){before='*';after='*'}
 else if(kind==='code'){before='`';after='`'}
 else if(kind==='wikilink'){before='[[';after=']]';replacement=selected||'Nome do assunto'}
 else if(kind==='h1'||kind==='h2'||kind==='bullet'||kind==='quote'){
  const lineEnd=el.value.indexOf('\n',start)<0?el.value.length:el.value.indexOf('\n',start),line=el.value.slice(lineStart,lineEnd),prefix=kind==='h1'?'# ':kind==='h2'?'## ':kind==='bullet'?'- ':'> ';
  const updated=line.startsWith(prefix)?line.slice(prefix.length):prefix+line;
  el.setRangeText(updated,lineStart,lineEnd,'select');el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();el.setSelectionRange(lineStart,lineStart+updated.length);return;
 }
 const value=before+replacement+after;el.setRangeText(value,start,end,'select');el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();el.setSelectionRange(start+before.length,start+before.length+replacement.length);
}
const options=(items,value,label=x=>x.name)=>items.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(label(x))}</option>`).join('');
let modalHandler=null;
function modal(title,body,submitLabel,handler){
 const d=$('#modal');$('#modalContent').innerHTML=`<div class="modal-head"><h2>${esc(title)}</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">×</button></div><form class="modal-form" id="modalForm">${body}<div class="modal-actions">${btn('Cancelar','close-modal','secondary')}<button type="submit" class="primary">${esc(submitLabel)}</button></div></form>`;
 // Botões de ação dentro de formulários não devem disparar submit.
 d.querySelectorAll('[data-action]').forEach(b=>b.type='button');
 modalHandler=handler;if(!d.open)d.showModal();
}
function closeModal(){if($('#modal').open)$('#modal').close();modalHandler=null}
function confirmAction(title,description,fn){
 modal(title,`<p class="muted">${esc(description)}</p>`,'Confirmar',()=>{fn();closeModal();salvarDados();render()});
}
function planRow(e={}){
 const selected=topic(e.topic),sid=e.subject||selected?.subject||state.subjects[0]?.id||'*';
 const subjectChoices=`<option value="*" ${sid==='*'?'selected':''}>Matéria aleatória</option>${state.subjects.map(s=>`<option value="${esc(s.id)}" ${sid===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}`;
 const topicChoices=`<option value="">Assunto aleatório</option>${(sid==='*'?[]:state.topics.filter(t=>t.subject===sid)).map(t=>`<option value="${esc(t.id)}" ${e.topic===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}`;
 return `<div class="plan-row"><input type="hidden" name="entryId" value="${esc(e.id||uid())}">
 <label>Dia<select name="entryDay">${weekdays.map((d,i)=>`<option value="${i}" ${i===(e.day??0)?'selected':''}>${d}</option>`).join('')}</select></label>
 <label>Período<select name="entryShift">${shifts.map(s=>`<option ${s===(e.shift||'Manhã')?'selected':''}>${s}</option>`).join('')}</select></label>
 <label class="plan-subject">Matéria<select name="entrySubject">${subjectChoices}</select></label>
 <label class="plan-topic">Assunto<select name="entryTopic">${topicChoices}</select></label>
 <label>Minutos<input name="entryMinutes" type="number" min="1" max="180" required value="${e.minutes||30}"></label>
 <button type="button" class="mini" data-action="plan-remove-row" title="Remover linha">×</button></div>`;
}
function planForm(){
 if(!state.topics.length){toast('Cadastre um assunto antes de criar a grade.');return topicForm()}
 const p=state.plan, entries=p?.entries?.filter(e=>topic(e.topic)||(e.subject==='*'||subject(e.subject)))||[];
 modal('Configurar grade fixa',`<p class="muted">A grade repete os blocos toda semana até a data da prova. Blocos concluídos e alterações manuais são preservados.</p>
 <p class="muted small">Escolha uma matéria e um assunto ou deixe o assunto aleatório. “Matéria aleatória” sorteia entre suas matérias com assuntos cadastrados.</p>
 <div class="row"><label class="grow">Início<input name="start" type="date" required value="${esc(p?.start||monday(today()))}"></label><label class="grow">Data da prova<input name="exam" type="date" required value="${esc(p?.exam||addDays(today(),56))}"></label></div>
 <div id="planRows">${(entries.length?entries:[{subject:state.subjects[0]?.id}]).map(planRow).join('')}</div>
 ${btn('+ Adicionar bloco à grade','plan-add-row','secondary')}`, 'Salvar e ativar',fd=>{
  const start=fd.get('start'),exam=fd.get('exam');
  if(exam<start||exam>addDays(start,366)||exam<today())return toast('Use um intervalo válido de até 366 dias, com prova hoje ou depois.');
  const ids=fd.getAll('entryId'),ds=fd.getAll('entryDay'),ss=fd.getAll('entryShift'),subjects=fd.getAll('entrySubject'),ts=fd.getAll('entryTopic'),ms=fd.getAll('entryMinutes');
  const rows=ids.map((id,i)=>({id,day:Number(ds[i]),shift:ss[i],subject:subjects[i]||'*',topic:ts[i]||'',randomized:!ts[i],minutes:Number(ms[i])}));
  if(rows.some(e=>e.topic&&topic(e.topic)?.subject!==e.subject))return toast('Confira se cada assunto pertence à matéria escolhida.');
  if(!rows.length)return toast('Adicione pelo menos um bloco.');
  // Atualiza apenas ocorrências futuras geradas automaticamente.
  state.blocks=state.blocks.filter(b=>!b.occurrence||b.done||b.detached||b.locked||b.id===state.timer?.block||b.date<today());
  state.plan={enabled:true,start,exam,entries:rows,skipped:p?.skipped||[]};
  syncPlan();closeModal();salvarDados();week=monday(start>today()?start:today());selectedDay=start>today()?start:today();render();toast('Grade fixa ativada.');
 });
}
function resetPlanWeek(){
 if(!state.plan?.enabled)return;
 confirmAction('Restaurar semana à grade?','Blocos pendentes desta semana e ocorrências originalmente previstas nela serão substituídos pela grade fixa. Concluídos serão preservados.',()=>{
  const end=addDays(week,6);
  const inWeek=d=>d&&d>=week&&d<=end;
  state.blocks=state.blocks.filter(b=>b.done||b.archived||b.detached||b.locked||!b.occurrence||b.id===state.timer?.block||(!inWeek(b.date)&&!inWeek(b.occurrence?.split('@').pop())));
  state.plan.skipped=(state.plan.skipped||[]).filter(k=>{const d=k.split('@').pop();return d<week||d>end});
  syncPlan();toast('Semana restaurada.');
 });
}
function disablePlan(){
 confirmAction('Desligar grade fixa?','Os blocos futuros gerados pela grade serão removidos. Concluídos e alterações manuais serão preservados.',()=>{
  state.plan.enabled=false;state.cyclePending=[];
  state.blocks=state.blocks.filter(b=>!b.occurrence||b.done||b.detached||b.locked||b.id===state.timer?.block||b.date<today());
  toast('Grade fixa desligada.');
 });
}
function reorderBlock(id,step){
 const b=state.blocks.find(x=>x.id===id);if(!b)return;
 const peers=state.blocks.filter(x=>x.date===b.date&&(x.shift||'Manhã')===(b.shift||'Manhã'));
 const other=peers[peers.indexOf(b)+step];if(!other)return toast('O bloco já está no limite deste período.');
 const i=state.blocks.indexOf(b),j=state.blocks.indexOf(other);
 [state.blocks[i],state.blocks[j]]=[state.blocks[j],state.blocks[i]];
 b.detached=true;other.detached=true;salvarDados();render();
}
function autoBlock(id){
 const b=state.blocks.find(x=>x.id===id);if(!b)return;
 const sid=subject(topic(b.topic)?.subject)?.id;if(!sid)return;
 const next=state.blocks.filter(x=>x.id!==id&&!x.archived&&x.date>=today()&&x.date>b.date&&(x.slotSubject||topic(x.topic)?.subject)===sid).sort((a,c)=>a.date.localeCompare(c.date))[0];
 if(!next)return toast('Não há outro dia disponível para esta matéria.');
 const d=next.date;
 b.originalDate=b.originalDate||b.date;b.date=d;b.detached=true;
 salvarDados();week=monday(d);selectedDay=d;render();toast('Bloco reagendado para '+fmt(d)+'.');
}
function subjectForm(id){
 const s=subject(id);
 modal(s?'Editar matéria':'Nova matéria',`<label>Nome<input name="name" required maxlength="80" value="${esc(s?.name||'')}"></label><label>Cor<input name="color" type="color" value="${esc(s?.color||colors[state.subjects.length%colors.length])}"></label>`,s?'Salvar':'Criar',fd=>{
  const name=fd.get('name').trim();if(!name)return toast('Informe um nome.');
  if(state.subjects.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase()))return toast('Essa matéria já existe.');
  if(s)Object.assign(s,{name,color:fd.get('color')});else state.subjects.push({id:uid(),name,color:fd.get('color')});
  closeModal();salvarDados();render();toast('Matéria salva.');
 });
}
function subjectManager(){
 modal('Gerenciar matérias',`<div>${state.subjects.map(s=>`<div class="subject-row">${dot(s)}<strong class="grow">${esc(s.name)}</strong><button type="button" class="link-button" data-action="edit-subject" data-id="${s.id}">Editar</button><button type="button" class="link-button" data-action="delete-subject" data-id="${s.id}">Excluir</button></div>`).join('')||'<p class="muted">Nenhuma matéria.</p>'}</div>${btn('+ Nova matéria','new-subject','secondary')}`,'Fechar',()=>closeModal());
}
function removeTopic(id){
 const removedEntries=new Set((state.plan?.entries||[]).filter(e=>e.topic===id).map(e=>e.id));
 state.topics=state.topics.filter(t=>t.id!==id);
 state.blocks=state.blocks.filter(b=>{
  const automatic=b.occurrence&&!b.done&&!b.detached&&!b.locked&&!b.archived;
  if(automatic&&removedEntries.has(b.occurrence.split('@')[0]))return false;
  if(b.topic!==id)return true;
  if(automatic){b.topic=null;return true}
  return false;
 });
 state.sessions=state.sessions.filter(s=>s.topic!==id);delete state.chat[id];
 if(typeof deleteTopicPdfs==='function')deleteTopicPdfs(id);
 if(state.plan){state.plan.entries=state.plan.entries.filter(e=>e.topic!==id);if(!state.plan.entries.length)state.plan.enabled=false}
 if(state.timer?.topic===id)state.timer=null;
}
function topicForm(id){
 if(!state.subjects.length){toast('Cadastre uma matéria primeiro.');return subjectForm()}
 const t=topic(id);
 modal(t?'Editar assunto':'Novo assunto',`<label>Nome<input name="name" required maxlength="120" value="${esc(t?.name||'')}"></label>
 <label>Matéria<select name="subject" required>${options(state.subjects,t?.subject||filterSubject)}</select></label>
 <label>Status<select name="status">${statuses.map(s=>`<option ${s===t?.status?'selected':''}>${s}</option>`).join('')}</select></label>
 <label>Domínio (%)<input name="mastery" type="number" min="0" max="100" required value="${t?.mastery??0}"></label>
 <div class="row"><label class="grow">Acertos<input name="correct" type="number" min="0" max="1000000" required value="${t?.correct??0}"></label><label class="grow">Questões<input name="total" type="number" min="0" max="1000000" required value="${t?.total??0}"></label></div>
 <label>Última revisão<input name="lastReview" type="date" max="${today()}" value="${esc(t?.lastReview||'')}"></label>
 ${t?btn('Excluir assunto','delete-topic','danger',id):''}`,'Salvar',fd=>{
  const name=fd.get('name').trim(),correct=Number(fd.get('correct')),total=Number(fd.get('total'));
  if(!name)return toast('Informe um nome.');if(correct>total)return toast('Acertos não podem superar o total.');
  const data={name,subject:fd.get('subject'),status:fd.get('status'),mastery:Number(fd.get('mastery')),correct,total,lastReview:fd.get('lastReview')};
  if(t){if(data.status==='Dominado'&&t.status!=='Dominado')t.cycleCompletedAt=today();Object.assign(t,data);state.sessions.filter(s=>s.topic===id).forEach(s=>s.subject=data.subject)}
  else state.topics.push(migrateStudyData({topics:[{id:uid(),...data,notes:''}]}).topics[0]);
  closeModal();salvarDados();render();toast('Assunto salvo.');
 });
}
function blockForm(id,date,topicId='',reviewKind=''){
 if(!state.topics.length){toast('Cadastre um assunto primeiro.');return topicForm()}
 const b=state.blocks.find(x=>x.id===id);
 modal(b?'Mover ou editar bloco':'Novo bloco',`<label>Assunto<select name="topic" required>${options(state.topics,b?.topic||topicId,x=>(subject(x.subject)?.name||'')+' · '+x.name)}</select></label>
 <label>Data<input name="date" type="date" required value="${esc(b?.date||date||selectedDay||today())}"></label>
 <label>Período<select name="shift">${shifts.map(s=>`<option ${s===(b?.shift||'Manhã')?'selected':''}>${s}</option>`).join('')}</select></label>
 <label>Duração em minutos<input name="minutes" type="number" min="1" max="180" required value="${b?.minutes||25}"></label>`,'Salvar',fd=>{
  const data={topic:fd.get('topic'),date:fd.get('date'),shift:fd.get('shift'),minutes:Number(fd.get('minutes'))};
  if(reviewKind){data.reviewKind=reviewKind;data.cycleReason='review'}
  if(b){Object.assign(b,data,{detached:true});delete b.originalDate;delete b.slotSubject;delete b.cycleReason;delete b.cycleFrom}else state.blocks.push({id:uid(),...data,done:false,detached:true});
  closeModal();salvarDados();render();toast('Bloco salvo.');
 });
}
function launchFocus(t,b){
 if(!t)return;const minutes=b?.minutes||25;
 const launch=()=>{state.timer={mode:minutes===50?'focus50':minutes===25?'focus25':'focusCustom',duration:minutes,topic:t.id,block:b?.id,remaining:minutes*60,end:Date.now()+minutes*60000,running:true};salvarDados();closeModal();go('timer');toast('Foco iniciado.')};
 if(state.timer)return confirmAction('Substituir sessão?','A sessão atual será descartada sem registro.',launch);
 launch();
}
function launchBlock(id){
 const b=state.blocks.find(x=>x.id===id);if(b)launchFocus(topic(b.topic),b);
}
function finishTimer(){
 const t=state.timer;if(!t)return;
 if(t.mode.startsWith('focus')){
  const tp=topic(t.topic);
  if(tp){state.sessions.push({id:uid(),topic:tp.id,subject:tp.subject,date:dateKey(new Date(t.end)),minutes:t.duration||modes[t.mode]});
   const b=t.block&&state.blocks.find(x=>x.id===t.block);
   if(b){b.done=true;b.doneAt=today();recordBlockStudy(b)}
   else recordStudyReview(tp,'base');
   if(tp.status==='Não iniciado')tp.status='Em estudo';
   toast('Foco concluído! Tempo e XP registrados.');
  }
 }else toast('Pausa concluída.');
 state.timer=null;salvarDados();render();
}
function tick(){
 if(state.timer?.running&&timerRemaining()===0)finishTimer();
 updateClock();
}
function timerToggle(){
 const t=state.timer;
 if(t?.running){t.remaining=timerRemaining();t.running=false}
 else if(t){t.end=Date.now()+t.remaining*1000;t.running=true}
 else{
  const id=timerTopic||topic($('#timerTopic')?.value)?.id||state.topics[0]?.id;
  if(timerMode.startsWith('focus')&&!id)return toast('Cadastre um assunto para iniciar o foco.');
  state.timer={mode:timerMode,topic:id,remaining:modes[timerMode]*60,end:Date.now()+modes[timerMode]*60000,running:true};
 }
 salvarDados();render();tick();
}
function changeMode(mode){
 const apply=()=>{state.timer=null;timerMode=mode;salvarDados();closeModal();render()};
 if(state.timer)return confirmAction('Alterar modo?','A sessão atual será descartada sem registro.',apply);
 apply();
}
function localReply(text,t){
 const name=t.name, lines=t.notes.split('\n').map(l=>l.replace(/^#+\s*|^[-*]\s*/g,'').trim()).filter(Boolean);
 const context=lines.slice(0,6).join('\n• ');
 if(/quest(ões|oes|ão|ao)|exerc[ií]cio/i.test(text)){
  const prompts=context?lines.slice(0,3).map((l,i)=>`${i+1}. Explique com suas palavras o ponto das anotações: “${l}”. Dê um exemplo.`).join('\n'):'1. Como você define o conceito central?\n2. Qual exceção ou caso limítrofe merece atenção?\n3. Crie um exemplo e explique a regra aplicada.';
  return `Treino ativo · ${name}\n${prompts}\n\nConfira as respostas no seu material de estudo.`;
 }
 if(/erro|pegadinha/i.test(text))return `Mapa de erros · ${name}\n${context?'Pontos para testar nas notas:\n• '+context+'\n\n':''}• Registre a resposta que marcou no impulso.\n• Identifique a regra que faltou aplicar.\n• Escreva um exemplo de correção e revise em 7 dias.`;
 if(context)return `Revisão · ${name}\n• ${context}\n\nTente explicar cada ponto sem consultar e confira suas anotações.`;
 return `Roteiro de resumo · ${name}\n• Definição: escreva o conceito central.\n• Regras: registre os pontos principais.\n• Exceções: liste casos limítrofes.\n• Treino: crie uma pergunta e justifique a resposta.\n\nAdicione notas ao caderno para gerar uma revisão baseada nelas.`;
}
async function sendChat(text){
 const t=topic(noteTopic);text=text.trim();if(!t||!text||chatBusy)return;
 const id=t.id;state.chat[id]??=[];state.chat[id].push({role:'user',text});chatBusy=true;salvarDados();render();
 let answer;
 try{
  if(state.endpoint){
   const token=sessionStorage.getItem('atlas-ai-token');
   const r=await fetch('/api/assist',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({topic:t.name,subject:subject(t.subject)?.name,notes:t.notes,message:text})});
   if(!r.ok)throw Error('API indisponível');const data=await r.json();if(!data.answer)throw Error('Resposta vazia');answer=data.answer;
  }else answer=localReply(text,t);
 }catch(e){answer='Não foi possível consultar a API. Verifique a configuração do servidor.\n\n'+localReply(text,t)}
 if(topic(id)){state.chat[id]??=[];state.chat[id].push({role:'assistant',text:answer})}
 chatBusy=false;salvarDados();if(page==='notes')render();
}
function exportData(){
 const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='atlas-estudos-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function canonicalImportName(value){
 return normalizeWikiName(value).replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean).sort().join(' ');
}
function mergeLegacyStudyBackup(legacy){
 if(!legacy||!Array.isArray(legacy.subjects)||!legacy.grid||!Array.isArray(legacy.grid.slots))throw Error('Esse arquivo não tem matérias e grade no formato esperado.');
 const subjects=state.subjects.map(s=>({...s})),topics=state.topics.map(t=>({...t,video:{...(t.video||{})},bizus:[...(t.bizus||[])],reviews:[...(t.reviews||[])]}));
 const subjectMap=new Map(),topicMap=new Map();let addedSubjects=0,addedTopics=0,matchedTopics=0;
 for(const incoming of legacy.subjects){
  if(!incoming?.id||!incoming?.name)continue;
  let existing=subjects.find(s=>s.id===incoming.id)||subjects.find(s=>normalizeWikiName(s.name)===normalizeWikiName(incoming.name));
  if(!existing){let id=incoming.id;if(subjects.some(s=>s.id===id))id=uid();existing={id,name:String(incoming.name),color:incoming.color||colors[subjects.length%colors.length],goal:incoming.goal,priority:incoming.priority};subjects.push(existing);addedSubjects++}
  else{if(existing.goal==null&&incoming.goal!=null)existing.goal=incoming.goal;if(!existing.priority&&incoming.priority)existing.priority=incoming.priority}
  subjectMap.set(incoming.id,existing.id);
  for(const source of Array.isArray(incoming.topics)?incoming.topics:[]){
   if(!source?.id||!source?.name)continue;
   const sid=existing.id;
   let target=topics.find(t=>t.id===source.id&&t.subject===sid)||topics.find(t=>t.subject===sid&&normalizeWikiName(t.name)===normalizeWikiName(source.name))||topics.find(t=>t.subject===sid&&canonicalImportName(t.name)===canonicalImportName(source.name));
   const rawStatus=source.status==='Não visto'?'Não iniciado':statuses.includes(source.status)?source.status:'Não iniciado';
   const mastery=Array.isArray(source.checks)&&source.checks.length?Math.round(source.checks.filter(Boolean).length*100/source.checks.length):0;
   if(!target){let id=source.id;if(topics.some(t=>t.id===id))id=uid();target={id,subject:sid,name:String(source.name),status:rawStatus,mastery,correct:0,total:0,notes:String(source.notes||''),bizus:[],video:{url:'',watched:false,minute:0,note:''},reviews:[],lastReview:''};topics.push(target);addedTopics++}
   else{
    matchedTopics++;
    const rank=x=>Math.max(0,statuses.indexOf(x));if(rank(rawStatus)>rank(target.status))target.status=rawStatus;
    target.mastery=Math.max(Number(target.mastery)||0,mastery);
    if(!target.notes&&source.notes)target.notes=String(source.notes);
   }
   if(Array.isArray(source.checks))target.legacyChecks=[...source.checks];
   if(source.theoryDate)target.theoryDate=String(source.theoryDate);
   topicMap.set(source.id,target.id);
  }
 }
 const questionTotals=new Map();
 for(const q of Array.isArray(legacy.questions)?legacy.questions:[]){const id=topicMap.get(q.topic);if(!id)continue;const item=questionTotals.get(id)||{total:0,correct:0};item.total+=Math.max(0,Number(q.total)||0);item.correct+=Math.max(0,Number(q.right)||0);questionTotals.set(id,item)}
 for(const [id,q] of questionTotals){const t=topics.find(x=>x.id===id);if(t){t.total=Math.max(Number(t.total)||0,q.total);t.correct=Math.max(Number(t.correct)||0,q.correct)}}
 const shiftNames=['Manhã','Tarde','Noite'],slots=legacy.grid.slots.map(slot=>({id:String(slot.id||uid()),day:Math.max(0,Math.min(6,Number(slot.day)||0)),shift:shiftNames[Math.max(0,Math.min(2,Number(slot.shift)||0))],subject:subjectMap.get(slot.subject)||slot.subject||'*',topic:'',randomized:true,minutes:Math.max(1,Math.min(180,Number(slot.min)||30))}));
 const importedBlocks=[];
 for(const [weekStart,rows] of Object.entries(legacy.weeks||{}))for(const row of Array.isArray(rows)?rows:[]){
  const topicId=topicMap.get(row.topic);if(!topicId)continue;
  const date=addDays(weekStart,Math.max(0,Math.min(6,Number(row.day)||0))),shift=shiftNames[Math.max(0,Math.min(2,Number(row.shift)||0))],slotSubject=subjectMap.get(row.subject)||topics.find(t=>t.id===topicId)?.subject;
  const occurrence=row.origin==='auto'&&row.tpl?`${row.tpl}@${date}`:undefined;
  importedBlocks.push({id:String(row.id||uid()),topic:topicId,date,shift,minutes:Math.max(1,Math.min(180,Number(row.min)||30)),done:!!row.done,...(row.done?{doneAt:date}:{}),...(occurrence?{occurrence,randomized:true}:{}),...(slotSubject?{slotSubject}:{}),...(row.origin!=='auto'?{detached:true}:{}),...(row.lock?{locked:true}:{}),...(row.why==='atraso'?{cycleReason:'delay'}:row.why==='ciclo'?{cycleReason:'new'}:{}),...(row.late?{originalDate:String(row.late)}:{}),...(row.time?{time:String(row.time)}:{})});
 }
 const keptBlocks=state.blocks.filter(b=>!b.occurrence||b.done||b.detached||b.locked||b.id===state.timer?.block);
 const blocks=[...keptBlocks];
 for(const incoming of importedBlocks){
  const same=blocks.find(b=>b.date===incoming.date&&b.topic===incoming.topic&&(b.shift||'Manhã')===incoming.shift&&(Number(b.minutes)||25)===incoming.minutes);
  if(same){same.done=!!(same.done||incoming.done);if(same.done&&!same.doneAt)same.doneAt=incoming.doneAt||incoming.date;if(incoming.occurrence&&!same.detached&&!same.locked){same.occurrence=incoming.occurrence;same.randomized=true;same.slotSubject=incoming.slotSubject}continue}
  if(blocks.some(b=>b.id===incoming.id))incoming.id=uid();blocks.push(incoming);
 }
 const nextPlan={enabled:!!(legacy.exam?.date&&slots.length),start:String(legacy.grid.start||today()),exam:String(legacy.exam?.date||addDays(today(),56)),entries:slots,skipped:Array.isArray(legacy.grid.skip)?legacy.grid.skip:[]};
 return {...state,subjects,topics,blocks,plan:nextPlan,legacyGoals:Array.isArray(legacy.goals)?legacy.goals:state.legacyGoals||[],legacyStudyBackup:{exam:legacy.exam?.name||'',updatedAt:legacy.updatedAt||''},cyclePending:state.cyclePending||[],_importStats:{addedSubjects,addedTopics,matchedTopics,blocks:importedBlocks.length}};
}
async function importStudyBackup(){
 const input=$('#studyImportFile'),file=input?.files?.[0];if(!file)return toast('Escolha o arquivo JSON primeiro.');
 let merged;try{merged=mergeLegacyStudyBackup(JSON.parse(await file.text()))}catch(e){return toast(e.message||'Não foi possível ler o backup.')}
 const stats=merged._importStats;delete merged._importStats;
 confirmAction('Importar backup do cronograma?',`Vou acrescentar ${stats.addedSubjects} matérias e ${stats.addedTopics} assuntos, relacionar ${stats.matchedTopics} assuntos já existentes sem duplicá-los e importar ${stats.blocks} blocos do cronograma. As notas e os registros de estudo atuais serão preservados; a grade fixa será atualizada com a prova ${merged.legacyStudyBackup.exam||'informada no arquivo'}.`,()=>{
  state=merged;toast('Backup importado. Sincronizando com sua conta.');
 });
}
function settings(){
 modal('Conta e integração',`<p class="muted">Os dados são salvos na sua conta e sincronizados com MySQL. Exporte uma cópia antes de limpar dados de estudo.</p>
 <p class="muted small">Conta atual: <strong>${esc(currentUser?.email||'')}</strong></p>
 <label class="row"><input type="checkbox" name="api" ${state.endpoint?'checked':''}> Usar API do servidor em /api/assist</label>
 <label>Token de acesso à IA (se exigido pelo servidor)<input type="password" name="token" autocomplete="off" placeholder="Deixe vazio para manter o token da sessão"></label>
 <p class="muted small">A API exige iniciar server.js com a chave Gemini no ambiente. Sem ela, o assistente usa respostas locais.</p>
 <label>Importar conteúdos e cronograma de backup<input id="studyImportFile" type="file" accept=".json,.txt,application/json,text/plain"></label>
 ${btn('Importar arquivo selecionado','import-study','secondary')}
 ${btn('Sair da conta','logout','secondary')}
 ${btn('Exportar dados JSON','export','secondary')}
 ${btn('Limpar dados de estudo','clear-data','danger')}`,'Salvar',fd=>{
  state.endpoint=fd.has('api')?'/api/assist':'';
  try{if(!state.endpoint)sessionStorage.removeItem('atlas-ai-token');else if(fd.get('token'))sessionStorage.setItem('atlas-ai-token',fd.get('token'))}
  catch(e){return toast('Não foi possível guardar o token nesta sessão.')}
  salvarDados();closeModal();render();toast('Configurações salvas.');
 });
}
function handleAction(action,id){
 switch(action){
 case 'folder-open':curriculumTopic='';curriculumFolder=id;filterSubject=id;return render();
 case 'folder-back':curriculumTopic='';curriculumFolder='';filterSubject='';return render();
 case 'back-to-subject':if(subject(id)){page='curriculum';curriculumTopic='';curriculumFolder=id;filterSubject=id;return render()}return go('curriculum');
 case 'open-hub':return openTopicHub(id);
 case 'open-hub-tools':return openTopicTools(id);
 case 'import-study':return importStudyBackup();
 case 'open-linked-topic':return topic(id)?openTopicHub(id):toast('Conteúdo não encontrado.');
 case 'open-topic-from-schedule':{
  const selected=topic(id);if(!selected)return toast('Conteúdo não encontrado.');
  page='curriculum';curriculumFolder=selected.subject;filterSubject=selected.subject;query='';filterStatus='';
  render();openTopicHub(selected.id);return;
 }
 case 'logout':return signOut();
 case 'plan-config':return planForm();
 case 'plan-add-row':{
  const rows=$('#planRows');if(!rows)return;
  if(rows.querySelectorAll('.plan-row').length>=50)return toast('A grade aceita até 50 blocos semanais.');
  rows.insertAdjacentHTML('beforeend',planRow());return;
 }
 case 'plan-first':week=monday(state.plan.start);selectedDay=state.plan.start;return render();
 case 'plan-reset':return resetPlanWeek();
 case 'plan-disable':return disablePlan();
 case 'up-block':return reorderBlock(id,-1);
 case 'down-block':return reorderBlock(id,1);
 case 'auto-block':return autoBlock(id);
 case 'lock-block':{
  const b=state.blocks.find(x=>x.id===id);if(b){b.locked=!b.locked;salvarDados();render()}return;
 }
 case 'close-modal':return closeModal();
 case 'go-schedule':return go('schedule');
 case 'go-curriculum':return go('curriculum');
 case 'subjects':return subjectManager();
 case 'new-subject':return subjectForm();
 case 'edit-subject':return subjectForm(id);
 case 'delete-subject':return confirmAction('Excluir matéria?','Seus assuntos, blocos e sessões vinculados serão excluídos.',()=>{
  state.topics.filter(t=>t.subject===id).map(t=>t.id).forEach(removeTopic);
  state.subjects=state.subjects.filter(s=>s.id!==id);filterSubject='';closeModal();toast('Matéria excluída.');
 });
 case 'new-topic':return topicForm();
 case 'edit-topic':return topicForm(id);
 case 'delete-topic':return confirmAction('Excluir assunto?','As notas, PDFs, blocos e sessões vinculados serão excluídos.',()=>{removeTopic(id);toast('Assunto excluído.')});
 case 'open-note':noteTopic=id;return go('notes');
 case 'new-block':return blockForm(null,id);
 case 'edit-block':return blockForm(id);
 case 'done-block':return confirmAction('Concluir bloco?','O bloco será marcado como concluído. O tempo de foco é registrado pelo timer.',()=>{
  const b=state.blocks.find(x=>x.id===id);if(b){b.done=true;b.doneAt=today();recordBlockStudy(b)}toast('Bloco concluído.');
 });
 case 'delete-block':return confirmAction('Excluir bloco?','Este bloco será removido do cronograma.',()=>{
  const b=state.blocks.find(x=>x.id===id);
  if(b?.occurrence&&state.plan){state.plan.skipped??=[];state.plan.skipped.push(b.occurrence)}
  state.blocks=state.blocks.filter(b=>b.id!==id);if(state.timer?.block===id)delete state.timer.block;toast('Bloco excluído.');
 });
 case 'select-day':selectedDay=id;return render();
 case 'prev-week':week=addDays(week,-7);selectedDay=week;return render();
 case 'next-week':week=addDays(week,7);selectedDay=week;return render();
 case 'this-week':week=monday(today());selectedDay=today();return render();
 case 'start-block':return launchBlock(id);
 case 'start-topic':return launchFocus(topic(id));
 case 'timer-mode':return changeMode(id);
 case 'timer-toggle':return timerToggle();
 case 'timer-reset':
  if(state.timer)return confirmAction('Reiniciar timer?','A sessão atual será descartada sem registro.',()=>{timerMode=state.timer.mode==='focusCustom'?'focus25':state.timer.mode;state.timer=null});
  return render();
 case 'chat-prompt':return sendChat(id);
 case 'settings':return settings();
 case 'export':return exportData();
 case 'clear-data':return confirmAction('Limpar dados de estudo?','Todos os assuntos, notas, blocos e sessões serão apagados. As três matérias iniciais serão mantidas.',()=>{
  const subjects=seed().subjects;state={version:1,subjects,topics:[],sessions:[],blocks:[],timer:null,chat:{},endpoint:state.endpoint,demo:false};noteTopic='';timerTopic='';filterSubject='';toast('Dados de estudo limpos.');
 });
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.authMode){showAuthScreen(b.dataset.authMode);return}
 if(b.dataset.noteFormat){formatNote(b.dataset.noteFormat);return}
 if(b.dataset.page)return go(b.dataset.page);
 if(b.dataset.action==='plan-remove-row'){e.preventDefault();b.closest('.plan-row').remove();return}
 if(b.dataset.action){e.preventDefault();handleAction(b.dataset.action,b.dataset.id)}
});
document.addEventListener('mousedown',e=>{
 if(e.target.closest('#noteEditor [data-action="open-linked-topic"]'))e.preventDefault();
});
document.addEventListener('focusout',e=>{
 if(e.target.id==='noteEditor'&&e.target.isContentEditable){const t=topic(noteTopic);if(t)e.target.innerHTML=editableNoteMarkup(t.notes)}
});
document.addEventListener('submit',e=>{
 if(e.target.id==='authForm'){e.preventDefault();submitAuthForm(e.target)}
 if(e.target.id==='modalForm'){e.preventDefault();if(modalHandler)modalHandler(new FormData(e.target))}
 if(e.target.id==='chatForm'){e.preventDefault();sendChat($('#chatInput').value)}
});
document.addEventListener('input',e=>{
 if(e.target.id==='search'){query=e.target.value;$('#topicResults').innerHTML=topicResults()}
 if(e.target.id==='noteEditor'){const t=topic(noteTopic);if(t){t.notes=noteEditorValue(e.target);salvarDados();preview();const panel=$('#hubBacklinks');if(panel)panel.outerHTML=backlinksMarkup(t.id)}}
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.name==='entrySubject'){
  const row=el.closest('.plan-row'),topicSelect=row?.querySelector('[name="entryTopic"]'),sid=el.value;
  if(topicSelect){const current=topicSelect.value;topicSelect.innerHTML=`<option value="">Assunto aleatório</option>${(sid==='*'?[]:state.topics.filter(t=>t.subject===sid)).map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}`;if([...topicSelect.options].some(o=>o.value===current))topicSelect.value=current}
  return;
 }
 if(el.dataset?.action==='toggle-block'){
  const b=state.blocks.find(x=>x.id===el.dataset.id);if(b){
   b.done=el.checked;
  if(b.done){b.doneAt=today();recordBlockStudy(b)}else{undoBlockStudy(b);delete b.doneAt;b.detached=true}
   salvarDados();render()
  }return;
 }
 if(el.id==='subjectFilter'){filterSubject=el.value;if(curriculumFolder){curriculumFolder=el.value;render()}else $('#topicResults').innerHTML=topicResults()}
 if(el.id==='statusFilter'){filterStatus=el.value;$('#topicResults').innerHTML=topicResults()}
 if(el.id==='noteTopic'){noteTopic=el.value;render()}
 if(el.id==='timerSubject'){timerTopic=state.topics.find(t=>t.subject===el.value)?.id||'';render()}
 if(el.id==='timerTopic')timerTopic=el.value;
});
document.addEventListener('keydown',e=>{
 if(e.target.id==='chatInput'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#chatForm').requestSubmit()}
});
$('#modal').addEventListener('close',()=>{modalHandler=null});
$('#menuToggle').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
$('#openTimer').addEventListener('click',()=>go('timer'));
$('#openTimer').innerHTML=icon('timer');$('#openSettings').innerHTML=icon('settings');
$('#todayLabel').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'}).replaceAll('.','');
bootAuth();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentUser){rollover();tick()}});
