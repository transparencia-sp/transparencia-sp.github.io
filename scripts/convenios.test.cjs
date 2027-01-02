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
