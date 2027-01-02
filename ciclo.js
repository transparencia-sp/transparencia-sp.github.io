/* Municipal contract ledger — explicit, defensible joins only. */
(function(root){
"use strict";
const base="https://transparencia.mendonca.sp.gov.br/transparencia",hashOK=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),num=x=>typeof x==="number"&&Number.isSafeInteger(x),validDate=x=>x===""||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const api=(kind,y,extra)=>base+"/VersaoJson/"+(kind==="Contratos"?"LicitacoesEContratos":"Despesas")+"/?"+new URLSearchParams({ConectarExercicio:y,Listagem:kind,Empresa:"1",...extra});
const contractUrl=y=>api("Contratos",y,{Ano:y,MostraDadosConsolidado:"False",ContratosApenasPublicados:"False"});
const detailUrl=(y,n,t)=>api("DetalhesEmpenhoPorNumeroEmpenho",y,{intNumeroEmpenho:n,strTipoEmpenho:t,MostrarFornecedor:"True"});
const generalUrl=y=>api("DespesasGerais",y,{Ano:y,DiaInicioPeriodo:"01",MesInicialPeriodo:"01",DiaFinalPeriodo:"31",MesFinalPeriodo:"12",MostrarFornecedor:"True",MostraDadosConsolidado:"False",UFParaFiltroCOVID:"",MostrarCNPJFornecedor:"True",ApenasIDEmpenho:"False"});
const safeFields=(obj,keys)=>keys.every(k=>typeof obj?.[k]==="string"&&obj[k].length<=500&&!/(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11,})(?!\d)/.test(obj[k]));
const dateFields=(obj,keys)=>keys.every(k=>validDate(obj[k]));
const sum=(a,b)=>a===null||b===null?null:(num(a+b)?a+b: null);
const labels=["Valor original","Aditado acumulado informado","Empenhado anterior","Empenhado no exercício da consulta","Liquidado anterior","Liquidado no exercício da consulta","Saldo a empenhar informado","Saldo a liquidar informado"];
function validateManifest(m){
 if(m?.schema!==1||m.city!=="mendonca"||m.entity!=="1"||!m.years||typeof m.years!=="object"||Array.isArray(m.years))throw Error("Catálogo inválido");
 for(const [y,p] of Object.entries(m.years))if(!/^20\d{2}$/.test(y)||p.file!==y+".json"||!hashOK(p.sha256)||!num(p.count)||p.count<0||!num(p.details)||p.details<0||!Number.isFinite(Date.parse(p.checkedAt)))throw Error("Registro de catálogo inválido");
 return m;
}
function validatePack(p,y,m,companyId){
 if(p?.schema!==1||p.city!=="mendonca"||p.entity!=="1"||p.year!==y||p.source!==contractUrl(y)||!hashOK(p.sourceSha256)||p.checkedAt!==m.checkedAt||!num(p.excluded)||p.excluded<0||!num(p.sourceCount)||!Array.isArray(p.contracts)||p.contracts.length!==m.count||p.sourceCount!==p.excluded+m.count||!Array.isArray(p.details)||p.details.length!==m.details||p.contracts.length>10000||p.details.length>20000)throw Error("Fotografia municipal divergente");
 const keys=new Set(),dt=new Set();
 for(const c of p.contracts){const k=c.code+"|"+c.cnpj;if(keys.has(k)||!/^\d{1,8}\/\d{2,4}$/.test(c.code)||companyId(c.cnpj)!==c.cnpj||!c.cnpj||!num(c.contractYear)||c.contractYear<1900||c.contractYear>y||!safeFields(c,["name","number","process","modality","object"])||!dateFields(c,["signed","published","start","originalEnd","end","cancelled","closed"])||!Array.isArray(c.amounts)||c.amounts.length!==8||c.amounts.some(x=>x!==null&&!num(x)))throw Error("Contrato inválido");keys.add(k)}
 for(const d of p.details){const k=d.type+"|"+d.number;if(dt.has(k)||!["OR","GL","ES"].includes(d.type)||!/^\d{1,9}$/.test(d.number)||companyId(d.cnpj)!==d.cnpj||!d.cnpj||!validDate(d.date)||d.date&&!d.date.startsWith(y+"-")||!safeFields(d,["code","reference","term","aditId","process","unit","nature"])||d.source!==detailUrl(y,d.number,d.type)||!hashOK(d.sourceSha256)||!Number.isFinite(Date.parse(d.checkedAt))||d.amount!==null&&!num(d.amount))throw Error("Detalhe de empenho inválido");dt.add(k)}
 if(p.scan&&(!num(p.scan.sourceCount)||p.scan.sourceCount<0||!num(p.scan.candidates)||p.scan.candidates<0||!num(p.scan.attempted)||p.scan.attempted<0||!num(p.scan.failed)||p.scan.failed<0||p.scan.failed>p.scan.attempted||p.scan.source!==generalUrl(y)||!hashOK(p.scan.sourceSha256)||!Number.isFinite(Date.parse(p.scan.checkedAt))||p.details.length>p.scan.candidates))throw Error("Varredura municipal inválida");
 return p;
}
function search(p,q="",mode="all"){
 const norm=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim(),t=norm(q),digits=t.replace(/\D/g,"");
 return p.contracts.filter(c=>(!t||(/^[\d.\/-]+$/.test(t)&&digits.length===14?c.cnpj===digits:[c.code,c.number,c.name,c.cnpj,c.object,c.process].some(v=>norm(v).includes(t))))&&(mode==="all"||mode==="adit"&&c.amounts[1]!==null&&c.amounts[1]!==0||mode==="saldo"&&[c.amounts[6],c.amounts[7]].some(v=>v!==null&&v<0)||mode==="linked"&&links(p,c).length)).sort((a,b)=>(b.signed||"").localeCompare(a.signed||"")||a.code.localeCompare(b.code));
}
// Only detailed municipal code plus exact corporate ID; never infer from supplier alone.

