// Servidor opcional sem dependências. A chave Gemini permanece no servidor.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const port = Number(process.env.PORT || 3000);
// Railway injeta PORT e precisa de um listener acessível pelo proxy.
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const publicServer = host !== '127.0.0.1' && host !== 'localhost';
function authorized(req) {
 const expected = process.env.AI_ACCESS_TOKEN;
 if (!expected) return !publicServer;
 const supplied = (req.headers.authorization || '').replace(/^Bearer /, '');
 const a = Buffer.from(supplied), b = Buffer.from(expected);
 return a.length === b.length && timingSafeEqual(a,b);
}
const assets = {'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/topic-hub.js':['topic-hub.js','text/javascript; charset=utf-8']};
function json(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(data));
}
async function readJson(req){
 let body='';
 for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>64000)throw Error('too large')}
 return JSON.parse(body);
}
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/health' && req.method==='GET')return json(res,200,{status:'ok'});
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
 // Ponto de extensão para futura persistência autenticada em MySQL.
 if(pathname==='/api/salvar')return json(res,501,{error:'Persistência remota ainda não configurada.'});
 const asset=assets[pathname];
 if(req.method!=='GET'||!asset){res.writeHead(404);return res.end('Não encontrado.')}
 fs.readFile(path.join(__dirname,asset[0]),(err,data)=>{
  if(err){res.writeHead(500);return res.end('Erro ao carregar arquivo.')}
  res.writeHead(200,{'Content-Type':asset[1],'X-Content-Type-Options':'nosniff'});res.end(data);
 });
});
server.listen(port,host,()=>console.log(`Atlas disponível em http://${host}:${port}`));
