const test=require("node:test"),assert=require("node:assert/strict"),F=require("../folha.js"),fs=require("node:fs"),crypto=require("node:crypto");
const rows=[["PESSOA TESTE",10000,2000,8000,"CARGO","UNIDADE",40],["PESSOA TESTE",null,null,0,"","",null],["OUTRO",22000,5000,16999,"","",null]],key="2026-11",city="mendonca";
const meta={file:key+".json",sha256:"a".repeat(64),source:F.source(city,key),sourceSha256:"b".repeat(64),checkedAt:"2026-12-21T12:00:00Z",captureMethod:"api-http",reference:"Folha Mensal - Novembro",...F.stats(rows)};
const pack={schema:1,city,entity:"1",key,source:meta.source,sourceSha256:meta.sourceSha256,checkedAt:meta.checkedAt,captureMethod:meta.captureMethod,reference:meta.reference,rows};
test("campos ausentes não viram zero e registros não são pessoas",()=>{assert.deepEqual(F.stats(rows),{count:3,names:2,gross:32000,discount:7000,net:24999,missing:[1,1,0],positive:2,mismatch:1})});
test("manifesto confirma escopo, referência, centavos e totais",()=>{const m={schema:1,city,entity:"1",months:{[key]:meta}};assert.equal(F.validateManifest(m,city),m);assert.equal(F.validatePack(pack,city,key,meta),pack);assert.throws(()=>F.validateManifest({...m,entity:"2"},city));assert.throws(()=>F.validatePack({...pack,rows:[...rows.slice(0,2),["OUTRO",1,2,3,"","",null]]},city,key,meta));assert.throws(()=>F.validatePack({...pack,rows:rows.map(r=>[...r,"CPF"])},city,key,meta));assert.match(F.source("jose-bonifacio",key),/Empresa=2&/);});
test("comparação considera apenas meses em comum",()=>{const a={months:{"2026-01":meta,"2026-11":meta,"2025-11":meta}},b={months:{"2026-11":meta,"2026-10":meta}};assert.deepEqual(F.compare(a,b,"2026").keys,["2026-11"]);assert.deepEqual(F.compare(a,b,"2025").keys,[])});
test("faixa de valores em centavos com formato brasileiro",()=>{assert.equal(F.amount("500.000,00"),50000000);assert.equal(F.amount("1500,50"),150050);assert.equal(F.amount(""),null);assert(Number.isNaN(F.amount("1e4")))});
test("arquivos reais de folha mantêm integridade e esquema",()=>{for(const c of Object.keys(F.configs)){const dir="updates/folha/"+c+"/";if(!fs.existsSync(dir+"manifest.json"))continue;const a=F.validateManifest(JSON.parse(fs.readFileSync(dir+"manifest.json")),c);for(const [k,m] of Object.entries(a.months)){const buf=fs.readFileSync(dir+m.file);assert.equal(crypto.createHash("sha256").update(buf).digest("hex"),m.sha256);F.validatePack(JSON.parse(buf),c,k,m)}}});
const row=(name,gross,role="CARGO")=>[name,gross,0,gross,role,"",40];
test("variações: pares unívocos, competência consecutiva, mínimos e exclusões",()=>{
 const a=[row("Á TESTE",100000),row("B",300000),row("B",1000),row("C",0),row("D",500000),row("E",100000),row("G",100000)];
 const b=[row("A TESTE",250000),row("B",400000),row("C",200000),row("D",300000),row("E",120000),row("F",500000),row("G",100000)];
 const v=F.variations(a,b);assert.deepEqual(v.out.map(x=>[x.name,x.delta]),[["D",-200000],["A TESTE",150000]]);
 assert.deepEqual(v.skipped,{absent:1,ambiguous:1,incomplete:1,eligible:4});
 assert.equal(F.variations(a,b,0,0).out.length,3);assert.equal(F.previousKey("2026-01"),"2025-12");assert.equal(F.previousKey("2026-11"),"2026-10");
});
test("coincidências nominais: positivas em ambos os municípios, sem somar vínculos",()=>{
 const x=F.crossNames([row("Á NOME",100000),row("A NOME",200000),row("SEM",0),row("OUTRO",300000)],[row("a nome",300000),row("SEM",100000),row("OUTRO",null)]);
 assert.equal(x.length,1);assert.equal(x[0].name,"A NOME");assert.equal(x[0].a.length,2);assert.equal(x[0].b.length,1);assert.equal(x[0].countA,2)
});
test("distribuição preserva registros positivos, limites de faixa e ausência",()=>{
 const d=F.payDistribution([row("A",200000),row("B",400000),row("C",800000),row("D",1500000),row("E",1600000),row("F",0),row("G",null)]);
 assert.equal(d.n,5);assert.equal(d.median,800000);assert.equal(d.p90,1600000);assert.deepEqual(d.buckets.map(b=>b.count),[1,1,1,1,1]);assert.equal(d.roles[0].count,5);
 assert.equal(F.payDistribution([]).median,null)
});
test("comparação interanual não imputa meses ausentes",()=>{
 const m={months:{"2026-01":meta,"2026-02":meta,"2025-02":meta,"2025-03":meta,"2024-01":meta}};
 assert.deepEqual(F.yearComparison(m,2026).map(x=>[x.previous,x.key]),[["2025-02","2026-02"]]);assert.deepEqual(F.yearComparison(m,2025),[])
});

