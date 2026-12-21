/* Monthly official public payroll. Independent scope; no identity inference. */
(function(root){
"use strict";
const configs={mendonca:{base:"https://transparencia.mendonca.sp.gov.br/transparencia",entity:"1",name:"Mendonça"},"jose-bonifacio":{base:"https://transparencia.josebonifacio.sp.gov.br",entity:"2",name:"José Bonifácio"},sales:{base:"https://transparencia.sales.sp.gov.br/transparencia",entity:"1",name:"Sales"}};
const months=["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const officials={mendonca:"https://transparencia.mendonca.sp.gov.br/transparencia/?AcessoIndividual=LnkServidores","jose-bonifacio":"https://transparencia.josebonifacio.sp.gov.br/Default.aspx",sales:"https://transparencia.sales.sp.gov.br/transparencia/?AcessoIndividual=LnkServidores"};
const keyOK=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k);
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLocaleUpperCase("pt-BR");
const fmtMonth=k=>months[+k.slice(5,7)]+"/"+k.slice(0,4);
const source=(city,key)=>configs[city].base+"/VersaoJson/Pessoal/?"+new URLSearchParams({ConectarExercicio:key.slice(0,4),Listagem:"Servidores",Empresa:configs[city].entity,Ano:key.slice(0,4),MesFinalPeriodo:key.slice(5,7)});
const hashOK=s=>/^[0-9a-f]{64}$/.test(s);
function stats(rows){
 const q={count:rows.length,names:new Set(rows.map(r=>r[0].trim().replace(/\s+/g," ").toUpperCase())).size,gross:0,discount:0,net:0,missing:[0,0,0],positive:0,mismatch:0};
 for(const r of rows){[1,2,3].forEach((i,j)=>{if(r[i]===null)q.missing[j]++;else q[["gross","discount","net"][j]]+=r[i]});if(r[1]>0)q.positive++;if([1,2,3].every(i=>r[i]!==null)&&r[1]-r[2]!==r[3])q.mismatch++}
 return q
}
function validateManifest(d,city){
 if(!configs[city]||d?.schema!==1||d.city!==city||d.entity!==configs[city].entity||!d.months||typeof d.months!=="object"||Array.isArray(d.months))throw Error("Manifesto de folha inválido");
 for(const [key,p] of Object.entries(d.months)){if(!keyOK(key)||p.file!==key+".json"||p.source!==source(city,key)||p.reference!=="Folha Mensal - "+months[+key.slice(5,7)]||!hashOK(p.sha256)||!hashOK(p.sourceSha256)||!Number.isFinite(Date.parse(p.checkedAt))||!["api-http","browser-rendered-json"].includes(p.captureMethod)||!["count","names","gross","discount","net","positive","mismatch"].every(k=>Number.isSafeInteger(p[k]))||p.count<1||p.count>50000||p.names<1||p.names>p.count||p.positive<0||p.positive>p.count||p.mismatch<0||p.mismatch>p.count||!Array.isArray(p.missing)||p.missing.length!==3||p.missing.some(n=>!Number.isInteger(n)||n<0||n>p.count))throw Error("Competência de folha inválida")}
 return d
}
function validatePack(d,city,key,meta){
 if(d?.schema!==1||d.city!==city||d.entity!==configs[city].entity||d.key!==key||!Array.isArray(d.rows)||d.rows.length!==meta.count||["source","sourceSha256","checkedAt","captureMethod","reference"].some(k=>d[k]!==meta[k]))throw Error("Arquivo de folha incompatível");
 for(const r of d.rows){if(!Array.isArray(r)||r.length!==7||typeof r[0]!=="string"||!r[0].trim()||[1,2,3].some(i=>r[i]!==null&&!Number.isSafeInteger(r[i]))||[4,5].some(i=>typeof r[i]!=="string")||(r[6]!==null&&(!Number.isFinite(r[6])||r[6]<0||r[6]>168)))throw Error("Linha de folha inválida")}
 const actual=stats(d.rows);if(Object.keys(actual).some(k=>JSON.stringify(actual[k])!==JSON.stringify(meta[k])))throw Error("Total de folha incompatível");
 return d
}
function compare(a,b,year){const keys=Object.keys(a?.months||{}).filter(k=>keyOK(k)&&k.startsWith(year+"-")&&b?.months[k]).sort();return{keys,rows:keys.map(k=>({key:k,a:a.months[k],b:b.months[k]}))}}
function amount(s){s=String(s??"").trim();if(!s)return null;if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s))return Math.round(Number(s.replace(/\./g,"").replace(",","."))*100);if(/^\d+(?:[,.]\d{1,2})?$/.test(s))return Math.round(Number(s.replace(",","."))*100);return NaN}
// Comparison works on exact normalized names, never on identity. Preserve source rows.
function groups(rows){const m=new Map();for(const r of rows){const n=norm(r[0]);if(!m.has(n))m.set(n,[]);m.get(n).push(r)}return m}
function previousKey(key){const y=+key.slice(0,4),m=+key.slice(5,7);return m===1?(y-1)+"-12":y+"-"+String(m-1).padStart(2,"0")}
function variations(before,after,minCents=50000,minPct=20){
 const a=groups(before),b=groups(after),out=[],skipped={absent:0,ambiguous:0,incomplete:0,eligible:0};
 for(const [name,rs] of b){
  const ps=a.get(name);if(!ps){skipped.absent++;continue}
  if(rs.length!==1||ps.length!==1){skipped.ambiguous++;continue}
  const x=ps[0],y=rs[0];if(x[1]===null||y[1]===null||x[1]<=0||y[1]<=0){skipped.incomplete++;continue}
  skipped.eligible++;const delta=y[1]-x[1],pct=100*delta/x[1];
  if(delta!==0&&Math.abs(delta)>=minCents&&Math.abs(pct)>=minPct)out.push({name,before:x,after:y,delta,pct})
 }
 out.sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta)||x.name.localeCompare(y.name,"pt-BR"));return{out,skipped}
}
function crossNames(a,b){
 const ag=groups(a),bg=groups(b),results=[];
 for(const [name,ar] of ag){const br=bg.get(name);if(!br)continue;
  const ap=ar.filter(r=>r[1]>0),bp=br.filter(r=>r[1]>0);
  if(ap.length&&bp.length)results.push({name,a:ap,b:bp,countA:ar.length,countB:br.length})
 }
 return results.sort((x,y)=>x.name.localeCompare(y.name,"pt-BR"))
}
// Regional results retain every source row; they never consolidate identities.
function regionalSearch(snapshots,query,lo=null,hi=null,exact=false){
 const q=norm(query),out=[];
 for(const {city,key,rows} of snapshots)for(const row of rows){
  const name=norm(row[0]);
  if(q&&(exact?name!==q:!name.includes(q)))continue;
  if(lo!==null&&(row[1]===null||row[1]<lo)||hi!==null&&(row[1]===null||row[1]>hi))continue;
  out.push({city,key,row})
 }
 return out.sort((a,b)=>b.key.localeCompare(a.key)||a.row[0].localeCompare(b.row[0],"pt-BR")||a.city.localeCompare(b.city))
}
function regionalCross(snapshots){
 const grouped=new Map();
 for(const {city,key,rows} of snapshots)for(const row of rows){
  if(!(row[1]>0))continue;
  const name=norm(row[0]),id=key+"|"+name;
  if(!grouped.has(id))grouped.set(id,{key,name,hits:[],cities:new Set()});
  const g=grouped.get(id);g.hits.push({city,key,row});g.cities.add(city)
 }
 return [...grouped.values()].filter(g=>g.cities.size>1).sort((a,b)=>b.key.localeCompare(a.key)||a.name.localeCompare(b.name,"pt-BR"))
}
function payDistribution(rows){
 const values=rows.filter(r=>r[1]>0).map(r=>r[1]).sort((a,b)=>a-b),n=values.length;
 const percentile=p=>n?values[Math.max(0,Math.ceil(n*p)-1)]:null;
 const median=n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null;
 const buckets=[["Até R$ 2 mil",0,200000],["Mais de R$ 2 mil até R$ 4 mil",200000,400000],["Mais de R$ 4 mil até R$ 8 mil",400000,800000],["Mais de R$ 8 mil até R$ 15 mil",800000,1500000],["Mais de R$ 15 mil",1500000,Infinity]].map(([label,lo,hi])=>({label,count:values.filter(x=>x>lo&&x<=hi).length}));
 const roles=new Map();for(const r of rows){if(!(r[1]>0)||!r[4].trim())continue;const k=r[4];if(!roles.has(k))roles.set(k,[]);roles.get(k).push(r[1])}
 return{n,median,p90:percentile(.9),buckets,roles:[...roles].map(([role,v])=>{v.sort((a,b)=>a-b);return{role,count:v.length,median:(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2}}).sort((a,b)=>b.count-a.count||a.role.localeCompare(b.role,"pt-BR"))}
}
function yearComparison(manifest,y){
 const a=manifest?.months||{},keys=Object.keys(a).filter(k=>k.startsWith(y+"-")&&a[(+y-1)+k.slice(4)]).sort();
 return keys.map(k=>({key:k,previous:(+y-1)+k.slice(4),a:a[(+y-1)+k.slice(4)],b:a[k]}))
}
const api={configs,months,source,fmtMonth,norm,stats,validateManifest,validatePack,compare,amount,previousKey,variations,crossNames,payDistribution,yearComparison,regionalSearch,regionalCross};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
root.MunicipalFolha=api;
api.mount=function(){
 const host=document.getElementById("folhaSec");if(!host||!root.TCESP_CITY)return;const city=CITY.id,c=configs[city];let peer=Object.keys(configs).find(k=>k!==city);
 const notes=["Fonte municipal Servidores — folha mensal normal do Executivo (entidade indicada na requisição). A resposta não contém código de entidade para confirmação independente.","Registros da folha não equivalem a servidores únicos, vínculos ativos ou pagamentos bancários. Nomes iguais podem ser homônimos ou múltiplos vínculos.","Proventos, descontos agregados e líquido são os campos publicados, não uma reconstrução contábil de despesa de pessoal; não incluem necessariamente 13º, férias ou folhas extras. Valores ausentes permanecem ausentes, inclusive no total.","Nenhum CPF, matrícula, identificador interno, dado bancário, detalhe de desconto ou data pessoal de admissão/desligamento é republicado. Cargo, subdivisão funcional e jornada só aparecem quando a fonte informa.","Coincidências nominais com diárias são pistas documentais; não confirmam identidade, não são somadas à folha e podem já estar nela incluídas."];
 const add=(p,t,text,attrs={})=>{const e=document.createElement(t);if(text!==undefined)e.textContent=String(text);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);p.append(e);return e},button=(p,label,fn)=>{const b=add(p,"button",label,{type:"button"});b.onclick=fn;return b},link=(p,label,url)=>add(p,"a",label,{href:url,target:"_blank",rel:"noopener noreferrer"}),cash=v=>v===null?"Não informado":brl(v/100),fmt=n=>Number(n).toLocaleString("pt-BR"),date=s=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}),doc=cc=>configs[cc].base+"/versaoJson/DadosAbertos/";
 const table=(p,heads,rows,attr)=>{const wrap=add(p,"div",undefined,{class:"audit-tablewrap"}),t=add(wrap,"table",undefined,{class:"audit-table",...(attr?{[attr]:""}:{})}),h=add(add(t,"thead"),"tr");heads.forEach(v=>add(h,"th",v));const body=add(t,"tbody");for(const row of rows){const tr=add(body,"tr");row.forEach(v=>add(tr,"td",v))}return body};
 const card=(p,title,attribute,open=true)=>{const d=add(p,"details",undefined,{class:"card audit-section",[attribute]:""});d.open=open;add(d,"summary",title);return d};
 const observed=(s,field,j)=>s.missing[j]===s.count&&s.count>0?"Não informado":cash(s[field]);
 const metrics=(p,s)=>{const d=add(p,"div",undefined,{class:"cards"});d.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr));gap:8px;margin:12px 0";for(const [l,v] of [["Registros",fmt(s.count)],["Nomes distintos",fmt(s.names)],["Proventos informados",observed(s,"gross",0)],["Descontos informados",observed(s,"discount",1)],["Líquido informado",observed(s,"net",2)],["Linhas com proventos positivos",fmt(s.positive)]]){const a=add(d,"div",undefined,{class:"metric card"});add(a,"small",l);add(a,"strong",v)}return d};
 const downloadRows=(title,rows)=>csvDownload([title,...rows]);
 const manifests=new Map(),mErrors=new Map(),pending=new Map(),packs=new Map(),packErrors=new Map();let key="",search="",role="",unit="",min="",max="",field="gross",sort="gross",page=0,exact="",profileToken=0,current=null;
 const get=async url=>{const r=await fetch(url,{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error("HTTP "+r.status);return r};
 const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 function loadManifest(cc){if(manifests.has(cc)||pending.has(cc)||mErrors.has(cc))return;const p=get("updates/folha/"+cc+"/manifest.json").then(r=>r.json()).then(d=>manifests.set(cc,validateManifest(d,cc))).catch(e=>mErrors.set(cc,e.message)).finally(()=>{pending.delete(cc);if(tab==="folha")paint()});pending.set(cc,p)}
 async function pack(cc,k){const id=cc+"|"+k;if(packs.has(id))return packs.get(id);if(pending.has(id))return pending.get(id);const meta=manifests.get(cc)?.months[k];if(!meta)throw Error("Competência não disponível");
  const task=(async()=>{const r=await get("updates/folha/"+cc+"/"+meta.file),raw=await r.arrayBuffer();if(await digest(raw)!==meta.sha256)throw Error("SHA-256 divergente");const p=validatePack(JSON.parse(new TextDecoder().decode(raw)),cc,k,meta);packs.set(id,p);return p})().finally(()=>pending.delete(id));pending.set(id,task);return task
 }
 function requestPack(k){const id=city+"|"+k;if(packs.has(id)||pending.has(id)||packErrors.has(id))return;pack(city,k).catch(e=>packErrors.set(id,e.message)).finally(()=>{if(tab==="folha"&&key===k)paint()})}
 const rowHeads=["Nome informado","Cargo informado","Unidade/subdivisão","Jornada semanal","Proventos","Descontos","Líquido"];
 const rowCells=r=>[r[0],r[4]||"Não informado",r[5]||"Não informado",r[6]===null?"Não informado":r[6]+" h",cash(r[1]),cash(r[2]),cash(r[3])];
 const reportTable=(caption,heads,rows)=>({caption,rows:[heads,...rows].map((r,i)=>({header:i===0,cells:r.map(v=>({text:String(v??"—"),span:1}))}))});
 function report(scope,params,metric,tables,metadata,rows,extra=[]){
  const model={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:city,scope,portal:"https://transparencia-sp.github.io/",globalFilters:params,controls:[],metrics:metric,charts:[],tables,sources:[...new Set(metadata.map(x=>x.source))],notes:[...notes,...extra],evidence:{periods:metadata,rows},lines:[]};openDocumentaryReport(host,scope,true,model)
 }
 function reportCurrent(){if(!current){alert("Aguarde a competência.");return}const {rows,meta,k}=current,s=stats(rows),limit=500,listed=rows.length<=limit,tableData=listed?[reportTable("Registros do recorte",rowHeads,rows.map(rowCells))]:[reportTable("Resumo do recorte",["Indicador","Valor"],[["Registros",s.count],["Nomes distintos",s.names],["Proventos informados",observed(s,"gross",0)],["Descontos informados",observed(s,"discount",1)],["Líquido informado",observed(s,"net",2)],["Linhas com dados monetários ausentes",s.missing.join(" / ")]])];report("Folha mensal — "+fmtMonth(k),{Competência:fmtMonth(k),Entidade:"Prefeitura (fonte municipal)",Pesquisa:search||"Todas",Cargo:role||"Todos",Subdivisão:unit||"Todas","Nome exato":exact||"Todos","Faixa":(min||"sem mínimo")+" – "+(max||"sem máximo"),Campo:field,"Registros no recorte":rows.length},[{label:"Proventos informados",value:cash(s.gross)},{label:"Líquido informado",value:cash(s.net)}],tableData,[{key:k,...meta}],listed?rows:undefined,listed?[]:["PDF sintético: recorte superior a 500 linhas; use CSV para exportar os registros integrais."]) }
 function exportCurrent(){if(!current){alert("Aguarde a competência.");return}const {rows,k,meta}=current;downloadRows(["Competência",...rowHeads,"Fonte","Extração UTC","SHA-256 da origem","SHA-256 do arquivo"],rows.map(r=>[k,...rowCells(r),meta.source,meta.checkedAt,meta.sourceSha256,meta.sha256]))}
 function coverageBox(p,a,b){
  const catalog=[...manifests.entries()];
  const d=card(p,"Cobertura histórica e exercícios comparáveis","data-folha-coverage",false);
  add(d,"p","Competências fechadas de 2024 em diante. Falha de consulta não significa ausência de folha. Uma competência preservada pode ter falhado na atualização mais recente.");
  const nowSP=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).formatToParts(new Date()),year=+nowSP.find(x=>x.type==="year").value,month=+nowSP.find(x=>x.type==="month").value;
  const years=[...new Set([year,year-1,year-2,...catalog.flatMap(([,m])=>Object.keys(m.months).map(k=>+k.slice(0,4)))])].sort((x,y)=>y-x);
  const rows=[];
  for(const y of years)for(const [cc,manifest] of catalog){
   if(!manifest)continue;const expected=Array.from({length:y===year?month-1:12},(_,i)=>y+"-"+String(i+1).padStart(2,"0"));
   if(!expected.length)continue;const ok=expected.filter(k=>manifest.months[k]),fail=expected.filter(k=>!manifest.months[k]&&manifest.failures?.[k]),other=expected.filter(k=>!manifest.months[k]&&!manifest.failures?.[k]);
   rows.push([configs[cc].name,y,ok.length+"/"+expected.length,ok.map(k=>k.slice(5)).join(", ")||"—",fail.map(k=>k.slice(5)).join(", ")||"—",other.map(k=>k.slice(5)).join(", ")||"—"])
  }
  table(d,["Município","Exercício","Verificadas","Meses disponíveis","Falha sem base","Pendentes"],rows,"data-folha-coverage-table");
  const failures=catalog.flatMap(([cc,m])=>Object.entries(m?.failures||{}).filter(([k])=>keyOK(k)).map(([k,f])=>[configs[cc].name,fmtMonth(k),m.months[k]?"Base preservada":"Sem base validada",date(f.checkedAt),f.reason||"Falha não especificada"]));
  if(failures.length){const fd=card(d,"Tentativas registradas ("+failures.length+")","data-folha-failures",false);table(fd,["Município","Competência","Situação","Última tentativa","Resultado"],failures)}
  const comparisons=yearComparison(a,key.slice(0,4));add(d,"h4","Mesmo mês do exercício anterior");
  if(!comparisons.length){add(d,"p","Nenhum mês em comum com o ano anterior disponível nesta base.");return}
  const rows2=comparisons.map(x=>[fmtMonth(x.key),cash(x.a.gross),cash(x.b.gross),cash(x.b.gross-x.a.gross),x.a.gross>0?((x.b.gross-x.a.gross)/x.a.gross*100).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—",x.a.missing[0]+" / "+x.b.missing[0]]);
  add(d,"p","Comparação nominal de proventos informados nos mesmos meses; campos ausentes não são imputados nem ajustados por inflação.");
  const heads=["Competência atual","Ano anterior","Ano atual","Diferença","Variação","Proventos ausentes (anterior / atual)"];
  table(d,heads,rows2,"data-folha-yoy");
  const metadata=comparisons.flatMap(x=>[{city,key:x.previous,...x.a},{city,key:x.key,...x.b}]);
  button(d,"CSV interanual",()=>downloadRows([...heads,"Fonte anterior","SHA-256 anterior","Fonte atual","SHA-256 atual"],rows2.map((r,i)=>[...r,comparisons[i].a.source,comparisons[i].a.sourceSha256,comparisons[i].b.source,comparisons[i].b.sourceSha256])));button(d,"PDF interanual",()=>report("Folha — comparação interanual",{Exercício:key.slice(0,4),"Meses em comum":comparisons.length},[],[reportTable("Valores nominais",heads,rows2)],metadata,undefined))
 }
 function distributionBox(p,rows){
  const d=card(p,"Distribuição remuneratória e cargos","data-folha-distribution",false),q=payDistribution(rows);
  add(d,"p","Somente linhas com proventos positivos. A mediana e o percentil 90 são por registro, não por servidor, e não representam salário-base.");
  add(d,"p",fmt(q.n)+" linhas positivas · Mediana "+cash(q.median)+" · Percentil 90 "+cash(q.p90),{class:"value-hint"});
  table(d,["Faixa de proventos","Registros","Participação"],q.buckets.map(x=>[x.label,fmt(x.count),q.n?(100*x.count/q.n).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—"]),"data-folha-distribution-table");
  if(!q.roles.length){add(d,"p","A fonte não informa cargo nas linhas positivas.");return}
  const heads=["Cargo informado","Registros positivos","Mediana dos proventos"],rr=q.roles.map(x=>[x.role,x.count,cash(x.median)]);
  table(d,heads,rr.slice(0,40),"data-folha-role-summary");
  add(d,"p","Exibidos até 40 cargos por número de registros. CSV contém todos os cargos informados.");button(d,"CSV de cargos",()=>downloadRows(heads,rr))
 }
 function intelligenceBox(p,loaded,a,b){
  const k=loaded.key,pk=previousKey(k),d=card(p,"Análises de variação e nomes entre municípios","data-folha-intelligence",false);
  add(d,"p","Análises documentais, independentes dos filtros de pesquisa. Não inferem identidade, cargo acumulado, reajuste, horas extras ou irregularidade.");
  const v=add(d,"section");add(v,"h4","Variações expressivas de proventos");
  if(!a.months[pk])add(v,"p","Mês imediatamente anterior não disponível ("+fmtMonth(pk)+"). Não se comparam meses não consecutivos.");
  else{
   add(v,"p","Comparação "+fmtMonth(pk)+" → "+fmtMonth(k)+". Apenas nomes com uma linha em cada mês e proventos positivos; diferenças podem ter causas legítimas.");
   const controls=add(v,"div",undefined,{class:"daily-filters"}),label1=add(controls,"label","Diferença absoluta mínima (R$)"),in1=add(label1,"input",undefined,{type:"text","aria-label":"Diferença absoluta mínima (R$)"});in1.value="500";
   const label2=add(controls,"label","Variação absoluta mínima (%)"),in2=add(label2,"input",undefined,{type:"number",min:"0",max:"100000",step:"1","aria-label":"Variação absoluta mínima (%)"});in2.value="20";
   const result=add(v,"div",undefined,{"data-folha-variation-result":""});
   const btn=button(controls,"Comparar remunerações",async()=>{
    const lo=amount(in1.value),pct=Number(in2.value);result.replaceChildren();
    if(lo===null||!Number.isSafeInteger(lo)||lo<0||!in2.value.trim()||!Number.isFinite(pct)||pct<0||pct>100000){add(result,"p","Informe limites válidos.",{role:"status"});return}
    btn.disabled=true;add(result,"p","Verificando competência anterior…",{role:"status"});
    try{const prev=await pack(city,pk);if(!result.isConnected)return;
     const q=variations(prev.rows,loaded.rows,lo,pct),heads=["Nome informado","Cargo atual","Proventos anteriores","Proventos atuais","Diferença","Variação"];
     const rr=q.out.map(x=>[x.after[0],x.after[4]||"Não informado",cash(x.before[1]),cash(x.after[1]),cash(x.delta),x.pct.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%"]);
     result.replaceChildren();add(result,"p",q.out.length+" coincidências acima dos limites; "+q.skipped.eligible+" nomes comparáveis. Excluídos: "+q.skipped.absent+" sem nome no mês anterior, "+q.skipped.ambiguous+" com múltiplas linhas e "+q.skipped.incomplete+" com proventos não positivos ou ausentes.",{role:"status"});
     if(rr.length){table(result,heads,rr.slice(0,50),"data-folha-variations-table");add(result,"p","Mostrados até 50 resultados, por diferença absoluta. CSV integral.");
      button(result,"CSV de variações",()=>downloadRows(["Mês anterior","Mês atual",...heads,"Fonte anterior","SHA-256 anterior","Fonte atual","SHA-256 atual"],rr.map(r=>[pk,k,...r,a.months[pk].source,a.months[pk].sourceSha256,a.months[k].source,a.months[k].sourceSha256])));
      button(result,"PDF de variações",()=>report("Variações de proventos",{Anterior:pk,Atual:k,"Diferença mínima":cash(lo),"Variação mínima":pct+"%","Resultados":rr.length},[],[reportTable("Variações (até 50)",heads,rr.slice(0,50))],[{city,key:pk,...a.months[pk]},{city,key:k,...a.months[k]}],q.out,["Coincidências nominais com unicidade nas duas bases, sem confirmação de identidade. PDF limitado a 50 resultados; anexo e CSV integrais."]))
     }else add(result,"p","Nenhum resultado atende aos limites.")
    }catch(e){if(result.isConnected){result.replaceChildren();add(result,"p","Não foi possível validar o mês anterior: "+e.message,{role:"status"})}}finally{btn.disabled=false}
   })
  }
  const x=add(d,"section");add(x,"h4","Nomes presentes em "+c.name+" e "+configs[peer].name);
  if(!b?.months[k]){add(x,"p","Competência "+fmtMonth(k)+" não disponível em ambas as prefeituras.");return}
  add(x,"p","Mesmo nome normalizado, com pelo menos uma linha de proventos positivos em cada prefeitura na mesma competência. Não somamos remunerações de pessoas cuja identidade não foi confirmada.");
  const result=add(x,"div",undefined,{"data-folha-cross-result":""});
  const btn=button(x,"Pesquisar coincidências de nomes",async()=>{
   btn.disabled=true;result.replaceChildren();add(result,"p","Verificando a folha do outro município…",{role:"status"});
   try{const other=await pack(peer,k);if(!result.isConnected)return;const candidates=crossNames(loaded.rows,other.rows),heads=["Nome informado","Município","Cargo informado","Jornada","Proventos","Linhas com o nome na fonte"];
    const toRows=arr=>arr.flatMap(z=>[[city,z.a,z.countA],[peer,z.b,z.countB]].flatMap(([cc,rs,n])=>rs.map(r=>[r[0],configs[cc].name,r[4]||"Não informado",r[6]===null?"Não informado":r[6]+" h",cash(r[1]),n])));
    result.replaceChildren();add(result,"p",candidates.length+" nome(s) coincidente(s) em "+fmtMonth(k)+". Confira cargos, horários e documentos oficiais antes de concluir sobre identidade.",{role:"status"});
    if(!candidates.length)return;
    const lab=add(result,"label","Filtrar coincidências por nome"),input=add(lab,"input",undefined,{type:"search","aria-label":"Filtrar coincidências por nome"}),body=add(result,"div");
    const draw=()=>{body.replaceChildren();const selected=candidates.filter(z=>z.name.includes(norm(input.value))),rr=toRows(selected);
     add(body,"p",selected.length+" nome(s) no recorte. Até 30 nomes na tela; CSV integral.");table(body,heads,toRows(selected.slice(0,30)),"data-folha-cross-table");
     button(body,"CSV de coincidências",()=>downloadRows(["Competência",...heads,"Fonte","SHA-256"],rr.map(r=>{const z=r[1]===c.name?a.months[k]:b.months[k];return[k,...r,z.source,z.sourceSha256]})));
     button(body,"PDF de coincidências",()=>report("Coincidências nominais entre prefeituras",{Competência:k,Pesquisa:input.value||"Todos",Municípios:c.name+" / "+configs[peer].name},[],[reportTable("Registros positivos — até 30 nomes",heads,toRows(selected.slice(0,30)))],[{city,key:k,...a.months[k]},{city:peer,key:k,...b.months[k]}],selected,["Coincidência nominal não confirma identidade ou acumulação. PDF limitado a 30 nomes; anexo e CSV integrais."]));
    };input.oninput=draw;draw();link(result,"Fonte "+c.name,a.months[k].source);link(result,"Fonte "+configs[peer].name,b.months[k].source)
   }catch(e){if(result.isConnected){result.replaceChildren();add(result,"p","Não foi possível validar a folha do outro município: "+e.message,{role:"status"})}}finally{btn.disabled=false}
  })
 }
 function analysisBox(p,a,b){
  const year=key.slice(0,4),series=Object.entries(a.months).filter(([k])=>k.startsWith(year+"-")).sort((x,y)=>x[0].localeCompare(y[0])),d=card(p,"Evolução mensal — "+year,"data-folha-evolution",true);
  add(d,"p","Totais dos campos informados, sem imputação de valores ausentes. Competências não publicadas não são zero; não somar como despesa total de pessoal.");
  const tb=table(d,["Competência","Registros","Nomes distintos","Proventos","Descontos","Líquido","Campos ausentes (P/D/L)","Abrir"],series.map(([k,m])=>[fmtMonth(k),fmt(m.count),fmt(m.names),cash(m.gross),cash(m.discount),cash(m.net),m.missing.join(" / "),""]),"data-folha-series");[...tb.rows].forEach((tr,i)=>button(tr.cells[7],"Abrir",()=>{key=series[i][0];page=0;role=unit="";paint()}));
  const ce=card(p,"Comparação entre municípios — competências comuns","data-folha-compare",true);
  const pl=add(ce,"label","Comparar com "),ps=add(pl,"select",undefined,{"aria-label":"Município para comparar folha"});
  Object.entries(configs).filter(([cc])=>cc!==city).forEach(([cc,z])=>ps.add(new Option(z.name,cc)));ps.value=peer;ps.onchange=()=>{peer=ps.value;paint()};
  if(!b){add(ce,"p",mErrors.has(peer)?"Base do outro município indisponível.":"Carregando cobertura do outro município…");return}
  const comp=compare(a,b,year);add(ce,"p",comp.keys.length?comp.keys.length+" competência(s) em comum: "+comp.keys.map(fmtMonth).join(", ")+". Valores nominais dos campos publicados, não custo total de pessoal.":"Sem competência comum validada.");
  if(!comp.keys.length)return;
  table(ce,["Competência",c.name+" · proventos",configs[peer].name+" · proventos",c.name+" · líquido",configs[peer].name+" · líquido"],comp.rows.map(x=>[fmtMonth(x.key),cash(x.a.gross),cash(x.b.gross),cash(x.a.net),cash(x.b.net)]),"data-folha-compare-table");
  const arr=comp.rows.flatMap(x=>[{city,key:x.key,...x.a},{city:peer,key:x.key,...x.b}]);button(ce,"CSV comparativo",()=>downloadRows(["Município","Competência","Registros","Proventos","Descontos","Líquido","Campos ausentes P/D/L","Fonte","SHA-256"],arr.map(x=>[configs[x.city].name,x.key,x.count,cash(x.gross),cash(x.discount),cash(x.net),x.missing.join(" / "),x.source,x.sourceSha256])));
  button(ce,"PDF comparativo",()=>report("Folha — comparação de municípios",{Municípios:c.name+" / "+configs[peer].name,Competências:comp.keys.join(", ")},[],[reportTable("Competências comuns",["Município","Competência","Registros","Proventos","Descontos","Líquido","Campos ausentes P/D/L"],arr.map(x=>[configs[x.city].name,x.key,x.count,cash(x.gross),cash(x.discount),cash(x.net),x.missing.join(" / ")]))],arr,undefined));
  link(ce,"Consultar "+configs[peer].name,"?municipio="+peer+"#folha")
 }
 function detailGuide(p,name=""){
  const d=card(p,name?"Conferir rubricas no portal oficial":"Rubricas, cargos, horas extras e folhas complementares","data-folha-source-guide",false);
  add(d,"p",city==="mendonca"?"A interface oficial de Mendonça possui uma lupa de detalhamento por registro: permite conferir eventos remuneratórios, cargo e local de trabalho. A API aberta não oferece essas rubricas.":"Os dados abertos desta fonte disponibilizam valores agregados. Confira a interface municipal para os detalhes e modalidades de folha disponíveis.");
  const steps=add(d,"ol");for(const t of ["Abra o portal oficial e selecione o exercício e a Prefeitura.","Em Pessoal → Servidores, escolha o mês, a folha mensal e Pesquisar.",name?"Filtre a coluna Nome por: "+name+".":"Filtre a coluna Nome da pessoa pesquisada.","Quando disponível, use a lupa de Detalhe para conferir proventos, cargo e local de trabalho. Não confunda detalhes dos descontos com remuneração."])add(steps,"li",t);
  link(d,"Abrir consulta oficial de servidores",officials[city]);
  if(name)button(d,"Copiar nome para a consulta",async()=>{try{await navigator.clipboard.writeText(name);status.textContent="Nome copiado."}catch{status.textContent="Não foi possível copiar. Selecione manualmente o nome acima."}});const status=add(d,"p","",{role:"status"});
  if(!name){add(d,"h4","Solicitação de dados estruturados");add(d,"p","Modelo para o cidadão copiar e, se desejar, apresentar pelo e-SIC oficial. Nenhuma solicitação é enviada automaticamente.");
   const msg="Solicito disponibilização, em formato estruturado CSV ou JSON, das folhas da Prefeitura de "+c.name+" por competência e tipo de folha (mensal, 13º, férias, rescisão e suplementar), de janeiro de 2024 até a última competência publicada. Solicito nome funcional, cargo, unidade, jornada, código e descrição das rubricas remuneratórias, valor de cada provento, total bruto, descontos agregados e total líquido, acompanhados de dicionário de campos, data da extração e identificação da entidade. Solicito também orientação para acesso à série histórica caso não esteja disponível na API de dados abertos. Excluir CPF, matrícula, dados bancários, endereço e informações privadas de descontos.";
   const area=add(d,"textarea",undefined,{rows:"8",readonly:"","aria-label":"Modelo de solicitação de dados de folha"});area.value=msg;area.style.width="100%";
   button(d,"Copiar modelo de solicitação",async()=>{try{await navigator.clipboard.writeText(msg);status.textContent="Modelo copiado. Revise antes de enviar pelo canal oficial."}catch{area.focus();area.select();status.textContent="Selecione e copie o texto manualmente."}})
  }
 }
 async function profile(p,name){
  const token=++profileToken;p.hidden=false;p.replaceChildren();add(p,"h3","Histórico por nome informado: "+name);add(p,"p","Coincidência nominal exata após normalização. Registros são mantidos separados; podem corresponder a homônimos ou vínculos múltiplos.",{class:"value-hint"});const status=add(p,"p","Carregando competências disponíveis…",{role:"status"});
  const a=manifests.get(city),keys=Object.keys(a.months).sort().reverse(),found=[],loaded=[],failed=[];
  for(let i=0;i<keys.length;i+=4){const part=keys.slice(i,i+4);await Promise.all(part.map(async k=>{try{const data=await pack(city,k);loaded.push(k);for(const r of data.rows)if(norm(r[0])===norm(name))found.push({key:k,row:r})}catch{failed.push(k)}}));if(token!==profileToken||!p.isConnected)return}
  found.sort((a,b)=>b.key.localeCompare(a.key));status.textContent=loaded.length+"/"+keys.length+" competências verificadas · "+found.length+" registros com o nome informado."+(failed.length?" Indisponíveis: "+failed.join(", "):"");table(p,["Competência",...rowHeads],found.map(x=>[fmtMonth(x.key),...rowCells(x.row)]),"data-folha-profile");
  button(p,"PDF do histórico nominal",()=>report("Histórico nominal de folha",{Nome:name,"Competências verificadas":loaded.sort().join(", "),"Falhas":failed.join(", ")||"Nenhuma"},[],[reportTable("Linhas da folha por competência",["Competência",...rowHeads],found.map(x=>[fmtMonth(x.key),...rowCells(x.row)]))],loaded.map(k=>({key:k,...a.months[k]})),found));
  button(p,"Pesquisar este nome na região",()=>{if(regionalJump)regionalJump(name)});
  detailGuide(p,name);
  button(p,"CSV do histórico nominal",()=>downloadRows(["Competência",...rowHeads,"Fonte","SHA-256"],found.map(x=>[x.key,...rowCells(x.row),a.months[x.key].source,a.months[x.key].sourceSha256])));
  // Optional, conservative cross-check against the existing municipal per-diem snapshot.
  try{const r=await get("updates/diarias/"+city+".json"),d=root.MunicipalDiarias.validate(await r.json(),city);if(token!==profileToken||!p.isConnected)return;const candidates=Object.entries(d.years).map(([y,z])=>{const rows=z.rows.filter(x=>root.MunicipalDiarias.kind(x)==="Nome informado"&&norm(x.name)===norm(name));return{year:y,count:rows.length,net:root.MunicipalDiarias.totals(rows).net}}).filter(x=>x.count);add(p,"h4","Diárias municipais — coincidência por nome");if(candidates.length)table(p,["Exercício","Registros","Líquido aritmético (diárias)"],candidates.map(x=>[x.year,x.count,cash(x.net)]));else add(p,"p","Nenhuma coincidência nominal na base de diárias disponível.");add(p,"p",notes[4],{class:"value-hint"});link(p,"Abrir módulo de diárias","?municipio="+city+"#diarias")}catch{if(token===profileToken&&p.isConnected)add(p,"p","Cruzamento com diárias não disponível.")}
 }
 let regionalElement=null,regionalSignature="",regionalJump=null;
 function regionalBox(p){
  const signature=Object.keys(configs).map(cc=>cc+":"+(manifests.has(cc)?"ok":mErrors.has(cc)?"error":"pending")).join("|");
  if(regionalElement&&signature===regionalSignature){p.append(regionalElement);return}
  regionalSignature=signature;const d=regionalElement=card(p,"Pesquisa regional de folha — todos os municípios integrados","data-folha-regional",!c);regionalJump=null;
  add(d,"p","Consulte remunerações em diferentes prefeituras, inclusive a partir de um município sem folha integrada. Nomes iguais são coincidências documentais, nunca confirmação de identidade ou de acumulação irregular.");
  const catalog=Object.keys(configs),keys=[...new Set([...manifests.values()].flatMap(m=>Object.keys(m.months)))].sort().reverse();
  if(catalog.some(cc=>!manifests.has(cc)&&!mErrors.has(cc))){add(d,"p","Verificando catálogos municipais…",{role:"status"});return}
  if(!keys.length){add(d,"p","Nenhuma competência regional validada.",{role:"status"});return}
  if(mErrors.size){add(d,"p","Catálogos indisponíveis: "+[...mErrors.keys()].map(cc=>configs[cc].name).join(", ")+". Não representam folha zero.",{role:"status"});button(d,"Tentar verificar catálogos novamente",()=>{mErrors.clear();paint()})}
  add(d,"p",catalog.map(cc=>configs[cc].name+": "+(manifests.has(cc)?Object.keys(manifests.get(cc).months).length+" competências":"indisponível")).join(" · "),{class:"value-hint"});
  const f=add(d,"div",undefined,{class:"daily-filters"});
  const sel=(label,opts)=>{const l=add(f,"label",label),e=add(l,"select",undefined,{"aria-label":label});opts.forEach(([v,t])=>e.add(new Option(t,v)));return e};
  const inp=(label,placeholder,type="text")=>{const l=add(f,"label",label),e=add(l,"input",undefined,{type,"aria-label":label,placeholder});return e};
  const scope=sel("Municípios da pesquisa regional",[["all","Todos os integrados"],...catalog.map(cc=>[cc,configs[cc].name])]);
  const period=sel("Período da pesquisa regional",[...keys.map(k=>[k,fmtMonth(k)]),...new Set(keys.map(k=>k.slice(0,4)))].map(x=>Array.isArray(x)?x:["y"+x,"Todas as competências de "+x]).concat([["all","Todo o histórico disponível"]]));
  const name=inp("Nome na região","Ex.: nome ou sobrenome","search"),mode=sel("Tipo de pesquisa nominal",[["partial","Contém o nome"],["exact","Nome completo exato"]]),lo=inp("Proventos regionais mínimos (R$)","Ex.: 5000"),hi=inp("Proventos regionais máximos (R$)","Ex.: 10000");
  const actions=add(d,"div",undefined,{class:"daily-actions"}),result=add(d,"section"),status=add(result,"p","Selecione o período e pesquise por nome ou valor, ou cruze coincidências nominais.",{role:"status"});
  let token=0;
  const selectedKeys=()=>period.value==="all"?keys:period.value.startsWith("y")?keys.filter(k=>k.startsWith(period.value.slice(1)+"-")):[period.value];
  async function run(cross){
   const q=name.value.trim(),loText=lo.value.trim(),hiText=hi.value.trim(),min=amount(loText),max=amount(hiText),selected=scope.value==="all"?catalog:[scope.value],ks=selectedKeys(),exact=mode.value==="exact",t=++token;
   result.replaceChildren();const msg=add(result,"p","",{role:"status"});
   if(!cross&&((q&&norm(q).length<3)||(!q&&min===null&&max===null)||[min,max].some(v=>v!==null&&!Number.isSafeInteger(v))||min!==null&&max!==null&&min>max)){msg.textContent="Informe pelo menos três caracteres no nome ou uma faixa de proventos válida.";return}
   if(cross&&selected.length<2){msg.textContent="Selecione todos os municípios para cruzar coincidências.";return}
   const tasks=[],missing=[];
   for(const cc of selected)for(const k of ks){if(manifests.get(cc)?.months[k])tasks.push({city:cc,key:k});else missing.push({city:cc,key:k,reason:mErrors.has(cc)?"Catálogo indisponível":"Sem competência validada"})}
   const loaded=[],failed=[];msg.textContent="Verificando "+tasks.length+" arquivos disponíveis…";
   for(let i=0;i<tasks.length;i+=4){
    await Promise.all(tasks.slice(i,i+4).map(async x=>{try{loaded.push(await pack(x.city,x.key))}catch{failed.push({...x,reason:"Falha ao verificar arquivo"})}}));
    if(t!==token||regionalElement!==d)return;
    msg.textContent=loaded.length+" de "+tasks.length+" competências municipais verificadas…"
   }
   const candidates=cross?regionalCross(loaded):null,hits=cross?candidates.flatMap(g=>g.hits):regionalSearch(loaded,q,min,max,exact);
   const coverage=selected.map(cc=>[configs[cc].name,loaded.filter(x=>x.city===cc).length+"/"+ks.length,missing.filter(x=>x.city===cc).length,failed.filter(x=>x.city===cc).length]);
   msg.textContent=loaded.length+"/"+(selected.length*ks.length)+" competências municipais verificadas · "+hits.length+" registros"+(cross?" · "+candidates.length+" combinações nome/competência em mais de um município":"")+"."+(missing.length||failed.length?" Cobertura parcial; ausência de retorno não prova ausência de vínculo.":"");
   if(!cross)add(result,"p","Pesquisa: "+(q||"todos os nomes")+" · Proventos: "+(loText||"sem mínimo")+" – "+(hiText||"sem máximo")+" · "+(exact?"nome exato":"contém o nome"),{class:"value-hint"});
   if(cross)add(result,"p","Cruzamento de todos os nomes com proventos positivos em pelo menos dois municípios na mesma competência. Os filtros de nome e valor não se aplicam. Cada lançamento fica separado; não se somam remunerações de possíveis homônimos.",{class:"value-hint"});
   const coverageHeads=["Município","Competências verificadas","Sem base","Falha de verificação"];
   table(result,coverageHeads,coverage,"data-regional-coverage");
   if(missing.length||failed.length){const check=card(result,"Competências sem confirmação","data-regional-missing",false);table(check,["Município","Competência","Motivo"],[...missing,...failed].map(x=>[configs[x.city].name,fmtMonth(x.key),x.reason]))}
   const heads=["Município","Competência",...rowHeads],cells=x=>[configs[x.city].name,fmtMonth(x.key),...rowCells(x.row)],metadata=loaded.map(x=>({city:x.city,key:x.key,...manifests.get(x.city).months[x.key]})).sort((a,b)=>a.city.localeCompare(b.city)||b.key.localeCompare(a.key)),byKey=new Map(metadata.map(x=>[x.city+"|"+x.key,x]));
   const opts=add(result,"div",undefined,{class:"daily-actions"});
   button(opts,"CSV regional integral",()=>downloadRows([...heads,"Fonte","Extração UTC","SHA-256 da origem","SHA-256 do arquivo"],hits.map(x=>{const m=byKey.get(x.city+"|"+x.key);return [...cells(x),m.source,m.checkedAt,m.sourceSha256,m.sha256]}))).disabled=!hits.length;
   button(opts,"PDF / JSON regional",()=>report(cross?"Folha — coincidências nominais regionais":"Folha — pesquisa regional",{Municípios:selected.map(cc=>configs[cc].name).join(", "),Período:ks.join(", "),Pesquisa:cross?"Coincidências por nome na mesma competência":q||"Todos","Forma de pesquisa":cross?"Não aplicada":exact?"Nome completo exato":"Contém o nome",Faixa:cross?"Não aplicada":(loText||"sem mínimo")+" – "+(hiText||"sem máximo"),"Competências verificadas":loaded.length+"/"+(selected.length*ks.length),"Registros":hits.length},[{label:"Registros no recorte",value:fmt(hits.length)}],[reportTable("Cobertura das fontes",coverageHeads,coverage),reportTable("Registros"+(hits.length>200?" (primeiros 200)":""),heads,hits.slice(0,200).map(cells))],metadata,hits.length<=200?hits:undefined,["Pesquisa regional: não comprova identidade nem acumulação de cargos.",...(hits.length>200?["Recorte acima de 200 linhas: PDF limitado aos primeiros 200 registros; CSV contém todas as linhas."]:[])]));
   if(!hits.length){add(result,"p","Nenhum registro encontrado no recorte verificado.");return}
   const list=add(result,"div"),pg=add(result,"div",undefined,{class:"daily-actions"});let n=0;const pageSize=50;
   const prev=button(pg,"Anterior (região)",()=>{n--;draw()}),counter=add(pg,"span"),next=button(pg,"Próxima (região)",()=>{n++;draw()});
   function draw(){list.replaceChildren();const shown=hits.slice(n*pageSize,(n+1)*pageSize),tb=table(list,[...heads,"Fonte"],shown.map(x=>[...cells(x),""]),"data-regional-table");[...tb.rows].forEach((tr,i)=>link(tr.cells[heads.length],"JSON oficial",byKey.get(shown[i].city+"|"+shown[i].key).source));counter.textContent=(n*pageSize+1)+"–"+Math.min(hits.length,(n+1)*pageSize)+" de "+fmt(hits.length);prev.disabled=n===0;next.disabled=(n+1)*pageSize>=hits.length}draw()
  }
  for(const e of [scope,period,name,mode,lo,hi])e.addEventListener("input",()=>{token++;result.replaceChildren();add(result,"p","Filtros alterados. Execute a pesquisa para atualizar o recorte.",{role:"status"})});
  const searchButton=button(actions,"Pesquisar na região",()=>run(false));button(actions,"Cruzar nomes no mesmo mês",()=>run(true));
  [name,lo,hi].forEach(e=>e.onkeydown=ev=>{if(ev.key==="Enter"){ev.preventDefault();run(false)}});
  regionalJump=n=>{d.open=true;scope.value="all";period.value="all";name.value=n;mode.value="exact";lo.value=hi.value="";d.scrollIntoView({block:"start"});searchButton.click()};
 }
 function paint(){
  if(tab!=="folha")return;profileToken++;current=null;host.replaceChildren();const p=add(host,"section",undefined,{class:"card audit-section daily-audit","data-folha-official":""});add(p,"h2","Folha de pagamento municipal");
  Object.keys(configs).forEach(loadManifest);
  regionalBox(p);
  if(!c){add(p,"p","Integração local ainda não configurada para "+CITY.nome+". A pesquisa regional acima continua disponível; não representa a folha deste município.");return}
  add(p,"p","Prefeitura · folha mensal normal · filtros próprios, independentes do TCESP. Não representa folha de todos os poderes.");const src=add(p,"p");link(src,"Documentação oficial dos dados abertos",doc(city));
  const a=manifests.get(city),b=manifests.get(peer);if(!a){add(p,"p",mErrors.has(city)?"Base municipal indisponível: "+mErrors.get(city):"Carregando catálogo de competências…",{role:"status"});if(mErrors.has(city))button(p,"Tentar novamente",()=>{mErrors.delete(city);paint()});return}
  const keys=Object.keys(a.months).sort().reverse();if(!keys.length){add(p,"p","Nenhuma competência validada; indisponibilidade não representa folha zero.");return}
  if(!keys.includes(key))key=keys[0];const meta=a.months[key],controls=add(p,"div",undefined,{class:"daily-filters"});
  const ml=add(controls,"label","Competência da folha"),ms=add(ml,"select",undefined,{"aria-label":"Competência da folha"});keys.forEach(k=>ms.add(new Option(fmtMonth(k),k)));ms.value=key;ms.onchange=()=>{key=ms.value;role=unit="";page=0;paint()};
  add(p,"p",fmtMonth(key)+" · "+fmt(meta.count)+" registros · Extração "+date(meta.checkedAt)+" · "+(meta.captureMethod==="api-http"?"API automática":"captura da API pelo navegador")+(a.failures?.[key]?" · última tentativa automática falhou; preservada a base válida.":""));link(p,"Consultar JSON oficial desta competência",meta.source);
  coverageBox(p,a,b);analysisBox(p,a,b);detailGuide(p);
  const id=city+"|"+key,loaded=packs.get(id);if(!loaded){add(p,"p",packErrors.has(id)?"Falha ao verificar competência: "+packErrors.get(id):"Verificando arquivo e SHA-256…",{role:"status"});if(packErrors.has(id))button(p,"Tentar novamente",()=>{packErrors.delete(id);paint()});requestPack(key);return}
  const all=loaded.rows;distributionBox(p,all);intelligenceBox(p,loaded,a,b);
  function select(label,opts,value,action){const l=add(controls,"label",label),i=add(l,"select",undefined,{"aria-label":label});opts.forEach(([v,t])=>i.add(new Option(t,v)));i.value=value;i.onchange=()=>{action(i.value);page=0;draw()};return i}
  function input(label,type,value,action){const l=add(controls,"label",label),i=add(l,"input",undefined,{type,"aria-label":label});i.value=value;i.oninput=()=>{action(i.value);page=0;draw()};return i}
  const searchInput=input("Pesquisar nome ou cargo","search",search,v=>{search=v;exact=""});
  const distinct=i=>[...new Set(all.map(r=>r[i]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  select("Cargo", [["","Todos"],...distinct(4).map(v=>[v,v])],role,v=>role=v);select("Subdivisão", [["","Todas"],...distinct(5).map(v=>[v,v])],unit,v=>unit=v);select("Campo do filtro por valor",[["gross","Proventos"],["net","Líquido"],["discount","Descontos"]],field,v=>field=v);
  input("Valor mínimo (R$)","text",min,v=>min=v);input("Valor máximo (R$)","text",max,v=>max=v);select("Ordenar por",[["gross","Maiores proventos"],["net","Maior líquido"],["discount","Maiores descontos"],["name","Nome A–Z"]],sort,v=>sort=v);
  button(controls,"Limpar filtros",()=>{search=role=unit=min=max=exact="";field=sort="gross";page=0;paint()});const out=add(p,"div");
  function draw(){
   profileToken++;current=null;out.replaceChildren();const lo=amount(min),hi=amount(max);if((lo!==null&&!Number.isSafeInteger(lo))||(hi!==null&&!Number.isSafeInteger(hi))||(lo!==null&&hi!==null&&lo>hi)){add(out,"p","Informe uma faixa válida.",{role:"status"});return}
   const ix={gross:1,discount:2,net:3},idx=ix[field],srt=ix[sort];
   const rows=all.filter(r=>(!search||norm(r[0]+" "+r[4]+" "+r[5]).includes(norm(search)))&&(!exact||norm(r[0])===exact)&&(!role||r[4]===role)&&(!unit||r[5]===unit)&&(lo===null||r[idx]!==null&&r[idx]>=lo)&&(hi===null||r[idx]!==null&&r[idx]<=hi)).sort((a,b)=>sort==="name"?a[0].localeCompare(b[0],"pt-BR"):(b[srt]??-Infinity)-(a[srt]??-Infinity)||a[0].localeCompare(b[0],"pt-BR"));current={rows,meta,k:key};
   if(exact)button(out,"Remover nome exato",()=>{exact="";page=0;draw()});
   const s=stats(rows);metrics(out,s);add(out,"p","Valores ausentes no recorte: proventos "+s.missing[0]+", descontos "+s.missing[1]+", líquido "+s.missing[2]+". "+s.mismatch+" linha(s) completas com diferença entre proventos menos descontos e líquido informado. Confira na fonte; não é irregularidade automática.",{class:"value-hint"});
   const acts=add(out,"div",undefined,{class:"daily-actions"});button(acts,"CSV integral da seleção",exportCurrent);button(acts,"PDF / JSON da seleção",reportCurrent);
   if(!rows.length){add(out,"p","Nenhum registro corresponde aos filtros.");return}
   const named=new Map();for(const r of rows){const k=norm(r[0]);named.set(k,(named.get(k)||0)+1)}
   const duplicate=[...named].filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]);const check=card(out,"Nomes com mais de um registro na competência ("+duplicate.length+")","data-folha-duplicates",false);add(check,"p","Pode representar múltiplos vínculos ou homônimos; não indica acumulação ilegal.");const tb=table(check,["Nome normalizado","Registros","Conferir"],duplicate.slice(0,50).map(([n,c])=>[n,c,""]));[...tb.rows].forEach((tr,i)=>button(tr.cells[2],"Filtrar",()=>{exact=duplicate[i][0];search="";searchInput.value="";page=0;draw()}));
   add(out,"h3","Registros da competência");let pages=Math.ceil(rows.length/30);page=Math.max(0,Math.min(page,pages-1));const shown=rows.slice(page*30,page*30+30),body=table(out,[...rowHeads,"Histórico"],shown.map(r=>[...rowCells(r),""]),"data-folha-table");
   const pp=add(out,"section",undefined,{class:"card audit-section daily-detail"});pp.hidden=true;[...body.rows].forEach((tr,i)=>button(tr.cells[7],"Histórico",()=>{profile(pp,shown[i][0]);pp.scrollIntoView({block:"start"})}));
   const pg=add(out,"div",undefined,{class:"daily-actions"});button(pg,"Anterior",()=>{page--;draw()}).disabled=page===0;add(pg,"span",(page*30+1)+"–"+Math.min(rows.length,(page+1)*30)+" de "+fmt(rows.length));button(pg,"Próxima",()=>{page++;draw()}).disabled=page+1>=pages;
   add(out,"p",notes.slice(1).join(" "),{class:"value-hint"})
  }
  draw()
 }
 const old=render;render=function(){old.apply(this,arguments);if(tab==="folha")paint()};
 const beforeCSV=document.getElementById("csvBtn").onclick,beforeReport=document.getElementById("reportBtn").onclick;
 document.getElementById("csvBtn").onclick=function(e){if(tab==="folha")return exportCurrent();return beforeCSV?.call(this,e)};
 document.getElementById("reportBtn").onclick=function(e){if(tab==="folha")return reportCurrent();return beforeReport?.call(this,e)};
 if(tab==="folha"&&db)render();
};
})(typeof window!=="undefined"?window:globalThis);
