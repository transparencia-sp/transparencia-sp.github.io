const assert=require('node:assert/strict');
const {dailyHistory,validate,totals}=require('../diarias.js');
const row=(name,date,gross,cancelled=0)=>({name,date,gross,cancelled});
const pack=(...rows)=>({rows,checkedAt:'2026-03-01T04:00:00Z'});
const sample={years:{
 2025:pack(row('João','2025-01-22',125,25),row('JOÃO','2025-12-01',30)),
 2026:pack(row(' JOAO ','2026-02-20',10,10),row('Folha de diárias','2026-02-10',50),row('','2026-03-01',100))
}};
const common=dailyHistory(sample);
assert.equal(common.end,2);
assert.equal(common.list.length,2);
assert.deepEqual(common.list[0].annual,{2025:100,2026:0});
assert.equal(common.list[1].type,'Rubrica coletiva');
assert.equal(common.list[1].annual[2025],undefined);
assert.equal(dailyHistory(sample,false).list.length,3);
for(const city of ['mendonca','jose-bonifacio']){
 const data=validate(require('../updates/diarias/'+city+'.json'),city);
 for(const mode of [true,false]){
  const {end,list,years}=dailyHistory(data,mode);
  for(const y of years){
   const records=data.years[y].rows.filter(r=>Number(r.date.slice(5,7))<=end);
   assert.equal(list.reduce((s,g)=>s+(g.annual[y]??0),0),totals(records).net);
   assert.equal(list.flatMap(g=>g.rows).filter(r=>r.date.startsWith(y)).length,records.length);
  }
 }
}

const {collectiveRows,collectiveRequest}=require('../diarias.js');
const entry=(date,emp,org,unit)=>({...row('Folha de diárias',date,500,100),emp,org,unit});
const municipality={years:{
 2025:pack(entry("2025-12-12","41","Ensino","Fundamental"),row("Maria","2025-02-03",1000)),
 2026:pack(entry("2026-02-12","41","Saúde","Fundo"),entry("2026-02-12","41","Saúde","Fundo"),entry("2026-01-11","50","Ensino","Infantil"))
}};
const selected=collectiveRows(municipality);
assert.equal(selected.length,4);
assert.equal(totals(selected).net,1600);
assert.equal(collectiveRows(municipality,"2025","Saúde").length,0);
assert.equal(collectiveRows(municipality,"","Ensino","Infantil").length,1);
const request=collectiveRequest("Teste",selected);
assert.equal(request.match(/empenhos 41\./g).length,2);
assert.ok(request.includes("2025 · Ensino · Fundamental"));
assert.ok(!request.includes("Maria"));
assert.equal(collectiveRows({years:{}}).length,0);
