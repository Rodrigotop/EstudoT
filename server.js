// Servidor do Atlas. A chave Gemini e as credenciais MySQL permanecem no servidor.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { timingSafeEqual, randomBytes, createHash, scrypt } = require('node:crypto');
const { promisify } = require('node:util');
const mysql = require('mysql2/promise');
const scryptAsync=promisify(scrypt),sessionCookie='atlas_session',sessionDurationMs=30*24*60*60*1000;
const port = Number(process.env.PORT || 3000);
// Railway injeta PORT e precisa de um listener acessível pelo proxy.
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const publicServer = host !== '127.0.0.1' && host !== 'localhost';
const dbConfigured = !!(process.env.MYSQL_URL || (process.env.MYSQLHOST && process.env.MYSQLUSER && process.env.MYSQLDATABASE));
// O MySQL 8+ exige allowPublicKeyRetrieval sem TLS; no Railway o tráfego usa a rede privada.
const dbConfig = {allowPublicKeyRetrieval:true,...(process.env.MYSQL_URL ? {uri:process.env.MYSQL_URL} : {
 host:process.env.MYSQLHOST,port:Number(process.env.MYSQLPORT||3306),user:process.env.MYSQLUSER,
 password:process.env.MYSQLPASSWORD,database:process.env.MYSQLDATABASE
})};
const dbPool = dbConfigured ? mysql.createPool({...dbConfig,waitForConnections:true,connectionLimit:10,queueLimit:0}) : null;
// Cria as tabelas de schema.sql ao iniciar; o script pode rodar várias vezes sem apagar dados.
async function applySchema(){
 const connection=await mysql.createConnection({...dbConfig,multipleStatements:true});
 try{await connection.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'))}
 finally{await connection.end()}
}
function initDatabase(){
 applySchema().then(()=>console.log('MySQL conectado; tabelas prontas.')).catch(e=>{
  console.error('Falha ao preparar o MySQL, nova tentativa em 5 s:',e.code||e.message);
  setTimeout(initDatabase,5000);
 });
}
if(dbConfigured)initDatabase();
function authorized(req) {
 const expected=process.env.AI_ACCESS_TOKEN;
 if(!expected)return !publicServer;
 const supplied=(req.headers.authorization||'').replace(/^Bearer /,'');
 const a=Buffer.from(supplied),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
function sameOrigin(req){
 const value=req.headers.origin;if(!value)return false;
 try{const origin=new URL(value);return ['http:','https:'].includes(origin.protocol)&&origin.host===req.headers.host}catch{return false}
}
function limitedAuth(req){
 const now=Date.now(),key=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim(),old=authAttempts.get(key);
 if(!old||now-old.start>60000){authAttempts.set(key,{start:now,count:1});return false}
 old.count++;return old.count>12;
}
const authAttempts=new Map();
function cookieValue(req,name){
 for(const part of (req.headers.cookie||'').split(';')){const i=part.indexOf('=');if(i>=0&&part.slice(0,i).trim()===name)return part.slice(i+1).trim()}
 return '';
}
function digest(value){return createHash('sha256').update(value).digest()}
function setSessionCookie(req,res,token,maxAge){
 const secure=process.env.NODE_ENV==='production'||req.headers['x-forwarded-proto']==='https';
 res.setHeader('Set-Cookie',`${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure?'; Secure':''}`);
}
async function sessionUser(req){
 const token=cookieValue(req,sessionCookie);if(!token)return null;
 const [rows]=await dbPool.execute('SELECT u.id,u.email,u.display_name FROM auth_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP() AND u.login_enabled=1 LIMIT 1',[digest(token)]);
 return rows[0]||null;
}
async function createLoginSession(req,res,userId){
 const token=randomBytes(32).toString('base64url'),expiresAt=new Date(Date.now()+sessionDurationMs);
 await dbPool.execute('INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)',[digest(token),userId,expiresAt]);
 setSessionCookie(req,res,token,Math.floor(sessionDurationMs/1000));
}
async function hashPassword(password){
 const salt=randomBytes(16).toString('base64url'),key=await scryptAsync(password,salt,64);
 return `scrypt$${salt}$${key.toString('base64url')}`;
}
async function verifyPassword(password,stored){
 const [kind,salt,encoded]=String(stored||'').split('$');if(kind!=='scrypt'||!salt||!encoded)return false;
 const expected=Buffer.from(encoded,'base64url'),actual=await scryptAsync(password,salt,expected.length);
 return expected.length===actual.length&&timingSafeEqual(expected,actual);
}
const assets = {'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/topic-hub.js':['topic-hub.js','text/javascript; charset=utf-8'],'/pdfs.js':['pdfs.js','text/javascript; charset=utf-8']};
function json(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(data));
}
async function readJson(req,maxBytes=5*1024*1024){
 let body='';
 for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>maxBytes)throw Error('too large')}
 return JSON.parse(body);
}
const pdfMaxBytes=10*1024*1024,pdfQuotaBytes=200*1024*1024;
// Consome o corpo inteiro, mas só guarda até o limite, para conseguir responder 413.
async function readBinary(req,maxBytes){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size<=maxBytes)chunks.push(chunk)}
 if(size>maxBytes)throw Error('too large');
 return Buffer.concat(chunks);
}
async function handleFiles(req,res,url,id){
 if(!dbConfigured)return json(res,503,{error:'Banco MySQL indisponível.'});
 const topicId=String(url.searchParams.get('topic')||'').slice(0,64);
 try{
  const user=await sessionUser(req);if(!user)return json(res,401,{error:'Entre na sua conta.'});
  if(req.method!=='GET'&&!sameOrigin(req))return json(res,403,{error:'Origem inválida.'});
  if(!id&&req.method==='GET'){
   const [files]=await dbPool.execute('SELECT id,name,size FROM topic_files WHERE user_id=? AND topic_id=? ORDER BY id DESC',[user.id,topicId]);
   return json(res,200,{files});
  }
  if(!id&&req.method==='POST'){
   const name=String(url.searchParams.get('name')||'').replace(/[\u0000-\u001f\u007f/\\]/g,'').trim().slice(-200);
   const data=await readBinary(req,pdfMaxBytes);
   if(!topicId)return json(res,400,{error:'Assunto não informado.'});
   if(!/\.pdf$/i.test(name)||data.subarray(0,5).toString('latin1')!=='%PDF-')return json(res,400,{error:'Só é possível anexar arquivos PDF.'});
   const [[usage]]=await dbPool.execute('SELECT COALESCE(SUM(size),0) AS total FROM topic_files WHERE user_id=?',[user.id]);
   if(Number(usage.total)+data.length>pdfQuotaBytes)return json(res,413,{error:'Sua conta atingiu o limite de 200 MB em PDFs.'});
   const [result]=await dbPool.execute('INSERT INTO topic_files (user_id,topic_id,name,size,data) VALUES (?,?,?,?,?)',[user.id,topicId,name,data.length,data]);
   return json(res,200,{id:result.insertId});
  }
  if(id&&req.method==='GET'){
   const [rows]=await dbPool.execute('SELECT name,data FROM topic_files WHERE id=? AND user_id=?',[id,user.id]);
   if(!rows.length)return json(res,404,{error:'Arquivo não encontrado.'});
   const encoded=encodeURIComponent(rows[0].name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
   res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':rows[0].data.length,'Content-Disposition':`inline; filename="material.pdf"; filename*=UTF-8''${encoded}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
   return res.end(rows[0].data);
  }
  if(id&&req.method==='DELETE'){
   const [result]=await dbPool.execute('DELETE FROM topic_files WHERE id=? AND user_id=?',[id,user.id]);
   if(!result.affectedRows)return json(res,404,{error:'Arquivo não encontrado.'});
   return json(res,200,{ok:true});
  }
  if(!id&&req.method==='DELETE'&&topicId){
   await dbPool.execute('DELETE FROM topic_files WHERE user_id=? AND topic_id=?',[user.id,topicId]);
   return json(res,200,{ok:true});
  }
  return json(res,405,{error:'Método não permitido.'});
 }catch(e){
  if(e.message==='too large')return json(res,413,{error:'O arquivo passa de 10 MB.'});
  console.error('Falha nos PDFs:',e.code||e.message);
  return json(res,500,{error:'Não foi possível acessar os PDFs.'});
 }
}
async function readStudyRow(userId){
 const [rows]=await dbPool.execute('SELECT payload, revision, updated_at FROM user_study_state WHERE user_id=?',[userId]);
 if(!rows.length)return {payload:null,revision:0,updatedAt:null};
 let payload=rows[0].payload;
 if(typeof payload==='string'&&payload)payload=JSON.parse(payload);
 return {payload:payload||null,revision:Number(rows[0].revision)||0,updatedAt:rows[0].updated_at||null};
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),pathname=url.pathname;
 const fileRoute=pathname.match(/^\/api\/files(?:\/(\d{1,15}))?$/);
 if(fileRoute)return handleFiles(req,res,url,fileRoute[1]?Number(fileRoute[1]):0);
 if(pathname==='/health' && req.method==='GET')return json(res,200,{status:'ok'});
 if((pathname==='/api/auth/register'||pathname==='/api/auth/login')&&req.method==='POST'){
  if(!dbConfigured)return json(res,503,{error:'Banco MySQL indisponível.'});
  if(!sameOrigin(req))return json(res,403,{error:'Origem inválida.'});
  if(limitedAuth(req))return json(res,429,{error:'Muitas tentativas. Aguarde um minuto e tente novamente.'});
  try{
   const input=await readJson(req,16000),email=String(input.email||'').trim().toLowerCase(),password=String(input.password||'');
   if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json(res,400,{error:'Informe um email válido.'});
   if(password.length<10||password.length>256)return json(res,400,{error:'A senha precisa ter entre 10 e 256 caracteres.'});
   let user;
   if(pathname.endsWith('/register')){
    const name=String(input.displayName||'').trim().slice(0,100)||email.split('@')[0],passwordHash=await hashPassword(password);
    const [result]=await dbPool.execute('INSERT INTO app_users (email,password_hash,display_name,login_enabled) VALUES (?,?,?,1)',[email,passwordHash,name]);
    user={id:result.insertId,email,display_name:name};
   }else{
    const [rows]=await dbPool.execute('SELECT id,email,password_hash,display_name FROM app_users WHERE email=? AND login_enabled=1 LIMIT 1',[email]);
    if(!rows.length||!await verifyPassword(password,rows[0].password_hash))return json(res,401,{error:'Email ou senha incorretos.'});
    user=rows[0];
   }
   await createLoginSession(req,res,user.id);
   return json(res,200,{user:{id:user.id,email:user.email,displayName:user.display_name}});
  }catch(e){
   if(e.code==='ER_DUP_ENTRY')return json(res,409,{error:'Já existe uma conta com esse email.'});
   if(e.message==='too large')return json(res,413,{error:'Dados de cadastro muito grandes.'});
   return json(res,400,{error:'Não foi possível criar a conta ou entrar.'});
  }
 }
 if(pathname==='/api/auth/me'&&req.method==='GET'){
  if(!dbConfigured)return json(res,503,{error:'Banco MySQL indisponível.'});
  try{const user=await sessionUser(req);if(!user)return json(res,401,{error:'Entre na sua conta.'});return json(res,200,{user:{id:user.id,email:user.email,displayName:user.display_name}})}
  catch{return json(res,503,{error:'Não foi possível verificar a sessão.'})}
 }
 if(pathname==='/api/auth/logout'&&req.method==='POST'){
  if(!sameOrigin(req))return json(res,403,{error:'Origem inválida.'});
  try{const token=cookieValue(req,sessionCookie);if(token&&dbConfigured)await dbPool.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE token_hash=? AND revoked_at IS NULL',[digest(token)])}
  catch{return json(res,503,{error:'Não foi possível encerrar a sessão.'})}
  setSessionCookie(req,res,'',0);return json(res,200,{ok:true});
 }
 if(pathname==='/api/study'&&(req.method==='GET'||req.method==='PUT')){
  if(!dbConfigured)return json(res,503,{error:'Configure MYSQL_URL ou as variáveis MYSQL* no servidor.'});
  let user;try{user=await sessionUser(req)}catch{return json(res,503,{error:'Não foi possível consultar sua conta no MySQL.'})}
  if(!user)return json(res,401,{error:'Entre na sua conta.'});
  if(req.method==='PUT'&&!sameOrigin(req))return json(res,403,{error:'Origem inválida.'});
  try{
   if(req.method==='GET'){
    await dbPool.execute('INSERT IGNORE INTO user_study_state (user_id,payload,revision) VALUES (?,NULL,0)',[user.id]);
    return json(res,200,await readStudyRow(user.id));
   }
   const input=await readJson(req),payload=input.payload,revision=Number(input.revision);
   if(!Number.isSafeInteger(revision)||revision<0)return json(res,400,{error:'Revisão inválida.'});
   if(!payload||payload.version!==1||!['subjects','topics','sessions','blocks'].every(k=>Array.isArray(payload[k])))return json(res,400,{error:'Formato de dados inválido.'});
   await dbPool.execute('INSERT IGNORE INTO user_study_state (user_id,payload,revision) VALUES (?,NULL,0)',[user.id]);
   const [result]=await dbPool.execute('UPDATE user_study_state SET payload=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND revision=?',[JSON.stringify(payload),user.id,revision]);
   if(result.affectedRows!==1){const current=await readStudyRow(user.id);return json(res,409,{error:'Os dados mudaram em outra sessão. Recarregue antes de salvar.',revision:current.revision,updatedAt:current.updatedAt})}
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
