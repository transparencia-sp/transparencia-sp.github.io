const test=require('node:test'),assert=require('node:assert/strict'),C=require('../data-core.js');
const rawD={orgao:'PREFEITURA',evento:'Valor Pago',vl_despesa:'1.234,56',nm_fornecedor:'Exemplo'},rawR={orgao:'PREFEITURA',vl_arrecadacao:'-10,05'};
function pack(y,m){return {despesas:C.normalize([rawD,rawD],'despesas',y,m),receitas:C.normalize([rawR],'receitas',y,m)}}
test('valor monetário e duplicidade legítima',()=>{let p=pack(2026,1);assert.equal(p.despesas.length,2);assert.equal(C.stats(p.despesas).totalCents,246912);assert.equal(C.stats(p.receitas).totalCents,-1005);assert.equal(C.money(12.34),12.34);assert.throws(()=>C.money('inválido'))});
test('par incompleto não altera base',()=>{let db=pack(2026,1),old=JSON.stringify(db);assert.throws(()=>C.replace(db,{...pack(2026,2),receitas:[]},2026,2));assert.equal(JSON.stringify(db),old)});
test('substitui competência sem duplicar e sem apagar outras',()=>{let db=pack(2026,1);C.replace(db,pack(2026,2),2026,2);C.replace(db,pack(2026,1),2026,1);assert.equal(db.despesas.length,4);assert.equal(db.receitas.length,2)});
test('fotografia antiga preenche lacunas mas não sobrescreve mês local',()=>{let db=pack(2026,2),p=pack(2026,1);let old=pack(2026,2);old.despesas[0].valor=1;p.despesas.push(...old.despesas);p.receitas.push(...old.receitas);C.fillMissing(db,p);assert.equal(db.despesas.length,4);assert.equal(db.despesas.find(x=>x.mesNum===2).valor,1234.56)});
test('valida totais e competência',()=>{let p=pack(2026,2);assert.throws(()=>C.validate(p,2026,1));assert.throws(()=>C.validate(p,2026,2,{despesas:{count:1,totalCents:0},receitas:C.stats(p.receitas)}))});

test("CNPJ no formato efetivo TCESP e pagamentos líquidos",()=>{const id="11222333000181",prefix="CNPJ - PESSOA JURÍDICA - ";assert.equal(C.companyId(prefix+id),id);assert.equal(C.companyId(prefix+"11.222.333/0001-81"),id);assert.equal(C.companyId("CPF - PESSOA FÍSICA - "+id),"");assert.equal(C.companyId(prefix+"11222333000182"),"");const rows=[{fornecedorId:prefix+id,evento:"Valor Pago",valor:10,orgao:"PREFEITURA"},{fornecedorId:id,evento:"Valor Pago",valor:-2,orgao:"PREFEITURA"},{fornecedorId:id,evento:"Empenhado",valor:20,orgao:"PREFEITURA"},{fornecedorId:id,evento:"Valor Pago",valor:5,orgao:"CAMARA"}];const p=C.supplierPayments(rows,id,"Prefeitura");assert.equal(p.cents,800);assert.equal(p.count,2);assert.equal(p.matches,3);assert.equal(C.supplierPayments(rows,id).cents,1300)});

test("Busca por nome empresarial e acentos",()=>{const list=[{id:"10558895000138",names:["NOROMIX CONCRETO S/A"]},{id:"11222333000181",names:["CONCRETO TESTE"]}];assert.equal(C.supplierSearch(list,"noromix")[0].id,"10558895000138");assert.equal(C.supplierSearch(list,"concréto").length,2);assert.equal(C.supplierSearch(list,"no").length,0)});

test("Emendas comuns por código do autor e nome, ano e cobertura",()=>{const d={"schema":1,"archive_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","extracted_at":"2026-12-10T00:00:00Z","cities":{"a":[{"year":2026,"code":"202612340001","author":"Autor A","kind":"Emenda Individual","action":"Ação teste","emp":60,"liq":60,"paid":60,"rp":0},{"year":2026,"code":"202612340002","author":"Autor A","kind":"Emenda Individual","action":"Ação teste","emp":30,"liq":30,"paid":30,"rp":0},{"year":2026,"code":"202655550001","author":"Comissão","kind":"Emenda de Comissão","action":"Ação teste","emp":500,"liq":500,"paid":500,"rp":0}],"b":[{"year":2026,"code":"202612340003","author":"AUTOR A","kind":"Emenda Individual","action":"Ação teste","emp":100,"liq":100,"paid":100,"rp":0},{"year":2026,"code":"202699990001","author":"Autor A","kind":"Emenda Individual","action":"Ação teste","emp":400,"liq":400,"paid":400,"rp":0}],"c":[]},"excluded_identifiers":{"a":{"count":0,"emp":0,"liq":0,"paid":0,"rp":0},"b":{"count":0,"emp":0,"liq":0,"paid":0,"rp":0},"c":{"count":0,"emp":0,"liq":0,"paid":0,"rp":0}}};const r=C.commonAmendmentAuthors(d,["a","b","c"],2026,2);assert.equal(r.authors.length,1);assert.equal(r.authors[0].byCity.a.paid,90);assert.equal(r.authors[0].byCity.a.codes.size,2);assert.equal(r.authors[0].byCity.b.paid,100);assert.equal(C.commonAmendmentAuthors(d,["a","b","c"],2026,3).authors.length,0);assert.equal(C.commonAmendmentAuthors(d,["a","b"],2025).authors.length,0);delete d.excluded_identifiers.b;assert.throws(()=>C.commonAmendmentAuthors(d,["a","b"],2026,2));});

