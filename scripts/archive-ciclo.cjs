// Preserve material contract snapshots before and after the collector; never overwrite an archive.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),C=require("../ciclo.js"),R=require("../ciclo-radar.js"),D=require("../data-core.js");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex"),read=p=>JSON.parse(fs.readFileSync(p)),write=(p,bytes)=>{fs.mkdirSync(path.dirname(p),{recursive:true});const tmp=p+".tmp";fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,p)};
const empty=()=>({schema:1,city:"mendonca",entity:"1",years:{}});
function verified(file,y,z){const raw=fs.readFileSync(file);if(sha(raw)!==z.sha256)throw Error("Hash divergente: "+file);const p=C.validatePack(JSON.parse(raw),+y,z,D.companyId);return {raw,p,signature:sha(R.signature(p))}}
function verifyHistory(dir){const hdir=path.join(dir,"history"),f=path.join(hdir,"manifest.json"),m=R.validateHistory(fs.existsSync(f)?read(f):empty());for(const [y,items] of Object.entries(m.years))for(const z of items){const v=verified(path.join(hdir,z.file),y,z);if(v.signature!==z.signature)throw Error("Assinatura material divergente: "+z.file)}return m}
function archive(dir){
 const mf=path.join(dir,"manifest.json");if(!fs.existsSync(mf))return {added:0,years:0};
 const current=C.validateManifest(read(mf)),hdir=path.join(dir,"history"),m=verifyHistory(dir);let added=0;
 for(const [y,z] of Object.entries(current.years)){
  const {raw,p,signature}=verified(path.join(dir,z.file),y,z),entries=m.years[y]??(m.years[y]=[]),last=entries.at(-1);
  if(last?.signature===signature)continue;
  if(last&&Date.parse(z.checkedAt)<=Date.parse(last.checkedAt))throw Error("Fotografia material fora de ordem: "+y);
  const file=y+"/"+z.sha256+".json",dest=path.join(hdir,file);
  if(fs.existsSync(dest)){if(sha(fs.readFileSync(dest))!==z.sha256)throw Error("Arquivo imutável divergente: "+file)}else write(dest,raw);
  entries.push({file,sha256:z.sha256,signature,checkedAt:p.checkedAt,count:z.count,details:z.details});added++;
 }
 R.validateHistory(m);
 if(added)write(path.join(hdir,"manifest.json"),JSON.stringify(m)+"\n");
 return {added,years:Object.keys(m.years).length}
}
if(require.main===module){const dir=path.join(__dirname,"../updates/ciclo/mendonca");if(process.argv.includes("--verify")){const m=verifyHistory(dir);console.log("Histórico verificado:",Object.values(m.years).reduce((n,a)=>n+a.length,0),"fotografias")}else console.log("Arquivo contratual:",archive(dir))}
module.exports={archive,verifyHistory,sha};
