/* Bounded TCESP supplier export snapshots; public CNPJ only. No guessed year filter,
 * no full-state bulk download, no free-text histories. Preserve earlier valid files. */
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const C=require("../data-core.js");
const root=path.resolve(__dirname,".."),dir=path.join(root,"updates","statewide"),catalogPath=path.join(dir,"catalog.json");
const base="https://transparencia.tce.sp.gov.br/despesas-fornecedor",MAX=15_000_000,MAX_STATE=45_000_000,MAX_SITE=920_000_000,MAX_ATTEMPTS=8,BUDGET=105_000;
const digest=b=>crypto.createHash("sha256").update(b).digest("hex");
function yearOptions(html){
 const select=[...html.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/gi)].find(m=>/\bid=["']edit-exercicio["']/i.test(m[0].split(">")[0])||/\bname=["']exercicio["']/i.test(m[0].split(">")[0]));
 if(!select)throw Error("Seletor de exercícios não encontrado no TCESP.");
 const out=new Map();
 for(const match of select[1].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)){
  const value=/\bvalue=["']([^"']+)["']/i.exec(match[1])?.[1],label=match[2].replace(/<[^>]*>/g,"").trim();
  if(/^20\d{2}$/.test(label)&&/^\d{1,4}$/.test(value||"")){if(out.has(+label))throw Error("Exercício duplicado");out.set(+label,value)}
 }
 if(!out.size||new Set(out.values()).size!==out.size)throw Error("Filtros TCESP não reconhecidos");
 return out
}
function officialUrl(id,year,options){
 if(C.companyId(id)!==id||!options.has(year))throw Error("CNPJ ou exercício indisponível na fonte");
 return base+"/csv?"+new URLSearchParams({nr_identificador_despesa:id,exercicio:options.get(year),mes:"All",evento:"All",municipio:"",page:"",_format:"csv"});
}
function decode(bytes){try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes)}catch{return new TextDecoder("windows-1252").decode(bytes)}}
function snapshot(bytes,id,year,url,checkedAt=new Date().toISOString()){
 if(bytes.length>MAX)throw Error("CSV acima do limite");
 const rows=C.supplierCsv(decode(bytes),id); // exact corporate CNPJ on every row; no raw free-text columns
 if(rows.some(r=>r.year!==year))throw Error("Exercício retornado divergente");
 if(!rows.length)throw Error("Resposta vazia: não certifica ausência de despesas");
 C.supplierCsvSummary(rows,year); // verify safe accumulator
 return {schema:1,id,year,checkedAt,source:url,sourceSha256:digest(bytes),count:rows.length,limitReached:rows.length===10000,rows}
}
function atomic(file,bytes){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+".tmp";fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,file)}
function json(file){return JSON.parse(fs.readFileSync(file,"utf8"))}
function fileSize(p){return fs.existsSync(p)?fs.statSync(p).size:0}
function dirSize(p){if(!fs.existsSync(p))return 0;let n=0;for(const d of fs.readdirSync(p,{withFileTypes:true})){const full=path.join(p,d.name);if(d.isDirectory())n+=dirSize(full);else if(d.isFile())n+=fileSize(full)}return n}
function candidates(suppliers,years,catalog,now){
 const ranked=suppliers.filter(s=>s.id&&C.companyId(s.id)===s.id&&Array.isArray(s.cities)).sort((a,b)=>b.cities.length-a.cities.length||a.id.localeCompare(b.id));
 const seen=new Set(),all=[];
 for(const s of ranked)for(const year of years){const k=s.id+"|"+year;if(seen.has(k))continue;seen.add(k);const old=catalog.entries[k],failure=catalog.failures[k],last=Date.parse(failure?.attemptedAt||old?.checkedAt||"");const age=Number.isFinite(last)?now-last:Infinity;
  if(failure&&age<7*86400_000)continue;
  if(old&&!failure&&age<(year===years[0]?30:180)*86400_000)continue;
  all.push({id:s.id,year,key:k,shared:s.cities.length,old:Boolean(old),age})
 }
 // Reserve capacity for refreshes; new CNPJs are prioritized by number of indexed municipalities.
 const fresh=all.filter(x=>!x.old),refresh=all.filter(x=>x.old).sort((a,b)=>b.age-a.age);
 return [...refresh.slice(0,2),...fresh,...refresh.slice(2)].slice(0,MAX_ATTEMPTS)
}
async function fetchBytes(url,deadline,max=MAX){
 const remain=Math.min(25_000,deadline-Date.now());if(remain<=0)throw Error("Orçamento de tempo esgotado");
 const control=new AbortController(),timer=setTimeout(()=>control.abort(),remain);
 try{const r=await fetch(url,{signal:control.signal,redirect:"follow",headers:{Accept:"text/csv,text/html;q=0.8,*/*;q=0.2","User-Agent":"Transparencia-SP/1.14 (consulta pública limitada)"}});if(!r.ok)throw Error("HTTP "+r.status);const finalUrl=new URL(r.url);if(!["https://transparencia.tce.sp.gov.br","https://www.transparencia.tce.sp.gov.br"].includes(finalUrl.origin)||finalUrl.pathname!==new URL(url).pathname)throw Error("Redirecionamento inesperado da fonte");const len=Number(r.headers.get("content-length"));if(Number.isFinite(len)&&len>max)throw Error("Resposta acima do limite");
  const parts=[];let n=0;for await(const chunk of r.body){n+=chunk.length;if(n>max){control.abort();throw Error("Resposta acima do limite")};parts.push(Buffer.from(chunk))}return Buffer.concat(parts,n)
 }finally{clearTimeout(timer)}
}
async function run(){
 const started=Date.now(),deadline=started+BUDGET,nowYear=Number(new Intl.DateTimeFormat("en",{year:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date()));
 let catalog=fs.existsSync(catalogPath)?json(catalogPath):{schema:1,entries:{},failures:{}};
 if(catalog.schema!==1||!catalog.entries||!catalog.failures)throw Error("Catálogo incompatível");
 if(!fs.existsSync(path.join(root,"updates","suppliers.json")))throw Error("Cadastros locais indisponíveis");
 const s=json(path.join(root,"updates","suppliers.json"));if(s.schema!==1||!Array.isArray(s.suppliers))throw Error("Cadastros locais inválidos");
 const choices=candidates(s.suppliers,[nowYear,nowYear-1],catalog,started);
 if(!choices.length){console.log("Sem novas extrações elegíveis");return}
 const total0=dirSize(path.join(root,"updates"));let stateSize=dirSize(dir),siteSize=total0,ok=0,consecutive=0,attempted=0;
 if(stateSize>=MAX_STATE||siteSize>=MAX_SITE){console.log("Limite de armazenamento; snapshots preservados.");return}
 let options;
 try{options=yearOptions(decode(await fetchBytes(base,deadline,2_000_000)))}catch(e){catalog.checkedAt=new Date().toISOString();catalog.lastRun={attemptedAt:catalog.checkedAt,status:"fonte indisponível",reason:String(e.message).slice(0,150)};atomic(catalogPath,JSON.stringify(catalog)+"\n");console.log("Fonte/formulário TCESP indisponível:",catalog.lastRun.reason);throw e}
 for(const c of choices){
  if(Date.now()+1000>=deadline||consecutive>=2)break;
  if(!options.has(c.year)){console.log("Exercício não oferecido pelo TCESP",c.year);continue}
  attempted++;
  try{
   const url=officialUrl(c.id,c.year,options),bytes=await fetchBytes(url,deadline),d=snapshot(bytes,c.id,c.year,url),encoded=Buffer.from(JSON.stringify(d)+"\n");
   const sha=digest(encoded),rel=c.year+"/"+c.id+"-"+sha.slice(0,16)+".json",p=path.join(dir,rel),old=catalog.entries[c.key],oldFile=old?.file===c.year+"/"+c.id+"-"+String(old?.sha256||"").slice(0,16)+".json"?path.join(dir,old.file):null,delta=encoded.length-(oldFile?fileSize(oldFile):0);
   if(stateSize+delta>MAX_STATE||siteSize+delta>MAX_SITE){console.log("Limite de armazenamento; interrompendo sem substituir arquivos existentes.");break}
   atomic(p,encoded);stateSize+=delta;siteSize+=delta;
   catalog.entries[c.key]={id:c.id,year:c.year,file:rel,sha256:sha,sourceSha256:d.sourceSha256,count:d.count,limitReached:d.limitReached,checkedAt:d.checkedAt};
   delete catalog.failures[c.key];catalog.checkedAt=new Date().toISOString();atomic(catalogPath,JSON.stringify(catalog)+"\n");if(oldFile&&oldFile!==p&&fs.existsSync(oldFile))fs.unlinkSync(oldFile);ok++;consecutive=0;console.log("OK",c.id,c.year,d.count,d.limitReached?"limite atingido":"");
  }catch(e){catalog.failures[c.key]={id:c.id,year:c.year,attemptedAt:new Date().toISOString(),reason:String(e.message||e).slice(0,180)};consecutive++;console.log("Falha",c.id,c.year,catalog.failures[c.key].reason)}
  catalog.checkedAt=new Date().toISOString();atomic(catalogPath,JSON.stringify(catalog)+"\n");
  if(Date.now()+1000<deadline)await new Promise(r=>setTimeout(r,800));
 }
 catalog.checkedAt=new Date().toISOString();catalog.lastRun={attemptedAt:catalog.checkedAt,status:ok?"validado":"nenhuma nova fotografia validada",attempted,validated:ok};atomic(catalogPath,JSON.stringify(catalog)+"\n");
 console.log("Fotografias estaduais:",ok,"validadas de",attempted,"tentadas; anteriores preservadas.");
 if(attempted&&!ok)throw Error("Nenhuma nova fotografia validada");
}
function test(){
 const id="10558895000138",other="10558895001100",options=yearOptions('<select name="exercicio" id="edit-exercicio"><option value="All">- Qualquer -</option><option value="1">2026</option><option selected value="2">2025</option></select>');
 assert.equal(options.get(2025),"2");assert.throws(()=>yearOptions("<html>erro</html>"));
 const header="Exercício;Município;Órgão;Mês;Evento;Número do Empenho;CPF / CNPJ / Ident.Esp.;Nome do Fornecedor;Data do evento;Valor";
 const b=Buffer.from(header+"\n2025;Mendonça;PREFEITURA;Janeiro;Valor Pago;1;"+id+";TESTE;02/01/2025;10,00");
 const url=officialUrl(id,2025,options),d=snapshot(b,id,2025,url);assert.equal(d.count,1);assert.equal(d.rows[0].cents,1000);assert.equal(d.sourceSha256,digest(b));assert.ok(url.includes("exercicio=2"));
 assert.throws(()=>snapshot(b,other,2025,url));assert.throws(()=>snapshot(b,id,2026,url));assert.throws(()=>snapshot(Buffer.from(header),id,2025,url));
 const cs=candidates([{id, cities:["a","b"]},{id:other,cities:["a"]}],[2026,2025],{entries:{},failures:{}},Date.now());assert.equal(cs[0].id,id);assert.equal(cs[0].year,2026);assert.equal(cs.length,4);
 console.log("TCESP statewide self-test OK")
}
if(require.main===module){if(process.argv.includes("--self-test"))test();else run().catch(e=>{console.error(e.message);process.exitCode=1})}