test("busca regional filtra nome e faixa sem converter ausentes em zero",()=>{
 const a=[{city:"mendonca",key:"2026-11",rows:[row("Á NOME",200000),row("A NOME",null),row("A NOME FILHO",300000)]},{city:"sales",key:"2026-10",rows:[row("A NOME",300000)]}];
 assert.equal(F.regionalSearch(a,"a nome",null,null,true).length,3);
 assert.equal(F.regionalSearch(a,"a nome",200000,300000,true).length,2);
 assert.equal(F.regionalSearch(a,"a nome",0,0).length,0);
 assert.equal(F.regionalSearch(a,"",300000,null).length,2)
});
test("cruzamento regional conta municípios distintos na mesma competência",()=>{
 const a=[{city:"mendonca",key:"2026-11",rows:[row("Á NOME",200000),row("Á NOME",500000),row("SÓ",100)]},{city:"sales",key:"2026-11",rows:[row("A NOME",300000),row("SÓ",0)]},{city:"jose-bonifacio",key:"2026-10",rows:[row("A NOME",300000),row("SÓ",100)]}];
 const g=F.regionalCross(a);assert.equal(g.length,1);assert.equal(g[0].cities.size,2);assert.equal(g[0].hits.length,3);assert.equal(g[0].key,"2026-11")
});