test("Raiz válida agrupa apenas estabelecimentos com CNPJ validado",()=>{
 const i="10558895000138",j="10558895001100",base={evento:"Valor Pago",orgao:"PREFEITURA",fornecedor:"Fornecedor de teste"};
 const rows=[{...base,fornecedorId:i,valor:10},{...base,fornecedorId:j,valor:20},{...base,fornecedorId:"10558895001101",valor:999},{...base,fornecedorId:"CPF - PESSOA FÍSICA - "+i,valor:999},{...base,fornecedorId:"11222333000181",valor:100}];
 assert.equal(C.companyRoot(i),"10558895");assert.equal(C.companyRoot("10.558.895/0001-38"),"10558895");assert.equal(C.companyRoot("10558895000139"),"");
 assert.equal(C.supplierPayments(rows,"10558895","Todos","root").cents,3000);assert.equal(C.supplierPayments(rows,i).cents,1000);assert.equal(C.supplierPayments(rows,"10558895","Todos","root").companies.length,2);assert.throws(()=>C.supplierPayments(rows,"10558895"));
});
test("Ciclo de despesa respeita órgão e empenho, datas válidas e valores assinados",()=>{
 const base={ano:2026,orgao:"PREFEITURA",empenho:"ABC",fornecedorId:"10558895000138",fornecedor:"Teste"};
 const rows=[{...base,evento:"Empenhado",valor:100,data:"01/01/2026"},{...base,evento:"Valor Pago",valor:80,data:"02/01/2026"},{...base,evento:"Valor Liquidado",valor:100,data:"03/01/2026"},{...base,evento:"Valor Pago",valor:-5,data:"04/01/2026"},{...base,orgao:"CAMARA",evento:"Valor Liquidado",valor:999,data:"01/01/2026"}];
 const z=C.stageTimeline(rows).find(x=>x.org==="PREFEITURA");assert.equal(z.paid,7500);assert.equal(z.liq,10000);assert.ok(z.flags.some(x=>x.includes("anterior")));assert.equal(z.firstPaid,"2026-01-02");
 assert.ok(!C.stageTimeline([...rows,{...base,evento:"Valor Liquidado",valor:1,data:"31/02/2026"}]).find(x=>x.org==="PREFEITURA").flags.some(x=>x.includes("anterior")));
});

test("Liquidação anterior ao empenho localizado exige datas válidas",()=>{
 const base={ano:2026,orgao:"PREFEITURA",empenho:"DEF",fornecedorId:"10558895000138"};
 const rows=[{...base,evento:"Empenhado",valor:100,data:"03/01/2026"},{...base,evento:"Valor Liquidado",valor:100,data:"02/01/2026"}];
 assert.ok(C.stageTimeline(rows)[0].flags.some(x=>x.includes("anterior ao primeiro empenho")));
 assert.equal(C.stageTimeline([...rows,{...base,evento:"Empenhado",valor:1,data:"sem data"}]).length,0);
});

