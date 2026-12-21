/* Monthly official public payroll. Independent scope; no identity inference. */
(function(root){
"use strict";
const configs={mendonca:{base:"https://transparencia.mendonca.sp.gov.br/transparencia",entity:"1",name:"Mendonça"},"jose-bonifacio":{base:"https://transparencia.josebonifacio.sp.gov.br",entity:"2",name:"José Bonifácio"}};
const months=["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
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
const api={configs,months,source,fmtMonth,norm,stats,validateManifest,validatePack,compare,amount};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
root.MunicipalFolha=api;
api.mount=function(){
 const host=document.getElementById("folhaSec");if(!host||!root.TCESP_CITY)return;const city=CITY.id,c=configs[city],peer=Object.keys(configs).find(k=>k!==city);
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
 function analysisBox(p,a,b){
  const year=key.slice(0,4),series=Object.entries(a.months).filter(([k])=>k.startsWith(year+"-")).sort((x,y)=>x[0].localeCompare(y[0])),d=card(p,"Evolução mensal — "+year,"data-folha-evolution",true);
  add(d,"p","Totais dos campos informados, sem imputação de valores ausentes. Competências não publicadas não são zero; não somar como despesa total de pessoal.");
  const tb=table(d,["Competência","Registros","Nomes distintos","Proventos","Descontos","Líquido","Campos ausentes (P/D/L)","Abrir"],series.map(([k,m])=>[fmtMonth(k),fmt(m.count),fmt(m.names),cash(m.gross),cash(m.discount),cash(m.net),m.missing.join(" / "),""]),"data-folha-series");[...tb.rows].forEach((tr,i)=>button(tr.cells[7],"Abrir",()=>{key=series[i][0];page=0;role=unit="";paint()}));
  const ce=card(p,"Comparação entre municípios — competências comuns","data-folha-compare",true);
  if(!b){add(ce,"p",mErrors.has(peer)?"Base do outro município indisponível.":"Carregando cobertura do outro município…");return}
  const comp=compare(a,b,year);add(ce,"p",comp.keys.length?comp.keys.length+" competência(s) em comum: "+comp.keys.map(fmtMonth).join(", ")+". Valores nominais dos campos publicados, não custo total de pessoal.":"Sem competência comum validada.");
  if(!comp.keys.length)return;
  table(ce,["Competência",c.name+" · proventos",configs[peer].name+" · proventos",c.name+" · líquido",configs[peer].name+" · líquido"],comp.rows.map(x=>[fmtMonth(x.key),cash(x.a.gross),cash(x.b.gross),cash(x.a.net),cash(x.b.net)]),"data-folha-compare-table");
  const arr=comp.rows.flatMap(x=>[{city,key:x.key,...x.a},{city:peer,key:x.key,...x.b}]);button(ce,"CSV comparativo",()=>downloadRows(["Município","Competência","Registros","Proventos","Descontos","Líquido","Campos ausentes P/D/L","Fonte","SHA-256"],arr.map(x=>[configs[x.city].name,x.key,x.count,cash(x.gross),cash(x.discount),cash(x.net),x.missing.join(" / "),x.source,x.sourceSha256])));
  button(ce,"PDF comparativo",()=>report("Folha — comparação de municípios",{Municípios:c.name+" / "+configs[peer].name,Competências:comp.keys.join(", ")},[],[reportTable("Competências comuns",["Município","Competência","Registros","Proventos","Descontos","Líquido","Campos ausentes P/D/L"],arr.map(x=>[configs[x.city].name,x.key,x.count,cash(x.gross),cash(x.discount),cash(x.net),x.missing.join(" / ")]))],arr,undefined));
  link(ce,"Consultar "+configs[peer].name,"?municipio="+peer+"#folha")
 }
 async function profile(p,name){
  const token=++profileToken;p.hidden=false;p.replaceChildren();add(p,"h3","Histórico por nome informado: "+name);add(p,"p","Coincidência nominal exata após normalização. Registros são mantidos separados; podem corresponder a homônimos ou vínculos múltiplos.",{class:"value-hint"});const status=add(p,"p","Carregando competências disponíveis…",{role:"status"});
  const a=manifests.get(city),keys=Object.keys(a.months).sort().reverse(),found=[],loaded=[],failed=[];
  for(let i=0;i<keys.length;i+=4){const part=keys.slice(i,i+4);await Promise.all(part.map(async k=>{try{const data=await pack(city,k);loaded.push(k);for(const r of data.rows)if(norm(r[0])===norm(name))found.push({key:k,row:r})}catch{failed.push(k)}}));if(token!==profileToken||!p.isConnected)return}
  found.sort((a,b)=>b.key.localeCompare(a.key));status.textContent=loaded.length+"/"+keys.length+" competências verificadas · "+found.length+" registros com o nome informado."+(failed.length?" Indisponíveis: "+failed.join(", "):"");table(p,["Competência",...rowHeads],found.map(x=>[fmtMonth(x.key),...rowCells(x.row)]),"data-folha-profile");
  button(p,"PDF do histórico nominal",()=>report("Histórico nominal de folha",{Nome:name,"Competências verificadas":loaded.sort().join(", "),"Falhas":failed.join(", ")||"Nenhuma"},[],[reportTable("Linhas da folha por competência",["Competência",...rowHeads],found.map(x=>[fmtMonth(x.key),...rowCells(x.row)]))],loaded.map(k=>({key:k,...a.months[k]})),found));
  button(p,"CSV do histórico nominal",()=>downloadRows(["Competência",...rowHeads,"Fonte","SHA-256"],found.map(x=>[x.key,...rowCells(x.row),a.months[x.key].source,a.months[x.key].sourceSha256])));
  // Optional, conservative cross-check against the existing municipal per-diem snapshot.
  try{const r=await get("updates/diarias/"+city+".json"),d=root.MunicipalDiarias.validate(await r.json(),city);if(token!==profileToken||!p.isConnected)return;const candidates=Object.entries(d.years).map(([y,z])=>{const rows=z.rows.filter(x=>root.MunicipalDiarias.kind(x)==="Nome informado"&&norm(x.name)===norm(name));return{year:y,count:rows.length,net:root.MunicipalDiarias.totals(rows).net}}).filter(x=>x.count);add(p,"h4","Diárias municipais — coincidência por nome");if(candidates.length)table(p,["Exercício","Registros","Líquido aritmético (diárias)"],candidates.map(x=>[x.year,x.count,cash(x.net)]));else add(p,"p","Nenhuma coincidência nominal na base de diárias disponível.");add(p,"p",notes[4],{class:"value-hint"});link(p,"Abrir módulo de diárias","?municipio="+city+"#diarias")}catch{if(token===profileToken&&p.isConnected)add(p,"p","Cruzamento com diárias não disponível.")}
 }
 function paint(){
  if(tab!=="folha")return;profileToken++;current=null;host.replaceChildren();const p=add(host,"section",undefined,{class:"card audit-section daily-audit","data-folha-official":""});add(p,"h2","Folha de pagamento municipal");
  if(!c){add(p,"p","Integração ainda não configurada para "+CITY.nome+". Bases piloto: Mendonça e José Bonifácio.");return}
  add(p,"p","Prefeitura · folha mensal normal · filtros próprios, independentes do TCESP. Não representa folha de todos os poderes.");const src=add(p,"p");link(src,"Documentação oficial dos dados abertos",doc(city));
  loadManifest(city);loadManifest(peer);const a=manifests.get(city),b=manifests.get(peer);if(!a){add(p,"p",mErrors.has(city)?"Base municipal indisponível: "+mErrors.get(city):"Carregando catálogo de competências…",{role:"status"});if(mErrors.has(city))button(p,"Tentar novamente",()=>{mErrors.delete(city);paint()});return}
  const keys=Object.keys(a.months).sort().reverse();if(!keys.length){add(p,"p","Nenhuma competência validada; indisponibilidade não representa folha zero.");return}
  if(!keys.includes(key))key=keys[0];const meta=a.months[key],controls=add(p,"div",undefined,{class:"daily-filters"});
  const ml=add(controls,"label","Competência da folha"),ms=add(ml,"select",undefined,{"aria-label":"Competência da folha"});keys.forEach(k=>ms.add(new Option(fmtMonth(k),k)));ms.value=key;ms.onchange=()=>{key=ms.value;role=unit="";page=0;paint()};
  add(p,"p",fmtMonth(key)+" · "+fmt(meta.count)+" registros · Extração "+date(meta.checkedAt)+" · "+(meta.captureMethod==="api-http"?"API automática":"captura da API pelo navegador")+(a.failures?.[key]?" · última tentativa automática falhou; preservada a base válida.":""));link(p,"Consultar JSON oficial desta competência",meta.source);
  analysisBox(p,a,b);
  const id=city+"|"+key,loaded=packs.get(id);if(!loaded){add(p,"p",packErrors.has(id)?"Falha ao verificar competência: "+packErrors.get(id):"Verificando arquivo e SHA-256…",{role:"status"});if(packErrors.has(id))button(p,"Tentar novamente",()=>{packErrors.delete(id);paint()});requestPack(key);return}
  const all=loaded.rows;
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
