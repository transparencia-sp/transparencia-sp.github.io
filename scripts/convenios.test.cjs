const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),C=require("../convenios.js");
const base=path.join(__dirname,"../updates/convenios"),read=x=>fs.readFileSync(path.join(base,x)),manifest=C.validateManifest(JSON.parse(read("manifest.json"))),meta=manifest.cities.mendonca;
const raw=read(meta.file),snapshot=JSON.parse(raw),valid=p=>C.validateSnapshot(p,"mendonca",meta),clone=()=>structuredClone(snapshot);
test("published snapshot validates and hash matches",()=>{assert.equal(crypto.createHash("sha256").update(raw).digest("hex"),meta.sha256);assert.equal(valid(snapshot),snapshot);assert.equal(manifest.cities.sales,undefined)});
test("distinct stages, 450,500 total, explicit zero federal, null local",()=>{
 const x=snapshot.instruments[0];assert.deepEqual(C.totals(x),{planned:45050000,contracts:45050000,notReleased:45000000,percent:0});
 assert.equal(x.bankOrderCount,0);assert.equal(x.sourceThrough,"2026-12-18");assert(x.contracts.every(x=>x.municipalPaidCents===null));
});
test("instrument, contract, formatted corporate ID, accent-insensitive name and SPC",()=>{
 for(const q of ["7AAGBX","074/2026","24.494.845/0001-49","so pra contrariar","SPC","Mineirinho"])assert.equal(C.search(snapshot,q).length,1,q);
 assert.equal(C.search(snapshot,"7AAFFH").length,0);
});
test("reject missing or invalid values and duplicate contracts",()=>{
 for(const change of [p=>p.city="sales",p=>p.instruments[0].sourceThrough="2027-01-02",p=>p.instruments[0].source="https://example.com",p=>p.instruments[0].releasedCents=-1,p=>p.instruments[0].contracts[0].municipalPaidCents=0,p=>p.instruments[0].contracts[0].cnpj="11111111111111",p=>p.instruments[0].contracts.push(p.instruments[0].contracts[0])]){
  const p=clone();change(p);assert.throws(()=>valid(p));
 }
});
test("unverified federal data remain null",()=>{const p=clone(),x=p.instruments[0];x.federalCents=null;x.releasedCents=null;x.bankOrderCount=null;valid(p);assert.equal(C.totals(x).percent,null);assert.equal(C.totals(x).notReleased,null);assert.equal(C.totals(x).planned,null)});
test("invalid path and noncanonical dates fail",()=>{const m=structuredClone(manifest);m.cities.mendonca.file="../other.json";assert.throws(()=>C.validateManifest(m));const p=clone();p.instruments[0].reviewedOn="2026-02-30";assert.throws(()=>valid(p))});
test("verified commitment source is bound to instrument and process",()=>{
 const p=clone(),ref=p.instruments[0].contracts[1].accountingReferences[0];
 assert.equal(ref.commitment,"5269-2026");
 assert.equal(ref.amountCents,20000000);
 assert.equal(ref.instrumentId,"7AAGBX");
 for(const change of [r=>r.instrumentId="7AAFFH",r=>r.process="083/2026",r=>r.source="https://example.com",r=>r.reviewedOn="2028-01-01"]){
  const p=clone();change(p.instruments[0].contracts[1].accountingReferences[0]);assert.throws(()=>valid(p));
 }
});
test("accounting period starts at first signature month and ends at current month",()=>{
 const cs=snapshot.instruments[0].contracts;
 assert.deepEqual(C.accountingMonths(cs,2026,"2027-01-02"),[9,10,11,12]);
 assert.deepEqual(C.accountingMonths(cs,2027,"2027-01-02"),[1]);
 assert.deepEqual(C.accountingMonths(cs,2025,"2027-01-02"),[]);
 assert.deepEqual(C.accountingMonths(cs,2028,"2027-01-02"),[]);
});
test("candidate accounting is exact-CNPJ, Prefeitura only, signed and grouped once per creditor",()=>{
 const D=require("../data-core.js"),cs=snapshot.instruments[0].contracts,base={orgao:"PREFEITURA MUNICIPAL DE MENDONÇA",fornecedorId:"CNPJ - PESSOA JURÍDICA - 24494845000149",fornecedor:"MINEIRINHO PRODUCOES LTDA",empenho:"5269-2026",data:"28/09/2026"};
 const rows=[{...base,evento:"Empenhado",valor:200000},{...base,evento:"Reforço",valor:100},{...base,evento:"Anulação",valor:100},{...base,evento:"Valor Liquidado",valor:200000},{...base,evento:"Valor Pago",valor:100000},{...base,evento:"Valor Pago",valor:-1000},{...base,orgao:"CÂMARA DE MENDONÇA",evento:"Valor Pago",valor:50000},{...base,fornecedorId:"CNPJ - PESSOA JURÍDICA - 32163965000191",evento:"Empenhado",valor:500}];
 const packs=[{key:"2026-09",rows},{key:"2026-10",error:"não disponível"}];
 const results=C.accountingCandidates([...cs,{...cs[1],number:"099/2026"}],packs,D),spc=results.find(g=>g.cnpj===cs[1].cnpj);
 assert.equal(results.length,3);
 assert.deepEqual(spc.contracts,["074/2026","099/2026"]);
 assert.equal(spc.covered,1);
 assert.equal(spc.records.length,6);
 assert.equal(spc.commitments.length,1);
 assert.equal(spc.totals.netCents,20000000);
 assert.equal(spc.totals.values["Valor Liquidado"],20000000);
 assert.equal(spc.totals.values["Valor Pago"],9900000);
 assert.equal(spc.totals.counts["Valor Pago"],2);
 const none=results.find(g=>g.cnpj===cs[2].cnpj);assert.equal(none.records.length,0);assert.equal(none.covered,1);
 assert(C.accountingCandidates(cs,[packs[1]],D).every(g=>g.totals===null));
});
test("five documented commitment events reconcile the funding classification, not cash transfer",()=>{
 const x=snapshot.instruments[0],refs=x.contracts.flatMap(c=>c.accountingReferences);
 assert.equal(refs.length,5);
 assert.equal(refs.filter(r=>r.event==="Reforço").length,1);
 assert.equal(refs.filter(r=>r.funding==="TESOURO").reduce((s,r)=>s+r.amountCents,0),50000);
 assert.equal(refs.filter(r=>r.funding==="TRANSFERÊNCIAS E CONVÊNIOS FEDERAIS-VINCULADOS").reduce((s,r)=>s+r.amountCents,0),45000000);
 for(const c of x.contracts)assert.equal(c.accountingReferences.reduce((s,r)=>s+r.amountCents,0),c.amountCents);
 assert(x.contracts.every(c=>c.municipalPaidCents===null));assert.equal(x.releasedCents,0);
});
