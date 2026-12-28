/* Atlas • aplicação local, sem dependências. Datas de calendário usam o fuso local. */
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
 try{localStorage.setItem(KEY,JSON.stringify(state));return true}
 catch(e){toast('Não foi possível salvar neste navegador. Verifique o armazenamento.');return false}
}
function load(){
 try{const raw=localStorage.getItem(KEY);if(raw){const s=JSON.parse(raw);if(s.version===1&&['subjects','topics','sessions','blocks'].every(k=>Array.isArray(s[k])))return {...s,chat:s.chat||{},endpoint:s.endpoint||''}}}catch(e){}
 return seed();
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
function rollover(){
 const overdue=state.blocks.filter(b=>!b.done&&b.date<today()).sort((a,b)=>priority(topic(b.topic)||{mastery:0,total:0})-priority(topic(a.topic)||{mastery:0,total:0})||a.date.localeCompare(b.date));
 if(!overdue.length)return;
 const occupied=new Set(state.blocks.filter(b=>!b.done&&b.date>=today()).map(b=>b.date));
 for(const b of overdue){let d=today();while(occupied.has(d))d=addDays(d,1);b.originalDate=b.originalDate||b.date;b.date=d;occupied.add(d)}
 salvarDados();
}
function nextBlock(){
 return state.blocks.filter(b=>!b.done&&topic(b.topic)).sort((a,b)=>a.date.localeCompare(b.date)||priority(topic(b.topic))-priority(topic(a.topic)))[0];
}
function recommendedTopic(){
 return state.topics.filter(t=>t.status!=='Dominado').sort((a,b)=>priority(b)-priority(a))[0];
}
function renderNav(){
 $('#navigation').innerHTML=pages.map(([id,label,ic])=>`<button class="nav-item ${page===id?'active':''}" data-page="${id}" ${page===id?'aria-current="page"':''}>${icon(ic)}${label}</button>`).join('');
 $('#pageName').textContent=pages.find(p=>p[0]===page)[1];
}
function go(p){page=p;$('#sidebar').classList.remove('open');render();window.scrollTo(0,0)}
function head(kicker,title,desc,action=''){return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="muted">${desc}</p></div>${action}</div>`}
function btn(label,action,cls='secondary',id=''){return `<button class="${cls}" data-action="${action}" ${id?`data-id="${esc(id)}"`:''}>${label}</button>`}
function bar(value,cl=''){return `<div class="track"><div class="fill ${cl}" style="width:${clamp(value,0,100)}%"></div></div>`}
function dot(s){return `<span class="subject-dot" style="background:${esc(s?.color||colors[0])}"></span>`}
function overview(){
 const b=nextBlock(),t=b?topic(b.topic):recommendedTopic(),s=t&&subject(t.subject), mins=weekMinutes(), done=state.topics.filter(t=>t.status==='Dominado').length, late=new Set([...state.blocks.filter(b=>!b.done&&b.originalDate).map(b=>b.topic),...state.topics.filter(t=>t.status==='Revisão'&&t.lastReview&&addDays(t.lastReview,7)<today()).map(t=>t.id)]).size;
 const kpis=[['Horas na semana',hours(mins)+' h','Tempo de foco registrado','clock',''],['Taxa de acerto',state.topics.some(t=>t.total)?accuracy(state.topics)+'%':'—','Questões registradas','target','indigo'],['Assuntos dominados',done+'/'+state.topics.length,late+' assunto(s) em atraso','check','green'],['Ofensiva diária',streak()+' dias','Dias de estudo consecutivos','flame','amber']];
 return head('Painel executivo','Visão geral','Acompanhe seu ritmo e organize o próximo passo.',state.demo?btn('Dados de exemplo · Gerenciar','settings','secondary'):'')+
 `<section class="hero"><div class="hero-copy"><div class="eyebrow">Próximo bloco do ciclo</div><h2>${t?esc(t.name):'Seu ciclo está livre'}</h2><p class="muted">${t?esc(s?.name||'')+' · '+(b?b.minutes:25)+' min · '+(b?(b.date===today()?'Hoje':fmt(b.date)):'Sugestão por domínio e acerto'):'Adicione um bloco ao cronograma para começar.'}</p><div class="hero-actions">${t?btn(icon('play')+' Iniciar foco',b?'start-block':'start-topic','primary',b?b.id:t.id):btn(icon('plus')+' Agendar bloco','new-block','primary')}${btn('Ver cronograma '+icon('arrow'),'go-schedule','secondary')}</div></div><div class="hero-art" aria-hidden="true"><i class="orbit"></i><i class="orbit"></i><i class="orbit"></i><i class="orbit"></i><i class="orbit-dot"></i>${icon('target')}</div></section>
 <div class="kpis">${kpis.map(([l,v,f,ic,c])=>`<div class="card kpi"><div class="kpi-top"><span>${l}</span><span class="kpi-icon ${c}">${icon(ic)}</span></div><div class="kpi-value">${v}</div><div class="kpi-foot">${f}</div></div>`).join('')}</div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h2>Desempenho por matéria</h2><p class="muted">Acertos nas questões registradas</p></div><span class="pill blue">Acertos</span></div>
 ${state.subjects.map((s,i)=>{const ts=state.topics.filter(t=>t.subject===s.id);return `<div class="bar-row"><div class="bar-label"><span class="row">${dot(s)}${esc(s.name)}</span><strong>${ts.some(t=>t.total)?accuracy(ts)+'%':'—'}</strong></div>${bar(accuracy(ts),['','indigo','green'][i%3])}</div>`}).join('')||'<div class="empty">Nenhuma matéria cadastrada.</div>'}</section>
 <section class="panel"><div class="panel-head"><div><h2>Seu currículo</h2><p class="muted">Distribuição por matéria</p></div>${btn('Ver tudo','go-curriculum','link-button')}</div>
 ${state.subjects.map(s=>{const ts=state.topics.filter(t=>t.subject===s.id);return `<div class="subject-row">${dot(s)}<div class="grow"><strong>${esc(s.name)}</strong><div class="muted small">${ts.filter(t=>t.status==='Dominado').length} de ${ts.length} dominados</div></div></div>`}).join('')||'<div class="empty">Sem matérias.</div>'}</section></div>`;
}
function curriculum(){
 return head('Currículo dinâmico','Matérias e assuntos','Organize tópicos, resultados e revisões.',btn(icon('plus')+' Novo assunto','new-topic','primary'))+
 `<div class="toolbar"><input id="search" placeholder="Buscar assunto..." aria-label="Buscar assunto" value="${esc(query)}"><select id="subjectFilter" aria-label="Filtrar matéria"><option value="">Todas as matérias</option>${state.subjects.map(s=>`<option value="${esc(s.id)}" ${filterSubject===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select><select id="statusFilter" aria-label="Filtrar status"><option value="">Todos os status</option>${statuses.map(s=>`<option ${filterStatus===s?'selected':''}>${s}</option>`).join('')}</select>${btn('Gerenciar matérias','subjects')}</div>
 <div id="topicResults">${topicResults()}</div>`;
}
function topicResults(){
 const ts=state.topics.filter(t=>(!filterSubject||t.subject===filterSubject)&&(!filterStatus||t.status===filterStatus)&&((t.name+' '+(subject(t.subject)?.name||'')).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))));
 if(!ts.length)return '<div class="empty">Nenhum assunto encontrado. Ajuste os filtros ou cadastre um assunto.</div>';
 return `<div class="topic-grid">${ts.map(t=>`<article class="card topic-card"><div class="row between"><span class="row small muted">${dot(subject(t.subject))}${esc(subject(t.subject)?.name||'')}</span><span class="pill ${t.status==='Dominado'?'good':t.status==='Revisão'?'warn':'blue'}">${esc(t.status)}</span></div><h3>${esc(t.name)}</h3><div><div class="bar-label"><span>Domínio</span><strong>${t.mastery}%</strong></div>${bar(t.mastery,t.status==='Dominado'?'green':'')}</div><p class="muted small">Acerto: ${t.total?pct(t.correct,t.total)+'% ('+t.correct+'/'+t.total+')':'sem questões'} · Revisão: ${fmt(t.lastReview)}</p><div class="topic-actions">${btn('Caderno','open-note','link-button',t.id)}${btn('Editar','edit-topic','secondary',t.id)}</div></article>`).join('')}</div>`;
}
function schedule(){
 const names=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
 return head('Planejamento','Cronograma semanal','Selecione um dia e organize seus blocos.',btn(icon('plus')+' Novo bloco','new-block','primary'))+
 `<div class="toolbar">${btn('← Semana anterior','prev-week') }<strong>${fmt(week)} – ${fmt(addDays(week,6))}</strong>${btn('Próxima semana →','next-week')}${btn('Hoje','this-week','link-button')}</div>
 <div class="week-grid">${names.map((n,i)=>{const d=addDays(week,i),bs=state.blocks.filter(b=>b.date===d);return `<section class="day-col ${selectedDay===d?'selected':''}"><button class="day-heading" data-action="select-day" data-id="${d}"><strong>${n}</strong><span>${fmt(d)}${d===today()?' · Hoje':''}</span></button>${bs.map(b=>`<div class="block ${b.originalDate&&!b.done?'late':''}"><div class="small muted">${b.done?'Concluído':b.originalDate?'Recuperação':'Planejado'}</div><strong class="small">${esc(topic(b.topic)?.name||'Assunto removido')}</strong><div class="small muted">${b.minutes} min</div><div class="row">${!b.done?`<button data-action="start-block" data-id="${b.id}">Foco</button><button data-action="done-block" data-id="${b.id}">✓</button><button data-action="edit-block" data-id="${b.id}">Mover</button>`:''}<button data-action="delete-block" data-id="${b.id}">Excluir</button></div></div>`).join('')}<button class="add-day" data-action="new-block" data-id="${d}">+ Adicionar</button></section>`}).join('')}</div>
 <div class="panel section-gap"><h3>Ciclo inteligente</h3><p class="muted">Blocos vencidos e não concluídos são movidos automaticamente para o primeiro dia livre a partir de hoje. A data original fica registrada como recuperação.</p></div>`;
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
 $('#timerFace').style.setProperty('--progress',clamp(100*(1-rem/(modes[mode]*60)),0,100)+'%');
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
 const t=topic(noteTopic), messages=state.chat[noteTopic]||[];
 return head('Espaço de escrita','Caderno digital','Anotações por assunto e assistência de estudo.',btn('Configurar dados e API','settings'))+
 `<div class="toolbar"><label class="grow">Assunto aberto<select id="noteTopic">${state.topics.map(x=>`<option value="${x.id}" ${x.id===noteTopic?'selected':''}>${esc(subject(x.subject)?.name)} · ${esc(x.name)}</option>`).join('')}</select></label></div>
 ${t?`<div class="notes-grid"><section class="panel"><div class="panel-head"><div><h2>Anotações</h2><p class="muted small">Markdown ou texto · salvamento automático</p></div></div><textarea id="noteEditor" rows="17" placeholder="# Resumo&#10;- Regra principal&#10;- Exceções&#10;- Erros frequentes">${esc(t.notes)}</textarea><details class="section-gap"><summary>Prévia formatada</summary><div id="notePreview" class="muted"></div></details></section>
 <section class="panel"><div class="panel-head"><div><h2>PrometheAI</h2><p class="muted small">${state.endpoint?'API configurada':'Assistente local por modelos de resposta'}</p></div><span class="pill blue">Estudo</span></div>
 <div class="row">${['Resumo','Mapa de erros','Questões'].map(x=>btn(x,'chat-prompt','secondary',x)).join('')}</div>
 <div class="chat-log" id="chatLog" aria-live="polite">${messages.map(m=>`<div class="bubble ${m.role==='user'?'user':''}">${esc(m.text)}</div>`).join('')||'<p class="muted small">Escolha uma ação ou escreva uma pergunta sobre o assunto.</p>'}</div>
 <form id="chatForm" class="chat-form"><textarea id="chatInput" rows="2" placeholder="Pergunte sobre o assunto..." required></textarea><button class="primary" ${chatBusy?'disabled':''}>Enviar</button><span class="muted small">Enter envia · Shift+Enter quebra linha</span></form></section></div>`:'<div class="empty">Cadastre um assunto para usar o caderno.</div>'}`;
}
function preview(){
 const el=$('#notePreview'),t=topic(noteTopic);if(!el||!t)return;
 // Renderização limitada e escapada. HTML digitado é sempre tratado como texto.
 el.innerHTML=esc(t.notes).split('\n').map(l=>l.startsWith('### ')?'<h3>'+l.slice(4)+'</h3>':l.startsWith('## ')?'<h2>'+l.slice(3)+'</h2>':l.startsWith('# ')?'<h2>'+l.slice(2)+'</h2>':l.startsWith('- ')?'<div>• '+l.slice(2)+'</div>':'<div>'+l+'</div>').join('');
}
function render(){
 renderNav();rollover();
 const views={overview,curriculum,schedule,timer:timerPage,ranking:rank,notes};
 $('#content').innerHTML=views[page]();$('#content').classList.remove('fade-in');void $('#content').offsetWidth;$('#content').classList.add('fade-in');
 if(page==='timer')updateClock();
 if(page==='notes'){preview();const log=$('#chatLog');if(log)log.scrollTop=log.scrollHeight}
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
 state.topics=state.topics.filter(t=>t.id!==id);state.blocks=state.blocks.filter(b=>b.topic!==id);state.sessions=state.sessions.filter(s=>s.topic!==id);delete state.chat[id];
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
  if(t){Object.assign(t,data);state.sessions.filter(s=>s.topic===id).forEach(s=>s.subject=data.subject)}
  else state.topics.push({id:uid(),...data,notes:''});
  closeModal();salvarDados();render();toast('Assunto salvo.');
 });
}
function blockForm(id,date){
 if(!state.topics.length){toast('Cadastre um assunto primeiro.');return topicForm()}
 const b=state.blocks.find(x=>x.id===id);
 modal(b?'Mover ou editar bloco':'Novo bloco',`<label>Assunto<select name="topic" required>${options(state.topics,b?.topic,x=>(subject(x.subject)?.name||'')+' · '+x.name)}</select></label>
 <label>Data<input name="date" type="date" required value="${esc(b?.date||date||selectedDay||today())}"></label>
 <label>Duração<select name="minutes">${[25,50].map(n=>`<option value="${n}" ${n===(b?.minutes||25)?'selected':''}>${n} min</option>`).join('')}</select></label>`,'Salvar',fd=>{
  const data={topic:fd.get('topic'),date:fd.get('date'),minutes:Number(fd.get('minutes'))};
  if(b){Object.assign(b,data);delete b.originalDate}else state.blocks.push({id:uid(),...data,done:false});
  closeModal();salvarDados();render();toast('Bloco salvo.');
 });
}
function launchFocus(t,b){
 if(!t)return;const minutes=b?.minutes||25;
 const launch=()=>{state.timer={mode:minutes===50?'focus50':'focus25',topic:t.id,block:b?.id,remaining:minutes*60,end:Date.now()+minutes*60000,running:true};salvarDados();closeModal();go('timer');toast('Foco iniciado.')};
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
  if(tp){state.sessions.push({id:uid(),topic:tp.id,subject:tp.subject,date:dateKey(new Date(t.end)),minutes:modes[t.mode]});
   if(t.block){const b=state.blocks.find(x=>x.id===t.block);if(b)b.done=true}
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
function settings(){
 modal('Dados e integração',`<p class="muted">Os dados ficam neste navegador. Exporte uma cópia antes de limpar o armazenamento.</p>
 <label class="row"><input type="checkbox" name="api" ${state.endpoint?'checked':''}> Usar API do servidor em /api/assist</label>
 <label>Token de acesso à IA (se exigido pelo servidor)<input type="password" name="token" autocomplete="off" placeholder="Deixe vazio para manter o token da sessão"></label>
 <p class="muted small">A API exige iniciar server.js com a chave Gemini no ambiente. Sem ela, o assistente usa respostas locais.</p>
 ${btn('Exportar dados JSON','export','secondary')}
 ${btn('Limpar dados de estudo','clear-data','danger')}`,'Salvar',fd=>{
  state.endpoint=fd.has('api')?'/api/assist':'';
  try{if(!state.endpoint)sessionStorage.removeItem('atlas-ai-token');else if(fd.get('token'))sessionStorage.setItem('atlas-ai-token',fd.get('token'))}catch(e){return toast('Não foi possível guardar o token nesta sessão.')}
  salvarDados();closeModal();render();toast('Configurações salvas.');
 });
}
function handleAction(action,id){
 switch(action){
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
 case 'delete-topic':return confirmAction('Excluir assunto?','As notas, blocos e sessões vinculados serão excluídos.',()=>{removeTopic(id);toast('Assunto excluído.')});
 case 'open-note':noteTopic=id;return go('notes');
 case 'new-block':return blockForm(null,id);
 case 'edit-block':return blockForm(id);
 case 'done-block':return confirmAction('Concluir bloco?','O bloco será marcado como concluído. O tempo de foco é registrado pelo timer.',()=>{
  const b=state.blocks.find(x=>x.id===id);if(b)b.done=true;toast('Bloco concluído.');
 });
 case 'delete-block':return confirmAction('Excluir bloco?','Este bloco será removido do cronograma.',()=>{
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
  if(state.timer)return confirmAction('Reiniciar timer?','A sessão atual será descartada sem registro.',()=>{timerMode=state.timer.mode;state.timer=null});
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
 if(b.dataset.page)return go(b.dataset.page);
 if(b.dataset.action){e.preventDefault();handleAction(b.dataset.action,b.dataset.id)}
});
document.addEventListener('submit',e=>{
 if(e.target.id==='modalForm'){e.preventDefault();if(modalHandler)modalHandler(new FormData(e.target))}
 if(e.target.id==='chatForm'){e.preventDefault();sendChat($('#chatInput').value)}
});
document.addEventListener('input',e=>{
 if(e.target.id==='search'){query=e.target.value;$('#topicResults').innerHTML=topicResults()}
 if(e.target.id==='noteEditor'){const t=topic(noteTopic);if(t){t.notes=e.target.value;salvarDados();preview()}}
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='subjectFilter'){filterSubject=el.value;$('#topicResults').innerHTML=topicResults()}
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
// Recupera uma sessão encerrada enquanto a aba estava fechada.
if(state.timer?.running&&timerRemaining()===0)finishTimer();
render();setInterval(tick,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){rollover();tick()}});