/* Project a separately hash-validated works snapshot without changing the
   original contract photograph or its scan counts. Both sources remain explicit. */
function withWorksDetails(pack,trace,meta){
 if(pack.year!==trace.year||pack.city!==trace.city||pack.entity!==trace.entity||!hashOK(meta.sha256))throw Error("Recorte complementar divergente");
 const details=pack.details.map(d=>({...d})),byType=new Map(details.map(d=>[d.type+"|"+d.number,d])),contractIds=new Set(pack.contracts.map(x=>JSON.stringify([x.code,x.cnpj])));
 let added=0,linked=0,duplicated=0,conflicts=0;
 for(const d of trace.details){
  const projected={number:d.number,type:d.type,cnpj:d.cnpj,date:d.date,code:d.code,reference:d.reference,term:"",aditId:"",process:d.process,unit:d.unit,nature:d.nature,amount:d.amount,source:d.source.url,sourceSha256:d.source.sourceSha256,checkedAt:d.source.checkedAt,sourceCapture:d.source.capture,supplement:"obras-2026"};
  const k=d.type+"|"+d.number,prior=byType.get(k);
  if(prior){
   if(prior.cnpj===d.cnpj&&prior.date===d.date&&prior.code===d.code){duplicated++;continue}
   prior.conflict=true;projected.conflict=true;conflicts++
  }
  details.push(projected);byType.set(k,projected);added++;
  if(contractIds.has(JSON.stringify([projected.code,projected.cnpj])))linked++
 }
 return {...pack,analysisDetails:details,supplement:{file:meta.file,publication:"https://transparencia-sp.github.io/updates/obras/mendonca/"+meta.file,sha256:meta.sha256,checkedAt:trace.checkedAt,scope:trace.scope,sourceCount:trace.details.length,added,linked,duplicated,conflicts}}
}

function links(p,c){return (p.analysisDetails||p.details).filter(d=>d.cnpj===c.cnpj&&d.code===c.code)}
function tceGroup(rows,y,d,companyId,ledger){
 // Match the number/year, exact CNPJ, Prefeitura, and an original positive commitment date.
 const ref=d.number+"-"+y,all=rows.filter(x=>String(x.empenho).trim()===ref&&+x.ano===y&&companyId(x.fornecedorId)===d.cnpj&&/PREFEITURA/.test(String(x.orgao).toUpperCase()));
 const g=ledger(all,y,ref);
 if(g.length!==1||!d.date||!g[0].events.some(e=>e.event==="Empenhado"&&e.cents>0&&e.iso===d.date))return null;
 const x=g[0];return {org:x.org,reference:ref,net:x.net,liq:x.liq,paid:x.paid,events:x.events};
}

