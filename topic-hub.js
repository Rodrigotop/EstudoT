/* Navegação do currículo e painel de estudo. Os dados continuam em atlas-study-v1. */
let curriculumFolder='',curriculumTopic='',hubId='',hubTab='bizus',hubEdit='',hubDelete='',videoLoaded=false;
const reviewKinds=['24h','7d','30d'];
const reviewOffsets={'24h':1,'7d':7,'30d':30};
function migrateStudyData(data){
 for(const t of data.topics){
  if(!Array.isArray(t.bizus))t.bizus=[];
  t.bizus=t.bizus.map(b=>typeof b==='string'?{id:uid(),text:b,pinned:false}:{...b,id:b.id||uid(),text:String(b.text||''),pinned:!!b.pinned});
  if(!t.video||typeof t.video!=='object')t.video={};
  t.video={url:'',watched:false,minute:0,note:'',...t.video};
  if(!Array.isArray(t.reviews))t.reviews=t.lastReview?[{id:'legacy-'+t.id,kind:'base',date:t.lastReview}]:[];
  t.notes=String(t.notes||'');
 }
 return data;
}
function reviewInfo(t){
 const records=t.reviews||[],base=[...records].reverse().find(r=>r.kind==='base');
 const anchor=base?.date||t.lastReview||'';
 return reviewKinds.map(kind=>{
  const done=!!base&&records.some(r=>r.kind===kind&&r.cycleId===base.id);
  return {kind,date:anchor?addDays(anchor,reviewOffsets[kind]):'',done};
 });
}
function recordStudyReview(t,kind='base',source=''){
 if(!t)return;
 t.reviews??=[];
 if(source&&t.reviews.some(r=>r.source===source))return;
 let base=[...t.reviews].reverse().find(r=>r.kind==='base');
 if(kind!=='base'&&!base){base={id:uid(),kind:'base',date:today()};t.reviews.push(base)}
 const record={id:uid(),kind,date:today(),...(kind==='base'?{}:{cycleId:base.id}),...(source?{source}:{})};
 t.reviews.push(record);t.lastReview=today();t.cycleCompletedAt=today();
}
function recordBlockStudy(b){
 const t=topic(b.topic);if(t)recordStudyReview(t,b.reviewKind||'base','block:'+b.id);
}
function undoBlockStudy(b){
 const t=topic(b.topic);if(!t)return;
 t.reviews=(t.reviews||[]).filter(r=>r.source!=='block:'+b.id);
 const latest=[...t.reviews].sort((a,c)=>c.date.localeCompare(a.date))[0];
 t.lastReview=latest?.date||'';
 if(latest)t.cycleCompletedAt=latest.date;else delete t.cycleCompletedAt;
}
function nextReview(t){
 return reviewInfo(t).find(r=>!r.done)||null;
}
function curriculum(){
 const selectedTopic=topic(curriculumTopic);
 if(selectedTopic)return topicEditorPage(selectedTopic);
 const folder=subject(curriculumFolder);
 if(curriculumFolder&&!folder)curriculumFolder='';
 return head('Currículo dinâmico','Matérias e assuntos','Explore suas matérias e abra o hub de cada assunto.',btn(icon('plus')+' Novo assunto','new-topic','primary'))+
 `<div class="toolbar"><input id="search" placeholder="Buscar matéria ou assunto..." aria-label="Buscar matéria ou assunto" value="${esc(query)}">
 <select id="subjectFilter" aria-label="Filtrar matéria"><option value="">Todas as matérias</option>${state.subjects.map(s=>`<option value="${esc(s.id)}" ${filterSubject===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select>
 <select id="statusFilter" aria-label="Filtrar status"><option value="">Todos os status</option>${statuses.map(s=>`<option ${filterStatus===s?'selected':''}>${s}</option>`).join('')}</select>
 ${btn('Gerenciar matérias','subjects')}</div>
 ${folder?`<div class="folder-breadcrumb">${btn('← Voltar para matérias','folder-back','link-button')}<span> / ${esc(folder.name)}</span></div>`:''}
 <div id="topicResults">${topicResults()}</div>`;
}
function topicEditorPage(t){
 const s=subject(t.subject);
 return head(esc(s?.name||'Matérias e assuntos'),'Conteúdo do assunto','Escreva e organize o material deste assunto.')+
 `<div class="folder-breadcrumb">${btn('← Voltar para '+esc(s?.name||'matéria'),'back-to-subject','link-button',t.subject)}<span> / ${esc(t.name)}</span></div>
 <section class="note-workspace"><header class="note-workspace-head"><div><div class="eyebrow">${esc(s?.name||'Matéria')}</div><h2>${esc(t.name)}</h2><p class="muted small">Nota vinculada a este assunto · salva automaticamente</p></div><div class="row note-workspace-actions">${btn('Bizus e videoaula','open-hub-tools','secondary',t.id)}${btn('Editar progresso e questões','edit-topic','secondary',t.id)}</div></header>
 <div class="note-workspace-bar"><span class="pill ${t.status==='Dominado'?'good':'blue'}">${esc(t.status)}</span><span class="pill">Domínio ${t.mastery}%</span><span class="pill">${t.total?`${t.correct}/${t.total} questões certas`:'Sem questões registradas'}</span></div>
 <div class="note-edit-grid"><section class="panel note-editor-panel"><div class="panel-head"><div><h2>Editor do assunto</h2><p class="muted small">Escreva o conteúdo detalhado · links internos `[[Assunto]]` ou `[[Assunto|apelido]]`</p></div></div><div class="note-format-toolbar" aria-label="Formatação do assunto">${[['bold','B'],['italic','I'],['h1','H1'],['h2','H2'],['bullet','• Lista'],['quote','❞'],['code','Código'],['wikilink','[[ Link ]]']].map(([kind,label])=>`<button type="button" class="secondary" data-note-format="${kind}" title="${label}">${label}</button>`).join('')}</div><textarea id="noteEditor" rows="24" placeholder="# ${esc(t.name)}&#10;&#10;Escreva suas anotações aqui...">${esc(t.notes)}</textarea><div class="note-editor-footer"><span class="muted small">Salvamento automático e sincronização com sua conta.</span></div></section>
 <aside class="note-preview-column"><section class="panel"><div class="panel-head"><div><h2>Prévia</h2><p class="muted small">Visualização atual do conteúdo</p></div></div><div id="notePreview" class="muted note-preview"></div></section><section class="panel">${backlinksMarkup(t.id)}</section></aside></div></section>`;
}
function matchingTopics(){
 const q=query.trim().toLocaleLowerCase('pt-BR');
 return state.topics.filter(t=>(!filterSubject||t.subject===filterSubject)&&(!filterStatus||t.status===filterStatus)&&
  ((t.name+' '+(subject(t.subject)?.name||'')).toLocaleLowerCase('pt-BR').includes(q)));
}
function topicResults(){
 const matches=matchingTopics();
 if(curriculumFolder){
  const list=matches.filter(t=>t.subject===curriculumFolder);
  if(!list.length)return '<div class="empty">Nenhum assunto encontrado neste filtro.</div>';
  return `<div class="topic-grid">${list.map(t=>`<article class="card topic-card clickable-topic" data-open-topic="${esc(t.id)}">
   <div class="row between"><span class="pill ${t.status==='Dominado'?'good':t.status==='Revisão'?'warn':'blue'}">${esc(t.status)}</span><span class="muted small">${t.total?pct(t.correct,t.total)+'% de acerto':'Sem questões'}</span></div>
   <button class="topic-title" data-action="open-hub" data-id="${esc(t.id)}">${esc(t.name)}</button>
   <div><div class="bar-label"><span>Domínio</span><strong>${t.mastery}%</strong></div>${bar(t.mastery,t.status==='Dominado'?'green':'')}</div>
   <p class="muted small">Próxima revisão · ${nextReview(t)?.date?fmt(nextReview(t).date):'Sem data'}</p>
   <div class="topic-actions">${btn('Editar','edit-topic','secondary',t.id)}${btn('Abrir conteúdo '+icon('arrow'),'open-hub','primary',t.id)}</div>
  </article>`).join('')}</div>`;
 }
 const folders=state.subjects.filter(s=>(!filterSubject||s.id===filterSubject)&&
  ((!query.trim()&&!filterStatus)||matches.some(t=>t.subject===s.id)||(!filterStatus&&s.name.toLowerCase().includes(query.trim().toLowerCase()))));
 if(!folders.length)return '<div class="empty">Nenhuma matéria encontrada.</div>';
 return `<div class="folder-grid">${folders.map(s=>{
  const ts=state.topics.filter(t=>t.subject===s.id),avg=ts.length?Math.round(sum(ts.map(t=>t.mastery))/ts.length):0;
  const due=ts.map(nextReview).filter(r=>r?.date).sort((a,b)=>a.date.localeCompare(b.date))[0];
  return `<button class="card folder-card" data-action="folder-open" data-id="${esc(s.id)}" style="--subject-color:${esc(s.color)}">
   <div class="folder-top"><span class="folder-icon">${icon('book')}</span><span class="pill">${ts.length} assuntos</span></div>
   <h2>${esc(s.name)}</h2><div class="bar-label"><span>Domínio médio</span><strong>${avg}%</strong></div>${bar(avg)}
   <div class="status-counts">${statuses.map(st=>`<span>${esc(st)} <b>${ts.filter(t=>t.status===st).length}</b></span>`).join('')}</div>
   <div class="folder-foot">Próxima revisão <strong>${due?fmt(due.date):'Sem data'}</strong> ${icon('arrow')}</div>
  </button>`;
 }).join('')}</div>`;
}
function safeVideoUrl(value){
 try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u:null}catch{return null}
}
function youtubeId(value){
 const u=safeVideoUrl(value);if(!u)return '';
 const host=u.hostname.toLowerCase().replace(/^www\./,'');
 let id='';
 if(host==='youtu.be')id=u.pathname.split('/')[1];
 if(['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)){
  id=u.searchParams.get('v')||(['embed','shorts','live'].includes(u.pathname.split('/')[1])?u.pathname.split('/')[2]:'');
 }
 return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:'';
}
function openTopicHub(id){
 const t=topic(id);if(!t)return;
 curriculumFolder=t.subject;curriculumTopic=id;filterSubject=t.subject;hubId=id;noteTopic=id;page='curriculum';render();
}
function openTopicTools(id,tab='bizus'){
 if(!topic(id))return;
 hubId=id;hubTab=tab;hubEdit='';hubDelete='';videoLoaded=false;
 renderTopicHub();const d=$('#topicDrawer');if(!d.open)d.showModal();
}
function closeTopicHub(){const d=$('#topicDrawer');if(d.open)d.close();hubId='';render()}
function hubReviewStrip(t){
 return `<div class="hub-review"><div class="row between"><strong>Marcos de revisão</strong><button class="link-button" data-hub-action="schedule-review">Agendar revisão / Enviar ao cronograma</button></div>
 <div class="review-milestones">${reviewInfo(t).map(r=>`<button class="milestone ${r.done?'finished':''}" data-hub-action="mark-review" data-id="${r.kind}" ${r.done?'disabled':''}>
 <strong>${r.kind} ${r.done?'✓':''}</strong><small>${r.done?'Concluída':r.date?fmt(r.date):'Após estudo'}</small></button>`).join('')}</div></div>`;
}
function hubBizus(t){
 const list=[...t.bizus].sort((a,b)=>Number(b.pinned)-Number(a.pinned));
 return `<div class="row between"><div><h3>Bizus e mnemônicos</h3><p class="muted small">Guarde atalhos, exceções e pegadinhas.</p></div><button class="secondary" data-hub-action="bizu-new">+ Bizu</button></div>
 ${hubEdit?`<form class="hub-inline-form" data-hub-form="bizu"><label>Texto do bizu<textarea name="text" rows="3" required maxlength="4000">${esc(hubEdit==='new'?'':t.bizus.find(b=>b.id===hubEdit)?.text||'')}</textarea></label><div class="row"><button class="primary" type="submit">Salvar bizu</button><button type="button" class="secondary" data-hub-action="bizu-cancel">Cancelar</button></div></form>`:''}
 <div class="bizu-list">${list.map(b=>`<article class="bizu-card ${b.pinned?'pinned':''}">${b.pinned?'<span class="pill blue">Principal</span>':''}<p>${esc(b.text)}</p>
 <div class="row"><button class="link-button" data-hub-action="bizu-pin" data-id="${esc(b.id)}">${b.pinned?'Desafixar':'Fixar'}</button>
 <button class="link-button" data-hub-action="bizu-edit" data-id="${esc(b.id)}">Editar</button>
 <button class="link-button" data-hub-action="bizu-copy" data-id="${esc(b.id)}">Copiar</button>
 <button class="link-button" data-hub-action="bizu-delete" data-id="${esc(b.id)}">${hubDelete===b.id?'Confirmar exclusão':'Excluir'}</button></div></article>`).join('')||'<div class="empty">Nenhum bizu salvo ainda.</div>'}</div>`;
}
function hubVideo(t){
 const v=t.video||{},url=safeVideoUrl(v.url),yt=youtubeId(v.url);
 let preview='';
 if(url){
  if(yt&&videoLoaded)preview=`<iframe class="video-frame" src="https://www.youtube-nocookie.com/embed/${yt}" title="Videoaula" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
  else if(/\.(mp4|webm|ogg)$/i.test(url.pathname)&&videoLoaded)preview=`<video class="video-frame" controls preload="none" src="${esc(url.href)}"></video>`;
  else if(yt||/\.(mp4|webm|ogg)$/i.test(url.pathname))preview='<button class="secondary" data-hub-action="video-load">Carregar prévia</button>';
  else preview='<p class="muted small">Link salvo. Abra a aula no site de origem.</p>';
 }
 return `<div class="hub-inline-form"><label>URL da videoaula<input type="url" data-hub-field="video-url" value="${esc(v.url)}" placeholder="https://..."></label>
 ${url?`<div class="row">${preview}<a class="link-button" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Abrir aula ↗</a></div>`:''}
 <label class="row"><input type="checkbox" data-hub-field="video-watched" ${v.watched?'checked':''}> Assistida</label>
 <label>Minuto atual<input type="number" min="0" max="100000" data-hub-field="video-minute" value="${Number(v.minute)||0}"></label>
 <label>Nota rápida<textarea rows="4" data-hub-field="video-note" placeholder="Anote um ponto importante da aula...">${esc(v.note)}</textarea></label>
 <p class="muted small">Alterações salvas neste navegador.</p></div>`;
}
function renderTopicHub(){
 const t=topic(hubId);if(!t)return;
 const s=subject(t.subject);
 $('#hubContent').innerHTML=`<div class="hub-shell">
 <header class="hub-header"><div><div class="eyebrow">${esc(s?.name||'Matéria')}</div><h2 id="hubTitle">${esc(t.name)}</h2></div>
 <button class="icon-button" data-hub-action="close" aria-label="Fechar painel">×</button></header>
 <section class="hub-stats"><div class="row"><label class="grow">Status<select data-hub-field="status">${statuses.map(st=>`<option ${st===t.status?'selected':''}>${st}</option>`).join('')}</select></label>
 <label class="grow">Domínio (%)<input type="number" min="0" max="100" data-hub-field="mastery" value="${t.mastery}"></label></div>
 ${bar(t.mastery)}<p class="muted small">${t.correct} acertos de ${t.total} questões · ${t.total?pct(t.correct,t.total)+'%':'—'}</p>
 <form class="quick-questions" data-hub-form="questions"><label>Questões<input name="total" type="number" min="1" max="1000000" required placeholder="Total"></label>
 <label>Acertos<input name="correct" type="number" min="0" max="1000000" required placeholder="Acertos"></label><button class="secondary" type="submit">Registrar</button></form>
 ${hubReviewStrip(t)}</section>
 <div class="hub-tabs" role="tablist">${[['bizus','Bizus'],['video','Videoaula'],['notes','Anotações']].map(([id,label])=>`<button role="tab" aria-selected="${hubTab===id}" class="${hubTab===id?'active':''}" data-hub-action="tab" data-id="${id}">${label}</button>`).join('')}</div>
 <section class="hub-tab-content" role="tabpanel">${hubTab==='bizus'?hubBizus(t):hubTab==='video'?hubVideo(t):`<label>Anotações sincronizadas com o Caderno<textarea rows="15" data-hub-field="notes" placeholder="Escreva em Markdown...">${esc(t.notes)}</textarea></label><p class="muted small">Salvamento automático · links internos no formato [[Assunto]] ou [[Assunto|apelido]].</p><details class="hub-note-preview"><summary>Prévia dos links</summary><div id="hubNotePreview" class="muted">${renderWikiMarkdown(t.notes)}</div></details>${backlinksMarkup(t.id)}`}</section></div>`;
}
function scheduleHubReview(t){
 const next=nextReview(t),kind=next?.date?next.kind:'base';
 const occupied=new Set(state.blocks.filter(b=>!b.archived&&!b.done&&b.date>=today()&&(b.slotSubject||topic(b.topic)?.subject)===t.subject).map(b=>b.date));
 let date=today();for(let i=0;i<366&&occupied.has(date);i++)date=addDays(date,1);
 state.blocks.push({id:uid(),topic:t.id,date,shift:'Manhã',minutes:25,done:false,detached:true,cycleReason:'review',reviewKind:kind});
 salvarDados();closeTopicHub();render();toast('Revisão adicionada ao cronograma em '+fmt(date)+'.');
}
async function copyBizu(text){
 try{await navigator.clipboard.writeText(text);toast('Bizu copiado.')}
 catch{
  const field=document.createElement('textarea');field.value=text;field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();
  try{document.execCommand('copy');toast('Bizu copiado.')}catch{toast('Não foi possível copiar o bizu.')}finally{field.remove()}
 }
}
function hubAction(action,id){
 const t=topic(hubId);if(!t)return;
 switch(action){
 case 'close':return closeTopicHub();
 case 'tab':hubTab=id;hubEdit='';hubDelete='';videoLoaded=false;break;
 case 'bizu-new':hubEdit='new';break;
 case 'bizu-edit':hubEdit=id;break;
 case 'bizu-cancel':hubEdit='';break;
 case 'bizu-pin':{const b=t.bizus.find(x=>x.id===id);if(b){const pin=!b.pinned;t.bizus.forEach(x=>x.pinned=false);b.pinned=pin}break}
 case 'bizu-copy':return copyBizu(t.bizus.find(x=>x.id===id)?.text||'');
 case 'bizu-delete':if(hubDelete===id){t.bizus=t.bizus.filter(b=>b.id!==id);hubDelete=''}else hubDelete=id;break;
 case 'video-load':videoLoaded=true;break;
 case 'mark-review':recordStudyReview(t,id);break;
 case 'schedule-review':return scheduleHubReview(t);
 default:return;
 }
 salvarDados();renderTopicHub();render();
}
document.addEventListener('click',e=>{
 const action=e.target.closest('[data-hub-action]');
 if(action){e.preventDefault();hubAction(action.dataset.hubAction,action.dataset.id);return}
 const card=e.target.closest('[data-open-topic]');
 if(card&&!e.target.closest('button,a,input,select,textarea'))openTopicHub(card.dataset.openTopic);
});
document.addEventListener('submit',e=>{
 const form=e.target,kind=form.dataset?.hubForm,t=topic(hubId);if(!kind||!t)return;
 e.preventDefault();const fd=new FormData(form);
 if(kind==='bizu'){
  const text=String(fd.get('text')||'').trim();if(!text)return toast('Escreva o bizu.');
  if(hubEdit==='new')t.bizus.push({id:uid(),text,pinned:false});
  else{const b=t.bizus.find(x=>x.id===hubEdit);if(b)b.text=text}
  hubEdit='';
 }else if(kind==='questions'){
  const total=Number(fd.get('total')),correct=Number(fd.get('correct'));
  if(!Number.isInteger(total)||!Number.isInteger(correct)||total<1||correct<0||correct>total)return toast('Confira questões e acertos.');
  t.total+=total;t.correct+=correct;toast('Questões registradas.');
 }
 salvarDados();renderTopicHub();render();
});
document.addEventListener('input',e=>{
 const field=e.target.dataset?.hubField,t=topic(hubId);if(!t)return;
 if(field==='notes')t.notes=e.target.value;
 else if(field==='video-note')t.video.note=e.target.value;
 else return;
 salvarDados();
 if(field==='notes'){
  const preview=$('#hubNotePreview');if(preview)preview.innerHTML=renderWikiMarkdown(t.notes);
  const panel=$('#hubBacklinks');if(panel)panel.outerHTML=backlinksMarkup(t.id);
 }
});
document.addEventListener('change',e=>{
 const el=e.target,field=el.dataset?.hubField,t=topic(hubId);if(!t||!field)return;
 if(field==='status'){if(el.value==='Dominado'&&t.status!=='Dominado')recordStudyReview(t,'base');t.status=el.value}
 if(field==='mastery')t.mastery=clamp(el.value,0,100);
 if(field==='video-watched')t.video.watched=el.checked;
 if(field==='video-minute')t.video.minute=Math.floor(clamp(el.value,0,100000));
 if(field==='video-url'){
  if(el.value.trim()&&!safeVideoUrl(el.value.trim())){el.value=t.video.url;return toast('Informe uma URL HTTP ou HTTPS válida.')}
  t.video.url=el.value.trim();videoLoaded=false;
 }
 if(field==='notes'||field==='video-note')return;
 salvarDados();renderTopicHub();render();
});
$('#topicDrawer').addEventListener('close',()=>{hubId='';render()});
