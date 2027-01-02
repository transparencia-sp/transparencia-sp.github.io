/* Federal instruments: a selective documentary register, not an exhaustive ledger. */
(function(root){
"use strict";
const FOLDER="updates/convenios/",OFFICIAL="https://portaldatransparencia.gov.br/convenios/",ORIGIN="https://portaldatransparencia.gov.br/origem-dos-dados";
const safeInt=v=>Number.isSafeInteger(v)&&v>=0,nullableAmount=v=>v===null||safeInt(v);
const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const text=v=>typeof v==="string"&&v.trim().length>0&&v.length<=500;
const id=v=>typeof v==="string"&&/^[A-Z0-9]{5,15}$/.test(v);
const number=v=>typeof v==="string"&&/^\d{1,8}\/20\d{2}$/.test(v);
const doc=v=>typeof v==="string"&&/^https:\/\/(?:diaoficial\.com\/documento\/|www\.in\.gov\.br\/|www\.doe\.sp\.gov\.br\/|dosp\.com\.br\/diario\/|www\.mendonca\.sp\.gov\.br\/)[^\s<>]+$/.test(v);
function cnpj(v){
 if(typeof v!=="string"||!/^\d{14}$/.test(v)||/^(\d)\1+$/.test(v))return false;
 const dig=s=>{let total=0,w=2;for(let i=s.length-1;i>=0;i--){total+=Number(s[i])*w;w=w===9?2:w+1}const r=total%11;return r<2?0:11-r};
 return dig(v.slice(0,12))===+v[12]&&dig(v.slice(0,13))===+v[13];
}
function validateManifest(m){
 if(m?.schema!==1||m.coverage!=="documental-seletivo"||!m.cities||Array.isArray(m.cities)||typeof m.cities!=="object")throw Error("Catálogo inválido");
 for(const [k,z] of Object.entries(m.cities))if(!/^[a-z0-9-]+$/.test(k)||z?.file!==k+".json"||!safeInt(z.count)||z.count>500||!date(z.reviewedOn)||!hash(z.sha256))throw Error("Registro de catálogo inválido");
 return m;
}
function validateSnapshot(p,city,z){
 if(p?.schema!==1||p.city!==city||p.scope!=="documental-seletivo"||p.reviewedOn!==z.reviewedOn||!Array.isArray(p.instruments)||p.instruments.length!==z.count)throw Error("Fotografia divergente");
 const instruments=new Set(),contractIds=new Set();
 for(const x of p.instruments){
  if(!id(x.id)||instruments.has(x.id)||!["originalNumber","process","object","grantor","recipient","situation"].every(k=>text(x[k]))||!cnpj(x.recipientCnpj)||!["start","end","published","reviewedOn","sourceThrough"].every(k=>date(x[k]))||x.sourceThrough>x.reviewedOn||x.reviewedOn>p.reviewedOn||x.end<x.start||x.source!==OFFICIAL+x.id||x.sourceUpdate!==ORIGIN||x.capture!=="consulta-manual-extrato"||!["federalCents","counterpartCents","releasedCents"].every(k=>nullableAmount(x[k]))||!safeInt(x.bankOrderCount)&&x.bankOrderCount!==null||!Array.isArray(x.contracts)||x.contracts.length>500)throw Error("Instrumento inválido");
  instruments.add(x.id);
  for(const c of x.contracts){
   const key=c.number+"|"+c.cnpj;
   if(contractIds.has(key)||!number(c.number)||!number(c.process)||!number(c.procedure)||!cnpj(c.cnpj)||!text(c.object)||!text(c.supplier)||!safeInt(c.amountCents)||c.municipalPaidCents!==null||!["signed","published","eventDate"].every(k=>date(c[k]))||!doc(c.source)||!text(c.publicationCode))throw Error("Contrato documental inválido");
   contractIds.add(key);
  }
  totals(x);
 }
 return p;
}
function totals(x){
 const planned=x.federalCents===null||x.counterpartCents===null?null:x.federalCents+x.counterpartCents;
 const contracts=x.contracts.length?x.contracts.reduce((s,c)=>s+c.amountCents,0):null;
 if(planned!==null&&!safeInt(planned)||contracts!==null&&!safeInt(contracts))throw Error("Total fora do intervalo seguro");
 return {planned,contracts,notReleased:x.releasedCents===null||x.federalCents===null?null:Math.max(0,x.federalCents-x.releasedCents),
  percent:x.releasedCents===null||!x.federalCents?null:x.releasedCents/x.federalCents*100};
}
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim();
function search(p,q=""){
 const term=norm(q),digits=term.replace(/\D/g,"");
 return p.instruments.filter(x=>!term||[x.id,x.originalNumber,x.process,x.object,x.grantor,x.recipient,...x.contracts.flatMap(c=>[c.number,c.process,c.procedure,c.object,c.supplier,c.cnpj])].some(v=>norm(v).includes(term))||(/^[\d.\/-]+$/.test(term)&&digits.length===14&&(x.recipientCnpj===digits||x.contracts.some(c=>c.cnpj===digits))));
}
const method=["Cobertura seletiva: somente instrumentos conferidos individualmente; ausência na base não demonstra inexistência de convênio.",
 "A data da consulta e a competência da fonte federal são distintas. Valores liberados e quantidade de ordens bancárias correspondem apenas ao extrato e à atualização indicada; não certificam a situação posterior.",
 "A vinculação de cada contrato exige referência explícita ao número do instrumento no extrato publicado. O valor contratado não representa pagamento municipal.",
 "Não há conciliação automática entre ordem bancária federal e pagamento ao fornecedor. Pagamento municipal não verificado é exibido como desconhecido, nunca como zero.",
 "O SHA-256 verifica a integridade do arquivo publicado neste portal (projeção documental), não autentica o extrato externo. Consulte os documentos originais.",
 "Não adicionar estes valores aos totais de emendas, receitas ou pagamentos TCESP: podem representar etapas do mesmo fluxo."];
const core={validateManifest,validateSnapshot,totals,search,cnpj,method};
if(typeof module==="object"&&module.exports){module.exports=core;return}
root.FederalConvenios=core;
core.mount=function(){
 const city=root.TCESP_CITY,parent=document.getElementById("emendasSec");if(!city||!parent||parent.querySelector("[data-convenios]"))return;
 const add=(p,tag,value,attrs={})=>{const el=document.createElement(tag);if(value!=null)el.textContent=String(value);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);p.append(el);return el};
 const btn=(p,label,fn,attrs={})=>{const el=add(p,"button",label,{type:"button",...attrs});el.onclick=fn;return el};
 const link=(p,label,href)=>add(p,"a",label,{href,target:"_blank",rel:"noopener noreferrer"});
 const cash=v=>v===null?"Não verificado":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v/100);
 const fmtDate=v=>v.split("-").reverse().join("/");
 const host=add(parent,"section",null,{class:"card audit-section","data-convenios":""});parent.prepend(host);
 add(host,"h2","Convênios federais — "+city.nome);
 add(host,"p","Acompanhamento documental da liberação federal e dos contratos municipais que citam o instrumento. Recorte seletivo, não um cadastro completo.");
 const sources=add(host,"p");link(sources,"Consulta oficial de convênios",OFFICIAL+"consulta");add(sources,"span"," · ");link(sources,"Origem e atualização dos dados",ORIGIN);
 const tools=add(host,"div",null,{class:"report-dossier-tools"}),searchLabel=add(tools,"label","Buscar instrumento, contrato, fornecedor ou objeto "),q=add(searchLabel,"input",null,{type:"search",placeholder:"Ex.: 7AAGBX, SPC, 074/2026","aria-label":"Pesquisar convênios federais"});q.disabled=true;
 const run=btn(tools,"Consultar convênios publicados",load,{"data-convenios-run":""}),status=add(host,"p","Nenhuma consulta realizada.",{role:"status","data-convenios-status":""}),out=add(host,"div",null,{"data-convenios-out":""});
 const notes=add(host,"details");add(notes,"summary","Metodologia e limites");method.forEach(n=>add(notes,"p",n));
 let snapshot=null,meta=null,busy=false;
 async function receive(url){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(url,{cache:"no-store",credentials:"same-origin",signal:controller.signal});if(!response.ok)throw Error("HTTP "+response.status);return await response.arrayBuffer()}finally{clearTimeout(timer)}
 }
 const parse=b=>JSON.parse(new TextDecoder().decode(b)),digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),u=>u.toString(16).padStart(2,"0")).join("");
 async function load(){
  if(busy)return;busy=true;run.disabled=true;q.disabled=true;out.replaceChildren();snapshot=meta=null;status.textContent="Verificando catálogo documental…";
  try{
   const manifest=validateManifest(parse(await receive(FOLDER+"manifest.json")));
   if(!Object.hasOwn(manifest.cities,city.id)){status.textContent="Município ainda não coberto pelo recorte documental. Consulte a fonte oficial; isso não significa ausência de convênios.";return}
   const z=manifest.cities[city.id],b=await receive(FOLDER+z.file+"?sha="+z.sha256);
   if(await digest(b)!==z.sha256)throw Error("SHA-256 divergente");
   snapshot=validateSnapshot(parse(b),city.id,z);meta=z;q.disabled=false;draw();
  }catch(e){status.textContent="Fotografia indisponível ou inválida. Nenhum valor foi inferido. "+e.message}finally{run.disabled=false;busy=false}
 }
 q.oninput=()=>{if(snapshot)draw()};
 function draw(){
  out.replaceChildren();const rows=search(snapshot,q.value);status.textContent=rows.length+" de "+snapshot.instruments.length+" instrumento(s) no recorte documental publicado; consulta de "+fmtDate(snapshot.reviewedOn)+".";
  if(!rows.length){add(out,"p","Nenhuma correspondência no recorte publicado.");return}
  for(const x of rows){
   const a=add(out,"article",null,{class:"audit-section","data-convenio-id":x.id}),s=totals(x);
   add(a,"h3",x.id+" · "+x.object);
   add(a,"p",x.grantor+" → "+x.recipient+" · "+x.situation);
   const note=add(a,"div",null,{class:"detail-note"});add(note,"strong","Extrato consultado em "+fmtDate(x.reviewedOn)+" · fonte federal atualizada até "+fmtDate(x.sourceThrough)+".");add(note,"p","Não comprova desembolso ou ausência de desembolso depois dessa data.");
   const grid=add(a,"div",null,{class:"convenios-metrics"});
   for(const [label,val] of [["Repasse federal previsto",cash(x.federalCents)],["Contrapartida prevista",cash(x.counterpartCents)],["Liberado no extrato",cash(x.releasedCents)],["Valor dos contratos identificados",cash(s.contracts)]]){const card=add(grid,"div",null,{class:"metric card"});add(card,"small",label);add(card,"strong",val)}
   if(s.percent!==null){const label=add(a,"label",s.percent.toLocaleString("pt-BR",{maximumFractionDigits:2})+"% do valor federal liberado no extrato ");const progress=add(label,"progress",null,{max:"100",value:String(Math.min(100,s.percent)),"aria-label":"Percentual federal liberado"});progress.style.width="100%"}
   add(a,"p","Ordens bancárias no extrato: "+(x.bankOrderCount===null?"não verificadas":x.bankOrderCount===0?"nenhum registro":x.bankOrderCount)+". Valor global previsto (União + contrapartida): "+cash(s.planned)+".");
   add(a,"p","Vigência: "+fmtDate(x.start)+" a "+fmtDate(x.end)+" · publicação: "+fmtDate(x.published)+" · nº original "+x.originalNumber+" · processo "+x.process+".");
   const l=add(a,"p");link(l,"Abrir extrato federal e ordens bancárias",x.source);add(l,"span"," · ");link(l,"Verificar atualização da base",x.sourceUpdate);
   add(a,"h4","Contratos que citam expressamente o convênio");
   if(x.contracts.length){
    const w=add(a,"div",null,{class:"audit-tablewrap"}),t=add(w,"table",null,{"data-convenios-contracts":""}),tr=add(add(t,"thead"),"tr");
    ["Contrato","Objeto","Fornecedor / CNPJ","Valor contratado","Pagamento municipal","Publicação"].forEach(v=>add(tr,"th",v));
    const body=add(t,"tbody");
    for(const c of x.contracts){const r=add(body,"tr");[c.number,c.object,c.supplier+" · "+c.cnpj,cash(c.amountCents),cash(c.municipalPaidCents)].forEach(v=>add(r,"td",v));const cell=add(r,"td");link(cell,fmtDate(c.published),c.source);add(cell,"small"," · código "+c.publicationCode)}
   }else add(a,"p","Nenhum contrato foi documentalmente vinculado neste recorte.");
   add(a,"p","Valores contratuais não significam empenho, liquidação ou pagamento. O código do extrato pode ser conferido no Diário Oficial.");
   const flow=add(a,"div",null,{class:"report-dossier-tools"});
   btn(flow,"Baixar registro documental (JSON)",()=>{const file=new Blob([JSON.stringify({schema:1,city:city.id,sha256:meta.sha256,snapshot},null,2)],{type:"application/json"}),url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download="convenios-"+city.id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
   if(typeof openDocumentaryReport==="function")btn(flow,"Gerar PDF / JSON deste convênio",()=>{
    const heads=["Contrato","Objeto","Fornecedor / CNPJ","Valor contratado","Pagamento municipal","Publicação"];
    const reportRows=[heads,...x.contracts.map(c=>[c.number,c.object,c.supplier+" · "+c.cnpj,cash(c.amountCents),cash(c.municipalPaidCents),fmtDate(c.published)+" · "+c.publicationCode])];
    const payload={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:city.nome,municipalityId:city.id,scope:"Convênio federal "+x.id,portal:"https://transparencia-sp.github.io/",globalFilters:{Instrumento:x.id,"Consulta documental":fmtDate(x.reviewedOn),"Base federal até":fmtDate(x.sourceThrough),"SHA-256 da fotografia":meta.sha256},controls:[],metrics:[["Repasse federal previsto",cash(x.federalCents)],["Contrapartida prevista",cash(x.counterpartCents)],["Liberado no extrato",cash(x.releasedCents)],["Contratos identificados",cash(s.contracts)]].map(([label,value])=>({label,value})),charts:[],notes:method,lines:[x.object,x.grantor+" → "+x.recipient,x.situation,"Vigência: "+fmtDate(x.start)+" a "+fmtDate(x.end),"Ordens bancárias registradas: "+(x.bankOrderCount??"não verificadas"),"Não comprova desembolso ou ausência de desembolso após "+fmtDate(x.sourceThrough)+"."],tables:[{caption:"Contratos com vínculo expresso",rows:reportRows.map((r,i)=>({header:i===0,cells:r.map(v=>({text:String(v),span:1}))}))}],sources:[...new Set([x.source,x.sourceUpdate,...x.contracts.map(c=>c.source)])],evidence:{snapshotSha256:meta.sha256,scope:snapshot.scope,instrument:x}};
    openDocumentaryReport(a,payload.scope,true,payload);
   });
  }
  const h=add(out,"small","SHA-256 da fotografia documental: "+meta.sha256);h.style.overflowWrap="anywhere";
 }
 const nav=document.querySelector('nav button[data-tab="emendas"]'),picker=document.getElementById("moduleSelect");
 nav?.addEventListener("click",()=>{if(!snapshot&&!busy)load()});
 picker?.addEventListener("change",()=>{if(picker.value==="emendas"&&!snapshot&&!busy)load()});
 if(location.hash==="#emendas")load();
 core.open=()=>{nav?.click();host.scrollIntoView({block:"start"});if(!snapshot&&!busy)load()};
};
})(typeof globalThis!=="undefined"?globalThis:this);