test("PNCP: recorte de publicação, cobertura parcial e zero verificado são distintos",()=>{
 const city="mendonca",code="3529500",cnpj="10558895000138",row={numeroControlePNCP:cnpj+"-1-1/2026",orgaoEntidade:{cnpj},unidadeOrgao:{codigoIbge:code},modalidadeId:6,dataPublicacaoPncp:"2026-12-15"};
 const p={kind:"editais",selector:code+":6",start:"2026-10-01",end:"2026-12-20",extractedAt:"2026-12-20T00:00:00Z",count:1,rows:[row]};
 const d={schema:1,city,code,orgs:{[cnpj]:"Órgão teste"},partitions:{["editais|"+code+":6|2026-10-01"]:p}};
 const run=(model,mod,start,end)=>C.pncpSnapshotQuery(model,city,code,"editais",mod,start,end);
 let q=run(d,"6","2026-12-01","2026-12-31");assert.equal(q.covered,20);assert.equal(q.required,31);assert.equal(q.totalRegistros,1);
 q=run(d,"6","2026-12-01","2026-12-14");assert.equal(q.covered,14);assert.equal(q.totalRegistros,0);
 q=run(d,"8","2026-12-01","2026-12-31");assert.equal(q.covered,0);assert.equal(q.totalRegistros,0);
 assert.throws(()=>run(d,"6","2026-02-30","2026-12-31"));
 assert.throws(()=>run({...d,partitions:{["editais|"+code+":6|2026-10-01"]:{...p,count:2}}},"6","2026-12-01","2026-12-31"));
 assert.throws(()=>run({...d,partitions:{["editais|"+code+":6|2026-10-01"]:{...p,rows:[{...row,modalidadeId:8}]}}},"6","2026-12-01","2026-12-31"));
 const cp={kind:"contratos",selector:cnpj,start:p.start,end:p.end,extractedAt:p.extractedAt,count:1,rows:[{...row,numeroControlePNCP:cnpj+"-2-1/2026"}]};
 const c={...d,partitions:{...d.partitions,["contratos|"+cnpj+"|2026-10-01"]:cp}};
 assert.equal(C.pncpSnapshotQuery(c,city,code,"contratos",cnpj,"2026-12-01","2026-12-31").totalRegistros,1);
 assert.equal(C.pncpSnapshotQuery(c,city,code,"contratos","10558895001100","2026-12-01","2026-12-31").covered,0);
});

test("Cruzamento documental segrega Câmara e preserva lançamentos de todos os estágios",()=>{const id="10558895000138",rows=[{fornecedorId:id,orgao:"CÂMARA MUNICIPAL",evento:"Empenhado",valor:12,empenho:"123",data:"01/01/2026"},{fornecedorId:id,orgao:"CAMARA MUNICIPAL",evento:"Valor Liquidado",valor:10},{fornecedorId:id,orgao:"CÂMARA MUNICIPAL",evento:"Valor Pago",valor:10},{fornecedorId:id,orgao:"CÂMARA MUNICIPAL",evento:"Valor Pago",valor:-1},{fornecedorId:id,orgao:"PREFEITURA",evento:"Valor Pago",valor:100}];const r=C.supplierPayments(rows,id,"Câmara","exact",true);assert.equal(r.cents,900);assert.equal(r.count,2);assert.equal(r.matches,4);assert.deepEqual(r.ledger.map(x=>x.centavos),[1200,1000,1000,-100]);assert.equal(r.ledger[0].empenho,"123");assert.throws(()=>C.supplierPayments(rows,id,"inválido"));});

