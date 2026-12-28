// Teste sem dependências. Simula os elementos usados durante a renderização.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const elements = new Map(), storage = new Map(), listeners = {};
function element(selector) {
 if (!elements.has(selector)) elements.set(selector, {
  innerHTML:'', textContent:'', value:'', open:false, offsetWidth:100,
  classList:{add(){},remove(){},toggle(){}},
  style:{setProperty(){}}, addEventListener(){}, querySelectorAll(){return []},
  showModal(){this.open=true}, close(){this.open=false}
 });
 return elements.get(selector);
}
const context = vm.createContext({
 console, Date, Math, Set, Map, JSON, Number, String, Object, Array,
 document:{querySelector:element,addEventListener:(name,fn)=>{listeners[name]=fn}},
 window:{scrollTo(){}},
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 setTimeout:()=>0,clearTimeout(){},setInterval:()=>0
});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8'),context);
const run = code => vm.runInContext(code,context);
assert.match(element('#content').innerHTML,/Visão geral/);
assert.equal(run('state.subjects.length'),3);
for (const [page,needle] of [['curriculum','Matérias e assuntos'],['schedule','Cronograma semanal'],['timer','Timer de foco'],['ranking','Ranking semanal pessoal'],['notes','PrometheAI']]) {
 run(`go('${page}')`);
 assert.ok(element('#content').innerHTML.includes(needle),page+' renderiza');
}
assert.equal(run("esc('<script>')"),'&lt;script&gt;');
run("state.blocks.push({id:'late',topic:'t6',date:addDays(today(),-2),minutes:25,done:false});rollover()");
assert.equal(run("state.blocks.find(b=>b.id==='late').originalDate"),run('addDays(today(),-2)'));
assert.ok(run("state.blocks.find(b=>b.id==='late').date>=today()"));
const before=run('state.sessions.length');
run("state.timer={mode:'focus25',topic:'t1',block:'b1',end:Date.now(),running:true,remaining:0};finishTimer()");
assert.equal(run('state.sessions.length'),before+1);
assert.equal(run("state.blocks.find(b=>b.id==='b1').done"),true);
assert.equal(run('state.timer'),null);
assert.ok(storage.has('atlas-study-v1'));
run("go('curriculum');topicForm('t1')");
assert.equal(element('#modal').open,true);
assert.match(element('#modalContent').innerHTML,/Editar assunto/);
run("closeModal();state.topics[0].notes='# Teste\\n- Regra';go('notes');noteTopic='t1';preview()");
assert.match(element('#notePreview').innerHTML,/Teste/);
assert.match(run("localReply('questões',topic('t1'))"),/Treino ativo/);
run("state.blocks=[];state.plan={enabled:true,start:today(),exam:addDays(today(),14),entries:[{id:'e1',day:(parseDate(today()).getDay()+6)%7,shift:'Tarde',topic:'t1',minutes:30}],skipped:[]};syncPlan()");
const generated=run('state.blocks.length');
assert.ok(generated>=2);
run('syncPlan()');
assert.equal(run('state.blocks.length'),generated,'grade não duplica ocorrências');
assert.equal(run('state.blocks[0].minutes'),30);
assert.equal(run('state.blocks[0].shift'),'Tarde');
run("state.timer={mode:'focusCustom',duration:30,topic:'t1',end:Date.now(),running:true};finishTimer()");
assert.equal(run('state.sessions.at(-1).minutes'),30,'timer registra duração personalizada');
run("go('schedule')");
assert.match(element('#content').innerHTML,/Grade fixa até a prova/);
assert.match(element('#content').innerHTML,/Caderno/);
run("planForm()");
assert.match(element('#modalContent').innerHTML,/Data da prova/);
run("week=monday(today());state.blocks[0].date=addDays(week,8);resetPlanWeek();modalHandler()");
assert.ok(run("state.blocks.some(b=>b.occurrence==='e1@'+today()&&b.date===today())"),'restauração recupera bloco movido');
run("state.blocks=[{id:'a',date:today(),shift:'Manhã',topic:'t1'},{id:'b',date:today(),shift:'Manhã',topic:'t2'}];reorderBlock('a',1)");
assert.equal(run('state.blocks[0].id'),'b','ordenação altera a grade');
console.log('OK: navegação, dados, timer, rollover, notas e grade fixa.');