test("rastreio nominal exige nome completo, restringe pessoa física e Prefeitura e não projeta CPF",()=>{
 assert.equal(F.traceName("  Á Nome  "),"A NOME");assert.equal(F.traceName("Á"),"");assert.equal(F.traceName("111.222.333-44"),"");
 const base={ano:2026,mesNum:1,orgao:"PREFEITURA MUNICIPAL",fornecedor:"Á Nome",empenho:"001-2026",fornecedorId:"CPF - PESSOA FÍSICA - 11122233344",data:"01/01/2026",evento:"Valor Pago",valor:15};
 const out=F.traceProject("tcesp","mendonca","2026-01",[base,{...base,fornecedorId:"CNPJ - PESSOA JURÍDICA - 12345678901234"},{...base,orgao:"CÂMARA MUNICIPAL"},{...base,fornecedor:"A NOME FILHO"},{...base,mesNum:2}],"A NOME");
 assert.equal(out.length,1);assert.equal(out[0].value,1500);assert.equal(out[0].reference,"1");assert.equal(out[0].date,"2026-01-01");assert(!JSON.stringify(out).includes("11122233344"));assert(!("fornecedorId" in out[0]))
});
test("rastreio cruzado exige mesmo nome, município, exercício e número; fases não são somadas",()=>{
 const d={kind:"diarias",city:"mendonca",key:"2026-01",name:"Á Nome",reference:"1",date:"2026-01-01",gross:100,discount:10,net:90};
 const t={kind:"tcesp",city:"mendonca",key:"2026-02",name:"A Nome",reference:"1",date:"2026-02-01",value:100};
 const all=F.traceJoin([d,t,{...t,city:"sales"},{...t,key:"2025-01",date:"2025-01-01"},{...t,name:"OUTRA PESSOA"},{...t,kind:"folha"}]);
 assert.equal(all.filter(x=>x.candidate).length,2);assert.equal(all.length,6);assert.equal(all.find(x=>x.kind==="diarias").net,90)
});
test("manifesto de despesas para rastreio exige município, competência, hash, contagens",()=>{
 const k="2026-01",m={schema:1,municipio:"mendonca",months:{[k]:{file:k+".json",sha256:"a".repeat(64),checkedAt:"2026-12-21",despesas:{count:2,totalCents:123},receitas:{count:1,totalCents:100}}}};
 assert.equal(F.validateTraceManifest(m,"mendonca"),m);assert.throws(()=>F.validateTraceManifest(m,"sales"));assert.throws(()=>F.validateTraceManifest({...m,months:{[k]:{...m.months[k],file:"../secret"}}},"mendonca"))
});