/* Reconcile the selected contracts without double assigning a TCESP group. */
function reconcileContracts(pack,rows,selected,companyId,ledger){
 const key=(a,b)=>JSON.stringify([a,b]),ref=(d)=>key(d.number+"-"+pack.year,d.cnpj),details=new Map(),counts=new Map(),index=new Map();
 for(const d of pack.analysisDetails||pack.details){
  const k=key(d.code,d.cnpj),r=ref(d);if(!details.has(k))details.set(k,[]);
  details.get(k).push(d);counts.set(r,(counts.get(r)||0)+1)
 }
 for(const x of rows){
  if(+x.ano!==pack.year||!/PREFEITURA/.test(String(x.orgao).toUpperCase()))continue;
  const id=companyId(x.fornecedorId);if(!id)continue;
  const k=key(String(x.empenho).trim(),id);if(!index.has(k))index.set(k,[]);index.get(k).push(x)
 }
 const add=(a,b)=>{const n=a+b;if(!num(n))throw Error("Total em centavos inválido");return n},seen=new Set();
 return selected.map(c=>{
  const k=key(c.code,c.cnpj);if(seen.has(k))throw Error("Contrato repetido");seen.add(k);
  const ds=details.get(k)||[],results=[],positive=[],dated=[];
  let net=0,liq=0,paid=0,matched=0,ambiguous=0;
  for(const d of ds){
   const r=ref(d);let group=null,reason;
   if(d.conflict||counts.get(r)!==1){ambiguous++;reason=d.conflict?"Identidade divergente entre capturas municipais":"Número/CNPJ repetido em detalhes municipais"}
   else{group=tceGroup(index.get(r)||[],pack.year,d,companyId,ledger);reason=group?"Correspondência confirmada":"Sem correspondência inequívoca"}
   results.push({detail:d,group,reason});if(!group)continue;
   matched++;net=add(net,group.net);liq=add(liq,group.liq);paid=add(paid,group.paid);
   for(const e of group.events)if(e.event==="Valor Pago"&&e.cents>0){
    const event={reference:group.reference,type:d.type,date:e.iso,month:e.month,cents:e.cents};positive.push(event);if(e.iso)dated.push(event)
   }
  }
  const pub=c.published&&validDate(c.published)?c.published:null,sign=c.signed&&validDate(c.signed)?c.signed:null;
  const beforePublication=pub?dated.filter(e=>e.date<pub):[],beforeSignature=sign?dated.filter(e=>e.date<sign):[],flags=[];
  if(beforePublication.length)flags.push("Pagamento positivo anterior à publicação informada");
  if(beforeSignature.length)flags.push("Pagamento positivo anterior à assinatura informada");
  if(positive.length&&!pub)flags.push("Publicação não informada na fotografia");
  if(positive.length!==dated.length)flags.push("Pagamento positivo sem data válida");
  if(!ds.length)flags.push("Sem vínculo municipal localizado");else if(matched<ds.length)flags.push("Conciliação parcial ou não confirmada");
  return {contract:c,details:ds.length,matched,ambiguous,net:matched?net:null,liq:matched?liq:null,paid:matched?paid:null,positiveCount:positive.length,undated:positive.length-dated.length,firstPaid:dated.map(e=>e.date).sort()[0]||null,beforePublication,beforeSignature,beforePublicationCents:pub&&dated.length?beforePublication.reduce((s,e)=>add(s,e.cents),0):null,flags,results}
 }).sort((a,b)=>Number(b.beforePublication.length>0)-Number(a.beforePublication.length>0)||Number(b.beforeSignature.length>0)-Number(a.beforeSignature.length>0)||(b.beforePublicationCents||0)-(a.beforePublicationCents||0)||Number(b.matched>0)-Number(a.matched>0)||a.contract.code.localeCompare(b.contract.code,"pt-BR",{numeric:true}));
}

