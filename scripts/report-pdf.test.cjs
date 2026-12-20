const test=require("node:test"),assert=require("node:assert/strict"),P=require("../report-pdf.js");
const sha="ab".repeat(32),p={schema:1,municipality:"Mendonça",scope:"Despesas",title:"Relatório de despesas",generatedAt:"2026-12-20T15:00:00Z",portalVersion:"v1.10.0",globalFilters:{Ano:"2026"},controls:[],metrics:[{label:"Pago",value:"R$ 100,00"}],lines:["Liquidação e anulação"],tables:[],notes:["Valores nominais."],sources:["https://transparencia.tce.sp.gov.br/"]};
const hx=s=>Buffer.from(s,"latin1").toString("hex");
test("PDF direto em A4: assinatura, xref, fontes, integridade",()=>{
 const r=P.build(p,sha),s=Buffer.from(r.bytes).toString("ascii");assert.equal(r.landscape,false);assert.match(s,/^%PDF-1.4/);assert.match(s,/%%EOF\n$/);assert.ok(s.includes(hx("Liquidação e anulação")));assert.ok(s.includes(hx(sha)));const x=Number(s.match(/startxref\n(\d+)/)[1]);assert.equal(s.slice(x,x+4),"xref");const offsets=s.slice(x).split("\n").filter(v=>/^\d{10} 00000 n/.test(v));offsets.forEach((v,i)=>assert.ok(s.slice(+v.slice(0,10)).startsWith((i+1)+" 0 obj")));assert.throws(()=>P.build(p,"bad"));
});
test("A4 paisagem, cabeçalho repetido e tabela integral paginada",()=>{
 const rows=[{header:true,cells:Array.from({length:7},(_,i)=>({text:"Coluna "+i,span:1}))},...Array.from({length:140},(_,i)=>({header:false,cells:Array.from({length:7},(_,c)=>({text:c===0?"Linha "+i:c===1?"Nome empresarial longo com descrição e observação":"R$ 1.234,56",span:1}))}))];
 const r=P.build({...p,tables:[{caption:"Pagamentos",rows}]},sha),s=Buffer.from(r.bytes).toString("ascii");assert.ok(r.landscape);assert.ok(r.pages>2);assert.ok(s.split(hx("Coluna 0")).length>3);assert.ok(s.includes(hx("Linha 139")));assert.equal((s.match(/\/Type \/Page\b/g)||[]).length,r.pages);
});
test("Quebra de texto acentuado, CNPJ, links e palavras longas",()=>{for(const s of ["São José do Rio Preto – pagamento", "a".repeat(450),"https://exemplo.gov.br/"+sha])for(const l of P.wrap(s,90,10))assert.ok(P.measure(l,10)<=90+.001)});
test("Gráfico de pagamentos desenhado em vetor: valores negativos, lacunas e texto",()=>{
 const r=P.build({...p,charts:[{title:"Pagamentos por competência",rows:[{label:"Março",value:1234.56},{label:"Abril",value:-120},{label:"Maio",value:null}]}]},sha),s=Buffer.from(r.bytes).toString("ascii");
 for(const v of ["Pagamentos por competência","Março","Abril","Maio","Indisponível"])assert.ok(s.includes(hx(v)));assert.ok(s.includes("0.69 0.35 0.16 rg"));assert.ok(s.includes(hx("R$\xa01.234,56"))||s.includes(hx("R$ 1.234,56")));
});