const Core=require("../data-core.js");
const mc={payMin:50000,payPct:30,dailyMin:3,corpMin:1000000,sharePct:30};
const mk="2026-11",mks=F.monitorKeys(mk);
test("monitor: calendário consecutivo atravessa exercício sem inventar meses",()=>assert.deepEqual(F.monitorKeys("2026-01"),["2026-01","2025-12","2025-11","2025-10"]));
test("monitor: aumento de folha apenas com par nominal único, proventos e direção positiva",()=>{
 const src={folha:new Map([[mks[1],[row("Á NOME",100000),row("OUTRO NOME",300000),row("DUPLO NOME",100),row("DUPLO NOME",200)]],[mk,[row("A NOME",200000),row("OUTRO NOME",100000),row("DUPLO NOME",300000),row("ENTRANTE NOME",400000)]]]),diarias:new Map(),tcesp:new Map()};
 const r=F.monitorEvaluate(city,mk,src,mc,Core.companyId);assert.equal(r.signals.length,1);assert.equal(r.signals[0].rule,"payroll");assert.equal(r.signals[0].delta,100000);assert.equal(r.signals[0].observations.length,2);assert.equal(r.evaluation.filter(x=>x.available).length,1)
});
test("monitor: diárias contam referências distintas e mediana dos três meses verificados",()=>{
 const d=(k,emp,name="A NOME",gross=100)=>({name,emp,date:k+"-01",gross,cancelled:0});
 const src={folha:new Map(),diarias:new Map(mks.map((k,i)=>[k,i?[d(k,"1")]:[d(k,"1"),d(k,"1"),d(k,"2"),d(k,"3"),d(k,"4","FOLHA DE DIARIAS"),d(k,"5","A NOME",0)]])),tcesp:new Map()};
 const r=F.monitorEvaluate(city,mk,src,mc,Core.companyId);assert.equal(r.signals.length,1);assert.deepEqual(r.signals[0].base,[1,1,1]);assert.equal(r.signals[0].current,3);assert.equal(r.signals[0].observations.length,7);
 src.diarias.delete(mks[3]);assert.equal(F.monitorEvaluate(city,mk,src,mc,Core.companyId).signals.length,0)
});
const corp=(k,v,id="10558895000138",extra={})=>({ano:+k.slice(0,4),mesNum:+k.slice(5),orgao:"PREFEITURA MUNICIPAL",evento:"Valor Pago",empenho:"1",fornecedorId:"CNPJ - PESSOA JURÍDICA - "+id,fornecedor:"EMPRESA TESTE",valor:v,data:k+"-01",...extra});
test("monitor: concentração e salto usam pagamentos positivos de CNPJ válido; estornos separados",()=>{
 const src={folha:new Map(),diarias:new Map(),tcesp:new Map(mks.map((k,i)=>[k,[corp(k,i?1000:20000),corp(k,5000,"10558895001100"),corp(k,-1000),corp(k,100000,"", {fornecedorId:"CPF - PESSOA FÍSICA - 11122233344"}),corp(k,100000,"10558895000138",{orgao:"CÂMARA MUNICIPAL"}),corp(k,100000,"10558895000138",{evento:"Valor Liquidado"})]]))};
 const r=F.monitorEvaluate(city,mk,src,mc,Core.companyId),share=r.signals.find(s=>s.rule==="share"),jump=r.signals.find(s=>s.rule==="jump");
 assert.equal(r.signals.length,2);assert.equal(share.denominator,2500000);assert.equal(share.ratio,80);assert.equal(jump.delta,1900000);assert.deepEqual(jump.base,[100000,100000,100000]);assert(share.observations.some(x=>x.value===-100000));assert(!JSON.stringify(r).includes("11122233344"));
 src.tcesp.delete(mks[3]);assert.deepEqual(F.monitorEvaluate(city,mk,src,mc,Core.companyId).signals.map(s=>s.rule),["share"])
});
test("monitor: mediana zero não vira percentual infinito; denominador vazio não avalia concentração",()=>{
 const src={folha:new Map(),diarias:new Map(),tcesp:new Map(mks.map((k,i)=>[k,i?[]:[corp(k,20000)]]))};
 assert.deepEqual(F.monitorEvaluate(city,mk,src,mc,Core.companyId).signals.map(s=>s.rule),["share"]);
 src.tcesp.set(mk,[corp(mk,-20)]);const r=F.monitorEvaluate(city,mk,src,mc,Core.companyId);assert.equal(r.signals.length,0);assert.equal(r.evaluation.find(x=>x.rule==="share").available,false)
});
test("movimentação separa ausências, lacunas, nomes múltiplos e base zero",()=>{
 const a=[["São",0],["SO ANTES",130],["A",null],["B",50],["B",20],["C",200],["D",30]];
 const b=[[" SAO ",100],["SO DEPOIS",50],["A",0],["B",55],["C",100],["D",30]];
 const {items,summary}=F.payrollMovement(a,b);
 assert.deepEqual(summary.map(s=>s.names),[1,1,1,1,1,1,1]);
 const get=n=>items.find(x=>x.name===n);
 assert.equal(get("SAO").rate,null);
 assert.equal(get("SAO").delta,100);
 assert.equal(get("C").rate,-.5);
 for(const name of ["A","B","SO ANTES","SO DEPOIS"])assert.equal(get(name).delta,null)
});
test("movimentação reconcilia linhas, valores publicados e omissões em cada competência",()=>{
 for(const c of Object.keys(F.configs)){
  const dir="updates/folha/"+c+"/";
  if(!fs.existsSync(dir+"manifest.json"))continue;
  const catalog=JSON.parse(fs.readFileSync(dir+"manifest.json")).months;
  const keys=Object.keys(catalog).sort();
  for(let i=1;i<keys.length;i++){
   const pair=keys.slice(i-1,i+1);
   const {summary}=F.payrollMovement(...pair.map(k=>JSON.parse(fs.readFileSync(dir+catalog[k].file)).rows));
   pair.forEach((k,j)=>{
    const sum=field=>summary.reduce((v,z)=>v+z[field][j],0);
    assert.equal(sum("lines"),catalog[k].count);
    assert.equal(sum("gross"),catalog[k].gross);
    assert.equal(sum("missing"),catalog[k].missing[0])
   })
  }
 }
});