test("PNCP filtra esfera declarada antes de paginar e preserva cobertura e contagem geral",()=>{const d={schema:1,city:"mendonca",code:"3529500",orgs:{},partitions:{"editais|3529500:6|2026-10-01":{kind:"editais",selector:"3529500:6",start:"2026-10-01",end:"2026-10-05",extractedAt:"2026-10-06T00:00:00Z",count:3,rows:["M","E",null].map((esferaId,i)=>({numeroControlePNCP:"10558895000138-1-"+(i+1)+"/2026",orgaoEntidade:{cnpj:"10558895000138",esferaId},unidadeOrgao:{codigoIbge:"3529500"},modalidadeId:6,dataPublicacaoPncp:"2026-10-03"}))}}};const q=C.pncpSnapshotQuery(d,"mendonca","3529500","editais","6","2026-10-01","2026-10-05",1,"M");assert.equal(q.totalRegistros,1);assert.equal(q.allRecords,3);assert.equal(q.covered,5);assert.deepEqual(q.sphereCounts,{M:1,E:1,F:0,unknown:1});assert.equal(q.rows[0].orgaoEntidade.esferaId,"M");assert.equal(C.pncpSnapshotQuery(d,"mendonca","3529500","editais","6","2026-10-01","2026-10-05",1,"unknown").totalRegistros,1);});
test("Radar: comparação por mês comum, raiz, CNPJ válido e estornos",()=>{
 const a="10558895000138",b="10558895001100",c="11222333000181",r=(id,valor)=>({fornecedorId:id,fornecedor:"Teste",valor,evento:"Valor Pago",orgao:"PREFEITURA"});
 const p={id:"a",months:{1:C.supplierMonth([r(a,30),r(a,-30),r(c,10),r("CPF - PESSOA FÍSICA - "+a,999)],"Todos","root"),2:C.supplierMonth([r(a,999)],"Todos","root")}};
 const q={id:"b",months:{1:C.supplierMonth([r(b,20),r(c,-5)],"Todos","root")}};
 const x=C.commonSuppliers([p,q],[1,2]);assert.deepEqual(x.common,[1]);assert.equal(x.rows.length,1);assert.equal(x.rows[0].id,"10558895");assert.equal(x.rows[0].cents,2000);assert.equal(x.rows[0].cities.a.cents,0);assert.equal(x.rows[0].citiesCount,2);assert.deepEqual(x.rows[0].companies,[a,b]);
 assert.deepEqual(C.commonSuppliers([p,q],[2]),{common:[],rows:[]});
 assert.equal(C.supplierMonth([r(a,1),{...r(b,2),orgao:"CÂMARA"}],"Prefeitura","exact").length,1);
});
test("Raio-X: número exato, órgãos e credores separados, estorno e datas inválidas",()=>{
 const x={ano:2026,mesNum:1,orgao:"PREFEITURA",fornecedorId:"10558895000138",fornecedor:"Empresa",empenho:"001",data:"02/01/2026"};
 const ev=(evento,valor,more={})=>({...x,evento,valor,...more});
 const rows=[ev("Empenhado",100),ev("Reforço",20),ev("Anulação",10),ev("Valor Liquidado",85,{data:"30/02/2026"}),ev("Valor Pago",80,{data:"2026-01-03"}),ev("Valor Pago",-5),ev("Valor Pago",99,{orgao:"CÂMARA"}),ev("Valor Pago",99,{fornecedorId:"11222333000181"}),ev("Valor Pago",999,{empenho:"1"}),ev("Valor Pago",999,{ano:2025})];
 const groups=C.commitmentLedger(rows,2026,"001");assert.equal(groups.length,3);const g=groups.find(z=>z.org==="PREFEITURA"&&z.id===x.fornecedorId);assert.equal(g.net,11000);assert.equal(g.liq,8500);assert.equal(g.paid,7500);assert.equal(g.events.at(-1).iso,null);assert.equal(g.events.length,6);assert.equal(C.commitmentLedger(rows,2026,"1")[0].paid,99900);assert.throws(()=>C.commitmentLedger(rows,2026,""));
});
test("Evolução de CNPJs: mesmos meses, presença positiva, estornos e participação",()=>{
 const a="10558895000138",b="10558895001100",c="11222333000181",d="00474973000162";const r=(id,v,m=1,org="PREFEITURA")=>({fornecedorId:id,fornecedor:id,evento:"Valor Pago",valor:v,mesNum:m,orgao:org});
 const first=[r(a,100),r(a,-100),r(c,100),r(d,30,2),r(a,999,3,"CÂMARA")],second=[r(b,200),r(c,-10),r(d,50,3),r("CPF - PESSOA FÍSICA - "+c,999)];const s=C.samePeriodSupplierChanges(first,second,"Prefeitura","root");
 assert.deepEqual(s.common,[1]);assert.deepEqual(s.coverage,[[1,2],[1,3]]);assert.deepEqual(s.gross,[20000,20000]);const z=s.rows.find(x=>x.id==="10558895");assert.equal(z.kind,"Nos dois períodos");assert.equal(z.periods[0].cents,0);assert.equal(z.difference,20000);assert.deepEqual(z.share,[50,100]);assert.equal(s.rows.find(x=>x.id==="11222333").kind,"Somente no primeiro");assert.equal(C.samePeriodSupplierChanges(first,second,"Câmara").rows.length,0);
});
test("CSV estadual: cabeçalho oficial, CNPJ exato, município externo e estornos",()=>{
 const id="10558895000138",header="Exercício;Município;Órgão;Mês;Evento;Número do Empenho;CPF / CNPJ / Ident.Esp.;Nome do Fornecedor;Data do evento;Valor";
 const r=(city,event,value,cnpj=id)=>`2026;${city};PREFEITURA;Janeiro;${event};1;${cnpj};"EMPRESA; TESTE";01/01/2026;${value}`;
 const rows=C.supplierCsv([header,r("Mendonça","Valor Pago","10,10"),r("Cajamar","Valor Pago","1.000,00"),r("Cajamar","Valor Pago","-20,00"),r("Santos","Empenhado","5,00")].join("\r\n"),id);
 assert.equal(rows[0].name,"EMPRESA; TESTE");const g=C.supplierCsvSummary(rows,2026);assert.equal(g.find(x=>x.city==="Cajamar").paid,98000);assert.equal(g.find(x=>x.city==="Santos").paid,null);assert.deepEqual(C.supplierCsvSummary(rows,2025),[]);
 assert.throws(()=>C.supplierCsv(header+"\n"+r("Cajamar","Valor Pago","1,00","10558895001100"),id),/CNPJ/);
 assert.throws(()=>C.supplierCsv(header+"\n"+r("Cajamar","Valor Pago","NaN"),id));
 assert.throws(()=>C.supplierCsv("not a CSV",id));
});
test("Contratos PNCP: compara fornecedor e não CNPJ do comprador; informa cobertura",()=>{
 const id="10558895000138",buyer="11222333000181",row={numeroControlePNCP:buyer+"-2-1/2026",orgaoEntidade:{cnpj:buyer},dataPublicacaoPncp:"2026-01-02",fornecedorCnpj:id};
 const d={schema:1,city:"mendonca",code:"3529500",orgs:{},partitions:{a:{kind:"contratos",selector:buyer,start:"2026-01-01",end:"2026-03-31",count:2,rows:[row,{...row,numeroControlePNCP:buyer+"-2-2/2026",fornecedorCnpj:undefined}]}}};
 assert.deepEqual(C.supplierContracts(d,"mendonca",id),{total:2,identified:1,rows:[row]});assert.equal(C.supplierContracts(d,"mendonca",buyer).rows.length,0);
});
test("CSV investigativo: recorrência positiva, zero líquido, falta de pagamento e anos ausentes",()=>{
 const a="MENDONCA",b="CAJAMAR";const r=(cityKey,year,month,event,cents)=>({cityKey,city:cityKey,year,month,event,cents});
 const rows=[r(a,2026,1,"Valor Pago",10000),r(a,2026,1,"Valor Pago",-10000),r(b,2026,1,"Valor Pago",30000),r(b,2026,2,"Empenhado",900),r(a,2025,5,"Valor Pago",12000),r("SANTOS",2024,1,"Valor Pago",10)];
 const q=C.supplierCsvActivity(rows,[a,b],2026);
 assert.deepEqual(q.monthRows[0].cells,[{records:2,paymentCount:2,positiveCount:1,paid:0},{records:1,paymentCount:1,positiveCount:1,paid:30000}]);
 assert.equal(q.monthRows[1].cells[0],null);assert.equal(q.monthRows[1].cells[1].paid,null);
 assert.deepEqual(q.coincident,[{month:1,cities:[a,b]}]);assert.equal(q.cities[0].positiveMonths,1);assert.equal(q.cities[1].recordMonths,2);
 assert.deepEqual(q.annualRows.map(x=>[x.year,...x.cells.map(c=>c?.paid??null)]),[[2024,null,null],[2025,12000,null],[2026,0,30000]]);
 assert.throws(()=>C.supplierCsvActivity(rows,[a,a],2026));assert.throws(()=>C.supplierCsvActivity(rows,[a],2026));
});
test("Fotografia estadual: valida exercício, CNPJ, metadados, origem e todos os registros",()=>{
 const id="10558895000138",h="a".repeat(64),source="https://transparencia.tce.sp.gov.br/despesas-fornecedor/csv?nr_identificador_despesa="+id+"&exercicio=1&mes=All&evento=All&municipio=";
 const rows=[{id,year:2026,month:1,city:"Mendonça",cityKey:"MENDONCA",event:"Valor Pago",cents:100,org:"PREFEITURA",name:"TESTE",date:"02/01/2026",commitment:"1"}],d={schema:1,id,year:2026,checkedAt:"2026-12-20T00:00:00Z",source,sourceSha256:h,count:1,limitReached:false,rows};
 const item={id,year:2026,checkedAt:d.checkedAt,sha256:h,sourceSha256:h,count:1,limitReached:false,file:"2026/"+id+"-"+h.slice(0,16)+".json"};
 assert.equal(C.statewideSnapshot(d,id,2026,item),d);assert.throws(()=>C.statewideSnapshot({...d,rows:[{...rows[0],year:2025}]},id,2026,item));assert.throws(()=>C.statewideSnapshot({...d,source:"https://example.org/"},id,2026,item));assert.throws(()=>C.statewideSnapshot(d,id,2026,{...item,count:3}));
});
test("Consulta PNCP por órgão: valida paginação e data, identifica fornecedor exato, não expõe PF",()=>{
 const buyer="11222333000181",supplier="10558895000138",row={numeroControlePNCP:buyer+"-2-1/2026",orgaoEntidade:{cnpj:buyer,razaoSocial:"ÓRGÃO TESTE"},dataPublicacaoPncp:"2026-01-03T00:00:00",tipoPessoaFornecedor:"PJ",niFornecedor:supplier,nomeRazaoSocialFornecedor:"EMPRESA TESTE",objetoContrato:"TESTE",valorGlobal:300};
 const page={totalRegistros:3,totalPaginas:1,data:[row,{...row,numeroControlePNCP:buyer+"-2-2/2026",niFornecedor:"10558895001100"},{...row,numeroControlePNCP:buyer+"-2-3/2026",tipoPessoaFornecedor:"PF",niFornecedor:"12345678900"}]};
 const args=[buyer,supplier,"2026-01-01","2026-01-31"],result=C.pncpBuyerMatches([page],...args);assert.equal(result.total,3);assert.equal(result.identified,2);assert.equal(result.rows.length,1);assert.equal(result.rows[0].value,300);assert.ok(!JSON.stringify(result).includes("12345678900"));
 assert.throws(()=>C.pncpBuyerMatches([{...page,totalPaginas:2}],...args));assert.throws(()=>C.pncpBuyerMatches([{...page,data:[row,row,row]}],...args));assert.throws(()=>C.pncpBuyerMatches([{...page,data:[{...row,dataPublicacaoPncp:"2025-01-03"}]}],...args));assert.deepEqual(C.pncpBuyerMatches([null],...args),{total:0,identified:0,rows:[]});
});

