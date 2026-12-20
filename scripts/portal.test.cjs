const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const app=fs.readFileSync("app.js","utf8"),html=fs.readFileSync("index.html","utf8");
test("app parses",()=>assert.doesNotThrow(()=>new vm.Script(app)));
test("unique IDs and registered section targets",()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
 for(const id of ["moduleSelect","qualitySec","batchYears","batchStart","batchEnd","batchStatus","reportBtn","askSec","pricesSec","emendasSec","pncpSec","electoralSec","compareSec"])assert.ok(ids.includes(id),id);
 for(const tab of ["painel","despesas","receitas","gastos","diarias","auditoria","comparar","eleitoral","pncp","emendas","precos","pergunte","qualidade","entenda"])assert.ok(html.includes('data-tab="'+tab+'"'),tab);
});
test("visible header version and cache revision",()=>{
 const v=app.match(/APP_VERSION="([^"]+)"/)[1];assert.ok(html.includes(v+"</span>"));const rev=v.match(/^v(\d+)\.(\d+)\.(\d+)-central$/).slice(1).join("");assert.ok(html.includes("app.js?v="+rev+"CENTRAL"));assert.ok(html.includes("style.css?v="+rev+"CENTRAL"));
});
test("no obsolete census reference",()=>{assert.ok(app.includes("series(4714,93"));assert.ok(!app.includes("series(4709,93"))});
test("local reports and guarded CSV exports",()=>{assert.ok(app.includes('qualidade:"qualitySec"'));assert.ok(app.includes('csvDownload(fullTableData())'));assert.ok(app.includes('Aguarde o carregamento do exercício.'))});

test("mobile navigation invokes module click handlers",()=>{assert.ok(app.includes('if(selected)selected.click()'))});

test("TSE accepts actual year field and legacy alias",()=>assert.ok(app.includes('["AA_ELEICAO","ANO_ELEICAO"].filter')));

test("visual workspace preserves essential elements",()=>{for(const id of ["workspaceTitle","sectionCategory","quickReport","financialSummary","citySearch","municipalLinks"])assert.ok(html.includes('id="'+id+'"'),id);assert.ok(/style\.css\?v=\d+CENTRAL/.test(html));assert.ok(html.includes('class="portal-layout"'));});

test("CGU partial coverage is disclosed",()=>{assert.ok(app.includes("excluded_identifiers"));assert.ok(app.includes("Cobertura parcial:"))});

test("Rio Preto and cross-city supplier tab",()=>{const c=JSON.parse(fs.readFileSync("municipios.js","utf8").trim().replace(/^window\.TCESP_CITIES=/,"").replace(/;$/,""));assert.ok(c.some(x=>x.id==="sao-jose-do-rio-preto"&&x.years.includes(2024)));assert.ok(html.includes('id="crossSec"'));assert.ok(app.includes('cruzar:"crossSec"'));});

test("cross supplier fields and core integration",()=>{assert.ok(app.includes("TCESPData.supplierPayments"));assert.ok(html.includes('name="start"'));assert.ok(app.includes("crossCents"))});

test("Busca de fornecedor por nome e CNPJ",()=>{assert.ok(html.includes('name="supplierName"'));assert.ok(app.includes("TCESPData.supplierSearch"));assert.ok(app.includes("updates/suppliers.json"));});

test("Report limit gives actionable feedback",()=>{assert.ok(html.includes('id="reportStatus"'));assert.ok(app.includes("cellCount>60000"));assert.ok(app.includes("Selecione um mês ou restrinja a pesquisa"));});

test("Cross supplier and CGU sections",()=>{assert.ok(html.includes("data-cross-emendas"));assert.ok(app.includes("TCESPData.commonAmendmentAuthors"));assert.ok(app.includes("amendmentCross.load(selected,year)"));});

test("Cards execute with nonzero revenue and missing months, without mixing organs",()=>{
 const vm=require("node:vm"),start=app.indexOf("function cards(view)"),end=app.indexOf("function canvasSetup",start),els={"#cards":{},"#coverageNotice":{classList:{toggle(){}}}};
 let cov={y:2026,org:"Prefeitura",requested:[1,2],d:[1],r:[1]};
 const context={n:v=>Number(v)||0,brl:v=>String(v),esc:v=>String(v),evSums:()=>({"Valor Pago":20}),net:()=>30,currentCoverage:()=>cov,coverageLabel:ms=>ms.join(","),$:id=>els[id]};
 vm.runInNewContext(app.slice(start,end)+"\ncards({d:[],r:[{valor:123}],ctx:{kind:'general'}})",context);
 assert.ok(els["#cards"].innerHTML.includes("123"));assert.ok(!els["#cards"].innerHTML.includes("diferença analítica"));assert.ok(els["#coverageNotice"].innerHTML.includes("1/2"));
 cov={...cov,org:"Todos"};vm.runInNewContext(app.slice(start,end)+"\ncards({d:[],r:[{valor:123}],ctx:{kind:'general'}})",context);assert.ok(els["#cards"].innerHTML.includes("diferença analítica"));
 cov={...cov,d:[],r:[]};vm.runInNewContext(app.slice(start,end)+"\ncards({d:[],r:[],ctx:{kind:'general'}})",context);assert.ok(els["#cards"].innerHTML.includes("Indisponível"));
});
