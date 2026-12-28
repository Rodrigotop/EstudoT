// Servidor do Atlas. A chave Gemini e as credenciais MySQL permanecem no servidor.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const mysql = require('mysql2/promise');
const port = Number(process.env.PORT || 3000);
// Railway injeta PORT e precisa de um listener acessível pelo proxy.
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const publicServer = host !== '127.0.0.1' && host !== 'localhost';
const dbConfigured = !!(process.env.MYSQL_URL || (process.env.MYSQLHOST && process.env.MYSQLUSER && process.env.MYSQLDATABASE));
const studyUserId = Number(process.env.STUDY_USER_ID || 1);
const dbPool = dbConfigured ? mysql.createPool(process.env.MYSQL_URL || {
 host:process.env.MYSQLHOST,port:Number(process.env.MYSQLPORT||3306),user:process.env.MYSQLUSER,
 password:process.env.MYSQLPASSWORD,database:process.env.MYSQLDATABASE,waitForConnections:true,
 connectionLimit:10,queueLimit:0
}) : null;
function authorized(req) {
 const expected = process.env.AI_ACCESS_TOKEN;
 if (!expected) return !publicServer;
 const supplied = (req.headers.authorization || '').replace(/^Bearer /, '');
 const a = Buffer.from(supplied), b = Buffer.from(expected);
 return a.length === b.length && timingSafeEqual(a,b);
}
function studyAuthorized(req) {
 const expected=process.env.STUDY_ACCESS_TOKEN;
 if(!expected)return !publicServer;
 const supplied=(req.headers.authorization||'').replace(/^Bearer /,'');
 const a=Buffer.from(supplied),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
const assets = {'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/topic-hub.js':['topic-hub.js','text/javascript; charset=utf-8']};
function json(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(data));
}
async function readJson(req,maxBytes=5*1024*1024){
 let body='';
 for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>maxBytes)throw Error('too large')}
 return JSON.parse(body);
}
async function readStudyRow(userId){
 const [rows]=await dbPool.execute('SELECT payload, revision, updated_at FROM user_study_state WHERE user_id=?',[userId]);
 if(!rows.length)return {payload:null,revision:0,updatedAt:null};
 let payload=rows[0].payload;
 if(typeof payload==='string'&&payload)payload=JSON.parse(payload);
 return {payload:payload||null,revision:Number(rows[0].revision)||0,updatedAt:rows[0].updated_at||null};
}
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/health' && req.method==='GET')return json(res,200,{status:'ok'});
 if(pathname==='/api/study'&&(req.method==='GET'||req.method==='PUT')){
  if(!dbConfigured)return json(res,503,{error:'Configure MYSQL_URL ou as variáveis MYSQL* no servidor.'});
  if(!Number.isSafeInteger(studyUserId)||studyUserId<1)return json(res,503,{error:'STUDY_USER_ID precisa ser um inteiro positivo.'});
  if(!studyAuthorized(req))return json(res,401,{error:'Token de sincronização inválido ou não configurado.'});
  if(req.headers.origin){
   try{const origin=new URL(req.headers.origin);if(!['http:','https:'].includes(origin.protocol)||origin.host!==req.headers.host)return json(res,403,{error:'Origem inválida.'})}
   catch{return json(res,403,{error:'Origem inválida.'})}
  }
  try{
   if(req.method==='GET')return json(res,200,await readStudyRow(studyUserId));
   const input=await readJson(req),payload=input.payload,revision=Number(input.revision);
   if(!Number.isSafeInteger(revision)||revision<0)return json(res,400,{error:'Revisão inválida.'});
   if(!payload||payload.version!==1||!['subjects','topics','sessions','blocks'].every(k=>Array.isArray(payload[k])))return json(res,400,{error:'Formato de dados inválido.'});
   await dbPool.execute('INSERT IGNORE INTO user_study_state (user_id,payload,revision) VALUES (?,NULL,0)',[studyUserId]);
   const [result]=await dbPool.execute('UPDATE user_study_state SET payload=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND revision=?',[JSON.stringify(payload),studyUserId,revision]);
   if(result.affectedRows!==1){const current=await readStudyRow(studyUserId);return json(res,409,{error:'Os dados mudaram em outra sessão. Recarregue antes de salvar.',revision:current.revision,updatedAt:current.updatedAt})}
   return json(res,200,{revision:revision+1});
  }catch(e){
   if(e.message==='too large')return json(res,413,{error:'O backup excede 5 MB.'});
   return json(res,400,{error:'Não foi possível ler ou salvar os dados no MySQL.'});
  }
 }
 // Restringe o endpoint de IA à própria origem quando o navegador envia Origin.
 if(pathname==='/api/assist'&&req.method==='POST'){
  if(req.headers.origin){
   try {
    const origin=new URL(req.headers.origin);
    if(!['http:','https:'].includes(origin.protocol)||origin.host!==req.headers.host)return json(res,403,{error:'Origem inválida.'});
   } catch {return json(res,403,{error:'Origem inválida.'})}
  }
  if(!authorized(req))return json(res,401,{error:'Configure AI_ACCESS_TOKEN e informe o token na sessão.'});
  if(!process.env.GEMINI_API_KEY)return json(res,503,{error:'Configure GEMINI_API_KEY no servidor.'});
  try{
   const input=await readJson(req);
   if(typeof input.message!=='string'||!input.message.trim())return json(res,400,{error:'Mensagem inválida.'});
   const model=process.env.GEMINI_MODEL||'gemini-2.5-flash';
   if(!/^[a-zA-Z0-9._-]+$/.test(model))return json(res,500,{error:'Modelo inválido.'});
   const prompt='Você é PrometheAI, tutor de estudos em português. Ajude com clareza, indique incertezas e ofereça exercícios quando solicitado.\n'+
    'Matéria: '+String(input.subject||'').slice(0,120)+'\nAssunto: '+String(input.topic||'').slice(0,160)+
    '\nNotas do estudante:\n'+String(input.notes||'').slice(0,12000)+'\nPergunta:\n'+input.message.slice(0,4000);
   const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}]}),signal:AbortSignal.timeout(30000)
   });
   if(!r.ok)return json(res,502,{error:'Falha no provedor de IA.'});
   const data=await r.json(),answer=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('\n').trim();
   if(!answer)return json(res,502,{error:'Resposta vazia.'});
   return json(res,200,{answer});
  }catch{return json(res,400,{error:'Não foi possível processar a solicitação.'})}
 }
 if(pathname==='/api/salvar')return json(res,410,{error:'Use /api/study para a sincronização autenticada.'});
 const asset=assets[pathname];
 if(req.method!=='GET'||!asset){res.writeHead(404);return res.end('Não encontrado.')}
 fs.readFile(path.join(__dirname,asset[0]),(err,data)=>{
  if(err){res.writeHead(500);return res.end('Erro ao carregar arquivo.')}
  res.writeHead(200,{'Content-Type':asset[1],'X-Content-Type-Options':'nosniff'});res.end(data);
 });
});
server.listen(port,host,()=>console.log(`Atlas disponível em http://${host}:${port}`));