test("Busca inversa: formato brasileiro, limites em centavos, valores exatos e aproximados",()=>{
 assert.equal(C.amountCents("R$ 500.000,00"),50000000);assert.equal(C.amountCents("500000"),50000000);assert.equal(C.amountCents("500.000"),50000000);assert.equal(C.amountCents("12,5"),1250);
 for(const v of ["0","-1","500,000","1.23.4","500abc","1e5",""])assert.throws(()=>C.amountCents(v));
 assert.deepEqual(C.valueBounds(50000000,5),{min:47500000,max:52500000});
 assert.deepEqual(C.valueBounds(101,1),{min:100,max:102});assert.throws(()=>C.valueBounds(100,3))
});
test("Busca por valor: etapas separadas, parcelas, órgão, ano, credor, estornos, ausência de CPF",()=>{
 const id="10558895000138",r={ano:2026,mesNum:1,orgao:"PREFEITURA",empenho:"123",fornecedor:"EMPRESA DE EVENTOS",fornecedorId:id,data:"01/01/2026"};
 const rows=[{...r,evento:"Empenhado",valor:500000},{...r,evento:"Valor Liquidado",valor:500000},{...r,evento:"Valor Pago",valor:300000},{...r,mesNum:2,evento:"Valor Pago",valor:220000},{...r,mesNum:3,evento:"Valor Pago",valor:-20000},{...r,empenho:"outro",evento:"Valor Pago",valor:20000},{...r,orgao:"CÂMARA",evento:"Valor Pago",valor:500000},{...r,ano:2025,evento:"Valor Pago",valor:500000},{...r,empenho:"diferente",fornecedorId:"12345678900",evento:"Valor Pago",valor:500000}];
 const q={target:50000000,first:2026,last:2026,org:"Prefeitura",supplierTotals:true},result=C.reverseExpenseSearch(rows,q);
 assert.equal(result.rows.length,4);assert.equal(result.rows.filter(x=>x.kind==="Soma por empenho")[0].count,3);assert.ok(result.rows.every(x=>x.cents===50000000));assert.ok(!JSON.stringify(result).includes("12345678900"));assert.deepEqual(result.coverage,[{year:2026,months:[1,2,3]}]);
 const wide=C.reverseExpenseSearch(rows,{...q,tolerance:5});assert.ok(wide.rows.some(x=>x.kind==="Total anual por credor"&&x.cents===52000000));assert.ok(!wide.rows.some(x=>x.kind==="Soma por empenho"&&x.stage==="Empenhado"));
 const boundary=C.reverseExpenseSearch([{...r,evento:"Empenhado",valor:475000},{...r,evento:"Empenhado",valor:525000},{...r,evento:"Empenhado",valor:525000.01}],{...q,tolerance:5});assert.equal(boundary.rows.filter(x=>x.kind==="Lançamento TCESP").length,2);
 const net=C.reverseExpenseSearch([{...r,evento:"Empenhado",valor:450000},{...r,evento:"Reforço",valor:70000},{...r,evento:"Anulação",valor:20000}],q);assert.equal(net.rows[0].stage,"Empenho líquido");assert.equal(net.rows[0].cents,50000000);
});
test("Busca inversa PNCP: valor estimado distinto do contratual, fornecedor e validação do recorte",()=>{
 const code="3529500",buyer="11222333000181",supplier="10558895000138",pub="2026-01-02",base={schema:1,city:"mendonca",code,orgs:{[buyer]:"ÓRGÃO"},partitions:{}},orgaoEntidade={cnpj:buyer,razaoSocial:"ÓRGÃO"},common={start:"2026-01-01",end:"2026-01-31",extractedAt:"2026-02-01T00:00:00Z",count:1},id=buyer+"-2-1/2026",r={numeroControlePNCP:id,orgaoEntidade,dataPublicacaoPncp:pub,valorGlobal:500000,objetoContrato:"Show",fornecedorCnpj:supplier,fornecedorNome:"EMPRESA"};
 base.partitions["contratos|"+buyer+"|2026-01-01"]={...common,kind:"contratos",selector:buyer,rows:[r]};
 base.partitions["editais|"+code+":6|2026-01-01"]={...common,kind:"editais",selector:code+":6",rows:[{numeroControlePNCP:buyer+"-1-1/2026",orgaoEntidade,dataPublicacaoPncp:pub,valorTotalEstimado:500000,objetoCompra:"Evento",modalidadeId:6,unidadeOrgao:{codigoIbge:code}}]};
 const result=C.reversePncpSearch(base,"mendonca",{target:50000000,first:2026,last:2026});assert.equal(result.examined,2);assert.equal(result.rows.length,2);assert.equal(result.rows.find(x=>x.kind==="Contrato PNCP").name,"EMPRESA");assert.equal(result.rows.find(x=>x.kind==="Edital PNCP").cnpj,"");
 r.numeroControlePNCP="00000000000000-2-1/2026";assert.throws(()=>C.reversePncpSearch(base,"mendonca",{target:50000000,first:2026,last:2026}));
});

