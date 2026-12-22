"use strict";
const fs=require("node:fs"),P=require("node:path"),crypto=require("node:crypto"),R=require("../regional"),H=require("../regional-history"),O=require("../obras"),C=require("../data-core");
const dir=P.join(__dirname,"..",H.path),sha=b=>crypto.createHash("sha256").update(b).digest("hex"),bytes=x=>Buffer.from(JSON.stringify(x)+"\n"),now=()=>new Date().toISOString();
const txt=(x,n=2400)=>String(x??"").replace(/\s+/g," ").trim().replace(/(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d)/g,"[identificação omitida]").slice(0,n);
function money(x){if(x==null||x==="")return null;if(typeof x!=="string"||!/^[-]?\d+(?:,\d{1,12})?$/.test(x))throw Error("valor inválido");const v=Number(x.replace(",","."))*100,n=Math.round(v);if(!Number.isSafeInteger(n)||Math.abs(n)>9e12||Math.abs(n-v)>.0001)throw Error("centavos inválidos");return n}
function date(x){if(!x)return "";let m=String(x).match(/^(\d\d)\/(\d\d)\/(\d{4})(?: |$)/);if(!m)throw Error("data inválida");let s=m[3]+"-"+m[2]+"-"+m[1];if(new Date(s).toISOString().slice(0,10)!==s)throw Error("data inválida");return s}
function project(raw,k,checkedAt,sourceSha256,method="api-http"){
 const [city,year,kind]=H.keyParts(k),cfg=R.configs[city],expected="PREFEITURA MUNICIPAL DE "+H.norm(cfg.name),rows=[];let excluded=0;
 if(!Array.isArray(raw)||!raw.length||raw.length>100000)throw Error("lista vazia ou incompatível");
 for(const x of raw){
  const isContract=kind==="contract",required=isContract?["CODIGO","ANO","INSMF","FORNECEDOR","OBJETO","DTASSI","VALCON","ADITADO","EMPENHADO","LIQUIDADO"]:["NUMERO_EMENDA","ANO","AUTOR","ESFERA_ORIGEM","OBJETO","ATO_NORMATIVO","VALOR_TOTAL","RECEITA","EMPENHADO","LIQUIDADO","PAGO"];
  if(!x||typeof x!=="object"||String(x.EMPRESA)!==cfg.entity||H.norm(isContract?x.ENTIDADE:x.NOMEEMPRESA)!==expected||required.some(f=>!Object.hasOwn(x,f)))throw Error("entidade ou esquema divergente");
  if(isContract){const cnpj=C.companyId(x.INSMF);if(!cnpj){excluded++;continue}const object=txt(x.OBJETO_COMPLETO||x.OBJETO);rows.push({code:txt(x.CODIGO,35),year:Number(x.ANO),cnpj,name:txt(x.FORNECEDOR,240),object,signed:date(x.DTASSI),cancelled:txt(x.DTANULA,100),amounts:["VALCON","ADITADO","EMPENHADO","LIQUIDADO"].map(a=>money(x[a])),category:O.classify(object)||"other"})}
  else{const object=txt(x.OBJETO||x.RESUMO),act=txt(x.ATO_NORMATIVO);rows.push({number:txt(x.NUMERO_EMENDA,35),year:Number(x.ANO),author:txt(x.AUTOR,240),sphere:txt(x.ESFERA_ORIGEM,30),object,act,instrument:R.instrument(act),amounts:["VALOR_TOTAL","RECEITA","EMPENHADO","LIQUIDADO","PAGO"].map(a=>money(x[a])),category:O.classify(object)||"other"})}
 }
 rows.sort((a,b)=>H.identity(a,kind).localeCompare(H.identity(b,kind),"en"));
 return H.validatePack({schema:1,city,year,kind,source:H.src(city,year,kind),sourceSha256,checkedAt,method,scope:"lista",sourceCount:raw.length,excluded,rows},k,null,C.companyId)
}
function atomic(file,data){fs.mkdirSync(P.dirname(file),{recursive:true});const tmp=file+".tmp";fs.writeFileSync(tmp,data);fs.renameSync(tmp,file)}
function readCatalog(base=dir){return H.validateCatalog(JSON.parse(fs.readFileSync(P.join(base,"manifest.json"),"utf8")))}
function saveCatalog(m,base=dir){H.validateCatalog(m);atomic(P.join(base,"manifest.json"),bytes(m))}
function verified(base,k,v){const b=fs.readFileSync(P.join(base,v.file));if(sha(b)!==v.sha256)throw Error("SHA-256 divergente");const p=H.validatePack(JSON.parse(b),k,v,C.companyId);if(sha(H.sign(p))!==v.signature)throw Error("Assinatura material divergente");return p}
function verify(m,base=dir){H.validateCatalog(m);for(const [k,e] of Object.entries(m.entries))for(const v of e.versions)verified(base,k,v);return m}
function accept(m,k,p,base=dir){
 H.validatePack(p,k,null,C.companyId);const e=m.entries[k]||(m.entries[k]={versions:[],lastAttempt:null}),last=e.versions.at(-1),signature=sha(H.sign(p));
 if(last){verified(base,k,last);if(p.checkedAt<last.checkedAt)throw Error("captura fora de ordem")}
 if(last?.signature!==signature){const b=bytes(p),digest=sha(b),[city,y,kind]=H.keyParts(k),file=city+"/"+y+"/"+kind+"-"+digest+".json",v={file,sha256:digest,signature,checkedAt:p.checkedAt,count:p.rows.length,sourceCount:p.sourceCount,scope:p.scope};if(fs.existsSync(P.join(base,file))&&sha(fs.readFileSync(P.join(base,file)))!==digest)throw Error("arquivo imutável divergente");atomic(P.join(base,file),b);e.versions.push(v)}
 e.lastAttempt={at:p.checkedAt,status:"ok",message:"Lista validada"};
}
function failure(m,k,e,at=now()){const entry=m.entries[k]||(m.entries[k]={versions:[],lastAttempt:null});entry.lastAttempt={at,status:"falha",message:e instanceof Error&&/^HTTP \d{3}$/.test(e.message)?e.message:"Resposta indisponível ou incompatível"}}
async function fetchData(url){const res=await fetch(url,{headers:{Accept:"application/json","User-Agent":"Transparencia-SP (dados abertos)"},redirect:"error",signal:AbortSignal.timeout(18000)});if(!res.ok)throw Error("HTTP "+res.status);const reader=res.body.getReader(),chunks=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;if((size+=value.length)>25_000_000){await reader.cancel();throw Error("resposta excessiva")}chunks.push(Buffer.from(value))}const b=Buffer.concat(chunks);return {raw:JSON.parse(b.toString("utf8").replace(/^\uFEFF/,"")),digest:sha(b)}}
async function run(){const m=verify(readCatalog()),year=Number(new Intl.DateTimeFormat("en",{year:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date())),years=[...new Set([Math.max(2026,year-1),year])].filter(y=>y>=2026&&y<=2099);for(const y of years)for(const city of Object.keys(R.configs)){for(const kind of Object.keys(H.types)){const k=H.key(city,y,kind);try{const {raw,digest}=await fetchData(H.src(city,y,kind));const p=project(raw,k,now(),digest);accept(m,k,p);console.log(k,p.rows.length,"de",p.sourceCount)}catch(e){failure(m,k,e);console.log(k,m.entries[k].lastAttempt.message)}saveCatalog(m)}}verify(m)}
module.exports={project,accept,failure,verify,readCatalog,saveCatalog,sha,money};
if(require.main===module){if(process.argv.includes("--verify")){verify(readCatalog());console.log("Histórico regional íntegro")}else run().catch(e=>{console.error("Falha no histórico regional:",e.message);process.exitCode=1})}
