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