test("Caderno: normaliza achado documental, rejeita URL insegura, CNPJ inválido e datas falsas",()=>{
 const p={schema:1,kind:"Busca por valor",title:"Empenho localizado",municipality:"Mendonça",reference:"1491-2026",cnpj:"07694286000100",fields:[{label:"Valor",value:"R$ 500.000,00"}],tables:[{title:"Parcelas",head:["Data","Valor"],rows:[["08/05/2026","300000"],["13/07/2026","200000"]]}],timeline:[{date:"2026-05-08",event:"Valor Pago",reference:"1491-2026",cents:30000000}],sources:["https://transparencia.tce.sp.gov.br/municipio/mendonca/2026/despesas"],notes:["Pista, não confirmação"],portalVersion:"v1.16.0-central"};
 const normalized=C.casePayload(p);assert.deepEqual(normalized,C.casePayload(normalized));assert.equal(C.caseIsoDate("08/05/2026"),"2026-05-08");assert.equal(C.caseIsoDate("31/02/2026"),null);
 assert.throws(()=>C.casePayload({...p,sources:["javascript:alert(1)"]}));assert.throws(()=>C.casePayload({...p,sources:["https://tce.sp.gov.br.evil.com/"]}));assert.throws(()=>C.casePayload({...p,cnpj:"12345678900"}));assert.throws(()=>C.casePayload({...p,timeline:[{...p.timeline[0],date:"2026-02-30"}]}));assert.throws(()=>C.casePayload({...p,tables:[{...p.tables[0],rows:[["1"]]}]}));
 const item={sha256:"a".repeat(64),capturedAt:"2026-12-20T18:00:00Z",review:"Pendente",comment:"",payload:normalized},c={id:"12345678-1234-1234-1234-123456789012",title:"Teste",notes:"Privadas",createdAt:item.capturedAt,updatedAt:item.capturedAt,items:[item]};
 assert.deepEqual(C.validateResearchCase(c),c);assert.throws(()=>C.validateResearchCase({...c,items:[item,item]}));assert.throws(()=>C.validateResearchCase({...c,items:[{...item,review:"Irregularidade confirmada"}]}));assert.throws(()=>C.validateResearchCase({...c,items:[{...item,sha256:"Não é hash"}]}));
});