const core={contractUrl,detailUrl,generalUrl,labels,validateManifest,validatePack,search,links,tceGroup,reconcileContracts,withWorksDetails,sum};
if(typeof module==="object"&&module.exports){module.exports=core;return}
root.MunicipalCiclo=core;
core.mount=function(){
 if(root.TCESP_CITY?.id!=="mendonca")return;
 const parent=document.getElementById("pncpSec");if(!parent)return;
 const add=(p,t,v,attrs={})=>{const e=document.createElement(t);if(v!==undefined)e.textContent=String(v);for(const [k,a] of Object.entries(attrs))e.setAttribute(k,a);p.append(e);return e},btn=(p,label,fn,attrs={})=>{const b=add(p,"button",label,{type:"button",...attrs});b.onclick=fn;return b},link=(p,label,href)=>add(p,"a",label,{href,target:"_blank",rel:"noopener noreferrer"}),cash=v=>v===null||v===undefined?"Não informado":brl(v/100),fmt=x=>x.toLocaleString("pt-BR");
 const host=add(parent,"section",undefined,{class:"card audit-section","data-ciclo":""});parent.prepend(host);
 add(host,"h2","Trilha contratual municipal");
 add(host,"p","Contratos da Prefeitura de Mendonça, observatório de obras e emendas estaduais, rastreamento financeiro, aditivos acumulados e execução declarada — fonte municipal independente do PNCP. Abra um contrato para ver empenhos com referência explícita no detalhe oficial e conferir o TCESP.");
 const controls=add(host,"div",undefined,{class:"report-dossier-tools"}),yl=add(controls,"label","Exercício da consulta "),year=add(yl,"select",undefined,{"aria-label":"Exercício da trilha contratual"}),current=new Date().getFullYear();
 for(let y=current;y>=2024;y--)add(year,"option",String(y),{value:y});
 const sl=add(controls,"label","Buscar contrato, fornecedor ou objeto "),q=add(sl,"input",undefined,{type:"search",placeholder:"Ex.: NOROMIX, 0065/26, recapeamento","aria-label":"Pesquisar contratos municipais"});
 const fl=add(controls,"label","Recorte "),mode=add(fl,"select",undefined,{"aria-label":"Filtro de contratos municipais"});
 for(const [v,l] of [["all","Todos"],["adit","Aditivo informado diferente de zero"],["saldo","Saldo informado negativo"],["linked","Com empenho explicitamente vinculado"]])add(mode,"option",l,{value:v});
 const run=btn(controls,"Carregar contratos municipais",load,{"data-ciclo-run":""});
 const sources=add(host,"p");const official=link(sources,"Abrir JSON oficial dos contratos",contractUrl(+year.value));add(sources,"span"," · ");link(sources,"Documentação das APIs municipais",base+"/versaoJson/DadosAbertos/");
 const status=add(host,"p","Escolha o exercício e carregue a fotografia publicada.",{role:"status","data-ciclo-status":""}),out=add(host,"div");
 const notes=["Fotografia do exercício consultado: a fonte pode retornar contratos de anos anteriores. Não somar fotografias de exercícios diferentes.", "Valores separados conforme os campos da Prefeitura. Aditado é o montante acumulado informado, não a lista dos instrumentos aditivos. Campo vazio não equivale a zero. Valor original + aditado só é calculado quando ambos são informados.", "O vínculo municipal exige igualdade do código detalhado de contrato e do CNPJ completo, no detalhe oficial do empenho. A fotografia de obras de 2026 pode acrescentar detalhes separadamente validados por SHA-256; o relatório identifica a captura. Não é inferido por nome, valor, objeto ou vigência.", "Conferência TCESP exige número-exercício, CNPJ, órgão Prefeitura e coincidência da data de empenho positivo. Número/CNPJ repetido em detalhes municipais fica bloqueado para evitar dupla atribuição. Não atribui todo o pagamento do fornecedor a um contrato.", "Em capturas manuais no navegador, o SHA-256 da fonte corresponde ao texto JSON exibido; na coleta automática, aos bytes HTTP. O hash da fotografia publicada é sempre calculado sobre o arquivo projetado.", "Meses verificados são arquivos publicados com hash e totais conferidos; não certificam completude. Sem confirmação, não se calcula pagamento do contrato. Restos a pagar de outros exercícios não são agregados.", "Saldo negativo ou diferença entre fontes é motivo para solicitar documentos, não comprovação de dano ou irregularidade."];
 const method=add(host,"details");add(method,"summary","Metodologia, cobertura e limites");notes.forEach(n=>add(method,"p",n));
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 async function get(path){const c=new AbortController(),timer=setTimeout(()=>c.abort(),30000);try{const r=await fetch(path,{cache:"no-store",credentials:"same-origin",signal:c.signal});if(!r.ok)throw Error("HTTP "+r.status);const raw=await r.arrayBuffer();return {data:JSON.parse(new TextDecoder().decode(raw)),sha:await digest(raw)}}finally{clearTimeout(timer)}}
 const table=(p,heads,rows,attr)=>{const w=add(p,"div",undefined,{class:"audit-tablewrap"}),t=add(w,"table",undefined,attr?{[attr]:""}:{});const h=add(add(t,"thead"),"tr");heads.forEach(v=>add(h,"th",v));const b=add(t,"tbody");for(const row of rows){const tr=add(b,"tr");row.forEach(v=>add(tr,"td",v))}return b};
 const rt=(caption,heads,rows)=>({caption,rows:[heads,...rows].map((r,i)=>({header:i===0,cells:r.map(v=>({text:String(v??"—"),span:1}))}))});
 let p=null,meta=null,catalog=null,lastFailure=null,rev=0,page=0,detailRev=0;const tceCache=new Map();
 const reset=()=>{rev++;detailRev++;p=meta=null;out.replaceChildren();official.href=contractUrl(+year.value);status.textContent="Exercício alterado; carregue a fotografia.";run.disabled=false};
 year.onchange=reset;q.oninput=mode.onchange=()=>{page=0;if(p)draw()};
 // Prefer the most recent available photograph, but never change a user selection.
 get("updates/ciclo/mendonca/manifest.json").then(r=>{
  if(rev!==0)return;const m=validateManifest(r.data),available=Object.keys(m.years).map(Number).filter(y=>[...year.options].some(o=>+o.value===y)).sort((a,b)=>b-a),global=+document.getElementById("ano")?.value;
  if(available.length){year.value=String(available.includes(global)?global:available[0]);official.href=contractUrl(+year.value);status.textContent="Fotografia disponível para "+year.value+". Carregue para consultar."}
 }).catch(()=>{});

 async function load(){const token=++rev;detailRev++;p=null;out.replaceChildren();run.disabled=true;status.textContent="Verificando catálogo e fotografia municipal…";try{const y=+year.value,m=validateManifest((await get("updates/ciclo/mendonca/manifest.json")).data),z=m.years[y];if(!z)throw Error("Sem fotografia válida para o exercício");const b=await get("updates/ciclo/mendonca/"+z.file+"?sha="+z.sha256);if(b.sha!==z.sha256)throw Error("SHA-256 divergente");let v=validatePack(b.data,y,z,TCESPData.companyId);if(y===2026&&root.FinanceTrace){try{const F=root.FinanceTrace,fm=F.validateManifest((await get(F.folder+"rastreamento-manifest.json")).data),fb=await get(F.folder+fm.file+"?sha="+fm.sha256);if(fb.sha!==fm.sha256)throw Error("Hash divergente");v=withWorksDetails(v,F.validatePack(fb.data,fm,TCESPData.companyId),fm)}catch{v={...v,supplementFailure:true}}}if(token!==rev)return;p=v;meta=z;catalog=m;lastFailure=m.failures?.[y]||null;page=0;draw();}catch(e){if(token===rev)status.textContent="Fotografia indisponível: "+e.message+". Utilize a fonte oficial acima; indisponibilidade não significa zero contratos."}finally{if(token===rev)run.disabled=false}}
 const csv=(name,rows)=>download(name,"\ufeff"+rows.map(r=>r.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8");
 const head=["Contrato","Ano do contrato","Fornecedor","CNPJ","Objeto","Valor original","Aditado acumulado","Empenhado no exercício","Liquidado no exercício","Saldo a empenhar","Saldo a liquidar","Vínculos municipais localizados"];
 const cells=c=>[c.code,c.contractYear,c.name,c.cnpj,c.object,cash(c.amounts[0]),cash(c.amounts[1]),cash(c.amounts[3]),cash(c.amounts[5]),cash(c.amounts[6]),cash(c.amounts[7]),links(p,c).length];
 function draw(){detailRev++;out.replaceChildren();const list=search(p,q.value,mode.value);status.textContent=fmt(list.length)+" de "+fmt(p.contracts.length)+" contratos PJ · "+fmt(p.sourceCount)+" registros da fonte · "+p.excluded+" sem CNPJ empresarial válido, excluídos · fotografia "+new Date(p.checkedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+". "+(p.scan?fmt(p.details.length)+"/"+fmt(p.scan.candidates)+" detalhes de empenhos candidatos verificados (varredura progressiva; "+p.scan.failed+" falhas no último lote).":(p.details.length?fmt(p.details.length)+" detalhe(s) de empenho verificado(s) pontualmente; varredura integral ainda indisponível.":"Varredura de empenhos ainda indisponível."))+(p.supplement?" Complemento documental de obras de 2026: "+p.supplement.linked+" detalhe(s) adicionais ligados por código/CNPJ; "+p.supplement.conflicts+" divergência(s) entre capturas.":p.supplementFailure?" Complemento de obras indisponível.":"")+(p.sourceCapture==="browser-rendered-json"?" Captura direta do JSON exibido no navegador (hash do texto exibido).":"")+(lastFailure?" Última tentativa automática com falha ("+String(lastFailure.reason).replace(/[^A-Za-z]/g,"")+") em "+new Date(lastFailure.checkedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+"; fotografia válida preservada.":"");
 const bar=add(out,"div",undefined,{class:"report-dossier-tools"});btn(bar,"CSV integral dos contratos",()=>csv("contratos-mendonca-"+p.year+".csv",[head,...list.map(cells)]));
 const prev=btn(bar,"Anterior",()=>{page--;draw()}),next=btn(bar,"Próxima",()=>{page++;draw()});prev.disabled=page===0;next.disabled=(page+1)*20>=list.length;add(bar,"span",list.length?(page*20+1)+"–"+Math.min((page+1)*20,list.length)+" de "+list.length:"Nenhum localizado");
 const show=list.slice(page*20,page*20+20),tbody=table(out,[...head,"Consultar"],show.map(c=>[...cells(c),""]),"data-ciclo-results"),panel=add(out,"section",undefined,{"data-ciclo-detail":""});
 [...tbody.rows].forEach((tr,i)=>btn(tr.cells[head.length],"Abrir trilha",()=>detail(show[i],panel)));
 if(root.ObrasObservatorio){const obrasHost=document.createElement("div");out.prepend(obrasHost);root.ObrasObservatorio.render({host:obrasHost,pack:p,meta,get,open:c=>{detail(c,panel);panel.scrollIntoView({block:"start",behavior:"smooth"})},add,btn,cash,table,rt,csv});}
 if(root.FinanceTrace&&p.year===2026){const financeHost=document.createElement("div");out.prepend(financeHost);root.FinanceTrace.render({host:financeHost,pack:p,meta,get,open:c=>detail(c,panel),tce,add,btn,cash,table,rt,csv});}
 if(root.CicloRadar){const radarHost=document.createElement("div");out.prepend(radarHost);root.CicloRadar.render({host:radarHost,pack:p,meta,catalog,get,open:c=>detail(c,panel),add,btn,cash,table,rt,csv});}
 const bulkHost=add(out,"div");out.prepend(bulkHost);bulkAudit(bulkHost,list,p,meta,c=>detail(c,panel));
 }

 function bulkAudit(target,list,pack,z,open){
  const box=add(target,"details",undefined,{"data-ciclo-bulk":"",class:"audit-section"});add(box,"summary","Conciliação em lote e sequência de datas");
  add(box,"p","Confira os contratos do recorte pesquisado. O cruzamento exige vínculos municipais explícitos e registros TCESP verificados; datas declaradas não substituem os documentos de publicação.");
  const status=add(box,"p",list.length+" contrato(s) no recorte. Execute a conferência.",{role:"status","data-ciclo-bulk-status":""});
  const controls=add(box,"div",undefined,{class:"report-dossier-tools"}),run=btn(controls,"Conferir contratos do recorte",execute,{"data-ciclo-bulk-run":""}),label=add(controls,"label","Exibir "),filter=add(label,"select",undefined,{"aria-label":"Filtrar conciliação contratual"}),dest=add(box,"div");
  for(const [v,l] of [["all","Todos"],["dates","Pagamento anterior à data declarada"],["nodat","Publicação/data ausente"],["missing","Conciliação parcial ou não confirmada"],["matched","Com lançamento conciliado"]])add(filter,"option",l,{value:v});
  filter.disabled=true;let checked=null,at=0;const query=q.value,scope=mode.value;
  const heads=["Contrato","Fornecedor","CNPJ","Assinatura","Publicação informada","Vínculos","Conciliados","Empenho líquido localizado","Liquidado localizado","Pago líquido localizado","Primeiro pagamento positivo datado","Positivos anteriores à publicação","Sinais de conferência"];
  const cells=x=>[x.contract.code,x.contract.name,x.contract.cnpj,x.contract.signed||"Não informada",x.contract.published||"Não informada",x.details,x.matched,cash(x.net),cash(x.liq),cash(x.paid),x.firstPaid||"Não localizado",cash(x.beforePublicationCents),x.flags.join(" · ")||"Nenhum dos critérios de data localizado"];
  const rules=["Vínculos exigem código contratual e CNPJ completo no detalhe municipal, além de número-exercício, CNPJ, Prefeitura e data de empenho positivo no TCESP. Número/CNPJ repetido em detalhes municipais ou identificação divergente entre capturas impede conciliação, mesmo fora do filtro escolhido. Os detalhes complementares de obras de 2026 são vinculados somente por código e CNPJ e têm hash próprio; não alteram a abrangência declarada da coleta principal.", "Datas são as informadas pelas fontes. Somente lançamentos positivos com data válida estritamente anterior à assinatura ou à publicação declaradas são sinalizados; não há inferência de ordem no mesmo dia. Estornos são preservados no pago líquido, mas não deduzidos dos valores positivos sinalizados.", "Campo de publicação vazio ou divergente exige conferência documental; não comprova que o contrato não foi publicado nem que houve irregularidade. Lacunas de competências ou detalhes não equivalem a zero; valores não representam toda a execução contratual."];
  const view=()=>checked.results.filter(x=>filter.value==="all"||filter.value==="dates"&&(x.beforePublication.length||x.beforeSignature.length)||filter.value==="nodat"&&(x.undated||x.positiveCount&&!x.contract.published)||filter.value==="missing"&&(!x.details||x.matched<x.details)||filter.value==="matched"&&x.matched>0);
  filter.onchange=()=>{at=0;if(checked)display()};
  async function execute(){
   run.disabled=true;filter.disabled=true;checked=null;dest.replaceChildren();status.textContent="Verificando as competências TCESP…";
   try{
    const v=await tce(pack.year);if(!box.isConnected)return;
    const results=reconcileContracts(pack,v.rows,list,TCESPData.companyId,TCESPData.commitmentLedger);checked={cov:v.cov,results};
    status.textContent=v.cov.filter(x=>x.status==="Verificada").length+"/12 competências TCESP verificadas · "+results.filter(x=>x.details).length+"/"+results.length+" contratos com vínculo municipal · "+results.filter(x=>x.matched).length+" com lançamento conciliado · "+results.filter(x=>x.beforePublication.length||x.beforeSignature.length).length+" com data anterior à assinatura/publicação informada.";
    filter.disabled=false;at=0;display()
   }catch(e){if(box.isConnected)status.textContent="Conciliação indisponível: "+e.message}finally{if(box.isConnected)run.disabled=false}
  }
  function display(){
   dest.replaceChildren();const rows=view(),bar=add(dest,"div",undefined,{class:"report-dossier-tools"}),prev=btn(bar,"Anterior",()=>{at--;display()}),next=btn(bar,"Próxima",()=>{at++;display()});
   prev.disabled=at===0;next.disabled=(at+1)*20>=rows.length;add(bar,"span",rows.length?(at*20+1)+"–"+Math.min(rows.length,(at+1)*20)+" de "+rows.length:"Nenhum contrato");
   btn(bar,"CSV da conciliação",()=>csv("conciliacao-contratual-"+pack.year+".csv",[heads,...rows.map(cells)]));
   const error=add(dest,"p","",{role:"status"});
   const reportButton=btn(bar,"PDF / JSON da conciliação",()=>{
    if(rows.length>500||rows.reduce((n,x)=>n+x.results.length,0)>2000){error.textContent="Refine o filtro para gerar o relatório (até 500 contratos e 2.000 vínculos). O CSV contém todos os contratos do filtro.";return}
    const sources=[pack.source,"https://transparencia.tce.sp.gov.br/municipio/mendonca/"+pack.year+"/despesas",...new Set(rows.flatMap(x=>x.results.map(d=>d.detail.source))),...(pack.supplement?[pack.supplement.publication]:[])];
    const tables=[rt("Conciliação dos contratos",heads,rows.map(cells)),rt("Cobertura TCESP",["Competência","Situação","SHA-256"],checked.cov.map(v=>[v.key,v.status,v.sha256||"—"])),rt("Pagamentos positivos anteriores às datas declaradas",["Contrato","Empenho","Tipo","Data registrada","Valor","Antes de"],rows.flatMap(x=>[...x.beforePublication.map(e=>[x.contract.code,e.reference,e.type,e.date,cash(e.cents),"Publicação"]),...x.beforeSignature.map(e=>[x.contract.code,e.reference,e.type,e.date,cash(e.cents),"Assinatura"])]))];
    openDocumentaryReport(box,"Conciliação contratual em lote — "+pack.year,true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:"Mendonça",municipalityId:"mendonca",scope:"Conciliação contratual em lote",portal:location.origin,globalFilters:{Exercício:String(pack.year),Pesquisa:query||"Todos",Recorte:scope,Exibição:filter.selectedOptions[0]?.textContent||filter.value},controls:[],metrics:[{label:"Contratos no filtro",value:String(rows.length)},{label:"Com lançamento conciliado",value:String(rows.filter(x=>x.matched).length)}],charts:[],tables,sources,notes:rules,evidence:{municipal:{year:pack.year,source:pack.source,sourceSha256:pack.sourceSha256,checkedAt:pack.checkedAt,sha256:z.sha256,scan:pack.scan,supplement:pack.supplement||null},coverage:checked.cov,results:rows},lines:[status.textContent]})
   });reportButton.disabled=!rows.length;
   const show=rows.slice(at*20,(at+1)*20),body=table(dest,[...heads,"Detalhe"],show.map(x=>[...cells(x),""]),"data-ciclo-bulk-table");[...body.rows].forEach((tr,i)=>btn(tr.cells[heads.length],"Abrir trilha",()=>open(show[i].contract)));
   table(dest,["Competência","Situação"],checked.cov.map(x=>[x.key,x.status]),"data-ciclo-bulk-coverage");const method=add(dest,"details");add(method,"summary","Critérios e limitações");rules.forEach(v=>add(method,"p",v))
  }
 }

 async function tce(y){
 if(!tceCache.has(y))tceCache.set(y,(async()=>{const cov=[],rows=[],months=Array.from({length:12},(_,i)=>TCESPData.key(y,i+1));let m;try{m=root.MunicipalFolha.validateTraceManifest((await get("updates/mendonca/manifest.json")).data,"mendonca")}catch{return {cov:months.map(key=>({key,status:"Catálogo indisponível"})),rows}}
 const queue=[...months];await Promise.all(Array.from({length:3},async()=>{while(queue.length){const k=queue.shift(),z=m.months[k];if(!z){cov.push({key:k,status:"Sem competência"});continue}try{const b=await get("updates/mendonca/"+z.file+"?sha="+z.sha256);if(b.sha!==z.sha256)throw Error("Hash");const v=TCESPData.validate(b.data,y,+k.slice(5),z);rows.push(...v.despesas);cov.push({key:k,status:"Verificada",sha256:z.sha256,checkedAt:z.checkedAt||z.publishedAt})}catch{cov.push({key:k,status:"Falha de verificação"})}}}));return {cov:cov.sort((a,b)=>a.key.localeCompare(b.key)),rows}})().catch(e=>{tceCache.delete(y);throw e}));return tceCache.get(y);
 }
 function detail(c,panel){const token=++detailRev,pack=p,z=meta,ds=links(pack,c);panel.replaceChildren();add(panel,"h3","Contrato "+c.code+" · "+c.name);
 const fields=[["Exercício da fotografia",pack.year],["Exercício de origem",c.contractYear],["CNPJ",c.cnpj],["Número externo informado",c.number||"—"],["Processo licitatório informado",c.process||"—"],["Modalidade",c.modality||"—"],["Objeto conforme fonte",c.object||"—"],["Assinatura",c.signed||"—"],["Publicação",c.published||"—"],["Vigência inicial",c.start||"—"],["Vencimento original",c.originalEnd||"—"],["Vencimento atual",c.end||"—"],["Anulação",c.cancelled||"—"],["Encerramento",c.closed||"—"],...labels.map((l,i)=>[l,cash(c.amounts[i])]),["Original + aditado (aritmética)",cash(sum(c.amounts[0],c.amounts[1]))]];
 table(panel,["Campo municipal","Informação"],fields,"data-ciclo-contract");if(root.FinanceTrace?.focusContract&&pack.year===2026)btn(panel,"Rastrear receitas e ordens deste contrato",()=>root.FinanceTrace.focusContract(c.code));if(root.CicloRadar)root.CicloRadar.timeline({host:panel,contract:c,pack,meta:z,catalog,get,add,btn,cash,table,rt,csv});const dtHeads=["Empenho","Tipo","Data original","Referência informada","Termo informado","Valor empenhado original","Captura","Fonte"];
 const dtRows=ds.map(d=>[d.number,d.type,d.date||"—",d.code,d.term||d.aditId||"—",cash(d.amount),d.supplement==="obras-2026"?"Obras 2026":"Trilha municipal",""]);
 add(panel,"h4","Empenhos com código contratual explícito");const body=table(panel,dtHeads,dtRows,"data-ciclo-links");[...body.rows].forEach((tr,i)=>link(tr.cells[7],"Detalhe oficial",ds[i].source));
 add(panel,"p",ds.length?ds.length+" detalhe(s) disponíveis. Inclui complemento verificado de obras quando indicado; não representa todos os empenhos deste contrato.":"Nenhum vínculo explícito localizado no lote publicado; confira o documento oficial.");
 const tStatus=add(panel,"p","Conferência TCESP ainda não executada.",{role:"status","data-ciclo-tce-status":""}),tOut=add(panel,"div");let checked=null;
 const report=btn(panel,"PDF / JSON da trilha",()=>{const sources=[pack.source,...ds.map(d=>d.source),...(pack.supplement?[pack.supplement.publication]:[])];const tables=[rt("Dados do contrato",["Campo","Informação"],fields),rt("Vínculos municipais",dtHeads.slice(0,7),dtRows.map(x=>x.slice(0,7)))];if(checked){tables.push(rt("Conferência TCESP",["Empenho","Situação","Empenho líquido","Liquidado","Pago"],checked.summary),rt("Cobertura TCESP",["Competência","Situação","SHA-256"],checked.cov.map(v=>[v.key,v.status,v.sha256||"—"])));sources.push("https://transparencia.tce.sp.gov.br/municipio/mendonca/"+pack.year+"/despesas")}openDocumentaryReport(panel,"Trilha contratual — "+c.code,true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:"Mendonça",municipalityId:"mendonca",scope:"Trilha contratual — "+c.code,portal:location.origin,globalFilters:{Exercício:String(pack.year),Contrato:c.code,CNPJ:c.cnpj},controls:[],metrics:[{label:"Valor original",value:cash(c.amounts[0])},{label:"Aditado informado",value:cash(c.amounts[1])},{label:"Vínculos municipais",value:String(ds.length)}],charts:[],tables,sources,notes,evidence:{contract:c,details:ds,scan:pack.scan,municipal:{source:pack.source,sourceSha256:pack.sourceSha256,sourceCapture:pack.sourceCapture||"http-response-bytes",sourceCaptureUrl:pack.sourceCaptureUrl||pack.source,checkedAt:pack.checkedAt,sha256:z.sha256,supplement:pack.supplement||null},tcesp:checked},lines:[tStatus.textContent]})},{"data-ciclo-report":""});
 const runT=btn(panel,"Conferir empenhos, liquidações e pagamentos no TCESP",async()=>{runT.disabled=true;report.disabled=true;tStatus.textContent="Verificando competências mensais TCESP…";try{const v=await tce(pack.year);if(token!==detailRev)return;const results=reconcileContracts(pack,v.rows,[c],TCESPData.companyId,TCESPData.commitmentLedger)[0].results;const summary=results.map(x=>[x.detail.number,x.group?"Conferido: CNPJ, órgão, número e data":x.reason,cash(x.group?.net),cash(x.group?.liq),cash(x.group?.paid)]);checked={cov:v.cov,results,summary};tStatus.textContent=v.cov.filter(x=>x.status==="Verificada").length+"/12 competências verificadas · "+results.filter(x=>x.group).length+"/"+ds.length+" vínculos conciliáveis. Valores dos lançamentos localizados, não execução integral do contrato.";
 tOut.replaceChildren();const rows=table(tOut,["Empenho","Situação","Empenho líquido","Liquidado","Pago","Eventos"],summary.map(x=>[...x,""]),"data-ciclo-tce");[...rows.rows].forEach((tr,i)=>{const g=results[i].group;if(g)btn(tr.cells[5],"Ver eventos",()=>{const dest=add(tOut,"div");table(dest,["Competência","Data informada","Evento","Valor"],g.events.map(e=>[TCESPData.key(pack.year,e.month),e.date,e.event,cash(e.cents)]));btn(dest,"Fechar eventos",()=>dest.remove())})});table(tOut,["Competência","Situação"],v.cov.map(x=>[x.key,x.status]),"data-ciclo-coverage");
 btn(tOut,"CSV dos eventos TCESP confirmados",()=>csv("trilha-"+c.code.replace("/","-")+".csv",[["Contrato","Empenho","CNPJ","Órgão","Competência","Data","Evento","Valor"],...results.flatMap(x=>x.group?x.group.events.map(e=>[c.code,x.group.reference,c.cnpj,x.group.org,TCESPData.key(pack.year,e.month),e.date,e.event,cash(e.cents)]):[])]));
 }catch(e){if(token===detailRev)tStatus.textContent="Conferência indisponível: "+e.message}finally{if(token===detailRev){runT.disabled=false;report.disabled=false}}},{"data-ciclo-tce-run":""});runT.disabled=!ds.length;
 // On-demand official source links for payments/orders, without persisting banking data.
 if(ds.length){const more=add(panel,"details");add(more,"summary","Documentos de pagamento por empenho — fonte municipal");for(const d of ds){const l=add(more,"p",d.number+" · ");link(l,"Ordens de pagamento",api("Empenhos_Pago_ComOrdemPagto_PorNumeroEmpenho",pack.year,{intNumeroEmpenho:d.number,strTipoEmpenho:d.type}));add(l,"span"," · ");link(l,"Itens do empenho",api("ItensEmpenhoPorNumeroEmpenho",pack.year,{intNumeroEmpenho:d.number,strTipoEmpenho:d.type}))}}
 panel.scrollIntoView({block:"start"});
 }
 core.open=(cnpj="",y=undefined)=>{selectTab("pncp");if(y&&[...year.options].some(o=>o.value===String(y)))year.value=String(y);reset();q.value=cnpj;mode.value="all";host.scrollIntoView({block:"start"});load()};
 const previous=showPaymentDetails;showPaymentDetails=function(key){previous.apply(this,arguments);const id=TCESPData.companyId(key),d=document.querySelector("#paymentDetailBody .payment-detail");if(id&&d){const b=btn(d,"Ver contratos municipais deste CNPJ",()=>{document.getElementById("paymentDialog")?.close();core.open(id,document.getElementById("ano").value)});d.prepend(b)}};
};
})(typeof globalThis!=="undefined"?globalThis:this);
