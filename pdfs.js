/* PDFs anexados a cada assunto, abaixo do editor. Os arquivos ficam no MySQL, separados por conta. */
'use strict';
const PDF_MAX_BYTES=10*1024*1024;
let pdfCache={userId:null,topicId:'',files:null,error:'',loading:false,sending:false};

function pdfState(){
 const userId=currentUser?.id??null,topicId=noteTopic;
 if(pdfCache.userId!==userId||pdfCache.topicId!==topicId)pdfCache={userId,topicId,files:null,error:'',loading:false,sending:false};
 return pdfCache;
}
const pdfSize=bytes=>bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB';

function pdfList(s){
 if(!currentUser)return '<div class="empty">Entre na sua conta para anexar PDFs.</div>';
 if(s.error)return `<div class="empty">${esc(s.error)} <button type="button" class="link-button" data-pdf-retry>Tentar de novo</button></div>`;
 if(!s.files)return '<div class="empty">Carregando...</div>';
 if(!s.files.length)return '<div class="empty">Nenhum PDF neste assunto ainda.</div>';
 return s.files.map(f=>`<div class="subject-row"><div class="grow"><a class="pdf-name" href="/api/files/${Number(f.id)}" target="_blank" rel="noopener">${esc(f.name)}</a><div class="muted small">${pdfSize(f.size)}</div></div><button type="button" class="link-button" data-pdf-delete="${Number(f.id)}">Excluir</button></div>`).join('');
}
function pdfPanel(){
 const s=pdfState();
 if(currentUser&&!s.files&&!s.loading&&!s.error)setTimeout(loadPdfs,0);
 return `<div class="pdf-area" id="pdfPanel">${pdfPanelBody(s)}</div>`;
}
function pdfPanelBody(s){
 return `<div class="panel-head"><div><h3>PDFs do assunto</h3><p class="muted small">Até 10 MB por arquivo.</p></div>
 ${currentUser?`<label class="secondary pdf-attach">${s.sending?'Enviando...':'Anexar PDF'}<input type="file" id="pdfInput" accept="application/pdf,.pdf" multiple ${s.sending?'disabled':''}></label>`:''}</div>${pdfList(s)}`;
}
function drawPdfPanel(){
 const el=document.querySelector('#pdfPanel');
 if(el)el.innerHTML=pdfPanelBody(pdfState());
}
async function pdfRequest(url,options){
 const response=await fetch(url,options);
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||'Não foi possível concluir a operação.');
 return result;
}
async function loadPdfs(){
 const s=pdfState();
 if(!currentUser||s.loading)return;
 s.loading=true;s.error='';
 try{s.files=(await pdfRequest('/api/files?topic='+encodeURIComponent(s.topicId))).files}
 catch(e){s.error=e.message}
 s.loading=false;drawPdfPanel();
}
async function uploadPdfs(list){
 const s=pdfState();
 if(!currentUser||s.sending||!list.length)return;
 s.sending=true;drawPdfPanel();
 let sent=0,failure='';
 for(const file of list){
  try{
   if(!/\.pdf$/i.test(file.name))throw Error('Só é possível anexar arquivos PDF.');
   if(file.size>PDF_MAX_BYTES)throw Error('O arquivo passa de 10 MB.');
   await pdfRequest('/api/files?topic='+encodeURIComponent(s.topicId)+'&name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
   sent++;
  }catch(e){failure=file.name+': '+e.message}
 }
 s.sending=false;s.files=null;
 await loadPdfs();drawPdfPanel();
 toast(failure||(sent>1?sent+' PDFs anexados.':'PDF anexado.'));
}
async function deletePdf(id){
 const s=pdfState();
 try{await pdfRequest('/api/files/'+id,{method:'DELETE'});s.files=null;await loadPdfs();toast('PDF excluído.')}
 catch(e){toast(e.message)}
}
// Chamado quando um assunto é excluído, para os arquivos não ficarem ocupando o banco.
function deleteTopicPdfs(topicId){
 if(!currentUser)return;
 pdfRequest('/api/files?topic='+encodeURIComponent(topicId),{method:'DELETE'}).catch(()=>toast('Não foi possível excluir os PDFs do assunto.'));
}
document.addEventListener('change',e=>{
 if(e.target.id==='pdfInput')uploadPdfs([...e.target.files]);
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.pdfRetry!==undefined){pdfState().error='';drawPdfPanel();loadPdfs()}
 if(b.dataset.pdfDelete){
  const id=Number(b.dataset.pdfDelete),file=pdfState().files?.find(f=>Number(f.id)===id);
  confirmAction('Excluir PDF','O arquivo "'+(file?.name||'')+'" será apagado da sua conta.',()=>deletePdf(id));
 }
});