test("Conferência diária: detecta diferença transitória mesmo com totais finais iguais; não infere ordem no mesmo dia",()=>{
 const r=(evento,valor,data,other={})=>({ano:2026,mesNum:1,orgao:"PREFEITURA",fornecedorId:"10558895000138",fornecedor:"Empresa",empenho:"001",evento,valor,data,...other});
 const rows=[r("Empenhado",100,"01/01/2026"),r("Valor Liquidado",40,"02/01/2026"),r("Valor Pago",75,"03/01/2026"),r("Valor Liquidado",60,"04/01/2026"),r("Valor Pago",25,"04/01/2026"),
 r("Valor Pago",2,"01/01/2026",{empenho:"002"}),r("Valor Liquidado",2,"01/01/2026",{empenho:"002"}),r("Empenhado",2,"01/01/2026",{empenho:"002"})];
 const a=C.cumulativeCommitmentAudit(rows,2026);
 assert.equal(a.evaluable,2);assert.equal(a.results.length,1);const g=a.results[0];assert.equal(g.reference,"001");assert.equal(g.maxPay,3500);assert.equal(g.firstPay,"2026-01-03");assert.equal(g.closingPay,0);assert.equal(g.maxLiq,0);assert.equal(g.days[2].gapPay,3500);assert.deepEqual(g.totals,{net:10000,liq:10000,paid:10000});
 assert.deepEqual(C.cumulativeCommitmentAudit(rows.slice().reverse(),2026).results,a.results);
});
test("Conferência diária: separa CNPJ e órgão, mantém sinais, bloqueia datas e valores inválidos",()=>{
 const r=(evento,valor,data,more={})=>({ano:2026,mesNum:1,orgao:"PREFEITURA",fornecedorId:"CNPJ - PESSOA JURÍDICA - 10558895000138",fornecedor:"Empresa",empenho:"001",evento,valor,data,...more});
 const rows=[r("Empenhado",50,"2026-01-01"),r("Reforço",20,"2026-01-01"),r("Anulação",5,"2026-01-01"),r("Valor Liquidado",80,"2026-01-02"),r("Valor Pago",90,"2026-01-02"),r("Valor Pago",-10,"2026-01-03"),r("Valor Liquidado",-10,"2026-01-03"),r("Valor Pago",20,"2026-01-02",{orgao:"CÂMARA"}),r("Valor Pago",5,"2026-01-02",{fornecedorId:"11222333000181"}),r("Valor Pago",1,"30/02/2026",{empenho:"002"}),r("Valor Pago",1,"01/01/2025",{empenho:"003"}),r("Valor Pago",NaN,"01/01/2026",{empenho:"004"}),r("Valor Pago",9,"02/01/2026",{fornecedorId:"CPF - PESSOA FÍSICA - 123"}),r("Valor Pago",9,"02/01/2026",{empenho:""}),r("Outro",99,"01/01/2026")];
 const a=C.cumulativeCommitmentAudit(rows,2026);assert.equal(a.groups,6);assert.equal(a.blocked,3);assert.equal(a.excluded,2);assert.equal(a.examined,14);assert.deepEqual(a.reasons,{missing:1,invalid:1,outside:1});
 const g=a.results.find(x=>x.org==="PREFEITURA"&&x.cnpj==="10558895000138"&&x.reference==="001");assert.deepEqual(g.totals,{net:6500,liq:7000,paid:8000});assert.equal(g.maxLiq,1500);assert.equal(g.closingLiq,500);assert.equal(g.maxPay,1000);assert.equal(g.closingPay,1000);
 for(const z of a.results.filter(x=>x.status==="blocked")){assert.equal(z.maxPay,null);assert.equal(z.days.length,0)}
});

test("virada de exercício: prioriza registros e bases publicadas, não ano vazio no calendário",async()=>{
 const db={...pack(2025,1),exercicios:[2025,2026,2027]},publication={months:{"2026-10":{file:"2026-10.json",sha256:"a".repeat(64),despesas:{count:2},receitas:{count:1}}}},baseline={arquivos:[{ano:2025}]},opened=[];
 assert.deepEqual(C.exerciseCandidates(db,publication,baseline,2027),[2026,2025]);
 const chosen=await C.startupExercise({db,publication,baseline,now:2027,requested:null,load:async y=>{opened.push(y);if(y===2026)C.replace(db,pack(y,10),y,10)}});
 assert.equal(chosen,2026);assert.deepEqual(opened,[2026])
});
test("ano explícito sem dados não é silenciosamente substituído",async()=>{
 const db=pack(2026,1),opened=[];
 const chosen=await C.startupExercise({db,now:2027,requested:"2027",load:async y=>opened.push(y)});
 assert.equal(chosen,2027);assert.deepEqual(opened,[2027]);assert.equal(C.validExercise("2028",2027),null);assert.equal(C.validExercise("2027abc",2027),null)
});
test("publicação indisponível: tenta exercício anterior, ignora manifesto inválido e preserva registros",async()=>{
 const db=pack(2025,1),opened=[],publication={months:{"2027-01":{file:"2027-01.json",sha256:"broken",despesas:{count:1},receitas:{count:1}},"2026-12":{file:"2026-12.json",sha256:"b".repeat(64),despesas:{count:2},receitas:{count:1}}}};
 assert.deepEqual(C.exerciseCandidates(db,publication,null,2027),[2026,2025]);
 assert.equal(await C.startupExercise({db,publication,now:2027,requested:"inválido",load:async y=>opened.push(y)}),2025);assert.deepEqual(opened,[2026,2025])
});
test("dados realmente publicados no ano novo passam a ser padrão",async()=>{
 const db=pack(2027,1);
 assert.equal(await C.startupExercise({db,now:2027,load:async()=>{}}),2027);
 assert.equal(await C.startupExercise({db:{despesas:[],receitas:[]},now:2027,load:async()=>{}}),2027)
});
