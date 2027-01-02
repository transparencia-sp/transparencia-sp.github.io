const MONTHS=["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"],$=s=>document.querySelector(s);
const CITY=window.TCESP_CITY,OWNER="transparencia-sp",APP_VERSION="v1.31.1-central";
if(!CITY)throw Error("Município não configurado.");
const DATA_BASE=`https://raw.githubusercontent.com/${OWNER}/${CITY.repo}/main/`;
const DBN=`tcesp-central-${CITY.id}-v2`,STORE="dados",KEY="base";
let publication=null,publicationError=null,localBusy=false,openDocumentaryReport=null,saveResearchFinding=null;
let tab="painel",db,compareReal=false,renderToken=0,selectedYear=null,yearChangeToken=0;
function idbOpen(){return new Promise((res,rej)=>{let r=indexedDB.open(DBN,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function idbGet(){let d=await idbOpen();return new Promise((res,rej)=>{let r=d.transaction(STORE).objectStore(STORE).get(KEY);r.onsuccess=()=>{d.close();res(r.result)};r.onerror=()=>{d.close();rej(r.error)}})}
async function save(){let d=await idbOpen();return new Promise((res,rej)=>{let tx=d.transaction(STORE,"readwrite");tx.oncomplete=()=>{d.close();res()};tx.onerror=tx.onabort=()=>{d.close();rej(tx.error||Error("Falha na gravação local"))};tx.objectStore(STORE).put(db,KEY)})}
function brl(v){return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v||0)} function n(v){return +v||0} function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]))}
function orgMatch(raw,filter){if(filter==="Todos")return true;let o=String(raw||"").toUpperCase();if(filter==="Prefeitura")return o.includes("PREFEITURA");if(filter==="Câmara")return o.includes("CÂMARA")||o.includes("CAMARA");return true}
function searchNorm(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR")}
function queryValue(){return searchNorm($("#q").value.trim())}
function searchMatch(row,q){const normalized=searchNorm(q).trim(),doc=normalized.replace(/[.\/\-\s]/g,"");if(/^\d{14}$/.test(doc)&&/^[\d.\/\-\s]+$/.test(normalized))return TCESPData.companyId(row.fornecedorId)===doc;return searchNorm(JSON.stringify(row)).includes(normalized)}
function periodFilt(arr,withOrg=false){let m=+$("#mes").value,o=$("#orgao").value;return arr.filter(x=>x.ano==+$("#ano").value&&(!m||x.mesNum==m)&&(!withOrg||orgMatch(x.orgao,o)))}
function baseFilt(arr,withOrg=false){let q=queryValue(),rows=periodFilt(arr,withOrg);return q?rows.filter(x=>searchMatch(x,q)):rows}
function evSums(d){let e={};d.forEach(x=>e[x.evento]=(e[x.evento]||0)+n(x.valor));return e} function net(e){return n(e.Empenhado)+n(e.Reforço)-n(e.Anulação)}
function supplierKey(x){return x.fornecedorId||("NOME:"+(x.fornecedor||"(sem nome)"))}
function supplierGroups(d){let g={};d.forEach(x=>{let id=supplierKey(x),k=id;g[k]??={id,nome:x.fornecedor||"(sem nome)",e:{}};if((x.fornecedor||"").length>g[k].nome.length)g[k].nome=x.fornecedor;g[k].e[x.evento]=(g[k].e[x.evento]||0)+n(x.valor)});return Object.values(g)}
function analysisContext(d,r){let query=$("#q").value.trim();if(!query)return {kind:"general",query:""};let q=searchNorm(query),matches=supplierGroups(d).filter(g=>searchMatch({fornecedor:g.nome,fornecedorId:g.id},q));if(matches.length===1)return {kind:"supplier",query,supplier:matches[0]};if(d.length&&!r.length)return {kind:"expenses",query};if(r.length&&!d.length)return {kind:"revenues",query};if(d.length||r.length)return {kind:"mixed",query};return {kind:"empty",query}}
function currentViewData(){let d=baseFilt(db.despesas,true),r=baseFilt(db.receitas,false),ctx=analysisContext(d,r);if(ctx.kind==="supplier")d=d.filter(x=>supplierKey(x)===ctx.supplier.id);return {d,r,ctx}}
function restoreGeneralView(focusSearch=false){let q=$("#q");q.value="";$("#clearQ").hidden=true;clearTimeout(searchTimer);try{render();let stuck=!$("#analysisScope").hidden||(tab==="painel"&&($("#painel").textContent.includes("Gasto selecionado")||$("#painel").textContent.includes("Composição dos pagamentos")));if(stuck){location.reload();return}}catch(e){console.warn("Falha ao restaurar o panorama geral",e);location.reload();return}if(focusSearch)q.focus()}
function clearSearch(){restoreGeneralView(true)}
function reflectExerciseInUrl(y){
  if(TCESPData.validExercise(y,new Date().getFullYear())===null)return;
  const u=new URL(location.href);u.searchParams.set("ano",String(y));
  history.replaceState(null,"",u.pathname+u.search+u.hash)
}
function syncYears(){
  let years=[...new Set([...(db?.exercicios||[]),...(db?.despesas||[]).map(x=>+x.ano),...(db?.receitas||[]).map(x=>+x.ano)])].filter(Number.isFinite).sort((a,b)=>b-a);
  db.exercicios=years;
  let sel=$("#ano"),domYear=+sel.value,cur=(selectedYear&&years.includes(selectedYear))?selectedYear:(domYear&&years.includes(domYear)?domYear:(years[0]||new Date().getFullYear()));
  sel.innerHTML=years.map(y=>`<option value="${y}">${y}</option>`).join("");
  if(years.includes(cur)){sel.value=String(cur);selectedYear=cur}
  else if(years.length){sel.value=String(years[0]);selectedYear=years[0]}
}
function renderAnalysisScope(view){let {d,r,ctx}=view||currentViewData(),el=$("#analysisScope");if(ctx.kind==="general"){el.hidden=true;el.innerHTML="";return}let label="Pesquisa aplicada",title=`“${esc(ctx.query)}”`,detail=`${d.length.toLocaleString("pt-BR")} registros de despesa e ${r.length.toLocaleString("pt-BR")} de receita encontrados.`;if(ctx.kind==="supplier"){label="Análise individual do gasto";title=esc(ctx.supplier.nome);detail=(String(ctx.supplier.id).startsWith("NOME:")?"Sem identificação informada":esc(ctx.supplier.id))+" • títulos, indicadores e gráficos adaptados ao credor selecionado."}else if(ctx.kind==="empty")detail="Nenhum registro encontrado com os filtros atuais.";el.hidden=false;el.innerHTML=`<div><small>${label}</small><strong>${title}</strong><small>${detail}</small></div><button id="scopeClear" type="button">Voltar ao panorama geral</button>`;$("#scopeClear").onclick=clearSearch}
function currentCoverage(){
 const y=+$("#ano").value,m=+$("#mes").value,org=$("#orgao").value;
 const requested=m?[m]:Array.from({length:12},(_,i)=>i+1);
 const allD=coverage(y,"despesas"),r=coverage(y,"receitas");
 const d=[...new Set(db.despesas.filter(x=>+x.ano===y&&orgMatch(x.orgao,org)).map(x=>+x.mesNum))];
 return {y,m,org,requested,d:requested.filter(x=>d.includes(x)),r:requested.filter(x=>r.includes(x)),allD:requested.filter(x=>allD.includes(x))};
}
function cards(view){
 let {d,r,ctx}=view||currentViewData(),e=evSums(d),rec=r.reduce((a,x)=>a+n(x.valor),0),nl=net(e),c=currentCoverage();
 let expenseMode=ctx.kind==="supplier"||ctx.kind==="expenses",comparable=c.org==="Todos"&&ctx.kind==="general"&&c.requested.every(m=>c.d.includes(m)===c.r.includes(m))&&c.d.length>0;
 const expense=(label,value)=>[label,value,c.d.length>0];
 let metrics=expenseMode?[]:[["Receita (todos os órgãos)",rec,c.r.length>0]];
 metrics.push(expense("Empenhado",e.Empenhado),expense("Reforço",e.Reforço),expense("Anulação",e.Anulação),expense("Empenho líquido",nl),expense("Liquidado",e["Valor Liquidado"]),expense("Pago",e["Valor Pago"]));
 if(comparable)metrics.push(["Receita − empenho líquido (diferença analítica)",rec-nl,true]);
 $("#cards").innerHTML=metrics.map(([label,value,available])=>`<div class="metric card ${label==="Empenho líquido"?"emph":""}"><small>${esc(label)}</small><strong>${available?brl(value):"Indisponível"}</strong></div>`).join("");
 const notice=$("#coverageNotice"),requestedCount=c.requested.length,partial=c.d.length<requestedCount||c.r.length<requestedCount;
 notice.classList.toggle("coverage-warning",partial);
 notice.innerHTML=`<strong>${partial?"Cobertura parcial / indisponível":"Competências com registros"} • ${c.y}</strong><span>Despesas (${esc(c.org)}): ${c.d.length}/${requestedCount} — ${esc(coverageLabel(c.d))} · Receitas (todos os órgãos): ${c.r.length}/${requestedCount} — ${esc(coverageLabel(c.r))}.</span><small>${partial?"Competência sem registros não significa gasto zero; totais mostram apenas registros disponíveis. ":"Meses com registros não certificam completude. "}${comparable?"A diferença exibida é meramente aritmética; não constitui resultado orçamentário.":"Diferença entre receita e empenho omitida quando os recortes não são comparáveis."}</small>`;
}
function canvasSetup(c){let r=c.getBoundingClientRect(),dpr=devicePixelRatio||1;c.width=r.width*dpr;c.height=r.height*dpr;let x=c.getContext("2d");x.scale(dpr,dpr);return {x,w:r.width,h:r.height}}
function pie(c,data){
 const {x,w,h}=canvasSetup(c),tot=data.reduce((a,b)=>a+b.v,0),cx=w/2,cy=h/2,R=Math.min(w,h)*.40,colors=["#1565c0","#ef5350","#f9a825","#2e7d32","#7e57c2","#ef6c00","#00838f","#d81b60","#6d4c41","#546e7a","#43a047"];
 let a=-Math.PI/2;for(const [i,z] of data.entries()){const da=tot?z.v/tot*Math.PI*2:0;x.beginPath();x.moveTo(cx,cy);x.arc(cx,cy,R,a,a+da);x.closePath();x.fillStyle=colors[i%colors.length];x.fill();a+=da}
 const card=c.closest(".chartcard");if(!card)return;let legend=card.querySelector(".chart-data-legend");if(!legend){legend=document.createElement("ul");legend.className="chart-data-legend";c.parentElement.after(legend)}legend.replaceChildren();
 for(const [i,z] of data.entries()){const li=document.createElement("li"),sw=document.createElement("span"),label=document.createElement("span"),value=document.createElement("strong");sw.className="chart-swatch";sw.style.backgroundColor=colors[i%colors.length];sw.setAttribute("aria-hidden","true");label.textContent=z.n;value.textContent=brl(z.v)+" · "+(tot?z.v/tot*100:0).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";li.append(sw,label,value);legend.append(li)}
 c.setAttribute("role","img");c.setAttribute("aria-label","Composição gráfica; valores e rótulos completos na legenda.");
}
function lines(c,series){let {x,w,h}=canvasSetup(c),pad={l:55,r:15,t:18,b:35},vals=series.flatMap(s=>s.v).filter(Number.isFinite),max=Math.max(...vals,1),min=Math.min(0,...vals),colors=["#17324d","#2f6fa5","#8b5e3c"];x.font="10px Segoe UI";x.strokeStyle="#dfe5e9";for(let i=0;i<=4;i++){let y=pad.t+(h-pad.t-pad.b)*i/4;x.beginPath();x.moveTo(pad.l,y);x.lineTo(w-pad.r,y);x.stroke();let v=max-(max-min)*i/4;x.fillStyle="#66727e";x.fillText((v/1e6).toFixed(1)+" mi",3,y+3)}let months=Array.from({length:12},(_,i)=>i+1).filter(m=>!+$("#mes").value||m==+$("#mes").value);months.forEach((m,i)=>{let xx=pad.l+(w-pad.l-pad.r)*(months.length===1?.5:i/(months.length-1));x.fillStyle="#66727e";x.fillText(MONTHS[m].slice(0,3),xx-8,h-12)});series.forEach((s,si)=>{x.strokeStyle=colors[si];x.lineWidth=2;x.beginPath();let started=false;s.v.forEach((v,i)=>{if(!Number.isFinite(v)){started=false;return}let xx=pad.l+(w-pad.l-pad.r)*(s.v.length===1?.5:i/(s.v.length-1)),yy=pad.t+(max-v)/(max-min||1)*(h-pad.t-pad.b);started?x.lineTo(xx,yy):x.moveTo(xx,yy);started=true;x.fillStyle=colors[si];x.fillRect(xx-2,yy-2,4,4)});x.stroke()})}
function bars(c,data){let {x,w,h}=canvasSetup(c),pad={l:160,r:15,t:10,b:15},max=Math.max(...data.map(z=>z.v),1),bh=(h-pad.t-pad.b)/data.length*.65,gap=(h-pad.t-pad.b)/data.length;x.font="10px Segoe UI";data.forEach((z,i)=>{let y=pad.t+i*gap;x.fillStyle="#2f6fa5";x.fillRect(pad.l,y,(w-pad.l-pad.r)*z.v/max,bh);x.fillStyle="#26333d";let nm=z.n.length>24?z.n.slice(0,23)+"…":z.n;x.fillText(nm,3,y+bh*.75);x.fillText((z.v/1e6).toFixed(2).replace(".",",")+" mi",pad.l+4,y+bh*.75)})}
function annualBars(c,rows){let {x,w,h}=canvasSetup(c),pad={l:54,r:12,t:24,b:42},vals=rows.flatMap(z=>[z.rr?z.rec:null,z.dr?z.net:null,z.dr?z.paid:null]).filter(Number.isFinite),max=Math.max(...vals,1),colors=["#17324d","#2f6fa5","#8b5e3c"],gw=(w-pad.l-pad.r)/Math.max(rows.length,1),bw=Math.max(5,Math.min(18,gw*.22));x.font="10px Segoe UI";x.strokeStyle="#dfe5e9";for(let i=0;i<=4;i++){let y=pad.t+(h-pad.t-pad.b)*i/4;x.beginPath();x.moveTo(pad.l,y);x.lineTo(w-pad.r,y);x.stroke();x.fillStyle="#66727e";x.fillText(((max*(4-i)/4)/1e6).toFixed(0)+" mi",3,y+3)}rows.forEach((z,i)=>{let cx=pad.l+gw*(i+.5);[z.rr?z.rec:null,z.dr?z.net:null,z.dr?z.paid:null].forEach((v,j)=>{if(v===null)return;let bh=(h-pad.t-pad.b)*v/max;x.fillStyle=colors[j];x.fillRect(cx+(j-1)*bw-bw*.45,h-pad.b-bh,bw*.9,bh)});x.fillStyle="#66727e";x.fillText(String(z.y),cx-12,h-17)});[["Receita",colors[0]],["Emp. líquido",colors[1]],["Pago",colors[2]]].forEach((z,i)=>{let xx=pad.l+i*105;x.fillStyle=z[1];x.fillRect(xx,5,10,10);x.fillStyle="#26333d";x.fillText(z[0],xx+14,14)})}
function growthLines(c,rows){let {x,w,h}=canvasSetup(c),pad={l:48,r:12,t:24,b:42},vals=rows.flatMap(z=>[z.recG,z.paidG]).filter(Number.isFinite);if(!vals.length)return;let max=Math.max(5,...vals),min=Math.min(-5,...vals),colors=["#17324d","#8b5e3c"],gw=(w-pad.l-pad.r)/Math.max(rows.length-1,1);x.font="10px Segoe UI";x.strokeStyle="#dfe5e9";for(let i=0;i<=4;i++){let y=pad.t+(h-pad.t-pad.b)*i/4,v=max-(max-min)*i/4;x.beginPath();x.moveTo(pad.l,y);x.lineTo(w-pad.r,y);x.stroke();x.fillStyle="#66727e";x.fillText(v.toFixed(0)+"%",3,y+3)}rows.forEach((z,i)=>{let xx=pad.l+gw*i;x.fillStyle="#66727e";x.fillText(String(z.y),xx-12,h-17)});[["Receita",'recG'],["Pago",'paidG']].forEach((q,si)=>{x.strokeStyle=colors[si];x.lineWidth=2;x.beginPath();let started=false;rows.forEach((z,i)=>{let v=z[q[1]];if(!Number.isFinite(v))return;let xx=pad.l+gw*i,yy=pad.t+(max-v)/(max-min||1)*(h-pad.t-pad.b);started?x.lineTo(xx,yy):(x.moveTo(xx,yy),started=true)});x.stroke();x.fillStyle=colors[si];x.fillRect(pad.l+si*90,5,10,10);x.fillStyle="#26333d";x.fillText(q[0],pad.l+14+si*90,14)})}
function paymentGroupsByCommitment(rows){let g={};rows.filter(x=>x.evento==="Valor Pago").forEach(x=>{let id=x.empenho||"(sem número informado)";g[id]??={id,n:"Empenho "+id,v:0,count:0};g[id].v+=n(x.valor);g[id].count++});return Object.values(g).sort((a,b)=>b.v-a.v)}
function topWithOther(rows,limit,label){let top=rows.slice(0,limit).map(x=>({...x})),other=rows.slice(limit).reduce((a,x)=>a+x.v,0);if(other)top.push({n:label,v:other});return top}
function monthlyValues(rows,months,kind){return months.map(m=>{let monthRows=rows.filter(x=>x.mesNum==m);if(kind==="rec")return monthRows.reduce((a,x)=>a+n(x.valor),0);let e=evSums(monthRows);if(kind==="net")return net(e);if(kind==="liq")return n(e["Valor Liquidado"]);return n(e["Valor Pago"])})}
function paymentDateValue(raw,row){
  const s=String(raw||"").trim();
  let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\D|$)/);
  if(m)return Date.UTC(+m[3],+m[2]-1,+m[1]);
  m=s.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})(?:\D|$)/);
  if(m)return Date.UTC(+m[1],+m[2]-1,+m[3]);
  const t=Date.parse(s);
  if(Number.isFinite(t))return t;
  const y=+(row?.ano||0),mo=+(row?.mesNum||0);
  return y&&mo?Date.UTC(y,mo-1,1):0;
}
function chronologicalCompare(a,b){
  const da=paymentDateValue(a.data,a),dbv=paymentDateValue(b.data,b);
  if(da!==dbv)return da-dbv;
  const ma=+(a.mesNum||0),mb=+(b.mesNum||0);
  if(ma!==mb)return ma-mb;
  return String(a.empenho||"").localeCompare(String(b.empenho||""),"pt-BR",{numeric:true})||n(a.valor)-n(b.valor);
}
function normalizedName(row){return String(row?.fornecedor||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()}
function expenseSector(row){let t=normalizedName(row);if(/FOLHA DE PAGAMENTO|PAGAMENTOS[- ]SERVIDORES|\bSALARI|\bREMUNERAC|13O?\s+SALARIO|SUBSIDIOS? DE VEREADORES/.test(t))return "Folha de pagamento";if(/LIMPEZA PUBLICA|VARRI|COLETA.*(LIXO|RESIDU)|LIXO|RESIDU|ATERRO|ROCAD/.test(t))return "Limpeza pública";if(/SAUDE|SALUT|MEDIC|HOSPITAL|CIRURG|FARMAC|DROGARIA|ODONT|FISIO|LABORAT|AMBULAN|CLINIC|RADIOLOG|SANTA CASA|ENFERMAG/.test(t))return "Saúde";if(/EDUCAC|EDUCACIONAL|ESCOLA|CRECHE|MERENDA|PEDAGOG|MATERIAL ESCOLAR|FUNDEB/.test(t))return "Educação";if(/AUTO POSTO|POSTO .*COMBUST|COMBUST|AUTO PEC|PNEU|OFICINA|TRATOR/.test(t))return "Frota e combustíveis";if(/ENGENHARIA|CONSTRUT|PAVIMENT|ASFALTO|\bOBRAS\b|CONCRETO|MATERIAL DE CONSTRU/.test(t))return "Obras e infraestrutura";if(/ASSISTENCIA SOCIAL|ASSISTENCIAL|ASILO|CRIANCA|ADOLESCENTE|IDOSO/.test(t))return "Assistência social";if(/CULTUR|EVENTO|ARTISTIC|PRODUCOES|FESTA|SHOW|MUSIC/.test(t))return "Cultura e eventos";if(/SOFTWARE|TELEFONICA|CORREIOS|ASSESSORIA|CONSULTORIA|CONTABIL|PUBLICIDADE|BANCO DO BRASIL/.test(t))return "Administração e serviços";return "Outros / não classificados"}
function sectorComposition(rows){let g={};rows.filter(x=>x.evento==="Valor Pago").forEach(x=>{let k=expenseSector(x);g[k]=(g[k]||0)+n(x.valor)});return Object.entries(g).map(([n,v])=>({n,v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v)}
function travelType(row){let t=normalizedName(row);if(/\bDIARIAS?\b/.test(t))return "Diária";if(/HOTEL|HOTELEIR|POUSADA|PASSAGEM|TRANSPORTADORA TURISTICA|TRANSPORTES E TURISMO|AGENCIA.*VIAG|\bVIAGENS?\b|AEREOS? LTDA/.test(t))return "Viagem";return ""}
function travelRows(){return baseFilt(db.despesas,true).filter(x=>x.evento==="Valor Pago"&&travelType(x)).sort((a,b)=>paymentDateValue(b.data)-paymentDateValue(a.data)||n(b.valor)-n(a.valor))}
function revenueCompositionRows(rows){let g={};rows.forEach(r=>{let k=revenueCategory(r);g[k]=(g[k]||0)+n(r.valor)});return Object.entries(g).map(([n,v])=>({n,v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v)}
function auditDateParts(row){
  const s=String(row?.data||"").trim();
  let m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:\D|$)/);
  if(m)return {y:+m[3],m:+m[2],d:+m[1],ts:Date.UTC(+m[3],+m[2]-1,+m[1])};
  m=s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:\D|$)/);
  if(m)return {y:+m[1],m:+m[2],d:+m[3],ts:Date.UTC(+m[1],+m[2]-1,+m[3])};
  const t=Date.parse(s);
  if(Number.isFinite(t)){const z=new Date(t);return {y:z.getUTCFullYear(),m:z.getUTCMonth()+1,d:z.getUTCDate(),ts:Date.UTC(z.getUTCFullYear(),z.getUTCMonth(),z.getUTCDate())}}
  return null;
}
function auditDateKey(row){const p=auditDateParts(row);return p?`${p.y}-${String(p.m).padStart(2,"0")}-${String(p.d).padStart(2,"0")}`:String(row?.data||"sem-data")}
function displaySupplierId(id){return String(id||"").startsWith("NOME:")?"Sem identificação informada":String(id||"Sem identificação informada")}
function aliasesForSupplier(key,rows=db.despesas){return [...new Set(rows.filter(x=>supplierKey(x)===key).map(x=>x.fornecedor).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"))}
function annualSupplierSummary(key,org){
  const rows=db.despesas.filter(x=>supplierKey(x)===key&&orgMatch(x.orgao,org));
  const ys=[...new Set(rows.map(x=>+x.ano))].filter(Boolean).sort((a,b)=>b-a);
  return ys.map(y=>{const yr=rows.filter(x=>+x.ano===y),e=evSums(yr),payments=yr.filter(x=>x.evento==="Valor Pago");return {y,net:net(e),liq:n(e["Valor Liquidado"]),paid:n(e["Valor Pago"]),payments:payments.length,commitments:new Set(yr.map(x=>x.empenho).filter(Boolean)).size}})
}
function showPaymentDetails(key){
  const y=+$("#ano").value,m=+$("#mes").value,org=$("#orgao").value;
  const currentRows=(tab==="auditoria"?db.despesas.filter(x=>+x.ano===y&&orgMatch(x.orgao,org)):periodFilt(db.despesas,true)).filter(x=>supplierKey(x)===key),group=supplierGroups(currentRows)[0]||supplierGroups(db.despesas.filter(x=>supplierKey(x)===key))[0]||{nome:"Credor não localizado",id:key,e:{}};
  const allRows=db.despesas.filter(x=>supplierKey(x)===key&&orgMatch(x.orgao,org)),aliases=aliasesForSupplier(key,db.despesas),annual=annualSupplierSummary(key,org),historicalPaid=annual.reduce((a,z)=>a+z.paid,0),historicalNet=annual.reduce((a,z)=>a+z.net,0),historicalPayments=annual.reduce((a,z)=>a+z.payments,0),historicalCommitments=new Set(allRows.map(x=>`${x.ano}:${x.empenho}`).filter(x=>!x.endsWith(':'))).size;
  const payments=currentRows.filter(x=>x.evento==="Valor Pago").sort((a,b)=>paymentDateValue(b.data)-paymentDateValue(a.data)||n(b.valor)-n(a.valor)),commitments=paymentGroupsByCommitment(currentRows),e=evSums(currentRows),period=`${tab==="auditoria"?"Ano inteiro":(m?MONTHS[m]:"Ano inteiro")} de ${y} • ${org}`;
  $("#paymentDetailTitle").textContent=group.nome;
  const aliasHtml=aliases.length?aliases.map(esc).join(" · "):"—";
  const annualRows=annual.map(z=>`<tr><td>${z.y}</td><td class="num">${brl(z.net)}</td><td class="num">${brl(z.liq)}</td><td class="num">${brl(z.paid)}</td><td class="num">${z.commitments.toLocaleString("pt-BR")}</td><td class="num">${z.payments.toLocaleString("pt-BR")}</td></tr>`).join("");
  const summaryRows=commitments.map(z=>`<tr><td>${esc(z.id)}</td><td>${z.count.toLocaleString("pt-BR")}</td><td class="num">${brl(z.v)}</td><td><button type="button" class="audit-link" data-open-commitment="${esc(z.id)}">Ver ciclo completo</button> · ${commitmentLink(z.id,y,"Abrir TCESP")}</td></tr>`).join("");
  const paymentRows=payments.map(x=>`<tr><td>${esc(x.data||"—")}</td><td>${esc(x.mes||MONTHS[x.mesNum]||"—")}</td><td>${esc(x.empenho||"—")}</td><td>${esc(x.orgao||"—")}</td><td class="num">${brl(x.valor)}</td></tr>`).join("");
  $("#paymentDetailBody").innerHTML=`<div class="payment-detail"><p class="detail-context"><strong>${esc(displaySupplierId(group.id||key))}</strong> • ${esc(period)}.</p><section class="dossier-identity"><small>Nomes encontrados para a mesma identificação na base</small><strong>${aliasHtml}</strong></section><div class="detail-metrics dossier-metrics">${[["Pago no período",brl(e["Valor Pago"])],["Pago no histórico",brl(historicalPaid)],["Empenho líquido histórico",brl(historicalNet)],["Exercícios ativos",annual.length.toLocaleString("pt-BR")],["Empenhos no histórico",historicalCommitments.toLocaleString("pt-BR")],["Pagamentos no histórico",historicalPayments.toLocaleString("pt-BR")]].map(z=>`<div class="detail-metric"><small>${z[0]}</small><strong>${z[1]}</strong></div>`).join("")}</div><section class="detail-section"><h3>Histórico por exercício</h3><p>Consolidação pelo identificador do credor; alterações de grafia permanecem agrupadas.</p><div class="detail-tablewrap"><table class="detail-table"><thead><tr><th>Ano</th><th>Emp. líquido</th><th>Liquidado</th><th>Pago</th><th>Empenhos</th><th>Pagamentos</th></tr></thead><tbody>${annualRows||'<tr><td colspan="6">Sem histórico.</td></tr>'}</tbody></table></div></section><section class="detail-section"><h3>Resumo dos pagamentos por empenho — período selecionado</h3><p>${commitments.length.toLocaleString("pt-BR")} empenhos e ${payments.length.toLocaleString("pt-BR")} lançamentos de pagamento.</p><div class="detail-tablewrap"><table class="detail-table"><thead><tr><th>Nº do empenho</th><th>Lançamentos</th><th>Total pago</th><th>Consulta</th></tr></thead><tbody>${summaryRows||'<tr><td colspan="4">Nenhum pagamento no período.</td></tr>'}</tbody></table></div></section><section class="detail-section"><h3>Lançamentos do período</h3><p>Relação individual para cotejo com a base do TCESP.</p><div class="detail-tablewrap"><table class="detail-table"><thead><tr><th>Data</th><th>Mês</th><th>Nº do empenho</th><th>Órgão</th><th>Valor pago</th></tr></thead><tbody>${paymentRows||'<tr><td colspan="5">Nenhum pagamento no período.</td></tr>'}</tbody></table></div></section><p class="detail-note">A ficha consolida os registros disponíveis no painel pelo identificador do credor. Ela não informa, por si, objeto contratado, modalidade de licitação, número do contrato ou regularidade do pagamento.</p></div>`;
  $("#paymentDetailBody").querySelectorAll("[data-open-commitment]").forEach(b=>b.onclick=()=>{const value=b.dataset.openCommitment;$("#paymentDialog").close();selectTab("auditoria");openCommitment(value)});
  let dlg=$("#paymentDialog");if(typeof dlg.showModal==="function"){if(!dlg.open)dlg.showModal()}else dlg.setAttribute("open","")
}
function renderPanel(view){
  const token=++renderToken,selectedYear=+$("#ano").value;
  let {d,r,ctx}=view||currentViewData(),individual=ctx.kind==="supplier",cov=currentCoverage();
  if(!cov.d.length&&!cov.r.length){$("#painel").innerHTML='<div class="card empty-panel"><h3>Dados indisponíveis para a competência</h3><p>Não há registros carregados no recorte selecionado. Isso não comprova ausência de movimentação.</p></div>';return}
  if(ctx.kind==="empty"){$("#painel").innerHTML=`<section class="empty-panel card"><strong>Nenhum registro encontrado.</strong><p>Limpe a pesquisa para voltar ao panorama geral.</p><button id="emptyClear" type="button">Limpar pesquisa</button></section>`;$("#emptyClear").onclick=clearSearch;return}
  let groups=supplierGroups(d);
  let paid=groups.map(g=>({n:g.nome,v:n(g.e["Valor Pago"]),id:g.id})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
  let ranked=paid.slice(0,40),commitments=individual?paymentGroupsByCommitment(d).filter(x=>x.v>0):[];
  let pieData=individual?topWithOther(commitments,10,"Demais empenhos"):topWithOther(paid,10,"Demais gastos");
  let barData=individual?commitments.slice(0,40):ranked;
  let months=Array.from({length:12},(_,i)=>i+1).filter(m=>!+$("#mes").value||m==+$("#mes").value);
  let expenseMode=individual||ctx.kind==="expenses"||cov.org!=="Todos";
  let lineSeries=expenseMode?[{v:monthlyValues(d,months,"net")},{v:monthlyValues(d,months,"liq")},{v:monthlyValues(d,months,"paid")}]:[{v:monthlyValues(r,months,"rec")},{v:monthlyValues(d,months,"net")},{v:monthlyValues(d,months,"paid")}];
  lineSeries.forEach((serie,i)=>{const available=!expenseMode&&i===0?cov.r:cov.d;serie.v=serie.v.map((v,j)=>available.includes(months[j])?v:null)});
  let supplierName=individual?ctx.supplier.nome:"",shown=Math.min(40,paid.length),barShown=Math.min(40,barData.length);
  let generalPaidTitle=paid.length>40?"40 maiores gastos pagos":shown===1?"1 gasto pago":shown?`${shown} gastos pagos`:"Gastos pagos";
  let generalRankTitle=paid.length>40?"Ranking — 40 maiores gastos por valor pago":shown===1?"Ranking — 1 gasto por valor pago":shown?`Ranking — ${shown} gastos por valor pago`:"Ranking de gastos por valor pago";
  let individualPieText=!commitments.length?"Nenhum pagamento encontrado no filtro atual.":commitments.length===1?"1 empenho com pagamento, conforme o filtro atual.":`${Math.min(10,commitments.length)} maiores empenhos${commitments.length>10?" + demais":""}, conforme o filtro atual.`;
  let generalPieText=!paid.length?"Nenhum pagamento encontrado no filtro atual.":paid.length===1?"1 gasto por credor, conforme o filtro atual.":`${Math.min(10,paid.length)} gastos por credor${paid.length>10?" — 10 maiores + demais":""}, conforme o filtro atual.`;
  let pieTitle=individual?`Composição dos pagamentos — ${esc(supplierName)} — ${selectedYear}`:`Gastos pagos por credor — ${selectedYear}`;
  let pieText=individual?individualPieText:generalPieText;
  let lineTitle=expenseMode?`Evolução mensal dos gastos${individual?" — "+esc(supplierName):" encontrados"} — ${selectedYear}`:`Receita × empenho líquido × pago — ${selectedYear}`;
  let lineText=expenseMode?"Empenho líquido, liquidado e pago no resultado atual. Lacunas indicam mês sem registros.":"Evolução mensal. Lacunas indicam mês sem registros. Empenho líquido = empenhado + reforço − anulação.";
  let legend=expenseMode?"Empenho líquido • Liquidado • Pago":"Receita • Empenho líquido • Pago";
  let barTitle=individual?`Pagamentos por empenho — ${esc(supplierName)} — ${selectedYear}`:`${generalPaidTitle} — ${selectedYear}`;
  let barText=individual?`${barShown} ${barShown===1?"empenho exibido":"empenhos exibidos"}, ${barShown===1?"ordenado":"ordenados"} pelo total pago.`:"Ranking por credor, agrupado prioritariamente pelo identificador/CNPJ.";
  let rankTitle=individual?`Gasto selecionado — ${selectedYear}`:`${generalRankTitle} — ${selectedYear}`;
  let rankText=ranked.length?"Clique no nome do credor para conferir todos os pagamentos e números de empenho.":"Nenhum pagamento encontrado no filtro atual.";
  let barHeight=Math.max(330,Math.min(1040,barData.length*25+40));
  let revComp=!individual?revenueCompositionRows(r):[],sectorComp=!individual?sectorComposition(d):[],sectorHeight=Math.max(330,sectorComp.length*34+40);
  $("#painel").innerHTML=`<section class="chartcard card"><h3>${pieTitle}</h3><p>${pieText}</p><div class="chartbox"><canvas id="pie"></canvas></div></section><section class="chartcard card"><h3>${lineTitle}</h3><p>${lineText}</p><div class="chartbox"><canvas id="line"></canvas></div><div class="barlegend">${legend}</div></section>${!individual?`<section class="chartcard card"><h3>Composição das receitas — ${selectedYear}</h3><p>Gráfico de pizza pelas descrições de fonte, alínea e subalínea informadas pelo TCESP.</p><div class="chartbox"><canvas id="revenuePie"></canvas></div></section><section class="chartcard card"><h3>Gastos pagos por setor — ${selectedYear}</h3><p>Classificação indicativa pelo nome do credor; consulte a metodologia.</p><div class="chartbox" style="height:${sectorHeight}px"><canvas id="sectorBars"></canvas></div></section>`:""}<section class="chartcard card"><h3>${barTitle}</h3><p>${barText}</p><div class="chartbox" style="height:${barHeight}px"><canvas id="bars"></canvas></div></section><section class="rank card"><h3>${rankTitle}</h3><p>${rankText}</p><div class="rankgrid">${ranked.map((z,i)=>`<div class="rankrow"><span class="badge">${i+1}</span><button class="ranklink" type="button" data-rank-index="${i}">${esc(z.n)}<small>${esc(z.id)}</small><span class="rankaction">Abrir ficha do credor</span></button><b>${brl(z.v)}</b></div>`).join("")}</div></section>`;
  $("#painel").querySelectorAll(".ranklink").forEach(b=>b.addEventListener("click",()=>showPaymentDetails(ranked[+b.dataset.rankIndex].id)));
  requestAnimationFrame(()=>{if(token!==renderToken||selectedYear!==+$("#ano").value)return;if(pieData.length)pie($("#pie"),pieData);lines($("#line"),lineSeries);if(revComp.length)pie($("#revenuePie"),revComp);if(sectorComp.length)bars($("#sectorBars"),sectorComp);if(barData.length)bars($("#bars"),barData)})
}
// O cadastro como pessoa física não comprova vínculo público nem a natureza do pagamento.
function isNaturalPerson(row){return /CPF|PESSOA F[IÍ]SICA/i.test(row.fornecedorId||"")&&!/CNPJ|JUR[IÍ]DICA/i.test(row.fornecedorId||"")}
function tceExpenseUrl(year){return `https://transparencia.tce.sp.gov.br/municipio/${CITY.apiSlug}/${year}/despesas`}
function commitmentLink(emp,year,label){return `<a href="${tceExpenseUrl(year)}" target="_blank" rel="noopener" title="Abra o TCESP e filtre Evento = Valor Liquidado e Nº do empenho = ${esc(emp||'—')}">${esc(label||emp||"Consultar")}</a>`}
function minimumWage(year){return ({2014:724,2015:788,2016:880,2017:937,2018:954,2019:998,2020:1045,2021:1100,2022:1212,2023:1320,2024:1412,2025:1518,2026:1621})[+year]||0}
function monthlyCadenceStats(rows){
  const byMonth=new Map();
  rows.forEach(x=>{const m=+x.mesNum;if(!m)return;const z=byMonth.get(m)||{count:0,total:0};z.count++;z.total+=n(x.valor);byMonth.set(m,z)});
  const months=[...byMonth.keys()].sort((a,b)=>a-b),activeMonths=months.length;
  const span=activeMonths?months[activeMonths-1]-months[0]+1:0;
  const coverage=span?activeMonths/span:0;
  const counts=months.map(m=>byMonth.get(m).count),maxPerMonth=counts.length?Math.max(...counts):0,avgPerMonth=activeMonths?rows.length/activeMonths:0;
  const totals=months.map(m=>byMonth.get(m).total),mean=totals.length?totals.reduce((a,b)=>a+b,0)/totals.length:0;
  const variance=totals.length?totals.reduce((a,v)=>a+(v-mean)*(v-mean),0)/totals.length:0;
  const cv=mean>0?Math.sqrt(variance)/mean:0;
  return {byMonth,months,activeMonths,span,coverage,maxPerMonth,avgPerMonth,cv,meanMonthly:mean};
}
function delegatedActivityLike(rows,distinct,repeatMonths){
  const c=monthlyCadenceStats(rows);
  const continuous=c.activeMonths>=4&&c.span>=4&&c.coverage>=.75;
  const onePerMonth=c.avgPerMonth<=1.35&&c.maxPerMonth<=2;
  const variable=distinct>=3&&repeatMonths/Math.max(c.activeMonths,1)<=.5;
  const enoughHistory=c.activeMonths>=5||(c.activeMonths>=4&&c.coverage===1);
  return {match:continuous&&onePerMonth&&variable&&enoughHistory,stats:c};
}
function monthSetSimilarity(a,b){
  const A=new Set(a||[]),B=new Set(b||[]),inter=[...A].filter(x=>B.has(x)).length,uni=new Set([...A,...B]).size;
  return {overlap:inter,jaccard:uni?inter/uni:0};
}
function delegatedCohortLike(rows,distinct,strongProfiles){
  const c=monthlyCadenceStats(rows);
  const softCadence=c.activeMonths>=3&&c.span>=4&&c.coverage>=.60;
  const concentrated=c.avgPerMonth<=1.70&&c.maxPerMonth<=3;
  const variable=distinct>=2;
  if(!softCadence||!concentrated||!variable||!strongProfiles.length)return {match:false,stats:c};
  const mean=c.meanMonthly||1;
  let best={overlap:0,jaccard:0,ratio:0};
  for(const p of strongProfiles){
    const sim=monthSetSimilarity(c.months,p.months),ratio=p.meanMonthly>0?mean/p.meanMonthly:1;
    if(sim.overlap>best.overlap||(sim.overlap===best.overlap&&sim.jaccard>best.jaccard))best={...sim,ratio};
    if(sim.overlap>=3&&sim.jaccard>=.60&&ratio>=.20&&ratio<=5)return {match:true,stats:c,similarity:sim};
  }
  return {match:false,stats:c,similarity:best};
}
function paymentDayOfMonth(row){
  const s=String(row?.data||"").trim();
  let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\D|$)/);
  if(m)return +m[1];
  m=s.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})(?:\D|$)/);
  if(m)return +m[3];
  const t=Date.parse(s);if(Number.isFinite(t))return new Date(t).getUTCDate();
  return null;
}
function shortRecurringSequenceLike(rows){
  const c=monthlyCadenceStats(rows);
  if(c.activeMonths<3||c.activeMonths>4)return {match:false,stats:c};
  const compact=c.span<=c.activeMonths+1&&c.coverage>=.75;
  const concentrated=c.avgPerMonth<=1.35&&c.maxPerMonth<=2;
  if(!compact||!concentrated)return {match:false,stats:c};
  const monthDays=c.months.map(m=>{
    const days=rows.filter(x=>+x.mesNum===m).map(paymentDayOfMonth).filter(Number.isFinite).sort((a,b)=>a-b);
    return days.length?days[Math.floor(days.length/2)]:null;
  }).filter(Number.isFinite);
  const dayAligned=monthDays.length>=3&&(Math.max(...monthDays)-Math.min(...monthDays)<=8);
  const amountAligned=c.cv<=.35;
  const threeMonthRun=c.activeMonths===3&&c.span<=4;
  return {match:compact&&concentrated&&(dayAligned||amountAligned||threeMonthRun),stats:c};
}
function confidenceBand(score){return score>=85?"Muito alta":"Alta"}
const EVENTUAL_MIN_CONFIDENCE=70;
function eventualTriageGroups(){
  const y=+$("#ano").value, org=$("#orgao").value;
  const all=db.despesas.filter(x=>+x.ano===y&&x.evento==="Valor Pago"&&isNaturalPerson(x)&&orgMatch(x.orgao,org)&&n(x.valor)>0);
  const buckets=new Map();
  all.forEach(x=>{let k=supplierKey(x);if(!buckets.has(k))buckets.set(k,{id:k,name:x.fornecedor,year:y,rows:[]});buckets.get(k).rows.push(x)});
  const meta=new Map(),strongProfiles=[];
  for(const g of buckets.values()){
    const byAmount=new Map();
    g.rows.forEach(x=>{const c=Math.round(n(x.valor)*100);if(!byAmount.has(c))byAmount.set(c,new Set());byAmount.get(c).add(+x.mesNum)});
    const repeated=[...byAmount].sort((a,b)=>b[1].size-a[1].size||b[0]-a[0]);
    const top=repeated[0],repeatMonths=top?.[1].size||0,repeatValue=top?top[0]/100:0;
    const months=new Set(g.rows.map(x=>+x.mesNum)).size,distinct=byAmount.size;
    const delegated=delegatedActivityLike(g.rows,distinct,repeatMonths);
    meta.set(g.id,{byAmount,repeated,repeatMonths,repeatValue,months,distinct,delegated});
    if(delegated.match)strongProfiles.push({id:g.id,months:delegated.stats.months,meanMonthly:delegated.stats.meanMonthly||1});
  }

  const out=[];let delegatedExcluded=0,cohortExcluded=0,shortRecurringExcluded=0,lowConfidenceExcluded=0;
  for(const g of buckets.values()){
    const m=meta.get(g.id),{byAmount,repeated,repeatMonths,repeatValue,months,distinct,delegated}=m;
    const stipendLike=repeatMonths>=3&&repeatValue>0&&repeatValue<minimumWage(y)&&repeatMonths/Math.max(months,1)>=.6;
    const regularServiceLike=!stipendLike&&repeatMonths>=3&&repeatMonths/Math.max(months,1)>=.7&&repeated.length<=2;
    if(stipendLike||regularServiceLike)continue;
    const variable=distinct>=2;
    if(g.rows.length<2||!variable)continue;
    if(delegated.match){delegatedExcluded++;continue}
    const cohort=delegatedCohortLike(g.rows,distinct,strongProfiles.filter(p=>p.id!==g.id));
    if(cohort.match){delegatedExcluded++;cohortExcluded++;continue}
    const shortRecurring=shortRecurringSequenceLike(g.rows);
    if(shortRecurring.match){shortRecurringExcluded++;continue}
    let candidates=g.rows.filter(x=>{
      const c=Math.round(n(x.valor)*100), reps=byAmount.get(c)?.size||0;
      if(n(x.valor)<minimumWage(y)&&reps>=3)return false;
      return true;
    });
    if(!candidates.length)continue;
    const total=candidates.reduce((a,x)=>a+n(x.valor),0);
    let confidence=45;
    if(distinct>=3)confidence+=15;
    if(candidates.length>=4)confidence+=10;
    if(repeatMonths<=2)confidence+=10;
    confidence=Math.min(90,confidence);
    if(confidence<EVENTUAL_MIN_CONFIDENCE){lowConfidenceExcluded++;continue}
    out.push({...g,rows:candidates,total,count:candidates.length,confidence,distinct});
  }
  out.delegatedExcluded=delegatedExcluded;
  out.cohortExcluded=cohortExcluded;
  out.shortRecurringExcluded=shortRecurringExcluded;
  out.lowConfidenceExcluded=lowConfidenceExcluded;
  return out.sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,"pt-BR"));
}
function renderTravel(){
  const groups=eventualTriageGroups();
  const q=queryValue(),m=+$("#mes").value;
  const shown=groups.map(g=>({...g,displayRows:g.rows.filter(x=>(!m||+x.mesNum===m)&&(!q||searchMatch(x,q)))})).filter(g=>g.displayRows.length||(!m&&!q));
  const ranking=shown.map(g=>({...g,displayTotal:g.displayRows.length?g.displayRows.reduce((a,x)=>a+n(x.valor),0):g.total,displayCount:g.displayRows.length||g.count})).sort((a,b)=>b.displayTotal-a.displayTotal||a.name.localeCompare(b.name,"pt-BR"));

  const grouped=ranking.map((g,rankIndex)=>{
    const rows=(g.displayRows.length?g.displayRows:g.rows).slice().sort(chronologicalCompare);
    return {g,rank:rankIndex+1,rows};
  });
  const detailCount=grouped.reduce((a,z)=>a+z.rows.length,0);
  const rankHtml=ranking.map((g,i)=>`<div class="rankrow"><span class="badge">${i+1}</span><button class="ranklink" data-person-key="${esc(g.id)}">${esc(g.name)}</button><span class="rankmeta">${g.displayCount} lançamento(s) • triagem ${confidenceBand(g.confidence).toLowerCase()}</span><b>${brl(g.displayTotal)}</b></div>`).join("")||"<p>Nenhum padrão eventual com confiança suficiente foi identificado nos filtros atuais.</p>";
  const detailHtml=grouped.map(({g,rank,rows})=>`<section class="person-card card" data-person-rank="${rank}"><div class="person-card-head"><div><strong><span class="person-rank">${rank}º</span> ${esc(g.name)}</strong><span>${rows.length} lançamento(s) • total selecionado ${brl(g.displayTotal)} • triagem ${confidenceBand(g.confidence).toLowerCase()}</span></div></div><div class="tablewrap"><table class="person-table"><thead><tr><th>Data</th><th>Empenho</th><th>Valor do lançamento</th><th>Classificação</th><th>Empenho / liquidação</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.data||"—")}</td><td>${esc(x.empenho||"—")}</td><td class="num">${brl(x.valor)}</td><td>Pagamento pessoal eventual — natureza a confirmar</td><td>${commitmentLink(x.empenho,g.year,"Consultar no TCESP")}</td></tr>`).join("")}</tbody></table></div></section>`).join("");

  $("#travelSec").innerHTML=`<div class="travel-hero card"><div class="travel-titleline"><h2>Pagamentos eventuais a pessoas físicas — triagem</h2><span class="version-badge version-card">${APP_VERSION}</span></div><p>Ranking do maior para o menor valor entre os lançamentos que permaneceram após uma triagem conservadora de recorrência e ambiguidade.</p></div>
  <div class="note card"><strong>Leitura correta.</strong> A base do TCESP não informa, com precisão suficiente, a natureza nominal destes pagamentos. Assim, um lançamento selecionado <strong>não deve ser chamado automaticamente de diária</strong>. Pode corresponder, por exemplo, a diária, ressarcimento ou reembolso, alimentação, combustível/deslocamento, adiantamento ou outra verba eventual. O painel publica apenas perfis de confiança alta e retém fora da exposição padrões recorrentes ou ambíguos. Por integridade da análise, a regra detalhada de pontuação não é apresentada na interface. A confirmação depende do Portal da Transparência de ${esc(CITY.nome)} e dos documentos do empenho/liquidação.</div>
  <section class="rank card travel-rank"><h3>Pagamentos pessoais eventuais — total em ordem decrescente</h3><p>Lista de triagem para conferência documental. Ela não define a natureza jurídica ou contábil do pagamento.</p><div class="rankgrid">${rankHtml}</div></section>
  <section class="travel-detail-list"><div class="card travel-list-intro"><h3>Lançamentos selecionados — agrupados por pessoa</h3><p>Os blocos seguem exatamente a ordem do ranking. Dentro de cada pessoa, os lançamentos são mostrados do mais antigo para o mais recente.</p></div>${detailHtml||'<div class="card"><p>Nenhum lançamento.</p></div>'}<div class="card detail-note">Cada pessoa possui tabela própria. O link abre a página oficial de despesas do TCESP no exercício selecionado. Para cotejar, filtre <strong>Evento = Valor Liquidado</strong> e pesquise o número do empenho. A natureza do pagamento deve ser confirmada no Portal da Transparência Municipal.</div></section>`;
  $("#travelSec").querySelectorAll("[data-person-key]").forEach(b=>b.addEventListener("click",()=>showPaymentDetails(b.dataset.personKey)));
  return detailCount;
}
let tableModel={heads:[],rows:[],tab:""},tableState={key:"",page:0,size:100,col:null,dir:1};
function renderTable(){
 let d=baseFilt(db.despesas,true),r=baseFilt(db.receitas,false),rows=[],heads=[],event=$("#tableEvent").value,category=$("#tableCategory").value;
 $("#eventFilter").hidden=tab!=="despesas";$("#categoryFilter").hidden=tab!=="gastos";
 if(tab==="despesas"){
  if(event)d=d.filter(x=>x.evento===event);
  heads=["Valor","Mês","Evento","Empenho","Data","Órgão","Credor","Identificação"];
  rows=d.sort((a,b)=>b.valor-a.valor).map(x=>({cells:[brl(x.valor),x.mes,x.evento,x.empenho,x.data,x.orgao,x.fornecedor,x.fornecedorId],sort:[x.valor,x.mesNum,x.evento,x.empenho,paymentDateValue(x.data,x),x.orgao,x.fornecedor,x.fornecedorId]}));
 }
 if(tab==="receitas"){
  heads=["Valor","Mês","Fonte","Aplicação","Natureza / alínea","Subalínea"];
  rows=r.sort((a,b)=>b.valor-a.valor).map(x=>({cells:[brl(x.valor),x.mes,x.fonte,x.aplicacao,x.alinea,x.subalinea],sort:[x.valor,x.mesNum,x.fonte,x.aplicacao,x.alinea,x.subalinea]}));
 }
 if(tab==="gastos"){
  heads=["Gasto / credor","Identificação","Empenhado","Reforço","Anulação","Empenho líquido","Liquidado","Pago"];
  const groups=supplierGroups(d).map(g=>({...g,paid:n(g.e["Valor Pago"])})).filter(g=>!category||(category==="folha"?expenseSector({fornecedor:g.nome})==="Folha de pagamento":category==="analisaveis"?!auditExcludedSupplier({fornecedor:g.nome}):auditExcludedSupplier({fornecedor:g.nome}))).sort((a,b)=>b.paid-a.paid||a.nome.localeCompare(b.nome,"pt-BR"));
  rows=groups.map(g=>{const nums=[n(g.e.Empenhado),n(g.e.Reforço),n(g.e.Anulação),net(g.e),n(g.e["Valor Liquidado"]),g.paid];return {key:g.id,cells:[g.nome,displaySupplierId(g.id),...nums.map(brl)],sort:[g.nome,g.id,...nums]}});
 }
 const key=JSON.stringify([tab,$("#ano").value,$("#mes").value,$("#orgao").value,queryValue(),event,category]);
 if(tableState.key!==key){tableState.key=key;tableState.page=0;tableState.col=null;tableState.dir=1}
 tableModel={heads,rows,tab};drawTablePage();return rows.length;
}
function orderedTableRows(){const {col,dir}=tableState;return col==null?tableModel.rows:tableModel.rows.slice().sort((a,b)=>{const x=a.sort[col],y=b.sort[col];return dir*(typeof x==="number"&&typeof y==="number"?x-y:String(x??"").localeCompare(String(y??""),"pt-BR",{numeric:true}))})}
function drawTablePage(){
 const {heads}=tableModel,rows=orderedTableRows(),pages=Math.max(1,Math.ceil(rows.length/tableState.size));
 tableState.page=Math.min(tableState.page,pages-1);const first=tableState.page*tableState.size,slice=rows.slice(first,first+tableState.size);
 $("#thead").innerHTML="<tr>"+heads.map((h,i)=>`<th scope="col" aria-sort="${tableState.col===i?(tableState.dir===1?"ascending":"descending"):"none"}"><button class="table-sort" type="button" data-sort="${i}">${esc(h)} ${tableState.col===i?(tableState.dir===1?"↑":"↓"):"↕"}</button></th>`).join("")+"</tr>";
 $("#tbody").innerHTML=slice.map(row=>"<tr>"+row.cells.map((v,i)=>i===0&&row.key?`<td><button type="button" class="audit-link gasto-dossier" data-gasto-key="${esc(row.key)}">${esc(v)}</button></td>`:`<td>${esc(v)}</td>`).join("")+"</tr>").join("");
 $("#tablePageInfo").textContent=rows.length?`${first+1}–${first+slice.length} de ${rows.length.toLocaleString("pt-BR")} registros · Página ${tableState.page+1}/${pages}`:"Nenhum registro localizado no recorte selecionado";
 $("#tablePrev").disabled=tableState.page===0;$("#tableNext").disabled=tableState.page+1>=pages;
 $("#thead").querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{const i=+b.dataset.sort;tableState.dir=tableState.col===i?-tableState.dir:1;tableState.col=i;tableState.page=0;drawTablePage()});
 $("#tbody").querySelectorAll("[data-gasto-key]").forEach(b=>b.onclick=()=>showPaymentDetails(b.dataset.gastoKey));
}
$("#tablePrev").onclick=()=>{tableState.page--;drawTablePage()};
$("#tableNext").onclick=()=>{tableState.page++;drawTablePage()};
$("#tableSize").onchange=()=>{tableState.size=+$("#tableSize").value;tableState.page=0;drawTablePage()};
$("#tableEvent").onchange=$("#tableCategory").onchange=()=>render();
function fullTableData(){return [tableModel.heads,...orderedTableRows().map(x=>x.cells)]}

function money(s){return +(s||"").replace(/[^\d,-]/g,"").replace(/\./g,"").replace(",",".")}
function auditYearRows(){const y=+$("#ano").value,o=$("#orgao").value;return {y,d:db.despesas.filter(x=>+x.ano===y&&orgMatch(x.orgao,o)),r:db.receitas.filter(x=>+x.ano===y),org:o}}
function auditExcludedSupplier(row){let t=normalizedName(row);return /FOLHA DE PAGAMENTO|PAGAMENTOS[- ]SERVIDORES|ENERGISA|TELEFONICA|TELECOM|CORREIOS|TRIVALE|ROM CARD|INSS|INSTITUTO NACIONAL DO SEGURO SOCIAL|CAIXA ECONOMICA|BANCO DO BRASIL|CAMARA MUNICIPAL|PREFEITURA MUNICIPAL|MUNICIPIO DE ADOLFO/.test(t)}
function referenceDispensationLimit(row){const y=+row.ano,m=+(row.mesNum||auditDateParts(row)?.m||0);if(y<2018)return 8000;if(y===2018&&m&&m<=6)return 8000;if(y<=2023)return 17600;if(y===2024)return 59906.02;if(y===2025)return 62725.59;if(y===2026)return 65492.11;return 0}
function commitmentAuditRecords(rows){
  const map=new Map();
  rows.forEach(x=>{let k=`${supplierKey(x)}|${x.orgao||""}|${x.empenho||"SEM"}`,z=map.get(k);if(!z){z={key:supplierKey(x),name:x.fornecedor||"(sem nome)",id:x.fornecedorId||"",emp:x.empenho||"—",year:+x.ano,month:+x.mesNum,dates:[],e:{},sample:x};map.set(k,z)}z.e[x.evento]=(z.e[x.evento]||0)+n(x.valor);if(x.data)z.dates.push(x.data)});
  return [...map.values()].map(z=>({...z,net:net(z.e),liq:n(z.e["Valor Liquidado"]),paid:n(z.e["Valor Pago"]),limit:referenceDispensationLimit(z.sample)}));
}
function fragmentationSignals(rows){
  const recs=commitmentAuditRecords(rows).filter(z=>z.net>0&&!auditExcludedSupplier(z.sample)&&z.emp!=="—"),g=new Map();
  recs.forEach(z=>{let a=g.get(z.key);if(!a){a={key:z.key,name:z.name,id:z.id,items:[]};g.set(z.key,a)}a.items.push(z)});
  const out=[];
  for(const a of g.values()){
    const small=a.items.filter(z=>z.limit>0&&z.net<=z.limit),sum=small.reduce((s,z)=>s+z.net,0),maxLimit=Math.max(0,...small.map(z=>z.limit)),near=small.filter(z=>z.limit&&z.net/z.limit>=.8).length;
    const repeated=small.length>=4&&sum>maxLimit*2;
    const dense=small.length>=8&&sum>maxLimit*1.5;
    if(repeated||dense)out.push({...a,count:small.length,total:sum,max:Math.max(0,...small.map(z=>z.net)),near,emps:small.map(z=>z.emp)});
  }
  return out.sort((a,b)=>b.total-a.total||b.count-a.count||a.name.localeCompare(b.name,"pt-BR"));
}
function coincidentPaymentSignals(rows){
  const g=new Map();
  rows.filter(x=>x.evento==="Valor Pago"&&n(x.valor)>0&&auditDateParts(x)).forEach(x=>{const cents=Math.round(n(x.valor)*100),k=`${supplierKey(x)}|${auditDateKey(x)}|${cents}`;let z=g.get(k);if(!z){z={key:supplierKey(x),name:x.fornecedor||"(sem nome)",id:x.fornecedorId||"",date:auditDateKey(x),value:cents/100,rows:[]};g.set(k,z)}z.rows.push(x)});
  return [...g.values()].map(z=>({...z,emps:[...new Set(z.rows.map(x=>x.empenho||"—"))]})).filter(z=>z.rows.length>=2&&z.emps.length>=2).map(z=>({...z,repeated:z.value*(z.rows.length-1)})).sort((a,b)=>b.repeated-a.repeated||b.value-a.value);
}
function qualitySignals(rows,revs){
  const mismatch=rows.filter(x=>{const p=auditDateParts(x);return p&&(+x.ano!==p.y||(+x.mesNum&&+x.mesNum!==p.m))});
  const weekend=rows.filter(x=>x.evento==="Valor Pago").filter(x=>{const p=auditDateParts(x);if(!p)return false;const w=new Date(p.ts).getUTCDay();return w===0||w===6});
  const missingId=rows.filter(x=>!String(x.fornecedorId||"").trim());
  const ids=new Map();rows.forEach(x=>{if(!x.fornecedorId)return;let s=ids.get(x.fornecedorId);if(!s){s=new Set();ids.set(x.fornecedorId,s)}if(x.fornecedor)s.add(x.fornecedor)});const aliases=[...ids.values()].filter(s=>s.size>1).length;
  const exactDup=a=>{let seen=new Set(),c=0;a.forEach(x=>{let k=JSON.stringify(x);if(seen.has(k))c++;else seen.add(k)});return c};
  return {mismatch,weekend,missingId,aliases,exactD:exactDup(rows),exactR:exactDup(revs),negativePaid:rows.filter(x=>x.evento==="Valor Pago"&&n(x.valor)<0),negativeLiq:rows.filter(x=>x.evento==="Valor Liquidado"&&n(x.valor)<0),negativeRev:revs.filter(x=>n(x.valor)<0)};
}
function stageIntegrity(rows){
  const recs=commitmentAuditRecords(rows),tol=.01;
  return {liqAboveNet:recs.filter(z=>z.liq-z.net>tol),paidAboveLiq:recs.filter(z=>z.paid-z.liq>tol),paidWithoutCommitment:recs.filter(z=>z.paid>tol&&z.net<=tol)};
}
function auditAnalyzablePayments(rows){
  return rows.filter(x=>x.evento==="Valor Pago"&&n(x.valor)>0&&!auditExcludedSupplier(x));
}
function supplierConcentration(rows){
  const payments=auditAnalyzablePayments(rows),groups=supplierGroups(payments).map(g=>({key:g.id,name:g.nome,id:g.id,paid:n(g.e["Valor Pago"])})).filter(g=>g.paid>0).sort((a,b)=>b.paid-a.paid),total=groups.reduce((s,g)=>s+g.paid,0);
  const share=k=>total?groups.slice(0,k).reduce((s,g)=>s+g.paid,0)/total*100:0;
  const hhi=total?groups.reduce((s,g)=>{let q=g.paid/total;return s+q*q*10000},0):0;
  return {payments,groups,total,top1:share(1),top5:share(5),top10:share(10),hhi};
}
function nearLimitSignals(rows){
  return commitmentAuditRecords(rows).filter(z=>z.net>0&&z.limit>0&&!auditExcludedSupplier(z.sample)&&z.net/z.limit>=.95&&z.net<=z.limit).map(z=>({...z,ratio:z.net/z.limit})).sort((a,b)=>b.ratio-a.ratio||b.net-a.net);
}
function physicalPersonSignals(rows){
  const isPF=x=>/CPF|PESSOA F[ÍI]SICA/i.test(String(x.fornecedorId||""));
  const pay=rows.filter(x=>x.evento==="Valor Pago"&&n(x.valor)>0&&isPF(x));
  const map=new Map();
  pay.forEach(x=>{let k=supplierKey(x),z=map.get(k);if(!z){z={key:k,name:x.fornecedor||"(sem nome)",id:x.fornecedorId||"",paid:0,count:0,emps:new Set()};map.set(k,z)}z.paid+=n(x.valor);z.count++;z.emps.add(x.empenho||"—")});
  return [...map.values()].map(z=>({...z,emps:[...z.emps]})).sort((a,b)=>b.paid-a.paid||b.count-a.count);
}
function auditOrgBreakdown(y){
  const kinds=[{label:"Prefeitura",test:o=>orgMatch(o,"Prefeitura")},{label:"Câmara",test:o=>orgMatch(o,"Câmara")}];
  return kinds.map(k=>{let rows=db.despesas.filter(x=>+x.ano===y&&k.test(x.orgao)),e=evSums(rows),q=qualitySignals(rows,[]),pf=physicalPersonSignals(rows);return {label:k.label,rows,paid:n(e["Valor Pago"]),net:net(e),pfTotal:pf.reduce((s,z)=>s+z.paid,0),pfPeople:pf.length,weekend:q.weekend.length}});
}
function evidenceMatrixRows(){
  return [
    ["Empenhos pequenos / perto do limite","Processo de contratação, ata/contrato e identificação do objeto","Verificar se os empenhos pertencem ao mesmo objeto e qual procedimento os ampara"],
    ["Pagamentos coincidentes","Nota fiscal, medição, liquidação e fonte de recurso","Distinguir duplicidade de divisão legítima por fonte/etapa"],
    ["Pessoa física fora da folha","Portaria, lei de diárias, relatório de viagem/adiantamento e prestação de contas","Confirmar a natureza jurídica do pagamento"],
    ["Concentração em credores","Editais, atas de registro de preços, contratos e pesquisa de mercado","Distinguir concentração decorrente de mercado/contrato de dependência atípica"],
    ["Preço unitário / quantidade","Planilha de itens, quantidades, unidades e preços","A base TCESP usada aqui não traz granularidade suficiente para teste de sobrepreço"],
    ["Origem do recurso → despesa","Empenho com fonte/destinação, conta vinculada e extrato","A base de receitas e despesas aqui não permite vinculação segura entre uma entrada específica e um pagamento"]
  ];
}
function audit(){
  const {y,d,r,org}=auditYearRows(),coverage=[...new Set(d.map(x=>+x.mesNum).filter(Boolean))].sort((a,b)=>a-b),last=coverage.length?Math.max(...coverage):0,partial=coverage.length<12,frag=fragmentationSignals(d),coinc=coincidentPaymentSignals(d),q=qualitySignals(d,r),integ=stageIntegrity(d),conc=supplierConcentration(d),near=nearLimitSignals(d),pf=physicalPersonSignals(d),orgs=auditOrgBreakdown(y);
  const fragRows=frag.slice(0,40).map((z,i)=>`<tr><td>${i+1}</td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.key)}">${esc(z.name)}</button><small>${esc(displaySupplierId(z.id||z.key))}</small></td><td class="num">${z.count.toLocaleString("pt-BR")}</td><td class="num">${brl(z.total)}</td><td class="num">${brl(z.max)}</td><td>${z.emps.slice(0,8).map(esc).join(", ")}${z.emps.length>8?` +${z.emps.length-8}`:""}</td></tr>`).join("");
  const coincRows=coinc.slice(0,40).map((z,i)=>`<tr><td>${i+1}</td><td>${esc(z.date)}</td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.key)}">${esc(z.name)}</button></td><td class="num">${brl(z.value)}</td><td class="num">${z.rows.length}</td><td>${z.emps.map(esc).join(", ")}</td><td class="num">${brl(z.repeated)}</td></tr>`).join("");
  const nearRows=near.slice(0,30).map((z,i)=>`<tr><td>${i+1}</td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.key)}">${esc(z.name)}</button></td><td>${esc(z.emp)}</td><td class="num">${brl(z.net)}</td><td class="num">${brl(z.limit)}</td><td class="num">${(z.ratio*100).toLocaleString("pt-BR",{maximumFractionDigits:1})}%</td></tr>`).join("");
  const pfRows=pf.slice(0,30).map((z,i)=>`<tr><td>${i+1}</td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.key)}">${esc(z.name)}</button><small>${esc(displaySupplierId(z.id||z.key))}</small></td><td class="num">${brl(z.paid)}</td><td class="num">${z.count}</td><td>${z.emps.slice(0,8).map(esc).join(", ")}${z.emps.length>8?` +${z.emps.length-8}`:""}</td></tr>`).join("");
  const concRows=conc.groups.slice(0,15).map((z,i)=>`<tr><td>${i+1}</td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.key)}">${esc(z.name)}</button></td><td class="num">${brl(z.paid)}</td><td class="num">${conc.total?(z.paid/conc.total*100).toLocaleString("pt-BR",{maximumFractionDigits:2}):"0"}%</td></tr>`).join("");
  const orgRows=orgs.map(z=>`<tr><td><strong>${z.label}</strong></td><td class="num">${brl(z.net)}</td><td class="num">${brl(z.paid)}</td><td class="num">${brl(z.pfTotal)}</td><td class="num">${z.pfPeople}</td><td class="num">${z.weekend}</td></tr>`).join("");
  const evidenceRows=evidenceMatrixRows().map(z=>`<tr><td><strong>${z[0]}</strong></td><td>${z[1]}</td><td>${z[2]}</td></tr>`).join("");
  const integrityBad=integ.liqAboveNet.length+integ.paidAboveLiq.length+integ.paidWithoutCommitment.length;
  const qualityCards=[
    ["Competência/data divergentes",q.mismatch.length,"Lançamentos cuja data informada não coincide com a competência carregada."],
    ["Pagamentos em fim de semana",q.weekend.length,"Ocorrências para conferência; a data, isoladamente, não indica irregularidade."],
    ["Credor sem identificação",q.missingId.length,"Registros sem CPF/CNPJ ou identificador equivalente na base carregada."],
    ["Identificadores com nomes distintos",q.aliases,"Grafias diferentes agrupadas pelo mesmo identificador."],
    ["Duplicatas exatas — despesas",q.exactD,"Preservadas; a fonte não oferece ID transacional autônomo."],
    ["Estornos pagamento/liquidação",`${q.negativePaid.length} / ${q.negativeLiq.length}`,"Valores negativos permanecem nos cálculos."],
    ["Receitas negativas",q.negativeRev.length,"Deduções/estornos preservados no total líquido."],
    ["Integridade dos estágios",integrityBad?`${integrityBad} a conferir`:"Sem quebra detectada",integrityBad?"Há empenhos que pedem cotejo entre empenho, liquidação e pagamento.":"Nenhum pagamento acima do liquidado, liquidação acima do empenho líquido ou pagamento sem empenho foi detectado no exercício carregado."]
  ];
  $("#auditSec").innerHTML=`<section class="audit-hero card"><div><small>Sinais de auditoria • ${APP_VERSION}</small><h2>Triagem automática do exercício ${y}</h2><p>Estes testes apontam padrões que merecem cotejo documental; <strong>não qualificam a despesa como irregular</strong>. Para reduzir falsos positivos, esta aba usa o exercício inteiro carregado e respeita apenas o filtro de órgão. Mês e pesquisa textual são ignorados.</p></div><span class="audit-scope">${esc(org)} • ${last?`até ${MONTHS[last]}/${y}`:"sem meses carregados"}${partial?" • exercício parcial":""}</span></section>
  <div class="auditgrid audit-quality">${qualityCards.map((z,i)=>`<div class="audititem card ${i===7&&!integrityBad?'ok':'neutral'}"><small>${z[0]}</small><strong>${typeof z[1]==="number"?z[1].toLocaleString("pt-BR"):z[1]}</strong><small>${z[2]}</small></div>`).join("")}</div>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Concentração dos pagamentos por credor</h3><p>Calculada sobre pagamentos positivos a credores analisáveis, excluindo folha, Município/Câmara, encargos, bancos, energia/telefonia e cartões de benefício. Mede concentração, não irregularidade.</p></div><strong>${brl(conc.total)} analisado</strong></div><div class="auditgrid audit-quality"><div class="audititem card neutral"><small>Maior credor</small><strong>${conc.top1.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</strong><small>Participação no total analisado</small></div><div class="audititem card neutral"><small>Top 5</small><strong>${conc.top5.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</strong><small>Participação acumulada</small></div><div class="audititem card neutral"><small>Top 10</small><strong>${conc.top10.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</strong><small>Participação acumulada</small></div><div class="audititem card neutral"><small>HHI</small><strong>${conc.hhi.toLocaleString("pt-BR",{maximumFractionDigits:0})}</strong><small>Escala 0–10.000; maior = pagamentos mais concentrados</small></div></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>#</th><th>Credor</th><th>Pago</th><th>% do total analisado</th></tr></thead><tbody>${concRows||'<tr><td colspan="4">Sem pagamentos analisáveis.</td></tr>'}</tbody></table></div></section>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Prefeitura × Câmara</h3><p>Quadro separado para evitar que padrões da Câmara desapareçam dentro do total municipal.</p></div></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>Órgão</th><th>Empenho líquido</th><th>Pago</th><th>Pago a pessoas físicas</th><th>Pessoas físicas</th><th>Pagamentos em fim de semana</th></tr></thead><tbody>${orgRows}</tbody></table></div></section>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Pessoas físicas fora da folha — triagem</h3><p>Pagamentos positivos cujo identificador da base indica CPF/pessoa física. A natureza não é inferida: pode ser diária, ressarcimento, adiantamento, indenização, aquisição ou outro pagamento legítimo.</p></div><strong>${pf.length.toLocaleString("pt-BR")} pessoa(s)</strong></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>#</th><th>Pessoa</th><th>Total pago</th><th>Lançamentos</th><th>Empenhos</th></tr></thead><tbody>${pfRows||'<tr><td colspan="5">Nenhum pagamento selecionado.</td></tr>'}</tbody></table></div></section>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Empenhos entre 95% e 100% do limite de referência</h3><p>Teste de proximidade aritmética. Estar perto do limite não demonstra dispensa nem fracionamento; é necessário identificar objeto, procedimento e eventual ata/contrato.</p></div><strong>${near.length.toLocaleString("pt-BR")} empenho(s)</strong></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>#</th><th>Credor</th><th>Empenho</th><th>Valor</th><th>Limite de referência</th><th>% do limite</th></tr></thead><tbody>${nearRows||'<tr><td colspan="6">Nenhum empenho selecionado.</td></tr>'}</tbody></table></div></section>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Múltiplos empenhos de pequeno valor por credor</h3><p>Triagem de concentração anual de empenhos individualmente pequenos. O padrão pode decorrer de licitação, ata de registro de preços, parcelamento legítimo ou outras causas; a confirmação depende do processo administrativo. A regra detalhada de seleção não é exibida.</p></div><strong>${frag.length.toLocaleString("pt-BR")} credor(es)</strong></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>#</th><th>Credor</th><th>Empenhos selecionados</th><th>Soma</th><th>Maior empenho</th><th>Nº dos empenhos</th></tr></thead><tbody>${fragRows||'<tr><td colspan="6">Nenhum padrão selecionado neste exercício.</td></tr>'}</tbody></table></div></section>
  <section class="audit-section card"><div class="audit-section-head"><div><h3>Pagamentos coincidentes</h3><p>Mesmo credor, mesmo valor e mesma data em empenhos distintos. Há hipóteses legítimas, inclusive divisão por fontes de recursos; por isso a tabela serve para cotejo com notas fiscais, medições e liquidações.</p></div><strong>${coinc.length.toLocaleString("pt-BR")} grupo(s)</strong></div><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>#</th><th>Data</th><th>Credor</th><th>Valor unitário</th><th>Ocorrências</th><th>Empenhos</th><th>Valor coincidente além da 1ª ocorrência</th></tr></thead><tbody>${coincRows||'<tr><td colspan="7">Nenhuma coincidência selecionada neste exercício.</td></tr>'}</tbody></table></div></section>
  <section class="audit-section card"><h3>Matriz de evidências para confirmação</h3><p>O painel separa o que pode ser calculado dos lançamentos daquilo que exige documento externo. Isso reduz conclusões indevidas a partir de um sinal estatístico.</p><div class="audit-tablewrap"><table class="audit-table"><thead><tr><th>Sinal</th><th>Documento necessário</th><th>Objetivo da conferência</th></tr></thead><tbody>${evidenceRows}</tbody></table></div></section>
  <section class="audit-section card"><h3>Limitações: preço unitário e rastreamento do recurso</h3><p>Com os campos disponíveis nesta base não é possível testar de forma robusta preço unitário, quantidade, sobrepreço ou vincular uma receita específica a um pagamento específico. Para isso são necessários itens/quantidades dos processos de contratação e a fonte/destinação do empenho, além de extratos de conta vinculada quando houver.</p></section>`;
  const chronological=TCESPData.stageTimeline(d),integrityRows=chronological.slice(0,100);
  const rows=integrityRows.map(z=>`<tr><td>${esc(z.org)}</td><td><button type="button" class="audit-link" data-open-commitment="${esc(z.emp)}">${esc(z.emp)}</button></td><td><button class="audit-link" type="button" data-dossier-key="${esc(z.id)}">${esc(z.name)}</button></td><td>${esc(z.firstEmp||"—")}</td><td>${esc(z.firstLiq||"—")}</td><td>${esc(z.firstPaid||"—")}</td><td>${brl(z.net/100)}</td><td>${brl(z.liq/100)}</td><td>${brl(z.paid/100)}</td><td>${esc(z.flags.join(" · "))}</td></tr>`).join("");
  $("#auditSec").insertAdjacentHTML("beforeend",`<section class="card audit-section"><h3>Ciclo da despesa — cotejo cronológico e financeiro</h3><p>${chronological.length} agrupamento(s) para conferência; exibidos até 100. Agrupamento pelo exercício, órgão, empenho e identificador do credor. Datas são as registradas na fonte, não a data de apresentação de documentos. Ausência de liquidação na base consultada não comprova ausência de liquidação real; saldos de outros exercícios, estornos, lacunas e correções podem explicar diferenças.</p><div class="audit-tablewrap"><table><thead><tr><th>Órgão</th><th>Empenho</th><th>Credor</th><th>Primeiro empenho positivo datado</th><th>Primeira liquidação positiva datada</th><th>Primeiro pagamento positivo datado</th><th>Empenho líquido</th><th>Liquidado</th><th>Pago</th><th>Sinal documental</th></tr></thead><tbody>${rows}</tbody></table></div>${!chronological.length?"<p>Nenhum sinal identificado no recorte carregado.</p>":""}<p>Verifique a nota de empenho, documentos da liquidação, ordem de pagamento e, se aplicável, restos a pagar.</p></section>`);
  $("#auditSec").querySelectorAll("[data-dossier-key]").forEach(b=>b.addEventListener("click",()=>showPaymentDetails(b.dataset.dossierKey)));
  if(CITY.id==="mendonca"){const b=document.createElement("button");b.type="button";b.textContent="Abrir trilha contratual municipal";b.onclick=()=>window.MunicipalCiclo?.open("",y);document.querySelector("#auditSec .audit-hero").append(b)}
  mountCommitmentViewer(y,org,d);
  mountDailyAudit(y,org,d);
  $("#auditSec").querySelectorAll("[data-open-commitment]").forEach(b=>b.onclick=()=>openCommitment(b.dataset.openCommitment));

}
/* On-demand daily financial reconciliation. Each result is independently inspectable. */
function mountDailyAudit(year,org,rows){
 const host=document.createElement("section");host.id="dailyAudit";host.className="card audit-section daily-audit";
 host.innerHTML='<h3>Conferência diária do ciclo da despesa</h3><p>Encontre diferenças que os totais anuais podem esconder: pagamentos ou liquidações cujo acumulado diário ultrapassa o estágio anterior localizado, mesmo se a diferença desaparecer mais tarde.</p><p class="value-hint"><strong>Não é indicação de dano ou ilegalidade.</strong> A análise parte de saldo inicial zero apenas para comparar os lançamentos disponíveis. Restos a pagar, estornos, registros ausentes e datas informadas na fonte podem explicar diferenças. Eventos do mesmo dia são somados sem presumir sua ordem; não é possível aferir a data da entrega/atesto.</p><button type="button" data-daily-run>Executar conferência diária</button><p role="status" data-daily-status>Nenhuma conferência executada.</p><div data-daily-output></div>';
 $("#auditSec .audit-hero").after(host);
 const add=(tag,v,p)=>{const e=document.createElement(tag);if(v!=null)e.textContent=String(v);p.append(e);return e},button=(label,p,fn)=>{const b=add("button",label,p);b.type="button";b.onclick=fn;return b};
 const out=host.querySelector("[data-daily-output]"),status=host.querySelector("[data-daily-status]");
 const cov=[...new Set(rows.map(r=>+r.mesNum).filter(m=>m>=1&&m<=12))].sort((a,b)=>a-b);
 const coverageText=year+" · "+org+" · "+cov.length+"/12 competências com registros: "+coverageLabel(cov);
 const hashes=cov.flatMap(m=>{const k=TCESPData.key(year,m),h=db._publishedHashes?.[k];return !db._localEdits?.[k]&&/^[a-f0-9]{64}$/.test(h||"")?[k+" "+h]:[]});
 const notes=["Saldo inicial igual a zero apenas para o cálculo dos eventos localizados; não representa saldo contábil real. Restos a pagar e competências ausentes podem alterar o resultado.","Somas em centavos, com sinais e anulações preservados, agrupadas pelo encerramento de cada dia informado. Não há inferência de ordem intradiária nem da data de medição, entrega ou atesto.","Diferença é um ponto de conferência, não prejuízo, sobrepreço ou prova de irregularidade. Não somar os máximos de grupos ou estágios como dano.","Grupos com data ausente, inválida, fora do exercício ou valor inválido são excluídos do cálculo diário e exibidos separadamente. Apenas CNPJs válidos e empenhos/órgãos identificados entram no agrupamento."];
 const money=v=>v==null?"Indisponível":brl(v/100),name=g=>g.names.join(" / ")||"Credor sem nome informado";
 const situation=g=>g.status==="blocked"?"Sem cronologia verificável":g.closingPay||g.closingLiq?"Diferença no último dia registrado":"Diferença superada no recorte";
 const issueText=g=>g.issues.missing+" data(s) ausente(s)/inválida(s); "+g.issues.outside+" fora do exercício; "+g.issues.invalid+" valor(es) inválido(s)";
 const heads=["Órgão","Empenho","Credor","CNPJ","Primeira liquidação > empenho","Maior diferença L − E","Primeiro pagamento > liquidação","Maior diferença P − L","Diferença L − E no último dia","Diferença P − L no último dia","Situação"];
 const cells=g=>[g.org,g.reference,name(g),g.cnpj,g.firstLiq||"—",money(g.maxLiq),g.firstPay||"—",money(g.maxPay),money(g.closingLiq),money(g.closingPay),situation(g)];
 const dayHead=["Data","Empenho líquido do dia","Liquidado do dia","Pago do dia","Empenho líquido acumulado","Liquidado acumulado","Pago acumulado","Diferença L − E","Diferença P − L"];
 const dayRows=g=>g.days.map(d=>[d.date,money(d.change.net),money(d.change.liq),money(d.change.paid),money(d.balance.net),money(d.balance.liq),money(d.balance.paid),money(d.gapLiq),money(d.gapPay)]);
 const eventHead=["Competência","Data informada","Evento","Valor"];
 const eventRows=g=>g.events.map(e=>[TCESPData.key(year,e.month),e.date||"Não informada",e.event,money(e.cents)]);
 function table(parent,caption,head,data,attribute){const wrap=add("div",null,parent);wrap.className="audit-tablewrap";const t=add("table",null,wrap);if(attribute)t.setAttribute(attribute,"");add("caption",caption,t);const tr=add("tr",null,add("thead",null,t));for(const h of head)add("th",h,tr).scope="col";const body=add("tbody",null,t);for(const row of data){const r=add("tr",null,body);for(const v of row)add("td",v,r)}return body}
 const summaryRows=g=>[["Exercício",String(year)],["Órgão",g.org],["Empenho",g.reference],["Credor",name(g)],["CNPJ",g.cnpj],["Cobertura",coverageText],["Situação",situation(g)],["Maior diferença L − E",money(g.maxLiq)],["Maior diferença P − L",money(g.maxPay)],["Diferença L − E no último dia",money(g.closingLiq)],["Diferença P − L no último dia",money(g.closingPay)],["Datas/valores impeditivos",issueText(g)],["Hashes de competências publicadas",hashes.join("\n")||"Sem hash publicado disponível"]];
 const tables=g=>[{title:"Fechamento acumulado por data",head:dayHead,rows:dayRows(g)},{title:"Lançamentos de origem",head:eventHead,rows:eventRows(g)}].filter(t=>t.rows.length);
 function detail(g,detailPanel){
  detailPanel.replaceChildren();
  add("h4","Empenho "+g.reference+" · "+name(g),detailPanel);add("p",coverageText+" | "+situation(g),detailPanel);
  if(g.status==="blocked")add("p","Cálculo diário não apresentado: "+issueText(g)+".",detailPanel);
  table(detailPanel,"Resumo do agrupamento",["Campo","Resultado"],summaryRows(g),"data-daily-summary");
  const tools=add("div",null,detailPanel);tools.className="daily-actions";
  button("Gerar PDF / JSON desta conferência",tools,()=>{
   const reportTables=[{title:"Resumo do agrupamento",head:["Campo","Resultado"],rows:summaryRows(g)},...tables(g)].map(t=>({caption:t.title,rows:[t.head,...t.rows].map((r,i)=>({header:i===0,cells:r.map(text=>({text:String(text),span:1}))}))}));
   const p={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:CITY.id,scope:"Conferência diária — empenho "+g.reference,portal:"https://transparencia-sp.github.io/",globalFilters:{Exercício:String(year),Órgão:g.org,CNPJ:g.cnpj,Empenho:g.reference,Cobertura:coverageText},controls:[],metrics:[{label:"Maior diferença P − L",value:money(g.maxPay)},{label:"Maior diferença L − E",value:money(g.maxLiq)}],charts:[],tables:reportTables,sources:[tceExpenseUrl(year)],evidence:{group:g,coverage:cov,hashes,org},lines:[],notes};
   openDocumentaryReport?.(detailPanel,p.scope,true,p);
  }).dataset.dailyReport="";
  researchSaveButton(tools,()=>({schema:1,kind:"Conferência diária",title:"Conferência diária — "+g.reference+" · "+name(g),municipality:CITY.nome,reference:g.reference,cnpj:g.cnpj,fields:summaryRows(g).map(([label,value])=>({label,value})),tables:tables(g),timeline:g.events.filter(e=>e.iso&&e.cents!==null).map(e=>({date:e.iso,event:e.event,reference:g.reference,cents:e.cents})),sources:[tceExpenseUrl(year)],notes,portalVersion:APP_VERSION}));
  button("Abrir Raio-X do empenho",tools,()=>openCommitment(g.reference));
  for(const t of tables(g))table(detailPanel,t.title,t.head,t.rows,t.head===dayHead?"data-daily-ledger":"data-daily-events");
  add("p","Para confirmar: solicite empenho, contrato/ata, nota fiscal, atesto/medição, ordens de pagamento e registros de restos a pagar ou retificação, conforme o caso.",detailPanel);
  const link=add("a","Consultar despesas no TCESP",detailPanel);link.href=tceExpenseUrl(year);link.target="_blank";link.rel="noopener noreferrer";
 }
 host.querySelector("[data-daily-run]").onclick=()=>{
  if(localBusy||$("#ano").disabled){status.textContent="Aguarde o carregamento dos dados.";return}
  out.replaceChildren();
  try{
   const result=TCESPData.cumulativeCommitmentAudit(rows,year);
   status.textContent=result.examined+" eventos examinados · "+result.groups+" grupos de CNPJ/órgão/empenho · "+result.evaluable+" avaliáveis · "+(result.results.length-result.blocked)+" com diferença · "+result.blocked+" sem cronologia verificável · "+result.excluded+" eventos sem identificação empresarial/órgão/empenho suficientes. "+coverageText+".";
   const form=add("div",null,out);form.className="daily-filters";
   const filter=(label,entries)=>{const l=add("label",label,form),s=add("select",null,l);for(const [value,text] of entries)s.add(new Option(text,value));return s};
   const kind=filter("Tipo de conferência",[["all","Todas as diferenças"],["pay","Pagamento > liquidação"],["liq","Liquidação > empenho"],["closed","Diferença no último dia"],["resolved","Diferença superada no recorte"],["blocked","Datas/valores impeditivos"]]);kind.dataset.dailyFilter="";
   const min=filter("Diferença mínima para exibir",[["0","Qualquer valor"],["100000","R$ 1.000"],["1000000","R$ 10.000"],["10000000","R$ 100.000"]]);min.dataset.dailyMinimum="";
   const searchL=add("label","Credor, CNPJ ou empenho",form),query=add("input",null,searchL);query.type="search";query.placeholder="Buscar nos grupos";query.dataset.dailySearch="";
   const info=add("p",null,out);info.setAttribute("role","status");info.dataset.dailyCount="";
   const action=add("div",null,out);action.className="daily-actions";let selected=[],page=0;
   button("Baixar índice filtrado (CSV)",action,()=>csvDownload([["Município","Exercício","Competências com registros","Filtro",...heads,"Datas/valores impeditivos","Observação"],...selected.map(g=>[CITY.nome,year,coverageLabel(cov),kind.selectedOptions[0].textContent,...cells(g),issueText(g),notes[0]+" "+notes[2]])])).dataset.dailyCsv="";
   const list=add("div",null,out),pages=add("div",null,out);pages.className="daily-actions";const detailPanel=add("section",null,out);detailPanel.className="daily-detail";detailPanel.hidden=true;
   function paint(reset=false){
    if(reset)page=0;detailPanel.hidden=true;detailPanel.replaceChildren();list.replaceChildren();pages.replaceChildren();
    const q=searchNorm(query.value).trim();min.disabled=kind.value==="blocked";
    selected=result.results.filter(g=> (kind.value==="blocked"?g.status==="blocked":g.status==="difference"&&(kind.value!=="pay"||g.maxPay>0)&&(kind.value!=="liq"||g.maxLiq>0)&&(kind.value!=="closed"||g.closingPay||g.closingLiq)&&(kind.value!=="resolved"||!g.closingPay&&!g.closingLiq)&&Math.max(kind.value==="liq"?0:g.maxPay,kind.value==="pay"?0:g.maxLiq)>=Number(min.value))&&(!q||searchNorm([g.reference,name(g),g.cnpj,g.org].join(" ")).includes(q)||q.replace(/\D/g,"").length===14&&q.replace(/\D/g,"")===g.cnpj));
    const max=Math.max(1,Math.ceil(selected.length/20));page=Math.min(page,max-1);info.textContent=selected.length+" grupo(s) no filtro · página "+(page+1)+"/"+max;
    if(!selected.length){add("p","Nenhum agrupamento atende ao filtro. Isso não certifica regularidade ou completude.",list);return}
    const visible=selected.slice(page*20,page*20+20),body=table(list,"Índice de conferência (L = liquidado; E = empenho líquido; P = pago)",[...heads,"Consultar"],visible.map(g=>[...cells(g),""]),"data-daily-table");
    [...body.rows].forEach((tr,i)=>button("Ver detalhes",tr.cells[tr.cells.length-1],()=>{detailPanel.hidden=false;detail(visible[i],detailPanel);detailPanel.scrollIntoView({block:"start"})}));
    const prev=button("Anterior",pages,()=>{page--;paint()});prev.disabled=page===0;add("span",(page*20+1)+"–"+Math.min(selected.length,(page+1)*20)+" de "+selected.length,pages);const next=button("Próxima",pages,()=>{page++;paint()});next.disabled=page+1>=max;
   }
   kind.onchange=min.onchange=query.oninput=()=>paint(true);paint();
  }catch(e){status.textContent="Conferência indisponível: "+e.message;out.replaceChildren()}
 };
}

function openCommitment(number){
 const root=$("#commitmentViewer");if(!root)return;const field=root.querySelector("input[name=number]");field.value=number;root.querySelector("form").requestSubmit();root.scrollIntoView({block:"start"});
}
function mountCommitmentViewer(year,org,rows){
 const host=document.createElement("section");host.id="commitmentViewer";host.className="card audit-section";
 host.innerHTML='<h3>Raio-X do empenho</h3><p>Informe o número tal como aparece na fonte. A consulta abrange todo o exercício carregado e respeita o filtro de órgão; não junta empenhos de órgãos ou credores diferentes.</p><form style="display:flex;flex-wrap:wrap;gap:8px;align-items:end"><label>Número exato do empenho <input name="number" required maxlength="80" placeholder="Ex.: 1234-2026"></label><button type="submit">Consultar ciclo do empenho</button></form><p role="status" data-commitment-status>Nenhuma consulta realizada.</p><div data-commitment-result></div>';
 $("#auditSec .audit-hero").after(host);const form=host.querySelector("form"),out=host.querySelector("[data-commitment-result]"),status=host.querySelector("[data-commitment-status]");
 const add=(tag,text,parent)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);parent.append(e);return e};
 const cov=[...new Set(rows.map(r=>+r.mesNum).filter(m=>m>=1&&m<=12))].sort((a,b)=>a-b),money=v=>brl(v/100);
 const publicId=id=>TCESPData.companyId(id)||"Identificador não empresarial / omitido";
 const localMonths=cov.filter(m=>db._localEdits?.[TCESPData.key(year,m)]||db.apiUpdates?.[TCESPData.key(year,m)]);
 form.oninput=()=>{out.replaceChildren();status.textContent="Número alterado. Execute a consulta."};
 form.onsubmit=e=>{e.preventDefault();out.replaceChildren();const number=form.elements.number.value.trim();try{
  const groups=TCESPData.commitmentLedger(rows,year,number);if(!groups.length){status.textContent="Nenhum lançamento localizado para o número exato na base carregada.";return}
  status.textContent=groups.length+" agrupamento(s) por órgão e credor; "+groups.reduce((n,g)=>n+g.events.length,0)+" lançamento(s).";
  add("h3","Empenho "+number+" — "+year,out);add("p","Órgão: "+org+" | Meses com registros do órgão: "+coverageLabel(cov)+" ("+cov.length+"/12). "+(localMonths.length?"Há atualização/importação local em "+coverageLabel(localMonths)+". ":"")+"Dados disponíveis neste aparelho; valores e datas conforme registrados. Lacunas não significam ausência de movimentação.",out);
  if(groups.length>1)add("p","O número aparece em mais de um agrupamento. Não consolide os totais sem confirmar a identidade documental.",out);
  const toolbar=add("div",null,out);toolbar.className="report-dossier-tools";
  const report=add("button","Gerar PDF / JSON deste empenho",toolbar);report.type="button";report.onclick=()=>openDocumentaryReport?.(out,"Ciclo do empenho "+number+" — "+year,true);
  const c=add("button","Baixar todos os lançamentos (CSV)",toolbar);c.type="button";c.dataset.commitmentCsv="";
  c.onclick=()=>{const lines=[["Exercício","Empenho","Grupo","Órgão","Credor(es)","CNPJ (se válido)","Competência","Data registrada","Evento","Valor (R$)"]];groups.forEach((g,i)=>g.events.forEach(x=>lines.push([year,number,i+1,g.org,g.names.join(" / "),TCESPData.companyId(g.id),TCESPData.key(year,x.month),x.date,x.event,(x.cents/100).toFixed(2).replace(".",",")])));download("empenho-"+year+"-"+number.replace(/[^a-z0-9-]/gi,"_")+".csv","\ufeff"+lines.map(r=>r.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8")};
  groups.forEach((g,i)=>{
   add("h4","Grupo "+(i+1)+" — "+g.org+" | "+g.names.join(" / "),out);add("p","Identificação: "+publicId(g.id),out);
   researchSaveButton(out,()=>({schema:1,kind:"Raio-X do empenho",title:"Empenho "+number+" — "+g.names.join(" / "),municipality:CITY.nome,reference:number,cnpj:TCESPData.companyId(g.id),fields:[{label:"Exercício",value:String(year)},{label:"Órgão",value:g.org},{label:"Credor",value:g.names.join(" / ")},{label:"Empenho líquido",value:money(g.net)},{label:"Liquidado",value:money(g.liq)},{label:"Pago",value:money(g.paid)},{label:"Competências",value:coverageLabel(cov)},{label:"Consulta/importação local",value:coverageLabel(localMonths)},{label:"Hashes de competências publicadas",value:cov.map(m=>{const k=TCESPData.key(year,m),h=db._publishedHashes?.[k];return !db._localEdits?.[k]&&/^[a-f0-9]{64}$/.test(h||"")?k+" "+h:""}).filter(Boolean).join("\n")||"Sem hash publicado disponível"}],tables:[{title:"Lançamentos do grupo",head:["Competência","Data informada","Evento","Valor"],rows:g.events.map(x=>[TCESPData.key(year,x.month),x.date,x.event,money(x.cents)])}],timeline:g.events.filter(x=>x.iso).map(x=>({date:x.iso,event:x.event,reference:number,cents:x.cents})),sources:[tceExpenseUrl(year)],notes:["Grupo por exercício, órgão, número do empenho e credor. Meses com registros não certificam completude. Estágios não são aditivos. Datas conforme a fonte."],portalVersion:APP_VERSION}));

   const wrap=add("div",null,out);wrap.className="audit-tablewrap";
   const summary=add("table",null,wrap);summary.dataset.commitmentSummary="";add("caption","Resumo financeiro — grupo "+(i+1),summary);const th=add("tr",null,add("thead",null,summary));for(const k of ["Empenhado","Reforço","Anulação","Empenho líquido","Liquidado","Pago"])add("th",k,th);const tr=add("tr",null,add("tbody",null,summary));for(const z of [g.emp,g.reinforcement,g.cancellation,g.net,g.liq,g.paid])add("td",money(z),tr);
   add("p","Saldo empenho − liquidação: "+money(g.net-g.liq)+" | Saldo liquidação − pagamento: "+money(g.liq-g.paid)+". Saldos contábeis localizados, não exigibilidade do crédito.",out);
   const table=add("table",null,wrap);table.dataset.commitmentEvents="";add("caption","Lançamentos — grupo "+(i+1),table);const h=add("tr",null,add("thead",null,table));for(const k of ["Competência","Data informada","Evento","Valor"])add("th",k,h);const body=add("tbody",null,table);
   for(const x of g.events){const tr=add("tr",null,body);for(const v of [TCESPData.key(year,x.month),x.date?x.date+(x.iso?"":" (não validada)"):"Não informada",x.event,money(x.cents)])add("td",v,tr)}
  });
  add("p","Empenho líquido = empenhado + reforços − anulações conforme sinais da fonte. Liquidações e pagamentos incluem valores negativos. Eventos com datas válidas são ordenados cronologicamente; demais ficam ao final. Registros duplicados são preservados. Datas de registro não são necessariamente datas de apresentação documental. Confira nota de empenho, nota fiscal/atesto e ordem de pagamento.",out);
  const a=add("a","Consultar despesas na fonte TCESP",out);a.href=tceExpenseUrl(year);a.target="_blank";a.rel="noopener noreferrer";
 }catch(err){status.textContent="Consulta indisponível: "+err.message;out.replaceChildren()}};
}
function yearTotals(y){let d=db.despesas.filter(x=>x.ano==y&&orgMatch(x.orgao,$("#orgao").value)),r=db.receitas.filter(x=>x.ano==y),e=evSums(d);return {y,rec:r.reduce((a,x)=>a+n(x.valor),0),emp:n(e.Empenhado),net:net(e),liq:n(e["Valor Liquidado"]),paid:n(e["Valor Pago"]),dr:d.length,rr:r.length,dm:new Set(d.map(x=>+x.mesNum).filter(m=>m>=1&&m<=12)).size,rm:new Set(r.map(x=>+x.mesNum).filter(m=>m>=1&&m<=12)).size}}
const IPCA={2014:6.41,2015:10.67,2016:6.29,2017:2.95,2018:3.75,2019:4.31,2020:4.52,2021:10.06,2022:5.79,2023:4.62,2024:4.83,2025:4.26};
function ipcaFactorTo2025(y){if(y>=2025)return 1;let f=1;for(let a=y+1;a<=2025;a++)f*=1+(IPCA[a]||0)/100;return f}
function revenueCategory(r){let t=[r.fonte,r.aplicacao,r.alinea,r.subalinea].join(" ").toUpperCase();if(/FPM|FUNDO DE PARTICIPA.C..O DOS MUNIC.PIOS/.test(t))return "FPM";if(/ICMS/.test(t))return "ICMS";if(/FUNDEB/.test(t))return "Fundeb";if(/SUS|SA.DE/.test(t))return "SUS / Saúde";if(/ISSQN|ISS\b|SERVI.OS DE QUALQUER NATUREZA/.test(t))return "ISS";if(/IPTU|PROPRIEDADE PREDIAL|PROPRIEDADE TERRITORIAL URBANA/.test(t))return "IPTU";if(/ITBI|TRANSMISS.O.*BENS IM.VEIS/.test(t))return "ITBI";if(/IPVA/.test(t))return "IPVA";if(/ITR|PROPRIEDADE TERRITORIAL RURAL/.test(t))return "ITR";if(/CONV.NIO|CONVENIO|TRANSFER.NCIA/.test(t))return "Outras transferências";return "Demais receitas"}
function revenueComposition(y){let g={};db.receitas.filter(r=>r.ano==y).forEach(r=>{let k=revenueCategory(r);g[k]=(g[k]||0)+n(r.valor)});return Object.entries(g).map(([n,v])=>({n,v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v)}
function paidComposition(y){let d=db.despesas.filter(x=>x.ano==y&&orgMatch(x.orgao,$("#orgao").value)),g=supplierGroups(d).map(x=>({n:x.nome,v:n(x.e["Valor Pago"])})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v),top=g.slice(0,8),other=g.slice(8).reduce((a,x)=>a+x.v,0);if(other)top.push({n:"Demais credores",v:other});return top}
function compareYears(){let ys=[...new Set([...(db.exercicios||[]),...db.despesas.map(x=>+x.ano),...db.receitas.map(x=>+x.ano)])].filter(Boolean).sort((a,b)=>a-b),want=[...new Set([2020,2021,2022,2023,2024,2025,2026,...ys])].sort((a,b)=>a-b),raw=want.map(yearTotals),readyRaw=raw.filter(x=>x.dr||x.rr),ready=readyRaw.filter(x=>!compareReal||x.y<=2025).map(x=>{let f=compareReal?ipcaFactorTo2025(x.y):1;return {...x,rec:x.rec*f,net:x.net*f,liq:x.liq*f,paid:x.paid*f}}),full=ready.filter(x=>x.dm===12&&x.rm===12),growth=full.map((x,i)=>({y:x.y,recG:i&&x.y===full[i-1].y+1&&(!compareReal||x.y<=2025)&&full[i-1].rec!==0?((x.rec/full[i-1].rec)-1)*100:NaN,paidG:i&&x.y===full[i-1].y+1&&(!compareReal||x.y<=2025)&&full[i-1].paid!==0?((x.paid/full[i-1].paid)-1)*100:NaN})),latestFull=[...full].reverse().find(x=>x.y<=2025),selectedY=+$("#ano").value,selectedReady=readyRaw.some(x=>x.y===selectedY&&(x.dr||x.rr)),compY=selectedReady?selectedY:(latestFull?.y||2025),revComp=revenueComposition(compY),paidComp=paidComposition(compY),mode=compareReal?"valores reais, corrigidos pelo IPCA para reais de dez/2025":"valores nominais";
$("#compareSec").innerHTML=`<div class="explain-hero card"><h2>Comparar exercícios</h2><p>Comparação gráfica e numérica dos exercícios já carregados nesta sessão/aparelho. Para incluir outro ano, selecione-o no filtro de exercício; o painel o carrega sob demanda. Exercícios parciais aparecem no gráfico de valores, mas não entram no cálculo de crescimento anual.</p><div class="modeSwitch"><button id="nominalBtn" class="${compareReal?'':'active'}">Valores nominais</button><button id="realBtn" class="${compareReal?'active':''}">Corrigidos pelo IPCA</button></div><small class="ipcanote">Modo atual: ${mode}. IPCA anual oficial do IBGE; Exercícios posteriores a 2025 são omitidos no modo real anual.</small></div>${ready.length?`<div class="comparecharts"><section class="chartcard card"><h3>Receita × empenho líquido × pago</h3><p>Totais dos meses disponíveis em cada exercício — ${mode}.</p><div class="chartbox"><canvas id="annualBars"></canvas></div></section><section class="chartcard card"><h3>Crescimento ${compareReal?'real':'nominal'} anual</h3><p>Variação de receita e pagamentos entre exercícios completos consecutivos.</p><div class="chartbox"><canvas id="growthLines"></canvas></div></section></div><div class="comparecharts"><section class="chartcard card"><h3>Composição da receita — ${compY}</h3><p>Classificação analítica pelas descrições de fonte, alínea e subalínea da API do TCESP.</p><div class="chartbox"><canvas id="revPie"></canvas></div></section><section class="chartcard card"><h3>Composição da despesa paga — ${compY}</h3><p>8 maiores credores + demais. A API usada pelo painel não traz função orçamentária da despesa.</p><div class="chartbox"><canvas id="paidPie"></canvas></div></section></div>`:""}<div class="comparegrid">${ready.slice().reverse().map(x=>`<div class="card compareyear"><h3>${x.y}${x.dm!==12||x.rm!==12?' <small>(cobertura parcial)</small>':''}</h3>${x.dr||x.rr?`<small>${x.dm}/12 competências de despesas • ${x.rm}/12 de receitas</small><p><b>Receita</b><span>${x.rr?brl(x.rec):"Indisponível"}</span></p><p><b>Empenho líquido</b><span>${x.dr?brl(x.net):"Indisponível"}</span></p><p><b>Liquidado</b><span>${x.dr?brl(x.liq):"Indisponível"}</span></p><p><b>Pago</b><span>${x.dr?brl(x.paid):"Indisponível"}</span></p>`:`<small>Dados ainda não carregados.</small>`}</div>`).join("")}</div>${ready.length>1?`<div class="note card">Os totais abrangem os meses existentes em cada exercício. Um exercício parcial não deve ser comparado diretamente com 12 meses de um exercício encerrado. A correção pelo IPCA usa as taxas anuais do IBGE e expressa os exercícios encerrados em poder de compra de dezembro de 2025.</div>`:""}`;
$("#nominalBtn")?.addEventListener("click",()=>{compareReal=false;compareYears()});$("#realBtn")?.addEventListener("click",()=>{compareReal=true;compareYears()});if(ready.length)requestAnimationFrame(()=>{annualBars($("#annualBars"),ready);if(growth.length>1)growthLines($("#growthLines"),growth);if(revComp.length)pie($("#revPie"),revComp);if(paidComp.length)pie($("#paidPie"),paidComp)})}
function render(){syncYears();let view=currentViewData();$("#clearQ").hidden=!$("#q").value;renderAnalysisScope(view);cards(view);renderFreshness();$("#painel").hidden=tab!=="painel";$("#tableSec").hidden=!["despesas","receitas","gastos"].includes(tab);$("#travelSec").hidden=tab!=="diarias";$("#folhaSec").hidden=tab!=="folha";$("#valueSec").hidden=tab!=="valor";$("#caseSec").hidden=tab!=="caderno";$("#auditSec").hidden=tab!=="auditoria";$("#compareSec").hidden=tab!=="comparar";$("#electoralSec").hidden=tab!=="eleitoral";$("#pncpSec").hidden=tab!=="pncp";$("#emendasSec").hidden=tab!=="emendas";$("#pricesSec").hidden=tab!=="precos";$("#crossSec").hidden=tab!=="cruzar";$("#askSec").hidden=tab!=="pergunte";$("#qualitySec").hidden=tab!=="qualidade";$("#entendaSec").hidden=tab!=="entenda";let count=0;if(tab==="painel")renderPanel(view);else if(tab==="diarias")count=renderTravel();else if(tab==="auditoria")audit();else if(tab==="comparar")compareYears();else if(tab==="folha"||tab==="caderno"||tab==="valor"||tab==="entenda"||tab==="eleitoral"||tab==="pncp"||tab==="emendas"||tab==="precos"||tab==="pergunte"||tab==="qualidade"||tab==="cruzar"){}else count=renderTable();$("#status").textContent=(count?count.toLocaleString("pt-BR")+" linhas exibidas • ":"")+"base histórica permanente + atualizações locais/API • "+APP_VERSION}
async function importData(raw,mesNum,anoOverride){let a=typeof raw==="string"?JSON.parse(raw.replace(/^```(?:json)?\s*/,"").replace(/\s*```$/,"").trim()):raw;if(!Array.isArray(a)||!a.length)throw Error("JSON sem registros");let t="evento" in a[0]?"despesas":"receitas",ano=anoOverride??+$("#ano").value;let rows=TCESPData.normalize(a,t,ano,mesNum);db[t]=db[t].filter(x=>!(+x.ano===ano&&+x.mesNum===mesNum)).concat(rows);db._localEdits??={};db._localEdits[TCESPData.key(ano,mesNum)]=new Date().toISOString();await save();render()}
function download(name,text,type="application/json"){let a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
$("#backupBtn").onclick=()=>download(`${CITY.id}-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(db));$("#restore").onchange=async e=>{let x=JSON.parse(await e.target.files[0].text());if(!x.despesas||!x.receitas)return alert("Backup inválido");db=x;await save();syncYears();render();alert("Backup restaurado.")};$("#resetBtn").onclick=async()=>{if(!confirm("Restaurar a base histórica e as atualizações públicas? As alterações exclusivamente locais serão descartadas. Exporte um backup antes."))return;try{db=await loadPermanentBaseline(true);db.exercicios=[...new Set([...db.exercicios,...Object.keys(publication?.months||{}).map(k=>+k.slice(0,4))])];selectedYear=Math.max(...db.exercicios);await ensureYearLoaded(selectedYear);reflectExerciseInUrl(selectedYear);await save();syncYears();render();alert("Base histórica permanente restaurada.")}catch(e){alert("Não foi possível restaurar a base permanente: "+e.message)}};
function csvQuote(value){let v=String(value??"");if(/^[\s]*[=+@\-]/.test(v)&&!/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'}
function csvDownload(rows){if(!rows.length){alert("Nenhum resultado exportável.");return}download(`tcesp-${CITY.id}-${tab}.csv`,"\ufeff"+rows.map(row=>row.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8")}
$("#csvBtn").onclick=()=>{if($("#ano").disabled){alert("Aguarde o carregamento do exercício.");return}if(["despesas","receitas","gastos"].includes(tab)){clearTimeout(searchTimer);renderTable()}
 if(["despesas","receitas","gastos"].includes(tab)){csvDownload(fullTableData());return}
 if(tab==="diarias"){const rows=[["Pessoa","Data","Empenho","Valor do lançamento","Classificação"]];document.querySelectorAll("#travelSec .person-card").forEach(card=>{const name=card.querySelector(".person-card-head strong")?.innerText.replace(/^\d+º\s+/,"")||"";card.querySelectorAll("tbody tr").forEach(tr=>rows.push([name,...[...tr.cells].slice(0,4).map(td=>td.innerText)]))});csvDownload(rows);return}
 const host=tab==="cruzar"?$("#crossSec [data-cross-out]"):tab==="pncp"?$("#pncpSec [data-pncp-results]"):tab==="emendas"?$("#emendasSec [data-em-out]"):null;
 const t=host?.querySelector("table");if(t){csvDownload([...t.rows].map(tr=>[...tr.cells].map(c=>c.innerText)));return}
 alert("Não há tabela principal exportável nesta seção. Utilize o relatório documental.");
};
for(let i=1;i<=12;i++)$("#mes").insertAdjacentHTML("beforeend",`<option value="${i}">${MONTHS[i]}</option>`);function selectTab(t){let b=document.querySelector(`nav button[data-tab="${t}"]`);if(!b)return;document.querySelectorAll("nav button").forEach(x=>x.classList.remove("active"));b.classList.add("active");tab=t;if(location.hash!=="#"+t)history.replaceState(null,"","#"+t);render()} document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>selectTab(b.dataset.tab)));["mes","orgao"].forEach(id=>$("#"+id).addEventListener("change",()=>{$("#paymentDialog").open&&$("#paymentDialog").close();render()}));
$("#ano").addEventListener("change",async()=>{
  $("#paymentDialog").open&&$("#paymentDialog").close();
  const y=+$("#ano").value;
  selectedYear=y;
  reflectExerciseInUrl(y);
  const myToken=++yearChangeToken;
  const oldScrollY=window.scrollY;
  const oldScrollX=window.scrollX;
  $("#ano").disabled=true;$("#financialSummary").hidden=true;for(const sec of ["#painel","#tableSec","#travelSec","#folhaSec","#auditSec","#compareSec"])$(sec).hidden=true;$("#coverageNotice").textContent="Carregando "+y+" — aguarde a confirmação da base.";$("#coverageNotice").hidden=false;$("#status").textContent="Carregando "+y+"…";
  try{
    await ensureYearLoaded(y,false);
    if(myToken!==yearChangeToken)return;
    render();
    requestAnimationFrame(()=>{
      if(myToken!==yearChangeToken)return;
      window.scrollTo(oldScrollX,oldScrollY);
      $("#ano").disabled=false;
      $("#ano").value=String(selectedYear);
    });
  }catch(e){
    if(myToken!==yearChangeToken)return;
    $("#ano").disabled=false;
    $("#status").textContent=`Falha ao carregar ${y}: ${e.message}`;
    alert(`Não foi possível carregar ${y}. ${e.message}`);
  }
});let searchTimer,qInput=$("#q");function queueSearchRender(){$("#clearQ").hidden=!qInput.value;clearTimeout(searchTimer);if(!qInput.value.trim()){restoreGeneralView(false);return}searchTimer=setTimeout(render,120)}function finishSearchChange(){clearTimeout(searchTimer);qInput.value.trim()?render():restoreGeneralView(false)}qInput.addEventListener("input",queueSearchRender);qInput.addEventListener("search",finishSearchChange);qInput.addEventListener("change",finishSearchChange);qInput.addEventListener("compositionend",finishSearchChange);$("#clearQ").onclick=clearSearch;$("#closePaymentDialog").onclick=()=>$("#paymentDialog").close();$("#paymentDialog").addEventListener("click",e=>{if(e.target===$("#paymentDialog"))$("#paymentDialog").close()});
$("#file").onchange=async e=>{let m=+$("#mes").value;if(!m)return alert("Selecione o mês que será substituído.");try{for(let f of e.target.files)await importData(await f.text(),m);alert("Importação concluída. O mês correspondente foi substituído, preservando duplicidades legítimas.")}catch(err){alert("Falha: "+err.message)}};
const MUNICIPIO_API=CITY.apiSlug;
function fmtDT(v){if(!v)return "—";try{return new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date(v))}catch{return v}}
function coverage(y,t){return [...new Set(db[t].filter(x=>+x.ano===+y).map(x=>+x.mesNum))].filter(m=>m>=1&&m<=12).sort((a,b)=>a-b)}
function monthCoverage(y){return [...new Set([...coverage(y,"despesas"),...coverage(y,"receitas")])].sort((a,b)=>a-b)}
function coverageLabel(ms){return ms.length?ms.map(m=>MONTHS[m].slice(0,3)).join(", "):"Nenhuma"}
function renderFreshness(){let el=$("#apiFreshness");if(!el)return;let y=+$("#ano").value,d=coverage(y,"despesas"),r=coverage(y,"receitas"),complete=d.filter(m=>r.includes(m)),pub=Object.entries(publication?.months||{}).filter(([k])=>k.startsWith(y+"-")).map(([k])=>+k.slice(5)),checks=Object.entries(publication?.checks||{}).filter(([k,v])=>k.startsWith(y+"-")&&v.status!=="ok").map(([k])=>+k.slice(5)),loc=Object.keys(db._localEdits||{}).some(k=>k.startsWith(y+"-"))||Object.keys(db.apiUpdates||{}).some(k=>k.startsWith(y+"-")&&!publication?.months?.[k]);el.innerHTML=`<div><small>Despesas no aparelho</small><strong>${coverageLabel(d)}</strong></div><div><small>Receitas no aparelho</small><strong>${coverageLabel(r)}</strong></div><div><small>Competências com ambos os tipos</small><strong>${coverageLabel(complete)}</strong></div><div><small>Atualização pública validada</small><strong>${coverageLabel(pub.sort((a,b)=>a-b))}</strong><small>${publicationError?"Consulta pública indisponível":fmtDT(publication?.checkedAt)}</small></div>${checks.length?`<div><small>Última consulta sem confirmação (base anterior preservada)</small><strong>${coverageLabel(checks.sort((a,b)=>a-b))}</strong></div>`:""}${loc?'<div><small>Há alterações locais: não equivalem a publicação pública.</small></div>':''}`}
function markApiUpdate(y,m,d,r){db.apiUpdates??={};db.apiUpdates[TCESPData.key(y,m)]={loadedAt:new Date().toISOString(),despesas:d.length,receitas:r.length};db._localEdits??={};db._localEdits[TCESPData.key(y,m)]=db.apiUpdates[TCESPData.key(y,m)].loadedAt}
async function fetchApiPair(y,m){let base="https://transparencia.tce.sp.gov.br/api/json",[d,r]=await Promise.all([fetchJson(`${base}/despesas/${MUNICIPIO_API}/${y}/${m}`),fetchJson(`${base}/receitas/${MUNICIPIO_API}/${y}/${m}`)]);return TCESPData.validate({despesas:TCESPData.normalize(d,"despesas",y,m),receitas:TCESPData.normalize(r,"receitas",y,m)},y,m)}
async function updateMonthFromApi(y,m,silent=false){let p=await fetchApiPair(y,m);TCESPData.replace(db,p,y,m);markApiUpdate(y,m,p.despesas,p.receitas);db.lastApiCheck=new Date().toISOString();await save();render();if(!silent)alert("Competência atualizada neste aparelho. A publicação pública é feita pelo processo automático.");return true}
async function fetchPublication(){try{let r=await fetch(`updates/${CITY.id}/manifest.json?ts=${Date.now()}`,{cache:"no-store"});if(r.status===404)return null;if(!r.ok)throw Error("HTTP "+r.status);let x=await r.json();if(x.schema!==1||x.municipio!==CITY.id||!x.months||typeof x.months!=="object")throw Error("Manifesto público inválido");return x}catch(e){publicationError=e;console.warn(e);return null}}
async function mergePublishedYear(y){if(!publication)return;for(let [k,item] of Object.entries(publication.months)){if(!k.startsWith(y+"-"))continue;let m=+k.slice(5);if(m<1||m>12||item.file!==`${k}.json`||!/^([a-f0-9]{64})$/.test(item.sha256))continue;db._publishedHashes??={};let localAt=db._localEdits?.[k]||(!db._publishedHashes[k]&&db.apiUpdates?.[k]?.loadedAt); if(localAt&&Date.parse(localAt)>Date.parse(item.checkedAt||item.publishedAt))continue;if(!db._localEdits?.[k]&&db._publishedHashes[k]===item.sha256&&db.despesas.some(x=>+x.ano===+y&&+x.mesNum===m)&&db.receitas.some(x=>+x.ano===+y&&+x.mesNum===m))continue;try{let r=await fetch(`updates/${CITY.id}/${item.file}?sha=${item.sha256}`,{cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);let bytes=await r.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");if(hash!==item.sha256)throw Error("SHA-256 divergente");let pack=TCESPData.validate(JSON.parse(new TextDecoder().decode(bytes)),y,m,item);TCESPData.replace(db,pack,y,m);db._publishedHashes[k]=item.sha256;if(db._localEdits)delete db._localEdits[k];db.apiUpdates??={};db.apiUpdates[k]={loadedAt:item.checkedAt,despesas:pack.despesas.length,receitas:pack.receitas.length}}catch(e){publicationError=e;console.warn("Competência pública não incorporada; preservada anterior",k,e)}}}
async function fetchJson(url){let r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);return r.json()}
function legacyJsonBlock(txt,start,openCh,closeCh){
  let depth=0,inStr=false,escp=false;
  for(let p=start;p<txt.length;p++){
    const ch=txt[p];
    if(inStr){
      if(escp){escp=false;continue}
      if(ch==="\\"){escp=true;continue}
      if(ch==='"')inStr=false;
      continue
    }
    if(ch==='"'){inStr=true;continue}
    if(ch===openCh)depth++;
    else if(ch===closeCh){
      depth--;
      if(depth===0)return txt.slice(start,p+1)
    }
  }
  throw Error("bloco histórico incompleto")
}
function legacyArrayFromText(txt,marker){
  const i=txt.indexOf(marker);
  if(i<0)return [];
  const start=txt.indexOf("[",i+marker.length);
  if(start<0)throw Error("array histórica não localizada");
  return JSON.parse(legacyJsonBlock(txt,start,"[","]"))
}
function legacyAnnualObjectFromText(txt,y){
  const marker=`window.TCESP_ANNUAL_DATA[${y}]`;
  const i=txt.indexOf(marker);
  if(i<0)return null;
  const eq=txt.indexOf("=",i+marker.length);
  const start=txt.indexOf("{",eq);
  if(eq<0||start<0)throw Error(`objeto histórico de ${y} não localizado`);
  const obj=JSON.parse(legacyJsonBlock(txt,start,"{","}"));
  if(!Array.isArray(obj.despesas)||!Array.isArray(obj.receitas))throw Error(`objeto histórico de ${y} inválido`);
  return obj
}
function legacyPackByExecution(txt,y){
  // Fallback para os data-AAAA.js antigos de Mendonça.
  // Executa somente o arquivo de dados do nosso próprio repositório em um objeto "window" isolado.
  const fakeWindow={
    TCESP_ANNUAL_DATA:{},
    SEED_DATA:{despesas:[],receitas:[]}
  };
  try{
    const run=new Function("window",`"use strict";\n${txt}\n`);
    run(fakeWindow);
  }catch(e){
    throw Error(`arquivo legado ${y} não pôde ser interpretado: ${e.message}`);
  }
  const annual=fakeWindow.TCESP_ANNUAL_DATA?.[y];
  if(annual&&Array.isArray(annual.despesas)&&Array.isArray(annual.receitas)){
    return {ano:+y,despesas:annual.despesas,receitas:annual.receitas};
  }
  if(Array.isArray(fakeWindow.SEED_DATA?.despesas)&&Array.isArray(fakeWindow.SEED_DATA?.receitas) &&
     (fakeWindow.SEED_DATA.despesas.length||fakeWindow.SEED_DATA.receitas.length)){
    return {ano:+y,despesas:fakeWindow.SEED_DATA.despesas,receitas:fakeWindow.SEED_DATA.receitas};
  }
  throw Error(`arquivo legado ${y} foi lido, mas não contém registros`);
}
async function fetchBaselineManifest(force=false){
  if(CITY.format==="monthly")return {version:CITY.version,exercicios:CITY.years,arquivos:[]};
  if(CITY.format==="legacy-js"){
    const years=(CITY.years||[]).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
    return {
      version:CITY.version||`legacy-${CITY.id}`,
      municipio:`${CITY.nome}/SP`,
      apiSlug:CITY.apiSlug,
      exercicios:years,
      arquivos:years.map(ano=>({ano,arquivo:`data-${ano}.js`})),
      origem:"Base histórica arquivada no repositório do projeto"
    }
  }
  const manifestFile=CITY.manifest||"baseline-manifest.json";
  const bust=encodeURIComponent(CITY.version||window.TCESP_BUILD_ID||"baseline");
  $("#status").textContent=`${CITY.nome}: lendo manifesto da base histórica…`;
  let mr=await fetch(`${DATA_BASE}${manifestFile}?v=${bust}`,{cache:"no-store"});
  if(!mr.ok)throw Error("manifesto permanente HTTP "+mr.status);
  let manifest=await mr.json();
  if(!Array.isArray(manifest.arquivos)||!manifest.arquivos.length)throw Error("manifesto permanente sem arquivos anuais");
  return manifest
}
function yearAlreadyLoaded(y){return (db?._loadedYears||[]).includes(+y)&&(db.despesas.some(x=>+x.ano===+y)||db.receitas.some(x=>+x.ano===+y))}
async function fetchPermanentYear(y,force=false,manifestOverride=null){
  const manifest=manifestOverride||db?._baselineManifest||await fetchBaselineManifest(force);
  const item=(manifest.arquivos||[]).find(x=>+x.ano===+y);
  if(!item)throw Error(`exercício ${y} não localizado no manifesto`);
  const file=item.arquivo||item.file||`data-${y}.${CITY.format==="legacy-js"?"js":"json"}`;
  const bust=encodeURIComponent((manifest.version||CITY.version||window.TCESP_BUILD_ID||"baseline")+`-${y}`);
  $("#status").textContent=`${CITY.nome}: carregando ${y}…`;
  let r=await fetch(`${DATA_BASE}${file}?v=${bust}`,{cache:"no-store"});
  if(!r.ok)throw Error(`${file}: HTTP ${r.status}`);
  let pack;
  if(CITY.format==="legacy-js"){
    const txt=await r.text();
    try{
      const annual=legacyAnnualObjectFromText(txt,+y);
      if(annual){
        pack={ano:+y,despesas:annual.despesas,receitas:annual.receitas};
      }else{
        pack={
          ano:+y,
          despesas:legacyArrayFromText(txt,"window.SEED_DATA.despesas.push(..."),
          receitas:legacyArrayFromText(txt,"window.SEED_DATA.receitas.push(...")
        };
      }
      if(!pack.despesas.length&&!pack.receitas.length)throw Error("leitura vazia");
    }catch(parseError){
      console.warn(`Parser textual falhou em ${y}; tentando interpretador legado.`,parseError);
      pack=legacyPackByExecution(txt,+y);
    }
  }else{
    pack=await r.json();
  }
  if(!Array.isArray(pack.despesas)||!Array.isArray(pack.receitas))throw Error(`${file}: conteúdo inválido ou vazio`);
  if(Number.isFinite(item.despesas)&&pack.despesas.length!==item.despesas)throw Error(`${file}: contagem de despesas divergente`);
  if(Number.isFinite(item.receitas)&&pack.receitas.length!==item.receitas)throw Error(`${file}: contagem de receitas divergente`);
  return pack
}
async function ensureYearLoaded(y,force=false){y=+y;let manifest=db._baselineManifest,hasBaseline=manifest?.arquivos?.some(x=>+x.ano===y);if(!yearAlreadyLoaded(y)&&hasBaseline){try{let pack=await fetchPermanentYear(y,force,manifest);TCESPData.fillMissing(db,pack);db._loadedYears=[...new Set([...(db._loadedYears||[]),y])]}catch(e){console.warn("Base histórica indisponível",e);publicationError=e}}await mergePublishedYear(y);db.exercicios=[...new Set([...(db.exercicios||[]),y])];try{await save()}catch(e){console.warn("Falha na persistência local",e)}return true}
async function loadPermanentBaseline(force=false){let manifest=await fetchBaselineManifest(force),years=(manifest.exercicios||manifest.arquivos.map(x=>+x.ano)).map(Number).filter(Number.isFinite);if(!years.length)throw Error("manifesto permanente sem exercícios");let latest=Math.max(...years),pack=await fetchPermanentYear(latest,force,manifest);return {_baselineVersion:manifest.version,_baselineManifest:manifest,_baselineTotals:manifest.totais||{},_baselineCoverageWarnings:manifest.coverageWarnings||[],_loadedYears:[latest],despesas:pack.despesas,receitas:pack.receitas,exercicios:years,apiUpdates:manifest.apiUpdates||{},autoCheck:{}}}
async function loadYear(y){if(localBusy)throw Error("Já existe uma consulta em curso");localBusy=true;$("#yearBtn").disabled=$("#apiBtn").disabled=$("#ano").disabled=true;let ok=0,fail=[],now=new Date(),limit=y===now.getFullYear()?now.getMonth()+1:12;try{for(let m=1;m<=limit;m++){try{$("#status").textContent=`Carregando ${y}: competência ${m}/${limit}…`;let p=await fetchApiPair(y,m);TCESPData.replace(db,p,y,m);markApiUpdate(y,m,p.despesas,p.receitas);await save();ok++}catch(e){fail.push(`${m}: ${e.message}`)}}db.lastApiCheck=new Date().toISOString();await save();render();if(fail.length)throw Error(`${ok}/${limit} competências confirmadas. Anteriores preservadas onde houve falha: ${fail.join("; ")}`);return ok}finally{localBusy=false;$("#yearBtn").disabled=$("#apiBtn").disabled=$("#ano").disabled=false}}
$("#yearBtn").onclick=async()=>{let y=+$("#ano").value;if(!confirm(`Consultar todo o exercício ${y} até o mês corrente? Apenas competências com despesas e receitas válidas serão substituídas neste aparelho.`))return;try{await loadYear(y);alert(`Exercício ${y} atualizado neste aparelho.`)}catch(e){alert("Carga do exercício incompleta. Os meses concluídos foram preservados. "+e.message)}};
$("#addYearBtn").onclick=async()=>{let raw=prompt("Qual exercício deseja adicionar? Ex.: 2024"),y=+raw,now=new Date().getFullYear();if(!raw)return;if(!Number.isInteger(y)||y<2008||y>now)return alert(`Informe um ano entre 2008 e ${now}.`);db.exercicios=[...new Set([...(db.exercicios||[]),y])];await save();selectedYear=y;reflectExerciseInUrl(y);syncYears();$("#ano").value=String(y);render();if(confirm(`Exercício ${y} adicionado ao seletor. Deseja consultar agora o exercício pelo TCESP?`)){try{await loadYear(y);alert(`Exercício ${y} carregado.`)}catch(e){alert("Carga incompleta. "+e.message)}}};
$("#apiBtn").onclick=async()=>{let m=+$("#mes").value;if(!m)return alert("Selecione um mês.");let y=+$("#ano").value;try{await updateMonthFromApi(y,m,false)}catch(e){db.lastApiCheck=new Date().toISOString();await save();renderFreshness();alert("A API não respondeu, o mês ainda não está disponível ou o navegador bloqueou a consulta. Detalhe: "+e.message)}};
if("serviceWorker"in navigator)navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).catch(()=>{});if("caches"in window)caches.keys().then(ks=>Promise.all(ks.filter(k=>/^tcesp-/i.test(k)).map(k=>caches.delete(k)))).catch(()=>{});let deferred;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;$("#installBtn").hidden=false});$("#installBtn").onclick=async()=>{if(deferred){deferred.prompt();deferred=null}};

// Base histórica permanente
// Regra central: uma atualização de interface nunca substitui um IndexedDB já existente.
// Os arquivos data-AAAA.json só são baixados automaticamente em navegador sem base local
// ou quando o usuário escolhe explicitamente "Restaurar base".
function hasUsableData(x){
  return !!(x&&typeof x==="object"&&
    ((Array.isArray(x.despesas)&&x.despesas.length>0)||
     (Array.isArray(x.receitas)&&x.receitas.length>0)))
}
function initMunicipalityUI(){
  const sel=$("#municipio");
  sel.innerHTML='<option value="">Escolher município</option>'+[...(window.TCESP_CITIES||[])].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR")).map(c=>`<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join("");
  sel.value=CITY.id;
  sel.addEventListener("change",()=>{
    const u=new URL(location.href);
    if(sel.value)u.searchParams.set("municipio",sel.value);else u.searchParams.delete("municipio");
    u.hash="";
    location.href=u.pathname+"?"+u.searchParams.toString();
  });
  $("#brandTitle").textContent=`Transparência SP • ${CITY.nome}`;
  document.title=`Transparência SP • ${CITY.nome}`;
  const repo=$("#cityRepoLink");
  if(repo)repo.href=CITY.format==="monthly"?`https://github.com/${OWNER}/${CITY.repo}/tree/main/updates/${CITY.id}`:`https://github.com/${OWNER}/${CITY.repo}`;
}
initMunicipalityUI();

(async()=>{
  let initError=null;
  $("#ano").disabled=$("#yearBtn").disabled=$("#apiBtn").disabled=true;
  try{db=await idbGet()}catch(e){initError=e}
  if(!db||!Array.isArray(db.despesas)||!Array.isArray(db.receitas))db=structuredClone(window.SEED_DATA);
  publication=await fetchPublication();
  try{let manifest=await fetchBaselineManifest(true);db._baselineManifest=manifest;db._baselineVersion=manifest.version;db.exercicios=[...new Set([...(db.exercicios||[]),...(manifest.exercicios||manifest.arquivos.map(x=>x.ano)).map(Number)])]}catch(e){initError=e;console.warn("Base histórica indisponível; dados locais preservados",e)}
  const now=new Date().getFullYear(),requested=new URLSearchParams(location.search).get("ano");
  const available=TCESPData.exerciseCandidates(db,publication,db._baselineManifest,now);
  db.exercicios=[...new Set([...(db.exercicios||[]).map(Number),...available,now])].filter(y=>TCESPData.validExercise(y,now)!==null);
  selectedYear=await TCESPData.startupExercise({db,publication,baseline:db._baselineManifest,now,requested,load:y=>ensureYearLoaded(y)});
  if(requested!==null&&TCESPData.validExercise(requested,now)===null){const u=new URL(location.href);u.searchParams.delete("ano");history.replaceState(null,"",u.pathname+u.search+u.hash)}
  let ht=location.hash.slice(1);if(ht==="fornecedores")ht="gastos";if(["painel","despesas","receitas","gastos","diarias","folha","auditoria","comparar","entenda","eleitoral","pncp","emendas","precos","pergunte","qualidade","cruzar","valor","caderno"].includes(ht)){tab=ht;document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x.dataset.tab===tab))}
  render();$("#ano").disabled=$("#yearBtn").disabled=$("#apiBtn").disabled=false;
  if(initError||publicationError)$("#status").textContent+=" • Alguma fonte indisponível; registros existentes preservados.";
  if(!hasUsableData(db))$("#status").textContent="Nenhum registro carregado. Selecione outro exercício ou consulte o TCESP.";
  addEventListener("resize",()=>tab==="painel"&&renderPanel());
})();

/* Fotografia pública IBGE — nenhuma substituição de zero ou população estimada. */
let ibgeSnapshotPromise=null;
function loadIbgeSnapshot(){
 if(!ibgeSnapshotPromise)ibgeSnapshotPromise=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const r=await fetch("updates/ibge.json",{signal:controller.signal,cache:"no-cache"});if(!r.ok)throw Error("Fotografia IBGE indisponível");const x=await r.json();if(x.schema!==1||!x.cities||!Object.entries(x.cities).every(([id,c])=>window.TCESP_CITIES.some(z=>z.id===id)&&/^\d{7}$/.test(c.code)&&Object.entries(c.population||{}).every(([y,v])=>/^\d{4}$/.test(y)&&Number.isFinite(v)&&v>0)))throw Error("Fotografia IBGE inválida");if(x.ipca&&!Object.entries(x.ipca.series||{}).every(([k,v])=>/^\d{6}$/.test(k)&&Number.isFinite(v)&&v>0))throw Error("IPCA inválido");return x}finally{clearTimeout(timer)}})().catch(e=>{ibgeSnapshotPromise=null;throw e});
 return ibgeSnapshotPromise;
}
/* Indicadores IBGE — IPCA mensal e população */
(function(calculate) {
  "use strict";
  const api="https://servicodados.ibge.gov.br/api/v3/agregados/";
  const normalize=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const value=v=>{if(v==null||!(/^\d+(?:[.,]\d+)?$/.test(String(v).trim())))return null;const x=Number(String(v).replace(",","."));return Number.isFinite(x)&&x>0?x:null};
  const money=v=>Number.isFinite(v)?brl(v):"—";
  const integer=v=>Number.isFinite(v)?v.toLocaleString("pt-BR"):"—";
  async function json(url){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    try{const r=await fetch(url,{signal:controller.signal});if(!r.ok)throw Error("HTTP "+r.status);return await r.json()}finally{clearTimeout(timer)}
  }
  async function series(table,variable,location,periods="all"){
    const d=await json(`${api}${table}/periodos/${periods}/variaveis/${variable}?localidades=${encodeURIComponent(location)}`);
    const s=d.find(v=>String(v.id)===String(variable))?.resultados?.[0]?.series?.[0]?.serie;
    if(!s)throw Error("Série indisponível: "+table);
    const out=Object.fromEntries(Object.entries(s).map(([k,v])=>[k,value(v)]).filter(([,v])=>v!==null));
    if(!Object.keys(out).length)throw Error("Série vazia: "+table);return out;
  }
  async function population(){
    const list=await json("https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios");
    const city=list.find(c=>normalize(c.nome)===normalize(CITY.nome));
    if(!city)throw Error("Município não localizado");
    const loc=`N6[${city.id}]`,results=await Promise.allSettled([series(6579,9324,loc),series(4714,93,loc,"2022")]);
    const p=results[0].status==="fulfilled"?results[0].value:{};
    const census=results[1].status==="fulfilled"?results[1].value["2022"]:null;
    if(census)p["2022"]=census;
    if(!Object.keys(p).length)throw Error("População indisponível");
    return {p,census:!!census,partial:results.some(x=>x.status==="rejected")};
  }
  let inflation=null,pop=null,errors=[],loading=null,attempted=false,ibgeMeta=null;
  async function snapshot(){
    const x=await loadIbgeSnapshot(); ibgeMeta=x;
    if(x.ipca&&Object.keys(x.ipca.series).length)inflation=x.ipca.series;
    if(x.cities?.[CITY.id]?.population){const z=x.cities[CITY.id];pop={p:z.population,census:z.census,partial:!!z.partial}}
  }
  function load(){
    if(loading)return loading;
    attempted=true;errors=[];
    loading=snapshot().catch(()=>{}).then(()=>Promise.allSettled([inflation?Promise.resolve(inflation):series(1737,2266,"N1[1]"),pop?Promise.resolve(pop):population()])).then(([i,p])=>{
      if(i.status==="fulfilled")inflation=i.value;else errors.push("IPCA: consulta indisponível.");
      if(p.status==="fulfilled"){pop=p.value;if(pop.partial)errors.push("População: consulta parcialmente indisponível.")}else errors.push("População: consulta indisponível.");
    }).finally(()=>{loading=null;if(tab==="comparar")draw()});
    return loading;
  }
  function draw(){
    const host=document.querySelector("#compareSec");if(!host||host.hidden||!db)return;
    host.querySelector("#ibgeIndicators")?.remove();
    const el=document.createElement("section");el.id="ibgeIndicators";el.className="card";el.style.margin="16px 0";el.style.padding="16px";
    const keys=Object.keys(inflation||{}).filter(k=>/^\d{6}$/.test(k)).sort(),last=keys.at(-1),target=last?inflation[last]:null;
    const years=[...new Set([...db.receitas,...db.despesas].map(r=>Number(r.ano)))].filter(Number.isInteger).sort((a,b)=>b-a);
    const org=document.querySelector("#orgao").value;
    const rows=years.map(y=>{
      const rr=db.receitas.filter(r=>Number(r.ano)===y);
      const dd=db.despesas.filter(r=>Number(r.ano)===y&&orgMatch(r.orgao,org)&&r.evento==="Valor Pago");
      const a=calculate(rr,inflation,target),b=calculate(dd,inflation,target),p=pop?.p?.[y]??null;
      const pc=v=>p&&Number.isFinite(v)?v/p:null;
      const source=p?(y===2022&&pop.census?"Censo":"Estimativa"):"";
      return `<tr>${[y,integer(p)+(source?" ("+source+")":""),`${a.months}/12 · ${b.months}/12`,money(a.nom),money(b.nom),money(a.real),money(b.real),money(pc(a.nom)),money(pc(b.nom)),money(pc(a.real)),money(pc(b.real))].map(x=>`<td style="padding:7px;white-space:nowrap;border-bottom:1px solid #dfe5e9">${esc(x)}</td>`).join("")}</tr>`;
    }).join("");
    const date=last?last.slice(4)+"/"+last.slice(0,4):"indisponível";
    const heads=["Ano","População IBGE","Meses c/ registros (R / P)","Receita nominal","Pago nominal","Receita real","Pago real","Receita/hab. nominal","Pago/hab. nominal","Receita/hab. real","Pago/hab. real"];
    el.innerHTML=`<h2>Indicadores IBGE — correção mensal e valores por habitante</h2><p>Data-base do IPCA: <strong>${esc(date)}</strong>. Município: ${esc(CITY.nome)}. Despesas: ${esc(org)}. Receitas: todos os órgãos da base, conforme o comparador original.</p><p>${loading?"Consultando IBGE…":errors.length?esc(errors.join(" ")):"Consulta concluída."} <button type="button" id="ibgeRetry">Atualizar dados IBGE</button></p><div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.85rem"><thead><tr>${heads.map(h=>`<th scope="col" style="padding:7px;white-space:nowrap;text-align:left">${h}</th>`).join("")}</tr></thead><tbody>${rows||'<tr><td colspan="11">Nenhum exercício carregado.</td></tr>'}</tbody></table></div><p><small>R = receita; P = pagamentos. Cada registro é corrigido pela razão entre o número-índice do mês da data-base e o número-índice de sua competência TCESP. Se faltar IPCA para algum registro, o total real não é exibido. O indicador por habitante divide o total pela população do próprio exercício, sem interpolação ou anualização. Meses com registros não garantem completude; exercícios parciais não equivalem a exercícios completos. A receita não é filtrada por órgão. O comparador anterior utiliza uma aproximação anual distinta.</small></p><p><small>Fontes: <a href="https://sidra.ibge.gov.br/tabela/1737" target="_blank" rel="noopener noreferrer">IPCA (1737)</a> · <a href="https://sidra.ibge.gov.br/tabela/6579" target="_blank" rel="noopener noreferrer">Estimativas (6579)</a> · <a href="https://sidra.ibge.gov.br/tabela/4714" target="_blank" rel="noopener noreferrer">Censo 2022 (4714)</a> · TCESP (base do portal).</small></p>`;
    if(ibgeMeta){const msg=document.createElement("p");msg.textContent="Base IBGE publicada: IPCA "+(ibgeMeta.ipca?.extractedAt||"indisponível")+"; população "+(ibgeMeta.cities?.[CITY.id]?.extractedAt||"indisponível")+". A atualização pelo navegador é usada quando a fotografia não está disponível.";el.append(msg)}
    host.prepend(el);
    el.querySelector("#ibgeRetry").onclick=()=>{if(loading)return;inflation=null;pop=null;load();draw()};
  }
  if(typeof compareYears!=="function")return;
  const original=compareYears;
  compareYears=function(){original.apply(this,arguments);if(!attempted)load();draw()};
  if(typeof tab!=="undefined"&&tab==="comparar"&&typeof db!=="undefined"&&db)compareYears();
})(function(rows,index,base) {
  if(!rows.length)return {nom:null,real:null,months:0};
  let nom=0,real=0,valid=Number.isFinite(base)&&base>0;const months=new Set();
  for(const row of rows){
    const m=Number(row.mesNum), y=Number(row.ano), v=Number(row.valor);
    if(!Number.isFinite(v)||row.valor==null||row.valor==="")return {nom:null,real:null,months:months.size};
    nom+=v;
    if(Number.isInteger(m)&&m>=1&&m<=12)months.add(m);
    const k=String(y)+String(m).padStart(2,"0"),ix=index?.[k];
    if(!Number.isInteger(m)||m<1||m>12||!Number.isFinite(ix)||ix<=0)valid=false;
    else if(valid)real+=v*base/ix;
  }
  return {nom,real:valid?real:null,months:months.size};
});

/* Consulta documental TSE: importação local, sem dados pessoais */
(function(parse,aggregate){
 const city=window.TCESP_CITY;if(!city)return;
 const host=document.getElementById("electoralSec");if(!host)return;
 const file=host.querySelector("input"),status=host.querySelector("[data-status]"),result=host.querySelector("[data-result]");
 const brl=c=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
 const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el};
 host.querySelector("[data-city]").textContent=city.nome;
 file.addEventListener("change",async()=>{
 const selected=file.files[0];result.replaceChildren();if(!selected){status.textContent="Nenhum arquivo selecionado.";return}
 if(selected.size>120*1024*1024){status.textContent="Arquivo superior a 120 MB. Utilize o CSV estadual de SP, não o nacional.";return}
 if(!/^despesas_contratadas_candidatos_2024_SP\.csv$/i.test(selected.name)){status.textContent="Selecione o arquivo oficial despesas_contratadas_candidatos_2024_SP.csv, extraído do ZIP de candidatos de 2024.";return}
 file.disabled=true;status.textContent="Processando arquivo local…";
 try{const buf=await selected.arrayBuffer();let csv;try{csv=new TextDecoder("utf-8",{fatal:true}).decode(buf)}catch(e){csv=new TextDecoder("windows-1252").decode(buf)}
 const a=aggregate(parse(csv),city.nome);const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf)),x=>x.toString(16).padStart(2,"0")).join("");
 if(!a.count){status.textContent="Nenhum lançamento localizado para o município neste arquivo. Isso não comprova ausência de despesas.";return}
 status.textContent=`Arquivo local processado: ${selected.name} · ${a.count.toLocaleString("pt-BR")} registros.`;
 result.append(text("h3","Soma dos registros de despesas contratadas: "+brl(a.total)));
 const wrap=document.createElement("div");wrap.style.overflowX="auto";const table=document.createElement("table"),thead=document.createElement("thead"),tr=document.createElement("tr");for(const k of ["Natureza declarada","Registros","Valor nominal"])tr.append(text("th",k));thead.append(tr);table.append(thead);
 const body=document.createElement("tbody");for(const g of a.groups){const tr=document.createElement("tr");tr.append(text("td",g.label),text("td",g.count.toLocaleString("pt-BR")),text("td",brl(g.cents)));body.append(tr)}table.append(body);wrap.append(table);result.append(wrap);
 const digest=text("small","SHA-256 do arquivo importado: "+hash);digest.style.overflowWrap="anywhere";result.append(digest);
 }catch(e){status.textContent="Não foi possível processar: "+e.message;result.replaceChildren()}finally{file.disabled=false}
 });
})(function*(s){
 let row=[],v="",q=false,closed=false;
 for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'){if(s[i+1]==='"'){v+='"';i++}else{q=false;closed=true}}else v+=c;continue}
 if(c===';'||c==='\n'||c==='\r'){row.push(v);v="";closed=false;if(c!==';'){if(c==='\r'&&s[i+1]==='\n')i++;if(row.some(x=>x!==""))yield row;row=[]}continue}
 if(c==='"'&&!v&&!closed){q=true;continue}if(closed||c==='"')throw Error("CSV inválido: aspas fora de posição.");v+=c}
 if(q)throw Error("CSV truncado: aspas não encerradas.");if(v||row.length||closed){row.push(v);if(row.some(x=>x!==""))yield row}
},function(rows,city){
 const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase();
 const it=rows[Symbol.iterator](),first=it.next();if(first.done)throw Error("Arquivo vazio.");
 const h=first.value.map(x=>x.replace(/^\uFEFF/,"").trim().toUpperCase());
 const years=["AA_ELEICAO","ANO_ELEICAO"].filter(x=>h.includes(x));if(years.length!==1)throw Error("Coluna de ano ausente ou ambígua.");
 const names=["SG_UF","NM_UE","VR_DESPESA_CONTRATADA","DS_ORIGEM_DESPESA",years[0]];
 const idx=names.map(x=>h.indexOf(x));if(idx.some(x=>x<0))throw Error("Colunas exigidas ausentes: "+names.filter((_,i)=>idx[i]<0).join(", "));
 const [uf,mun,val,cat,year]=idx;let count=0,total=0;const groups=new Map();
 for(const row of { [Symbol.iterator]:()=>it }){if(row.length!==h.length)throw Error("Registro com número de campos divergente.");if(norm(row[uf])!=="SP"||norm(row[mun])!==norm(city))continue;
 if(row[year].trim()!=="2024")throw Error("Arquivo não corresponde exclusivamente a 2024 para este município.");
 const raw=row[val].trim();if(!/^-?\d+(?:[,.]\d{1,2})?$/.test(raw))throw Error("Valor monetário inválido no município.");
 const [a,b=""]=raw.replace(",",".").replace(/^-/,"").split(".");const cents=(Number(a)*100+Number(b.padEnd(2,"0")))*(raw.startsWith("-")?-1:1);
 if(!Number.isSafeInteger(cents)||!Number.isSafeInteger(total+cents))throw Error("Valor fora do intervalo seguro.");
 const label=row[cat].trim()||"Sem classificação";const prev=groups.get(label)||{label,count:0,cents:0};prev.count++;prev.cents+=cents;groups.set(label,prev);count++;total+=cents;
 }
 return {count,total,groups:[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label,"pt-BR"))};
});

/* Public TSE municipal summary */
(function(){
 const host=document.getElementById("electoralSec"),city=window.TCESP_CITY;if(!host||!city)return;
 const slot=host.querySelector("[data-official-snapshot]");if(!slot)return;
 const add=(tag,value,parent=slot)=>{const e=document.createElement(tag);e.textContent=value;parent.append(e);return e};
 const money=v=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v/100);
 let busy=false,done=false;
 async function load(){
  if(busy||done)return;busy=true;slot.replaceChildren();add("p","Consultando resumo publicado…");
  try {
   const response=await fetch("updates/eleitoral-2024.json",{cache:"no-store"});if(!response.ok)throw Error("snapshot");
   const data=await response.json(),r=data.cities?.[city.id];
   if(data.schema!==1||data.year!==2024||!r||!Number.isSafeInteger(r.cents)||!Number.isSafeInteger(r.count)||r.count<=0||!Array.isArray(r.categories)||!/^[a-f0-9]{64}$/.test(data.archive_sha256)||!Number.isFinite(Date.parse(data.extracted_at)))throw Error("snapshot");
   if(r.categories.some(x=>typeof x.label!=="string"||!Number.isSafeInteger(x.cents)||!Number.isSafeInteger(x.count)||x.count<1)||r.categories.reduce((n,x)=>n+x.count,0)!==r.count||r.categories.reduce((n,x)=>n+x.cents,0)!==r.cents)throw Error("snapshot");
   slot.replaceChildren();add("h3","Despesas contratadas declaradas — 2024");
   add("p","Soma dos registros: "+money(r.cents)+" · "+r.count.toLocaleString("pt-BR")+" registros.");
   const wrap=add("div","");wrap.style.overflowX="auto";const table=add("table","",wrap),thead=add("thead","",table),header=add("tr","",thead);
   for(const label of ["Natureza declarada","Registros","Valor nominal"])add("th",label,header);
   const body=add("tbody","",table);
   for(const g of [...r.categories].sort((a,b)=>a.label.localeCompare(b.label,"pt-BR"))){const tr=add("tr","",body);add("td",g.label,tr);add("td",g.count.toLocaleString("pt-BR"),tr);add("td",money(g.cents),tr)}
   add("p","Extração: "+new Date(data.extracted_at).toLocaleString("pt-BR")+" · Fonte: TSE/SPCE.");
   const small=add("small","SHA-256 do ZIP original: "+data.archive_sha256);small.style.overflowWrap="anywhere";
   add("p","Valores nominais somados do CSV estadual de candidatos. Não incluem contas partidárias nem despesas omitidas ou dispensadas de declaração. Transferências entre candidaturas podem gerar sobreposição econômica. Não é uma auditoria nem estimativa do custo total.");done=true;
  }catch(e){slot.replaceChildren();add("p","Resumo automático ainda indisponível. Nenhum valor zero foi inferido. Consulte o TSE ou utilize a importação local abaixo.");const b=add("button","Tentar novamente");b.type="button";b.onclick=load}
  finally{busy=false}
 }
 document.querySelector('nav button[data-tab="eleitoral"]')?.addEventListener("click",load);
 if(location.hash==="#eleitoral")load();
})();

/* Optional company registry lookup: public business data only */
(function(getCnpj,project){
  "use strict";
  const official="https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_S.aspx";
  const docs="https://www.gov.br/pt-br/servicos/consultar-cadastro-nacional-de-pessoas-juridicas";
  const api="https://brasilapi.com.br/api/cnpj/v1/";
  const cache=new Map();let lastRequest=0;
  const create=(tag,text,parent)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(parent)parent.append(e);return e};
  const link=(parent,label,url)=>{const a=create("a",label,parent);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a};
  function show(section,id){
    create("h3","Cadastro empresarial — CNPJ",section);
    if(!id){create("p","Não há CNPJ numérico completo e válido nesta identificação. Nenhuma consulta externa foi realizada.",section);link(section,"Consulta oficial de CNPJ (inclusive outros formatos)",docs);return}
    create("p","CNPJ: "+id.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5"),section);
    const links=create("p",null,section);link(links,"Comprovante oficial da Receita Federal",official);links.append(" · ");link(links,"Consulta oficial e quadro societário",docs);
    create("p","Consulta complementar via BrasilAPI (serviço independente, baseado em dados públicos). Ao solicitar, seu navegador envia somente este CNPJ ao serviço externo. A consulta pode apresentar defasagem e não substitui a certidão oficial.",section);
    const button=create("button","Consultar cadastro empresarial",section);button.type="button";
    const status=create("p","Nenhuma consulta realizada.",section);status.setAttribute("role","status");
    const results=create("div",null,section);
    function display(entry){
      results.replaceChildren();const d=entry.data;
      status.textContent="Consultado em "+new Date(entry.at).toLocaleString("pt-BR")+" (não indica data de atualização da fonte).";
      const fields=[["Razão social",d.name],["Nome fantasia",d.trade],["Situação cadastral",d.status],["Data da situação cadastral",d.statusDate],["Início de atividade",d.started],["Natureza jurídica",d.legal],["Porte",d.size],["Matriz/filial",d.branch],["CNAE principal",[d.code,d.cnae].filter(Boolean).join(" — ")],["Capital social declarado",d.capital==null?null:brl(d.capital)],["Município/UF",[d.city,d.uf].filter(Boolean).join(" / ")]];
      const dl=create("dl",null,results);dl.style.display="grid";dl.style.gridTemplateColumns="minmax(100px,1fr) minmax(0,2fr)";dl.style.gap="6px 12px";
      for(const [label,v] of fields){const dt=create("dt",label,dl);dt.style.fontWeight="600";const dd=create("dd",v||"Não informado",dl);dd.style.margin="0";dd.style.overflowWrap="anywhere"}
      create("p","Dados cadastrais atuais, não históricos. Capital social não representa faturamento, patrimônio ou capacidade financeira. A situação cadastral não certifica regularidade de pagamentos ou contratos.",results);
    }
    button.onclick=async()=>{
      if(button.disabled)return;
      const cached=cache.get(id);if(cached&&Date.now()-cached.at<10*60*1000){display(cached);return}
      if(Date.now()-lastRequest<1500){status.textContent="Aguarde alguns instantes antes de repetir a consulta.";return}
      button.disabled=true;lastRequest=Date.now();status.textContent="Consultando cadastro…";results.replaceChildren();
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
      try{
        const response=await fetch(api+id,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
        if(!response.ok){status.textContent=response.status===404?"Cadastro não encontrado no serviço complementar. Verifique na Receita Federal.":response.status===429?"Limite temporário de consultas. Utilize a fonte oficial.":"Serviço complementar indisponível. Utilize a fonte oficial.";return}
        const data=project(await response.json(),id),entry={data,at:Date.now()};if(cache.size>=30)cache.delete(cache.keys().next().value);cache.set(id,entry);display(entry);
      }catch(e){status.textContent="Não foi possível confirmar os dados nesta consulta. Utilize a fonte oficial."}finally{clearTimeout(timer);button.disabled=false}
    };
  }
  if(typeof showPaymentDetails!=="function")return;
  const original=showPaymentDetails;
  showPaymentDetails=function(key){
    original.apply(this,arguments);
    const root=document.querySelector("#paymentDetailBody .payment-detail");if(!root)return;
    const id=getCnpj(key);
    if(!id&&!/CNPJ/i.test(String(key??"")))return;
    const section=create("section",null);section.className="detail-section";section.id="businessRegistry";
    show(section,id);const identity=root.querySelector(".dossier-identity");if(identity)identity.after(section);else root.prepend(section);
  };
})(function(input){
  const raw=String(input??"").trim();
  if(/CPF|PESSOA\s+F[ÍI]SICA|NOME:/i.test(raw))return null;
  const clean=raw.replace(/^CNPJ\s*[:\-]?\s*/i,"").trim();
  if(!/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/.test(clean))return null;
  const id=clean.replace(/[.\/-]/g,"");
  if(/^(\d)\1{13}$/.test(id))return null;
  const digit=(s,w)=>{const r=w.reduce((sum,x,i)=>sum+x*Number(s[i]),0)%11;return r<2?0:11-r};
  const first=digit(id,[5,4,3,2,9,8,7,6,5,4,3,2]),second=digit(id,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return first===Number(id[12])&&second===Number(id[13])?id:null;
},function(d,id){
  if(!d||String(d.cnpj??"").replace(/[.\/-]/g,"")!==id)throw Error("Identificador divergente na resposta");
  const str=v=>typeof v==="string"&&v.trim()?v.trim():null;
  const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split("-").reverse().join("/"):null;
  const capital=typeof d.capital_social==="number"&&Number.isFinite(d.capital_social)&&d.capital_social>=0?d.capital_social:null;
  return {name:str(d.razao_social),trade:str(d.nome_fantasia),status:str(d.descricao_situacao_cadastral),statusDate:date(d.data_situacao_cadastral),started:date(d.data_inicio_atividade),legal:str(d.natureza_juridica),size:str(d.porte),branch:str(d.descricao_identificador_matriz_filial),cnae:str(d.cnae_fiscal_descricao),code:(typeof d.cnae_fiscal==="number"||typeof d.cnae_fiscal==="string")?String(d.cnae_fiscal):null,capital,city:str(d.municipio),uf:str(d.uf)};
});

/* Consulta documental PNCP — fotografia pública com integridade de recorte. */
const pncpSnapshotPromises=new Map();
function loadPncpSnapshot(source="pncp"){
 if(!pncpSnapshotPromises.has(source))pncpSnapshotPromises.set(source,(async()=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);try{const path=source==="compras"?"compras-pncp":"pncp";const r=await fetch("updates/"+path+"/"+encodeURIComponent(CITY.id)+".json",{cache:"no-cache",signal:c.signal});if(!r.ok)throw Error("Base publicada indisponível (HTTP "+r.status+")");const d=await r.json();if(d.schema!==1||d.city!==CITY.id||!/^\d{7}$/.test(d.code)||!d.partitions||!d.orgs||(d.source||"pncp")!==source)throw Error("Base publicada inválida");return d}finally{clearTimeout(timer)}})().catch(e=>{pncpSnapshotPromises.delete(source);throw e}));
 return pncpSnapshotPromises.get(source);
}

(function(recordLink,params){
 const host=document.getElementById("pncpSec"),city=window.TCESP_CITY;if(!host||!city)return;
 const find=s=>host.querySelector(s),form=find("form"),kind=find("[name=kind]"),modal=find("[name=modal]"),org=find("[name=org]"),start=find("[name=start]"),end=find("[name=end]"),status=find("[data-pncp-status]"),out=find("[data-pncp-results]"),next=find("[data-pncp-next]"),prev=find("[data-pncp-prev]"),pageInfo=find("[data-pncp-page]"),submit=find("[type=submit]");
 const date=new Date(),local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
 end.value=local(date);start.value=local(new Date(date.getFullYear(),date.getMonth(),1));find("[data-city]").textContent=city.nome;
 const create=(tag,text,parent)=>{const e=document.createElement(tag);e.textContent=text??"";if(parent)parent.append(e);return e};
 const link=(parent,text,url)=>{if(!url)return;const a=create("a",text,parent);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a};
 const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim();
 let cityCode=null,current=null,page=1,totalPages=0,busy=false;
 const displayDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10).split("-").reverse().join("/"):"—";
 const money=v=>typeof v==="number"&&Number.isFinite(v)?new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v):"Não informado";
 const sphere=find("[name=sphere]"),sourceField=find("[name=source]");
 const updateFields=()=>{find("[data-sphere-field]").hidden=kind.value==="contratos"||sourceField.value==="live";sphere.disabled=find("[data-sphere-field]").hidden;find("[data-modal-field]").hidden=kind.value==="contratos";find("[data-org-field]").hidden=kind.value!=="contratos";org.required=kind.value==="contratos"};
 kind.onchange=sourceField.onchange=updateFields;updateFields();
 const invalidate=()=>{if(busy)return;current=null;totalPages=0;out.replaceChildren();status.textContent="Parâmetros alterados. Execute uma nova consulta.";buttons()};
 form.addEventListener("input",invalidate);form.addEventListener("change",invalidate);
 const fillOrgList=d=>{const list=find("#pncpOrgaos");list.replaceChildren();for(const [id,name] of Object.entries(d.orgs||{})){if(!/^\d{14}$/.test(id)||typeof name!=="string")continue;const opt=create("option",null,list);opt.value=id;opt.label=name}};
 document.querySelector('nav button[data-tab="pncp"]')?.addEventListener("click",()=>loadPncpSnapshot().then(fillOrgList).catch(()=>{}));
 if(location.hash==="#pncp")loadPncpSnapshot().then(fillOrgList).catch(()=>{});
 async function json(url){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),25000);
  try{const r=await fetch(url,{signal:c.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});if(r.status===204)return null;if(!r.ok)throw Error("HTTP "+r.status);return await r.json()}finally{clearTimeout(timer)}
 }
 async function resolveCity(){if(cityCode)return cityCode;try{const snap=await loadIbgeSnapshot();const code=snap.cities?.[CITY.id]?.code;if(/^\d{7}$/.test(code))return cityCode=code}catch{}const a=await json("https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios");const c=a?.find(x=>norm(x.nome)===norm(city.nome));if(!c||!/^\d{7}$/.test(String(c.id)))throw Error("Código IBGE indisponível.");return cityCode=String(c.id)}
 function buttons(){next.disabled=busy||!current||page>=totalPages;prev.disabled=busy||!current||page<=1;submit.disabled=busy;pageInfo.textContent=totalPages?`Página ${page} de ${totalPages}`:""}
 async function query(p,settings){
  if(busy)return;busy=true;current=null;totalPages=0;out.replaceChildren();status.textContent="Consultando a fonte oficial…";buttons();const fields=[...form.elements].filter(x=>x!==submit);fields.forEach(x=>x.disabled=true);let source="identificação municipal IBGE";
  try{
   let code="",d,snapshotData=null;
   if(settings.mode==="snapshot"||settings.mode==="compras"){
    const alternative=settings.mode==="compras";source=alternative?"Compras.gov.br — editais":"base publicada PNCP";
    if(alternative&&settings.kind==="contratos")throw Error("Escolha Editais e avisos ou a fonte PNCP para contratos.");
    const snap=await loadPncpSnapshot(alternative?"compras":"pncp");if(!alternative)fillOrgList(snap);code=snap.code;
    const filter=settings.kind==="editais"?settings.mod:settings.org;
    const result=TCESPData.pncpSnapshotQuery(snap,CITY.id,code,settings.kind,filter,settings.start,settings.end,p,settings.kind==="contratos"?"all":settings.sphere);
    snapshotData=result;d={data:result.rows,totalPaginas:result.totalPaginas,totalRegistros:result.totalRegistros};
   }else{code=settings.kind==="editais"?await resolveCity():"";source="API PNCP";}
   const url=params(settings.kind,settings.start,settings.end,settings.mod,code,settings.org,p);
   if(!snapshotData)d=await json(url);
   const rows=d===null?[]:d.data;
   if(!Array.isArray(rows)||d!==null&&(!Number.isInteger(d.totalPaginas)||d.totalPaginas<0||!Number.isInteger(d.totalRegistros)||d.totalRegistros<0))throw Error("Resposta inesperada do PNCP.");
   const contract=settings.kind==="contratos";
   if(rows.some(r=>contract?String(r.orgaoEntidade?.cnpj)!==settings.org:String(r.unidadeOrgao?.codigoIbge)!==code&&String(r.unidadeOrgao?.municipioId)!==code))throw Error("A resposta não confirmou o filtro solicitado; nenhum registro exibido.");
   page=p;totalPages=d?.totalPaginas||0;current=settings;
   if(snapshotData){
    const q=snapshotData,partial=q.covered<q.required;
    status.textContent=q.covered===0?source+" · sem cobertura para este recorte.":`${source} · ${q.covered}/${q.required} dias cobertos${partial?" (parcial)":""} · ${q.totalRegistros} registro(s) nos dias cobertos.`;
    const details=create("details",null,out);details.open=partial||q.failures.length>0;create("summary","Cobertura e datas das extrações",details);
    if(!contract&&q.covered){const c=q.sphereCounts;create("p","Todos os registros do recorte por esfera declarada: "+c.M+" municipal · "+c.E+" estadual · "+c.F+" federal · "+c.unknown+" não identificada. O filtro selecionado é aplicado antes da paginação.",out);}
    for(const r of q.ranges)create("p",displayDate(r.start)+" a "+displayDate(r.end)+" · extração "+new Date(r.extractedAt).toLocaleString("pt-BR")+" · "+r.count+" registros em toda a partição.",details);
    if(!q.ranges.length)create("p","Nenhuma partição validada abrange estes filtros.",details);
    for(const r of q.failures)create("p","Última falha: "+displayDate(r.start)+" a "+displayDate(r.end)+" · "+r.reason+" · "+new Date(r.attemptedAt).toLocaleString("pt-BR")+". Extrações anteriores preservadas.",details);
    create("p","A cobertura indica dias consultados pela automação; não certifica completude nem atualização em tempo real. Para períodos não publicados, escolha API ao vivo ou acesse a fonte oficial.",out);
    if(settings.mode==="compras")create("p","Fonte complementar: registros do Compras.gov.br com identificação PNCP. Não representa necessariamente o universo de contratações do PNCP; esta base não contém contratos.",out);
    link(out,"Abrir fotografia JSON publicada","updates/"+(settings.mode==="compras"?"compras-pncp":"pncp")+"/"+encodeURIComponent(CITY.id)+".json");create("span"," · ",out);
    if(settings.mode==="compras"){link(out,"Fonte Compras.gov.br","https://dadosabertos.compras.gov.br/");create("span"," · ",out);}
   }else status.textContent=`Consulta concluída em ${new Date().toLocaleString("pt-BR")} · ${d?.totalRegistros??0} registros informados pelo PNCP.`;
   link(out,"Consultar recorte na API oficial PNCP",url);
   if(!rows.length){create("p",snapshotData&&!snapshotData.covered?"Sem dados verificáveis para os filtros. Não é um resultado zero.":"Nenhum registro localizado nos dias consultados. Isso não demonstra inexistência de contratações.",out);return}
   const wrap=create("div",null,out);wrap.style.overflowX="auto";const table=create("table",null,wrap),thead=create("thead",null,table),tr=create("tr",null,thead);
   for(const label of ["Identificação","Órgão","Esfera","Objeto",contract?"Valor global declarado":"Valor estimado","Publicação","Situação / modalidade","Documento oficial"])create("th",label,tr);
   const body=create("tbody",null,table);
   for(const r of rows){
    const row=create("tr",null,body),id=r.numeroControlePNCP||r.numeroControle||"—";
    create("td",id,row);const cell=create("td",r.orgaoEntidade?.razaoSocial||"Não informado",row);
    const cnpj=String(r.orgaoEntidade?.cnpj||"");if(!contract&&/^\d{14}$/.test(cnpj)){const b=create("button","Consultar contratos do órgão",cell);b.type="button";b.onclick=()=>{if(settings.mode==="compras")find("[name=source]").value="snapshot";kind.value="contratos";org.value=cnpj;updateFields();invalidate();form.scrollIntoView({behavior:"smooth",block:"start"})}}
    create("td",({M:"Municipal",E:"Estadual",F:"Federal"})[r.orgaoEntidade?.esferaId]||"Não informada",row);
    create("td",(contract?r.objetoContrato:r.objetoCompra)||"Não informado",row);create("td",money(contract?r.valorGlobal:r.valorTotalEstimado),row);create("td",displayDate(r.dataPublicacaoPncp),row);create("td",contract?[r.tipoContrato?.nome,r.dataVigenciaInicio?"Vigência: "+displayDate(r.dataVigenciaInicio)+" a "+displayDate(r.dataVigenciaFim):""].filter(Boolean).join(" · ")||"—":[r.situacaoCompraNome,r.modalidadeNome].filter(Boolean).join(" · ")||"—",row);
    const doc=create("td",null,row);link(doc,"Abrir no PNCP",recordLink(id,settings.kind));
    if(recordLink(id,settings.kind)){const supplier=contract?TCESPData.companyId(r.fornecedorCnpj||(r.tipoPessoaFornecedor==="PJ"?r.niFornecedor:"")):"",value=contract?r.valorGlobal:r.valorTotalEstimado,amount=typeof value==="number"&&Number.isSafeInteger(Math.round(value*100))?Math.round(value*100):null,iso=TCESPData.caseIsoDate(r.dataPublicacaoPncp);
     researchSaveButton(doc,()=>({schema:1,kind:contract?"Contrato PNCP":"Edital PNCP",title:(contract?"Contrato ":"Edital ")+id,municipality:CITY.nome,reference:id,cnpj:supplier,fields:[{label:"Órgão",value:String(r.orgaoEntidade?.razaoSocial||"Não informado")},{label:"Objeto",value:String((contract?r.objetoContrato:r.objetoCompra)||"Não informado")},{label:contract?"Valor global declarado":"Valor estimado",value:money(value)},{label:"Publicação",value:displayDate(r.dataPublicacaoPncp)},{label:"Fornecedor",value:supplier?String(r.fornecedorNome||r.nomeRazaoSocialFornecedor||supplier):"Não identificado / não aplicável"},{label:"Fonte da consulta",value:source},{label:"Recorte",value:settings.start+" a "+settings.end},{label:"Cobertura",value:status.textContent}],tables:[],timeline:iso?[{date:iso,event:contract?"Publicação de contrato":"Publicação de edital",reference:id,cents:amount}]:[],sources:[recordLink(id,settings.kind),...(snapshotData?["https://transparencia-sp.github.io/updates/"+(settings.mode==="compras"?"compras-pncp":"pncp")+"/"+CITY.id+".json"]:[url])],notes:["Valor declarado, não pagamento. Município da consulta não garante localização do órgão ou do objeto. Confirme o documento oficial."],portalVersion:APP_VERSION}));}

   }
   create("p","Valores declarados no PNCP não correspondem necessariamente a pagamentos efetuados. Aditivos e anexos devem ser consultados na ficha oficial. A busca de editais considera a localização da unidade, não exclusivamente a administração municipal; a busca de contratos considera o CNPJ informado, inclusive unidades de outras localidades.",out);
  }catch(e){status.textContent="Consulta indisponível ("+source+"): "+e.message+". Utilize os links oficiais. Nenhum valor foi inferido."}
  finally{fields.forEach(x=>x.disabled=false);busy=false;updateFields();buttons()}
 }
 form.onsubmit=e=>{e.preventDefault();query(1,{mode:sourceField.value,kind:kind.value,sphere:sphere.value,start:start.value,end:end.value,mod:modal.value,org:org.value.replace(/[.\/\-\s]/g,"")})};
 next.onclick=()=>{if(current&&page<totalPages)query(page+1,current)};prev.onclick=()=>{if(current&&page>1)query(page-1,current)};buttons();
})(function(id,kind){
 const m=/^(\d{14})-([12])-(\d{1,6})\/(\d{4})$/.exec(String(id||""));
 if(!m||m[2]!== (kind==="contratos"?"2":"1")||Number(m[3])<1)return null;
 return "https://pncp.gov.br/app/"+(kind==="contratos"?"contratos":"editais")+"/"+m[1]+"/"+m[4]+"/"+Number(m[3]);
},function(kind,start,end,mod,city,org,page){
 const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 if(!valid(start)||!valid(end)||start>end||(Date.parse(end)-Date.parse(start))/86400000>364)throw Error("Informe um período válido de até 365 dias.");
 if(!Number.isInteger(page)||page<1)throw Error("Página inválida.");
 const q={dataInicial:start.replace(/-/g,""),dataFinal:end.replace(/-/g,""),pagina:String(page),tamanhoPagina:"20"};
 if(kind==="contratos"){if(!/^\d{14}$/.test(org))throw Error("Informe o CNPJ de 14 dígitos do órgão público.");q.cnpjOrgao=org}
 else if(kind==="editais"){if(!/^\d{7}$/.test(city)||!["6","8","9"].includes(mod))throw Error("Município ou modalidade inválidos.");q.uf="SP";q.codigoMunicipioIbge=city;q.codigoModalidadeContratacao=mod}
 else throw Error("Consulta inválida.");
 return "https://pncp.gov.br/api/consulta/v1/"+(kind==="contratos"?"contratos":"contratacoes/publicacao")+"?"+Object.entries(q).map(([k,v])=>encodeURIComponent(k)+"="+encodeURIComponent(v)).join("&");
});

/* CGU parliamentary amendments */
(function(){
 const host=document.getElementById("emendasSec"),city=window.TCESP_CITY;if(!host||!city)return;
 const find=s=>host.querySelector(s),status=find("[data-em-status]"),out=find("[data-em-out]"),year=find("[data-em-year]"),btn=find("[data-em-load]");
 find("[data-city]").textContent=city.nome;
 const add=(tag,v,parent)=>{const el=document.createElement(tag);el.textContent=v??"";parent.append(el);return el};
 const br=c=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
 let rows=null,meta=null;
 function render(){
  out.replaceChildren();const r=rows.filter(x=>!year.value||String(x.year)===year.value);
  const excluded=meta.excluded_identifiers?.[city.id];
  if(excluded?.count){const note=add("div","",out);note.className="detail-note";add("strong","Cobertura parcial: "+excluded.count+" registro(s) com identificação fora do padrão oficial, excluídos dos totais e da tabela.",note);add("p","Valores desses registros, em separado, considerando todos os anos da base (não apenas o ano selecionado): empenhado "+br(excluded.emp)+" · liquidado "+br(excluded.liq)+" · pago "+br(excluded.paid)+" · restos a pagar pagos "+br(excluded.rp)+". Consulte a fonte original para esclarecimento. Não houve correção presumida de códigos.",note)}
  if(!r.length){add("p","Nenhum lançamento com identificação validada neste recorte. Isso não demonstra ausência de emendas.",out);return}
  const sums=["emp","liq","paid","rp"].map(k=>r.reduce((s,x)=>s+x[k],0));if(!sums.every(Number.isSafeInteger))throw Error("Total fora do intervalo seguro");
  add("h3","Execução federal por local de destinação — "+(year.value||"todos os anos"),out);
  const dl=add("dl","",out);for(let i=0;i<4;i++){add("dt",["Empenhado","Liquidado","Pago","Restos a pagar pagos"][i],dl);add("dd",br(sums[i]),dl)}
  const wrap=add("div","",out);wrap.style.overflowX="auto";const t=add("table","",wrap),h=add("thead","",t),tr=add("tr","",h);
  for(const k of ["Ano da emenda","Código","Autor registrado","Tipo","Ação orçamentária","Empenhado","Liquidado","Pago","Restos pagos"])add("th",k,tr);
  const body=add("tbody","",t);for(const x of r){const tr=add("tr","",body);for(const v of [x.year,x.code,x.author,x.kind,x.action,br(x.emp),br(x.liq),br(x.paid),br(x.rp)])add("td",v,tr)}
  add("p","Extração: "+new Date(meta.extracted_at).toLocaleString("pt-BR"),out);const hash=add("small","SHA-256 do ZIP da CGU: "+meta.archive_sha256,out);hash.style.overflowWrap="anywhere";
 }
 async function load(){
  if(btn.disabled)return;btn.disabled=true;status.textContent="Consultando base publicada…";out.replaceChildren();
  try{
   const res=await fetch("updates/emendas.json",{cache:"no-store"});if(!res.ok)throw Error("HTTP");
   const d=await res.json(),r=d.cities?.[city.id];
   if(d.schema!==1||!Array.isArray(r)||!/^[a-f0-9]{64}$/.test(d.archive_sha256)||!Number.isFinite(Date.parse(d.extracted_at))||r.some(x=>!Number.isInteger(x.year)||!/^\d{12}$/.test(x.code)||!["author","kind","action"].every(k=>typeof x[k]==="string")||!["emp","liq","paid","rp"].every(k=>Number.isSafeInteger(x[k]))))throw Error("Invalid snapshot");
   const q=d.excluded_identifiers?.[city.id];if(!q||!Number.isSafeInteger(q.count)||q.count<0||!["emp","liq","paid","rp"].every(k=>Number.isSafeInteger(q[k])))throw Error("Invalid exclusion metadata");
   rows=r;meta=d;year.replaceChildren(new Option("Todos os anos",""));for(const y of [...new Set(rows.map(x=>x.year))].sort((a,b)=>b-a))year.add(new Option(String(y),String(y)));
   status.textContent=(q.count?"Base CGU consultada com ressalvas. ":"Base CGU consultada. ")+"Ano refere-se ao ano da emenda, não ao ano do pagamento.";render();
  }catch(e){rows=null;status.textContent="Resumo automático indisponível ou não validado. Consulte as fontes oficiais; nenhum valor foi inferido."}finally{btn.disabled=false}
 }
 btn.onclick=load;year.onchange=()=>{if(rows)render()};document.querySelector('nav button[data-tab="emendas"]')?.addEventListener("click",()=>{if(!rows)load()});if(location.hash==="#emendas")load();
})();

/* Document timeline: only source events, no inferred links */
(function(dateParts,events){
 const original=showPaymentDetails;
 const add=(tag,v,p)=>{const e=document.createElement(tag);if(v!=null)e.textContent=String(v);if(p)p.append(e);return e};
 const money=x=>x===null?"Não informado":brl(x);
 function sectionFor(key){
  const root=document.querySelector("#paymentDetailBody .payment-detail");if(!root)return;
  const org=document.querySelector("#orgao").value;
  const all=events(db.despesas.filter(x=>supplierKey(x)===key&&orgMatch(x.orgao,org)),dateParts);
  const section=add("section",null);section.className="detail-section";section.id="documentTimeline";
  add("h3","Linha do tempo documental — TCESP",section);
  add("p","Credor identificado na base pelo mesmo identificador; órgão: "+org+". Inclui todos os exercícios já carregados neste aparelho. Para incluir outros, selecione o exercício no painel e abra novamente a ficha.",section);
  add("p","Datas mensais sem dia válido aparecem como competência, não como data de ocorrência. Eventos de empenho, reforço, anulação, liquidação e pagamento são registros distintos e não devem ser somados como se fossem a mesma despesa.",section);
  const bar=add("div",null,section);bar.style.display="flex";bar.style.flexWrap="wrap";bar.style.gap="10px";
  const ylab=add("label","Exercício da base ",bar),year=add("select",null,ylab);
  const elab=add("label","Evento ",bar),event=add("select",null,elab);
  const dlab=add("label","Ordem ",bar),direction=add("select",null,dlab);
  const option=(parent,label,value)=>{const o=add("option",label,parent);o.value=value;return o};
  option(year,"Todos","");for(const y of [...new Set(all.map(x=>x.year))].filter(y=>Number.isInteger(y)&&y>=1900&&y<=9999).sort((a,b)=>b-a))option(year,y,String(y));
  option(event,"Todos","");for(const e of [...new Set(all.map(x=>x.event))].sort((a,b)=>a.localeCompare(b,"pt-BR")))option(event,e,e);
  option(direction,"Mais recentes primeiro","desc");option(direction,"Mais antigos primeiro","asc");
  const info=add("p",null,section);info.setAttribute("role","status");
  const wrap=add("div",null,section);wrap.className="detail-tablewrap";
  const table=add("table",null,wrap);table.className="detail-table";
  const th=add("thead",null,table),tr=add("tr",null,th);
  for(const h of ["Data / competência","Precisão","Exercício","Evento","Órgão","Empenho","Valor registrado","Fonte"])add("th",h,tr).scope="col";
  const body=add("tbody",null,table),nav=add("div",null,section);nav.style.display="flex";nav.style.gap="10px";nav.style.alignItems="center";
  const prev=add("button","Anterior",nav),pageLabel=add("span",null,nav),next=add("button","Próxima",nav);prev.type=next.type="button";
  const limit=40;let page=1;
  function draw(){
   const filtered=all.filter(x=>(!year.value||String(x.year)===year.value)&&(!event.value||x.event===event.value));
   if(direction.value==="asc")filtered.sort((a,b)=>(a.key===0)-(b.key===0)||a.key-b.key||a.i-b.i);
   const pages=Math.max(1,Math.ceil(filtered.length/limit));page=Math.min(page,pages);
   info.textContent=`${filtered.length.toLocaleString("pt-BR")} lançamentos · ${filtered.filter(x=>x.precision==="Data registrada").length.toLocaleString("pt-BR")} com data registrada. Registros repetidos da fonte não foram descartados.`;
   body.replaceChildren();
   for(const r of filtered.slice((page-1)*limit,page*limit)){
    const tr=add("tr",null,body);
    const day=add("td",r.label,tr);if(r.rawDate)day.title="Campo original TCESP: "+r.rawDate;
    for(const v of [r.precision,Number.isInteger(r.year)?r.year:"—",r.event,r.org,r.emp||"—",money(r.amount)])add("td",v,tr);
    const source=add("td",null,tr);
    if(Number.isInteger(r.year)&&r.year>=1900&&r.year<=9999){const a=add("a","Consultar exercício",source);a.href=tceExpenseUrl(r.year);a.target="_blank";a.rel="noopener noreferrer";a.title="No TCESP, localize o órgão, evento e empenho "+(r.emp||"não informado") }
    else source.textContent="Exercício não informado";
   }
   if(!filtered.length){const tr=add("tr",null,body);add("td","Nenhum lançamento neste recorte.",tr).colSpan=8}
   prev.disabled=page<=1;next.disabled=page>=pages;pageLabel.textContent=`Página ${page} de ${pages}`;
  }
  for(const x of [year,event,direction])x.onchange=()=>{page=1;draw()};
  prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};draw();
  const external=add("p",null,section);external.append("Documentação complementar: ");const pncp=add("a","Consultar editais e contratos (PNCP)",external);pncp.href="https://pncp.gov.br/app/contratos";pncp.target="_blank";pncp.rel="noopener noreferrer";
  add("p","Datas de abertura de empresa e contratos do PNCP permanecem em fontes separadas. Nenhum vínculo entre pagamentos e contratos é inferido por coincidência de nomes, CNPJ ou datas.",section);
  const identity=root.querySelector("#businessRegistry")||root.querySelector(".dossier-identity");if(identity)identity.after(section);else root.prepend(section);
 }
 showPaymentDetails=function(key){original.apply(this,arguments);sectionFor(key)};
})(function(row){
 const s=String(row.data??"").trim();
 let m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s),y,mo,d;
 if(m){[d,mo,y]=m.slice(1).map(Number)}else{m=/^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(s);if(m)[y,mo,d]=m.slice(1).map(Number)}
 if(Number.isInteger(y)&&y>=1900&&y<=9999){const date=new Date(Date.UTC(y,mo-1,d));if(date.getUTCFullYear()===y&&date.getUTCMonth()===mo-1&&date.getUTCDate()===d)return {key:y*10000+mo*100+d,label:`${String(d).padStart(2,"0")}/${String(mo).padStart(2,"0")}/${y}`,precision:"Data registrada"}}
 const cy=Number(row.ano),cm=Number(row.mesNum);
 if(Number.isInteger(cy)&&cy>=1900&&cy<=9999&&Number.isInteger(cm)&&cm>=1&&cm<=12)return {key:cy*10000+cm*100,label:`${String(cm).padStart(2,"0")}/${cy}`,precision:"Somente competência"};
 return {key:0,label:"Não informada",precision:"Sem data válida"};
},function(rows,dateParts){
 return rows.map((r,i)=>{const raw=r.valor,amount=raw==null||String(raw).trim()===""?null:Number(raw);return {i,...dateParts(r),year:Number(r.ano),month:Number(r.mesNum),event:String(r.evento||"Sem classificação"),org:String(r.orgao||"Não informado"),emp:String(r.empenho||""),amount:Number.isFinite(amount)?amount:null,rawDate:String(r.data??"")}}).sort((a,b)=>b.key-a.key||a.i-b.i);
});

/* Public price reference comparison */
(function(reference,project){
 const host=document.getElementById("pricesSec");if(!host)return;
 const q=s=>host.querySelector(s),form=q("form"),status=q("[data-price-status]"),out=q("[data-price-out]"),confirm=q("[data-price-confirm]"),items=[];let busy=false;
 const add=(tag,v,parent)=>{const e=document.createElement(tag);e.textContent=v??"";parent.append(e);return e};
 const money=v=>v===null?"Não informado":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",minimumFractionDigits:2,maximumFractionDigits:4}).format(v);
 const norm=v=>v.trim().replace(/\s+/g," ").toLocaleUpperCase("pt-BR");
 async function fetchJson(url){const c=new AbortController(),timer=setTimeout(()=>c.abort(),20000);try{const r=await fetch(url,{signal:c.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});if(!r.ok)throw Error("PNCP HTTP "+r.status);return await r.json()}finally{clearTimeout(timer)}}
 function draw(){
  out.replaceChildren();if(!items.length)return;
  const wrap=add("div","",out);wrap.style.overflowX="auto";const table=add("table","",wrap),thead=add("thead","",table),tr=add("tr","",thead);
  for(const label of ["Compra / item / resultado","Município da unidade","Órgão","Fornecedor (CNPJ)","Descrição original","Unidade","Quantidade homologada","Preço unitário estimado","Preço unitário homologado","Data do resultado","Fonte"])add("th",label,tr);
  const body=add("tbody","",table);for(const x of items){const tr=add("tr","",body);for(const v of [`${x.id} · ${x.item} · ${x.result}`,x.municipality,x.buyer,x.supplier?x.supplierName+" ("+x.supplier+")":x.supplierName,x.desc,x.unit,x.qty.toLocaleString("pt-BR"),money(x.estimated),money(x.price),x.date])add("td",v,tr);const cell=add("td","",tr),a=add("a","PNCP",cell);a.href=x.doc;a.target="_blank";a.rel="noopener noreferrer";const b=add("button","Remover",cell);b.type="button";b.onclick=()=>{items.splice(items.indexOf(x),1);confirm.checked=false;draw()}}
  const comparable=items.length>=2&&items.every(x=>norm(x.desc)===norm(items[0].desc)&&norm(x.unit)===norm(items[0].unit));
  if(!comparable){add("p","Estatística não calculada: são necessárias pelo menos duas observações com descrição e unidade iguais.",out);return}
  if(!confirm.checked){add("p","Confirme a equivalência de especificações e condições comerciais antes de calcular estatísticas.",out);return}
  if(items.length===2&&items[0].supplier&&items[0].supplier===items[1].supplier&&items[0].municipality!==items[1].municipality&&items.every(x=>!x.municipality.startsWith("Não informado"))){const delta=(items[1].price/items[0].price-1)*100;add("p","Mesmo CNPJ em municípios distintos: "+items[1].municipality+" em relação a "+items[0].municipality+": "+delta.toLocaleString("pt-BR",{maximumFractionDigits:2})+"% de diferença nominal unitária.",out)}
  const values=items.map(x=>x.price).sort((a,b)=>a-b),mid=Math.floor(values.length/2),median=values.length%2?values[mid]:(values[mid-1]+values[mid])/2;
  add("h3","Resumo descritivo das referências selecionadas",out);
  add("p",`Mínimo ${money(values[0])} · Mediana ${money(median)} · Máximo ${money(values.at(-1))} · ${values.length} observações.`,out);
  add("p","Amostra manual, sem representatividade estatística garantida. Preços nominais, sem correção monetária. Diferenças não demonstram sobrepreço nem irregularidade.",out);
 }
 confirm.onchange=draw;
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;q("[type=submit]").disabled=true;status.textContent="Consultando item e resultado oficiais…";
 try{if(items.length>=20)throw Error("Limite de 20 referências.");const ref=reference(q("[name=control]").value,q("[name=item]").value,q("[name=result]").value);
 if(items.some(x=>x.id===ref.id&&x.item===ref.item&&x.result===ref.result))throw Error("Referência já adicionada.");
 const [i,r,p]=await Promise.all([fetchJson(ref.base),fetchJson(ref.base+"/resultados/"+ref.result),fetchJson(ref.base.replace(/\/itens\/\d+$/,""))]);if(p.numeroControlePNCP!==ref.id)throw Error("Controle da contratação divergente");const x=project(ref,i,r);const raw=String(r.niFornecedor||"");x.supplier=/^\d{14}$/.test(raw)&&String(r.tipoPessoaId||"")==="PJ"?raw:"";x.supplierName=x.supplier?String(r.nomeRazaoSocialFornecedor||""):"Identificação empresarial indisponível";x.municipality=String(p.unidadeOrgao?.municipioNome||"Não informado")+" / "+String(p.unidadeOrgao?.ufSigla||"—");x.buyer=String(p.orgaoEntidade?.razaoSocial||"Não informado");items.push(x);confirm.checked=false;draw();status.textContent="Referência consultada em "+new Date().toLocaleString("pt-BR")+".";
 }catch(err){status.textContent="Não foi possível adicionar: "+err.message+" Nenhum valor foi presumido."}finally{busy=false;q("[type=submit]").disabled=false}};
})(function(id,item,result){
 const m=/^(\d{14})-1-(\d{1,6})\/(\d{4})$/.exec(String(id).trim()),i=Number(item),r=Number(result);
 if(!m||!Number(m[2])||!Number.isSafeInteger(i)||i<1||i>100000||!Number.isSafeInteger(r)||r<1||r>100000)throw Error("Informe o controle PNCP da compra, o número do item e o sequencial do resultado.");
 const seq=Number(m[2]),path=`${m[1]}/compras/${m[3]}/${seq}/itens/${i}`;
 return {id:`${m[1]}-1-${String(seq).padStart(6,"0")}/${m[3]}`,item:i,result:r,base:`https://pncp.gov.br/api/pncp/v1/orgaos/${path}`,doc:`https://pncp.gov.br/app/editais/${m[1]}/${m[3]}/${seq}`};
},function(ref,item,result){
 if(Number(item?.numeroItem)!==ref.item||Number(result?.situacaoCompraItemResultadoId)!==1||Number(item?.situacaoCompraItemId)!==2)throw Error("Item não homologado ou resultado sem situação Informado.");
 if(result.numeroControlePNCPCompra&&result.numeroControlePNCPCompra!==ref.id)throw Error("Controle PNCP divergente.");
 const v=result.valorUnitarioHomologado,q=result.quantidadeHomologada;
 if(typeof v!=="number"||!Number.isFinite(v)||v<=0||typeof q!=="number"||!Number.isFinite(q)||q<=0)throw Error("Preço ou quantidade homologada indisponível.");
 if(typeof item.descricao!=="string"||!item.descricao.trim()||typeof item.unidadeMedida!=="string"||!item.unidadeMedida.trim())throw Error("Descrição ou unidade não informada.");
 return {...ref,desc:item.descricao.trim(),unit:item.unidadeMedida.trim(),price:v,qty:q,date:typeof result.dataResultado==="string"?result.dataResultado.slice(0,10):"Não informada",estimated:typeof item.valorUnitarioEstimado==="number"&&item.valorUnitarioEstimado>0?item.valorUnitarioEstimado:null};
});

/* Local printable documentary reports with JSON annex */
(function(clean,sourceUrl,serialize){
 const root=document.getElementById("municipalMain"),launch=document.getElementById("reportBtn");if(!root||!launch)return;
 const sectionByTab={painel:"painel",despesas:"tableSec",receitas:"tableSec",gastos:"tableSec",diarias:"travelSec",folha:"folhaSec",valor:"valueSec",caderno:"caseSec",auditoria:"auditSec",comparar:"compareSec",eleitoral:"electoralSec",pncp:"pncpSec",emendas:"emendasSec",precos:"pricesSec",cruzar:"crossSec",pergunte:"askSec",qualidade:"qualitySec",entenda:"entendaSec"};
 const generalSources={painel:["https://transparencia.tce.sp.gov.br/"],despesas:["https://transparencia.tce.sp.gov.br/"],receitas:["https://transparencia.tce.sp.gov.br/"],gastos:["https://transparencia.tce.sp.gov.br/"],diarias:["https://transparencia.tce.sp.gov.br/"],auditoria:["https://transparencia.tce.sp.gov.br/"],comparar:["https://transparencia.tce.sp.gov.br/","https://sidra.ibge.gov.br/tabela/1737","https://sidra.ibge.gov.br/tabela/6579"],eleitoral:["https://dadosabertos.tse.jus.br/dataset/prestacao-de-contas-eleitorais-2024"],pncp:["https://pncp.gov.br/app/editais","https://pncp.gov.br/app/contratos"],emendas:["https://portaldatransparencia.gov.br/emendas/consulta"],precos:["https://pncp.gov.br/app/editais"],cruzar:["https://transparencia.tce.sp.gov.br/","https://pncp.gov.br/app/editais"],pergunte:["https://transparencia.tce.sp.gov.br/"],entenda:["https://transparencia.tce.sp.gov.br/"]};
 const visible=e=>!e.closest("[hidden]")&&getComputedStyle(e).display!=="none"&&getComputedStyle(e).visibility!=="hidden";
 const reportStatus=document.getElementById("reportStatus");
 function reportMessage(message,target){reportStatus.textContent=message;reportStatus.hidden=!message;if(target?.closest("#paymentDialog")){let local=target.querySelector("[data-report-message]");if(!local){local=document.createElement("p");local.dataset.reportMessage="";local.setAttribute("role","status");target.prepend(local)}local.textContent=message}}
 const add=(doc,parent,tag,text)=>{const e=doc.createElement(tag);if(text!=null)e.textContent=String(text);parent.append(e);return e};
 const button=(doc,parent,label,handler)=>{const b=add(doc,parent,"button",label);b.type="button";b.onclick=handler;return b};
 function snapshot(target,label,dossier=false){
  const sourceSet=new Set((dossier?["https://transparencia.tce.sp.gov.br/"]:generalSources[tab]||[]).filter(Boolean));
  const links=[...target.querySelectorAll("a[href]")].filter(visible);for(const a of links){const url=sourceUrl(a.href);if(url)sourceSet.add(url)}
  const controls=[...target.querySelectorAll("input:not([type=file]),select,textarea")].filter(x=>visible(x)&&(x.name!=="city"||x.checked)).map(x=>({label:clean(x.getAttribute("aria-label")||Array.from(x.closest("label")?.childNodes||[]).filter(n=>n.nodeType===3).map(n=>n.textContent).join(" ").trim()||x.name||x.id||"Controle"),value:x.type==="checkbox"?String(x.checked):x.tagName==="SELECT"?clean(x.selectedOptions[0]?.textContent||""):clean(x.value)}));
  const tables=[];let cells=0;
  if(!dossier&&["despesas","receitas","gastos"].includes(tab)){const data=fullTableData();cells=data.reduce((n,r)=>n+r.length,0);if(cells>60000)throw Error("A consulta excede 60 mil células; reduza o recorte ou exporte o CSV integral.");tables.push({caption:"Tabela integral do recorte (independente da paginação)",rows:data.map((r,i)=>({header:i===0,cells:r.map(text=>({text:clean(text),span:1}))}))});}
  for(const t of [...target.querySelectorAll("table")].filter(visible)){
   if(!dossier&&["despesas","receitas","gastos"].includes(tab))continue;
   const rows=[...t.rows].filter(visible).map(r=>({header:!!r.closest("thead")||[...r.cells].every(c=>c.tagName==="TH"),cells:[...r.cells].map(c=>({text:clean(c.innerText),span:c.colSpan||1}))}));
   cells+=rows.reduce((n,r)=>n+r.cells.length,0);
   if(cells>60000)throw Error("A consulta excede 60 mil células; aplique um filtro menor antes de gerar o relatório.");
   const block=t.closest("section,.card");
   tables.push({caption:clean(t.caption?.innerText||block?.querySelector("h2,h3,h4")?.innerText||"Tabela "+(tables.length+1)),rows});
  }
  // Capture narrative text in document order without duplicating table data or hidden controls.
  const lines=[],metrics=[],charts=[];
  const tags=new Set(["H1","H2","H3","H4","H5","P","SMALL","DT","DD","LI"]);
  const skip="table,form,button,select,input,textarea,canvas,svg,[hidden],.table-controls";
  const walk=e=>{
   if(!visible(e))return;
   if(e.matches("button.ranklink")){const t=clean(e.innerText.replace(/Abrir ficha do credor/g,""));if(t)lines.push(t);return;}
   if(e.matches(skip))return;
   if(tags.has(e.tagName)&&!e.querySelector("table,form,button,select,input,textarea,canvas,svg,[hidden]")){const t=clean(e.innerText);if(t)lines.push(t);return}
   if(!e.children.length){const t=clean(e.innerText);if(t)lines.push(t);return}
   for(const c of e.children)walk(c);
  };
  if(!dossier&&["painel","despesas","receitas","gastos","diarias","auditoria","comparar"].includes(tab)){
   lines.push(clean($("#coverageNotice").innerText));if(!$("#financialSummary").hidden)for(const c of $("#cards").querySelectorAll(".metric"))metrics.push({label:clean(c.querySelector("small")?.textContent),value:clean(c.querySelector("strong")?.textContent)});
  }
  walk(target);
  if(!dossier&&tab==="painel"){
   const {d,ctx}=currentViewData(),cov=currentCoverage(),months=Array.from({length:12},(_,i)=>i+1).filter(m=>!+$("#mes").value||m===+$("#mes").value);
   if(cov.d.length&&ctx.kind!=="empty"){
    const monthly=monthlyValues(d,months,"paid");
    charts.push({title:"Pagamentos líquidos por competência",rows:months.map((m,i)=>({label:MONTHS[m],value:cov.d.includes(m)?monthly[i]:null}))});
    const ranked=ctx.kind==="supplier"?paymentGroupsByCommitment(d).map(g=>({label:g.id,value:g.v})):supplierGroups(d).map(g=>({label:g.nome,value:n(g.e["Valor Pago"])}));
    const top=ranked.filter(x=>x.value>0).sort((a,b)=>b.value-a.value).slice(0,8);
    if(top.length)charts.push({title:ctx.kind==="supplier"?"Maiores empenhos por pagamento líquido positivo":top.length+" maiores credores por pagamento líquido positivo",rows:top});
   }
  }
  const selectLabel=id=>{const e=document.getElementById(id);return clean(e?.selectedOptions?.[0]?.textContent||e?.value||"Não informado")};
  const q=document.getElementById("q");
  const globalFilters={exercicio:selectLabel("ano"),mes:selectLabel("mes"),orgao:selectLabel("orgao"),pesquisa:clean(q?.value||"")||"Sem texto"};
  const notes=["Reprodução local do conteúdo textual e tabular; nas tabelas principais do TCESP inclui todos os registros do recorte, independentemente da paginação (limite de 60 mil células). Outras consultas podem mostrar apenas a página atual. A visão geral inclui gráficos de pagamentos por competência e ranking positivo; os demais gráficos do painel não são reproduzidos. O PDF direto usa fontes PDF padrão e representa caracteres não suportados por códigos Unicode; o anexo JSON preserva o texto original.","Os controles registram o estado atual da interface e podem não corresponder à última consulta externa executada; cotejar com os parâmetros e fontes exibidos nos resultados.","Valores e registros refletem a base disponível neste aparelho no momento da geração, inclusive eventuais importações locais. Ausência de registro não comprova inexistência do fato.","O relatório não é certidão oficial, auditoria, assinatura digital ou prova de autenticidade dos dados de origem.","O SHA-256 refere-se aos bytes UTF-8 do anexo JSON gerado conjuntamente, não aos bytes do PDF nem à integralidade da base oficial."];
  if(["valor","pncp","precos","cruzar","emendas","eleitoral","pergunte"].includes(tab)&&!dossier)notes.push("Os filtros globais do TCESP são registrados apenas como contexto; a consulta desta aba possui parâmetros próprios.");
  return {schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:CITY.id,scope:label,portal:"https://transparencia-sp.github.io/",globalFilters,controls,notes,metrics,charts,lines,tables,sources:[...sourceSet].sort()};
 }
 async function openReport(target,label,dossier=false,structured=null){
  let pop;
  try{
   reportMessage("",target);
   const cellCount=structured?structured.tables.reduce((sum,t)=>sum+t.rows.reduce((n,r)=>n+r.cells.length,0),0):!dossier&&["despesas","receitas","gastos"].includes(tab)?fullTableData().reduce((sum,r)=>sum+r.length,0):[...target.querySelectorAll("table")].filter(visible).reduce((sum,t)=>sum+[...t.rows].filter(visible).reduce((n,r)=>n+r.cells.length,0),0);
   if(cellCount>60000){reportMessage("Este recorte contém "+cellCount.toLocaleString("pt-BR")+" células, acima do limite de 60 mil por relatório. Selecione um mês ou restrinja a pesquisa e tente novamente. Para consultar o ano inteiro, utilize a exportação CSV da aba, quando disponível.",target);return}
   const p=structured||snapshot(target,label,dossier);
   const json=serialize(p),bytes=new TextEncoder().encode(json);
   if(bytes.length>12000000)throw Error("Relatório acima de 12 MB; reduza o recorte.");
   pop=window.open("","_blank");if(!pop){reportMessage("O navegador bloqueou a nova aba. Permita pop-ups deste portal e tente novamente.",target);return}
   pop.opener=null;
   const doc=pop.document;doc.title="Relatório documental — "+p.municipality;doc.documentElement.lang="pt-BR";
   doc.head.replaceChildren();doc.body.replaceChildren();
   const meta=add(doc,doc.head,"meta");meta.setAttribute("charset","utf-8");
   const vp=add(doc,doc.head,"meta");vp.name="viewport";vp.content="width=device-width, initial-scale=1";
   add(doc,doc.head,"title",doc.title);
   const css=add(doc,doc.head,"style");css.textContent="@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:13px/1.45 system-ui,sans-serif;color:#182433;background:white;max-width:1120px;margin:24px auto;padding:0 16px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;border-bottom:1px solid #a9b3bf;padding-bottom:4px;margin-top:20px}h3{font-size:14px}p,li{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:10px;margin:10px 0 18px;table-layout:auto}th,td{border:1px solid #aab3bc;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#eef1f4}thead{display:table-header-group}tr{break-inside:avoid}a{color:#164b78;overflow-wrap:anywhere}button{font:inherit;padding:8px 12px;margin:0 8px 8px 0}code{overflow-wrap:anywhere;font-size:11px}.toolbar{border-bottom:1px solid #c5cbd2;margin-bottom:15px;padding-bottom:8px}.toolbar button:first-child{background:#096a70;color:white;border:0;border-radius:6px;font-weight:650}.toolbar p{font-size:12px;color:#526574}.report-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:16px 0}.report-metrics div{padding:10px;border-left:3px solid #096a70;background:#f1f6f7;break-inside:avoid}.report-metrics small,.report-metrics strong{display:block}.report-metrics strong{font-size:15px;margin-top:4px}@media print{body{margin:0;padding:0;max-width:none}.toolbar{display:none}a{color:#182433;text-decoration:none}h2,h3{break-after:avoid}}";
   const body=doc.body,toolbar=add(doc,body,"div");toolbar.className="toolbar";
   const print=button(doc,toolbar,"Imprimir / salvar PDF",()=>pop.print());print.disabled=true;
   let verifiedDigest="",keepForCase=null;
   const pdfStatus=add(doc,toolbar,"p","Preparando o anexo de integridade…");pdfStatus.setAttribute("role","status");
   const pdfButton=button(doc,toolbar,"Baixar PDF formatado",()=>{
    if(!verifiedDigest)return;
    try{const r=PortalPDF.build(p,verifiedDigest);const url=URL.createObjectURL(new Blob([r.bytes],{type:"application/pdf"}));const a=doc.createElement("a");a.href=url;a.download=`transparencia-${p.municipalityId}-${p.generatedAt.slice(0,10)}.pdf`;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);pdfStatus.textContent="PDF gerado: "+r.pages+" página(s), A4 "+(r.landscape?"paisagem":"retrato")+". O anexo JSON preserva os dados originais."}catch(e){pdfStatus.textContent="PDF direto indisponível: "+e.message+" Use a opção de impressão ou o CSV."}
   });pdfButton.disabled=true;toolbar.prepend(pdfButton);
   const save=button(doc,toolbar,"Baixar anexo JSON",()=>{const url=URL.createObjectURL(new Blob([json],{type:"application/json;charset=utf-8"}));const a=doc.createElement("a");a.href=url;a.download=`transparencia-${p.municipalityId}-${p.generatedAt.slice(0,10)}.json`;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)});
   save.disabled=true;
   if(structured&&structured.scope!=="Caderno de investigação"){
    const keep=keepForCase=button(doc,toolbar,"Guardar relatório no caderno",async()=>{keep.disabled=true;try{
     const payload=researchReportPayload(p,verifiedDigest);
     const message=await saveResearchFinding(payload);pdfStatus.textContent=message;
    }catch(e){pdfStatus.textContent="Não guardado: "+e.message}finally{keep.disabled=false}});keep.disabled=true;keep.dataset.caseReportSave="";
   }

   add(doc,body,"h1","Transparência SP | Relatório documental");
   add(doc,body,"p",p.municipality+" — "+p.scope+" · versão "+p.portalVersion);
   add(doc,body,"p","Gerado em: "+new Date(p.generatedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+" | UTC: "+p.generatedAt);
   if(p.metrics.length){const cards=add(doc,body,"div");cards.className="report-metrics";for(const m of p.metrics){const box=add(doc,cards,"div");add(doc,box,"small",m.label);add(doc,box,"strong",m.value)}}
   add(doc,body,"h2","Parâmetros e escopo");
   for(const [k,v] of Object.entries(p.globalFilters))add(doc,body,"p",k+": "+v);
   if(p.controls.length){add(doc,body,"h3","Controles exibidos na seção");for(const x of p.controls)add(doc,body,"p",x.label+": "+x.value)}
   if(p.charts.length){add(doc,body,"h2","Gráficos de pagamentos");for(const c of p.charts){add(doc,body,"h3",c.title);const chart=add(doc,body,"div");chart.style.cssText="margin:8px 0 16px;break-inside:avoid";const max=Math.max(1,...c.rows.map(r=>Math.abs(r.value||0))),mixed=c.rows.some(r=>r.value<0);for(const r of c.rows){const row=add(doc,chart,"div");row.style.cssText="display:grid;grid-template-columns:minmax(90px,2fr) minmax(64px,3fr) minmax(100px,1fr);align-items:center;gap:8px;margin:5px 0;font-size:11px";add(doc,row,"span",r.label).style.overflowWrap="anywhere";const track=add(doc,row,"div");track.style.cssText="height:12px;background:#edf2f3;position:relative";if(r.value!==null){const bar=add(doc,track,"div");const portion=Math.abs(r.value)/max*(mixed?50:100);bar.style.cssText="position:absolute;top:0;bottom:0;width:"+portion+"%;left:"+(mixed?(r.value<0?50-portion:50):0)+"%;background:"+(r.value<0?"#ba6b37":"#096a70")}add(doc,row,"strong",r.value===null?"Indisponível":brl(r.value)).style.textAlign="right"}}}
   add(doc,body,"h2","Metodologia e limitações");const ul=add(doc,body,"ul");for(const n of p.notes)add(doc,ul,"li",n);
   add(doc,body,"h2","Conteúdo da consulta");for(const n of p.lines)add(doc,body,"p",n);
   for(const t of p.tables){add(doc,body,"h3",t.caption);const table=add(doc,body,"table"),thead=add(doc,table,"thead"),tbody=add(doc,table,"tbody");let dataSeen=false;
    for(const r of t.rows){if(!r.header)dataSeen=true;const tr=add(doc,r.header&&!dataSeen?thead:tbody,"tr");for(const c of r.cells){const cell=add(doc,tr,r.header?"th":"td",c.text);cell.colSpan=Math.max(1,Math.min(100,c.span))}}
   }
   add(doc,body,"h2","Fontes e referências");for(const s of p.sources){const li=add(doc,body,"p"),a=add(doc,li,"a",s);a.href=s;a.target="_blank";a.rel="noopener noreferrer"}
   add(doc,body,"h2","Integridade do anexo");const digest=add(doc,body,"code","Calculando SHA-256…");
   try{const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");digest.textContent="SHA-256 (JSON): "+hash;verifiedDigest=hash;pdfButton.disabled=false;if(keepForCase)keepForCase.disabled=false;pdfStatus.textContent="PDF direto com paginação e layout A4 automático. O conteúdo original está disponível no JSON."}
   catch(e){digest.textContent="SHA-256 indisponível neste navegador. Não foi possível verificar a integridade do anexo.";pdfStatus.textContent="PDF direto requer o hash do anexo. Utilize a impressão."}
   print.disabled=false;save.disabled=false;reportMessage("Relatório gerado em uma nova aba.",target);
  }catch(e){const msg="Não foi possível gerar o relatório: "+e.message;reportMessage(msg,target);if(pop&&!pop.closed)pop.document.body.textContent=msg}
 }
 openDocumentaryReport=openReport;
 launch.onclick=()=>{if($("#ano").disabled||$("#crossSec form button[type=submit]")?.disabled&&tab==="cruzar"||$("#pncpSec form button[type=submit]")?.disabled&&tab==="pncp"){alert("Aguarde o término da consulta antes de gerar o relatório.");return}const target=document.getElementById(sectionByTab[tab]);if(!target||target.hidden){alert("Abra uma seção do painel antes de gerar o relatório.");return}if(["despesas","receitas","gastos"].includes(tab)){clearTimeout(searchTimer);render()}openReport(target,document.querySelector("nav button.active")?.textContent||tab)};
 const original=showPaymentDetails;
 showPaymentDetails=function(key){original.apply(this,arguments);const body=document.querySelector("#paymentDetailBody .payment-detail");if(!body)return;const holder=document.createElement("div");holder.className="report-dossier-tools";body.prepend(holder);button(document,holder,"Gerar relatório da ficha",()=>openReport(body,"Ficha do credor: "+clean(document.querySelector("#paymentDetailTitle")?.textContent),true))};
})(function(s){return String(s??"").replace(/\r\n?/g,"\n").trim()},function(raw){
 const s=String(raw??"").trim();
 if(!/^https:\/\/(?:[a-z0-9-]+\.)*(?:gov\.br|github\.com|github\.io|brasilapi\.com\.br)(?:\/|$)/i.test(s))return null;
 return s;
},function(p){
 if(p.schema!==1||!p.generatedAt||!p.municipality||!Array.isArray(p.tables)||!Array.isArray(p.sources))throw Error("Relatório inválido.");
 return JSON.stringify(p,null,2)+"\n";
});

/* Local deterministic natural-language query assistant */
(function(normalize,interpret,compute){
 const host=document.getElementById("askSec");if(!host)return;
 const form=host.querySelector("form"),input=host.querySelector("[name=question]"),status=host.querySelector("[data-ask-status]"),out=host.querySelector("[data-ask-out]");
 const add=(tag,text,parent)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);parent.append(e);return e};
 const money=c=>c===null?"Sem total verificável":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
 input.addEventListener("input",()=>{out.replaceChildren();status.textContent="Pergunta alterada. Consulte novamente."});
 host.querySelectorAll("[data-question]").forEach(b=>b.onclick=()=>{input.value=b.dataset.question;input.dispatchEvent(new Event("input"));input.focus()});
 form.onsubmit=e=>{
  e.preventDefault();out.replaceChildren();
  try{
   if(!db||!Array.isArray(db.despesas)||!Array.isArray(db.receitas))throw Error("Base ainda não carregada.");
   const p=interpret(input.value,normalize,new Date().getFullYear());
   const r=compute(p,p.kind==="pago"?db.despesas:db.receitas,normalize);
   status.textContent="Consulta calculada localmente em "+new Date().toLocaleString("pt-BR")+".";
   add("h3",p.kind==="receita"?"Receita registrada":"Despesas efetivamente pagas — registros Valor Pago",out);
   add("p","Município: "+CITY.nome+" · Órgão: "+p.org+" · Exercícios: "+p.start+"–"+p.end+". Valores nominais, sem correção monetária.",out);
   add("p","Pergunta: "+input.value,out);
   if(p.needle)add("p","Filtro: nome do credor contém “"+p.needle+"” (sem distinguir acentos e maiúsculas). Nomes semelhantes podem corresponder a pessoas jurídicas distintas.",out);
   if(p.heuristic)add("p","Aproximação por nome do credor: POSTO, COMBUSTÍVEL, COMBUSTÍVEIS, GASOLINA ou DIESEL. Não comprova compra de combustível e pode incluir outros gastos ou omitir fornecedores. A base não fornece objeto de cada despesa.",out);
   const wrap=add("div",null,out);wrap.style.overflowX="auto";const t=add("table",null,wrap),h=add("thead",null,t),tr=add("tr",null,h);
   for(const k of ["Exercício","Competências com registros na base/órgão","Registros encontrados","Total nominal","Fonte"])add("th",k,tr).scope="col";
   const body=add("tbody",null,t);
   for(const x of r){const tr=add("tr",null,body);add("td",x.year,tr);add("td",x.months.length?`${x.months.length}/12 (${x.months.map(v=>String(v).padStart(2,"0")).join(", ")})`:"Nenhuma carregada",tr);add("td",x.matches,tr);add("td",x.invalid?"Valor inválido em "+x.invalid+" registro(s)":money(x.cents),tr);
    const cell=add("td",null,tr),link=add("a","TCESP — "+x.year,cell);link.href=p.kind==="pago"?tceExpenseUrl(x.year):`https://transparencia.tce.sp.gov.br/municipio/${CITY.apiSlug}/${x.year}/receitas`;link.target="_blank";link.rel="noopener noreferrer";
   }
   const total=r.reduce((v,x)=>v+(x.cents??0),0);
   if(r.every(x=>x.cents!==null)&&Number.isSafeInteger(total))add("p","Soma dos registros encontrados nos exercícios consultados: "+money(total)+".",out);
   else add("p","Total geral não exibido: há exercícios sem registros correspondentes ou com valores não verificáveis.",out);
   if((p.needle||p.heuristic)&&p.kind==="pago"){const names=[...new Set(r.flatMap(x=>x.creditors))];if(names.length){add("h4","Nomes de credores incluídos no recorte",out);const list=add("ul",null,out);for(const name of names.slice(0,100))add("li",name,list);if(names.length>100)add("p",`${names.length-100} nomes adicionais não exibidos.`,out)}}
   add("p","Metodologia: a consulta utiliza exclusivamente registros disponíveis no navegador, inclusive eventuais importações locais; não carrega novos exercícios automaticamente. Meses com registros não certificam completude. Se faltarem anos, carregue-os pelo seletor principal e consulte novamente. Nenhum registro encontrado não equivale a gasto zero. Os filtros globais de mês, órgão e busca não são aplicados a este módulo.",out);
   add("p","Não há modelo generativo, avaliação de legalidade, inferência de fraude, acesso às demais bases ou transmissão da pergunta a serviços externos.",out);
  }catch(err){status.textContent=err.message;out.replaceChildren()}
 };
})(function(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim().replace(/\s+/g," ")},function(question,normalize,maxYear){
 const raw=String(question??"").trim();if(!raw||raw.length>240)throw Error("Digite uma pergunta de até 240 caracteres.");
 const m=/\s+(?:em\s+(\d{4})|(?:entre\s+(\d{4})\s+e\s+(\d{4})|de\s+(\d{4})\s+a\s+(\d{4})))\s*\??$/i.exec(raw);
 if(!m)throw Error("Informe o período no final da pergunta: em 2025, entre 2020 e 2025, ou de 2020 a 2025.");
 const start=Number(m[1]||m[2]||m[4]),end=Number(m[1]||m[3]||m[5]);
 if(start<1900||end>maxYear||end<start||end-start>19)throw Error("Período inválido ou superior a 20 exercícios.");
 const body=raw.slice(0,m.index).trim(),s=normalize(body);
 let kind,org="Todos",needle=null,heuristic=false;
 if(/^(QUAL FOI A RECEITA(?: TOTAL)?|QUANTO O MUNICIPIO ARRECADOU|QUAL O TOTAL DE RECEITAS)$/.test(s))kind="receita";
 else {
  const r=/^(?:QUANTO (?:A PREFEITURA|A CAMARA|O MUNICIPIO) (?:GASTOU|PAGOU)|QUANTO FOI PAGO|QUAL O TOTAL PAGO|QUAL A DESPESA PAGA)(?: (.*))?$/.exec(s);
  if(!r)throw Error("Pergunta não reconhecida. Use um dos exemplos; não há interpretação livre nesta versão.");
  kind="pago";if(s.startsWith("QUANTO A PREFEITURA"))org="Prefeitura";else if(s.startsWith("QUANTO A CAMARA"))org="Câmara";
  if(r[1]){
   const q=/(?:\s)(?:a|ao|para)\s+["“]([^"”]+)["”]\s*$/i.exec(body);
   if(q&&/^(?:A|AO|PARA) ["“]/.test(r[1])){needle=normalize(q[1]);if(!needle||needle.length<3)throw Error("Informe pelo menos três caracteres do nome do credor.")}
   else if(/^COM COMBUSTIVEIS$/.test(r[1])){heuristic=true}
   else throw Error("Filtro não reconhecido. Para pesquisar um credor, coloque o nome entre aspas.");
  }
 }
 return {kind,org,needle,heuristic,start,end};
},function(plan,rows,normalize){
 const matchesOrg=r=>plan.org==="Todos"||normalize(r.orgao).includes(plan.org==="Prefeitura"?"PREFEITURA":"CAMARA");
 const result=[];
 for(let y=plan.start;y<=plan.end;y++){
  const base=rows.filter(r=>Number(r.ano)===y&&matchesOrg(r));
  const monthSet=xs=>[...new Set(xs.map(r=>Number(r.mesNum)).filter(m=>Number.isInteger(m)&&m>=1&&m<=12))].sort((a,b)=>a-b);
  const scope=plan.kind==="pago"?base.filter(r=>r.evento==="Valor Pago"):base;
  const filtered=scope.filter(r=>(!plan.needle||normalize(r.fornecedor).includes(plan.needle))&&(!plan.heuristic||/\b(?:POSTO|COMBUSTIVEIS?|GASOLINA|DIESEL)\b/.test(normalize(r.fornecedor))));
  let total=0,invalid=0;
  for(const r of filtered){const v=r.valor,number=Number(v),cents=Math.round(number*100);if(v==null||String(v).trim()===""||!Number.isFinite(number)||!Number.isSafeInteger(cents)||!Number.isSafeInteger(total+cents)||Math.abs(number*100-cents)>0.001){invalid++;continue}total+=cents}
  result.push({year:y,months:monthSet(base),matches:filtered.length,invalid,cents:filtered.length&&!invalid?total:null,creditors:plan.kind==="pago"?[...new Set(filtered.map(r=>String(r.fornecedor||"Não informado")))].sort((a,b)=>a.localeCompare(b,"pt-BR")):[]});
 }
 return result;
});

/* Operational consolidation and public data availability */
(function(){
 const nav=document.querySelector("#municipalMain nav");if(!nav)return;
 const host=document.getElementById("qualitySec"),state=host.querySelector("[data-quality-status]"),out=host.querySelector("[data-quality-out]"),check=host.querySelector("[data-quality-check]");
 const add=(tag,v,p)=>{const e=document.createElement(tag);e.textContent=v==null?"":String(v);p.append(e);return e};
 const menu=document.getElementById("moduleSelect");for(const b of nav.querySelectorAll("button[data-tab]")){const opt=add("option",b.textContent,menu);opt.value=b.dataset.tab}
 menu.onchange=()=>{const selected=[...nav.querySelectorAll("button[data-tab]")].find(b=>b.dataset.tab===menu.value);if(selected)selected.click()};
 const sync=()=>{menu.value=tab;for(const b of nav.querySelectorAll("button[data-tab]")){if(b.dataset.tab===tab)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}};
 const renderOriginal=render;render=function(){renderOriginal.apply(this,arguments);sync();if(tab==="qualidade")drawLocal()};
 function drawLocal(){
  const el=host.querySelector("[data-quality-local]");el.replaceChildren();if(!db)return;
  const ys=[...new Set([...db.despesas,...db.receitas].map(r=>Number(r.ano)))].filter(Number.isInteger).sort((a,b)=>b-a);
  const t=add("table",null,el),h=add("thead",null,t),tr=add("tr",null,h);
  for(const x of ["Exercício","Receitas — meses c/ registros","Despesas — meses c/ registros","Meses em ambos"])add("th",x,tr).scope="col";
  const body=add("tbody",null,t);
  for(const y of ys){const d=coverage(y,"despesas"),r=coverage(y,"receitas"),tr=add("tr",null,body);for(const v of [y,r.length+"/12",d.length+"/12",d.filter(m=>r.includes(m)).length+"/12"])add("td",v,tr)}
  add("p","Manifesto público TCESP: "+(publication?("carregado — "+(publication.checkedAt||"data não informada")):"não disponível nesta sessão")+". Importações locais podem modificar os resultados.",el);
 }
 async function probe(path,validator){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
  try{const r=await fetch(path,{cache:"no-store",signal:c.signal});if(r.status===404)return "Ainda sem arquivo publicado";if(!r.ok)return "HTTP "+r.status;const d=await r.json();return validator(d)?"Arquivo disponível, estrutura básica reconhecida · "+(d.extracted_at||d.checkedAt||"data não informada"):"Arquivo disponível, estrutura não reconhecida"}catch(e){return "Consulta indisponível"}finally{clearTimeout(timer)}
 }
 check.onclick=async()=>{
  if(check.disabled)return;check.disabled=true;state.textContent="Verificando arquivos públicos…";out.replaceChildren();
  const city=window.TCESP_CITY.id,hash=d=>/^[a-f0-9]{64}$/.test(d.archive_sha256||"")&&Number.isFinite(Date.parse(d.extracted_at));
  const result=await Promise.all([probe("updates/"+city+"/manifest.json",d=>d.schema===1&&d.municipio===city&&!!d.months),probe("updates/eleitoral-2024.json",d=>d.schema===1&&d.year===2024&&hash(d)&&d.cities?.[city]?.count>0),probe("updates/emendas.json",d=>d.schema===1&&hash(d)&&Array.isArray(d.cities?.[city])),loadIbgeSnapshot().then(d=>{const c=d.cities?.[city],i=d.ipca;return "População: "+(c?.population?Object.keys(c.population).length+" exercícios · "+(c.extractedAt||"data não informada")+(c.partial?" (extração parcial)":""):"indisponível")+"; IPCA: "+(i?.series?Object.keys(i.series).length+" competências · "+(i.extractedAt||"data não informada"):"indisponível")}).catch(()=>"Fotografia indisponível"),loadPncpSnapshot().then(d=>{const p=Object.values(d.partitions);return p.length+" partições publicadas · "+p.reduce((n,x)=>n+(Number.isInteger(x.count)?x.count:0),0)+" registros · "+Object.keys(d.failures||{}).length+" falhas registradas · última verificação "+(d.checkedAt||"não informada")}).catch(()=>"Fotografia indisponível"),loadPncpSnapshot("compras").then(d=>{const p=Object.values(d.partitions);return p.length+" partições publicadas · "+p.reduce((n,x)=>n+(Number.isInteger(x.count)?x.count:0),0)+" registros · "+Object.keys(d.failures||{}).length+" falhas registradas · última verificação "+(d.checkedAt||"não informada")}).catch(()=>"Fotografia indisponível")]);
  for(const [i,label] of ["TCESP — manifesto","TSE — despesas eleitorais","CGU — emendas","IBGE — fotografia de séries","PNCP — fotografia de editais e contratos","Compras.gov.br — fotografia complementar de editais"].entries())add("p",label+": "+result[i],out);
  state.textContent="Verificação de disponibilidade em "+new Date().toLocaleString("pt-BR")+". Não é auditoria de conteúdo.";
  check.disabled=false;
 };
 nav.querySelector('[data-tab="qualidade"]')?.addEventListener("click",()=>{if(!out.children.length)check.click()});
 if(location.hash==="#qualidade")check.click();
 const batch=document.getElementById("batchYears"),start=document.getElementById("batchStart"),end=document.getElementById("batchEnd"),batchStatus=document.getElementById("batchStatus");
 const now=new Date().getFullYear();start.value=String(now-4);end.value=String(now);start.max=end.max=String(now);
 batch.onclick=async()=>{
  const first=Number(start.value),last=Number(end.value);if(!Number.isInteger(first)||!Number.isInteger(last)||first<1900||last>now||first>last||last-first>9){batchStatus.textContent="Informe até dez exercícios válidos.";return}
  const locks=["ano","yearBtn","apiBtn","restore","resetBtn","batchYears"].map(id=>document.getElementById(id)).filter(Boolean);
  if(!db||localBusy||document.getElementById("ano").disabled){batchStatus.textContent="Aguarde a consulta em curso.";return}
  localBusy=true;const before=locks.map(e=>e.disabled);locks.forEach(e=>e.disabled=true);
  const failures=[];
  try{for(let y=first;y<=last;y++){batchStatus.textContent="Carregando bases publicadas do exercício "+y+"…";try{await ensureYearLoaded(y);if(!coverage(y,"despesas").length&&!coverage(y,"receitas").length)failures.push(y)}catch(e){failures.push(y)}}render();batchStatus.textContent="Carga de bases publicadas concluída. "+(failures.length?"Sem registros carregados: "+failures.join(", ")+". ":"")+"Consulte a cobertura por mês; não houve consulta direta à API mensal TCESP."}
  finally{localBusy=false;locks.forEach((e,i)=>e.disabled=before[i])}
 };
 sync();
})();

/* Visual workspace and context-specific presentation */
(function(){
 const nav=document.querySelector("#municipalMain nav");if(!nav)return;
 const headings={caderno:["Análise e controle","Caderno de investigação","Reúna achados, fontes e verificações em casos privados neste dispositivo."],valor:["Finanças municipais","Buscar por valor","Encontre despesas ou contratos mesmo sem saber quem recebeu."],painel:["Finanças municipais","Visão geral","Acompanhe receitas, despesas e indicadores do município."],despesas:["Finanças municipais","Despesas","Explore os lançamentos, empenhos e pagamentos do recorte selecionado."],receitas:["Finanças municipais","Receitas","Consulte as receitas arrecadadas e suas origens."],gastos:["Finanças municipais","Fornecedores e gastos","Abra a ficha de um credor para consultar seu histórico."],diarias:["Finanças municipais","Pagamentos eventuais","Consulte a triagem de lançamentos e seus documentos de origem."],folha:["Finanças municipais","Folha de pagamento","Consulte remunerações publicadas, compare competências e rastreie históricos nominais."],auditoria:["Análise e controle","Sinais de auditoria","Pontos de conferência documental, não conclusões de irregularidade."],comparar:["Análise e controle","Comparação histórica","Compare exercícios, inflação e indicadores por habitante."],precos:["Análise e controle","Observatório de preços","Compare referências documentadas de itens homologados."],cruzar:["Análise e controle","Cruzamento de fornecedores","Compare registros de pagamento por CNPJ entre municípios."],pergunte:["Análise e controle","Pergunte ao portal","Faça consultas por linguagem natural aos dados TCESP carregados."],pncp:["Bases complementares","Licitações e contratos","Consulte editais, avisos e contratos na fonte oficial."],emendas:["Bases complementares","Emendas parlamentares","Consulte a execução federal por local de destinação."],eleitoral:["Bases complementares","Contas eleitorais","Acesse informações declaradas à Justiça Eleitoral."],qualidade:["Informação e dados","Situação das bases","Verifique a cobertura e a disponibilidade das fontes."],entenda:["Informação e dados","Entenda os dados","Conheça a metodologia e os limites de interpretação."]};
 const own=new Set(["folha","caderno","valor","cruzar","precos","pncp","emendas","eleitoral","pergunte","qualidade","entenda"]);
 const title=document.getElementById("workspaceTitle"),group=document.getElementById("sectionCategory"),description=document.getElementById("workspaceDescription"),summary=document.getElementById("financialSummary"),context=document.getElementById("externalContext");
 const update=()=>{const info=headings[tab]||headings.painel;group.textContent=info[0];title.textContent=info[1];description.textContent=info[2];summary.hidden=own.has(tab);if(tab==="folha")$("#analysisScope").hidden=true;$("#coverageNotice").hidden=own.has(tab);context.hidden=!own.has(tab);for(const card of document.querySelectorAll("#cards .metric")){const l=card.querySelector("small")?.textContent;card.classList.toggle("metric-primary",["Receita","Pago","Empenho líquido"].includes(l))}};
 const old=render;render=function(){old.apply(this,arguments);update()};
 document.getElementById("quickReport").onclick=()=>document.getElementById("reportBtn").click();
 update();
})();

/* Cross-municipal supplier lookup */
(function(){
 const host=document.getElementById("crossSec");if(!host)return;
 const form=host.querySelector("form"),status=host.querySelector("[data-cross-status]"),out=host.querySelector("[data-cross-out]"),choices=host.querySelector("[data-cross-cities]"),yr=form.elements.year,cnpj=form.elements.cnpj,button=form.querySelector("button[type=submit]"),start=form.elements.start,end=form.elements.end;
 const add=(tag,v,p)=>{const e=document.createElement(tag);if(v!=null)e.textContent=String(v);p.append(e);return e};
 const cities=[...window.TCESP_CITIES].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));for(const c of cities){const label=add("label",null,choices),input=add("input",null,label);input.type="checkbox";input.name="city";input.value=c.id;input.checked=c.id===CITY.id||c.id==="sao-jose-do-rio-preto"||CITY.id==="sao-jose-do-rio-preto"&&c.id==="mendonca";label.append(document.createTextNode(c.nome))}
 const now=new Date();for(let y=now.getFullYear();y>=2024;y--)yr.add(new Option(String(y),String(y)));
 for(let m=1;m<=12;m++){start.add(new Option(String(m).padStart(2,"0"),String(m)));end.add(new Option(String(m).padStart(2,"0"),String(m)))}end.value=String(now.getMonth()+1);yr.onchange=()=>{end.value=String(+yr.value===now.getFullYear()?now.getMonth()+1:12)};
 const get=async(url,binary=false)=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const r=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});if(!r.ok)throw Error("HTTP "+r.status);return binary?await r.arrayBuffer():await r.json()}finally{clearTimeout(timer)}};
 const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
 const br=c=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(c/100);
 const reportTable=(caption,head,rows)=>({caption,rows:[head,...rows].map((row,i)=>({header:i===0,cells:row.map(text=>({text:String(text??"—"),span:1}))}))});
 function crossReport(target,scope,params,metrics,charts,tables,sources,evidence,notes,lines=[]){
  const payload={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:"Municípios comparados",municipalityId:"cruzamento-fornecedores",scope,portal:"https://transparencia-sp.github.io/",globalFilters:params,controls:[],metrics,charts,tables,sources:[...new Set(sources)],evidence,lines,notes:[...notes,"Relatório documental independente; não é certidão, assinatura digital, conclusão de auditoria ou prova de irregularidade.","O SHA-256 identifica os bytes UTF-8 deste anexo JSON. Os hashes de origem documentam os arquivos analisados; não certificam a autenticidade externa."]};
  openDocumentaryReport?.(target,scope,true,payload)
 }
 function renderReportTable(parent,model,attribute){
  const wrap=add("div",null,parent);wrap.style.overflowX="auto";const t=add("table",null,wrap);if(attribute)t.setAttribute(attribute,"");const head=add("thead",null,t),body=add("tbody",null,t);
  for(const row of model.rows){const tr=add("tr",null,row.header?head:body);for(const c of row.cells)add(row.header?"th":"td",c.text,tr)}
  return t
 }
 const amendmentCross=(function(){
 const box=host.querySelector("[data-cross-emendas]"),info=box.querySelector("[data-cross-em-status]"),output=box.querySelector("[data-cross-em-out]"),period=box.querySelector("[name=emPeriod]"),scope=box.querySelector("[name=emScope]"),loadButton=box.querySelector("[data-cross-em-load]");
 let context=null,snapshot=null,request=0;
 function render(){
  output.replaceChildren();if(!snapshot||!context)return;
  const {selected,year}=context,ids=selected.map(c=>c.id),y=period.value==="all"?null:year,min=scope.value==="all"?ids.length:2;
  try{
   const r=TCESPData.commonAmendmentAuthors(snapshot,ids,y,min);
   info.textContent="CGU · "+(y===null?"todos os anos disponíveis":"ano da emenda "+y)+" · extração "+new Date(snapshot.extracted_at).toLocaleString("pt-BR")+" · "+r.authors.length+" autor(es) comum(ns) localizado(s).";
   add("p","Municípios: "+selected.map(c=>c.nome).join(" · ")+". Ano de proposição da emenda, não ano ou mês do pagamento federal. Os filtros mensais e de órgão do TCESP não se aplicam à CGU.",output);
   const wrap=add("div",null,output);wrap.style.overflowX="auto";const table=add("table",null,wrap),tr=add("tr",null,add("thead",null,table));
   for(const k of ["Autor registrado (SIAFI)","Municípios com registro",...selected.map(c=>c.nome)])add("th",k,tr);
   const body=add("tbody",null,table);
   for(const a of r.authors){const row=add("tr",null,body);row.dataset.amendmentAuthor=a.authorCode;add("td",a.author+" · "+a.authorCode,row);add("td",Object.keys(a.byCity).length+"/"+ids.length,row);for(const id of ids){const g=a.byCity[id],cell=add("td",null,row);if(!g){cell.textContent="Não localizado";continue}add("strong","Pago: "+br(g.paid),cell);add("div","Empenhado: "+br(g.emp),cell);add("div","Liquidado: "+br(g.liq),cell);add("div","Restos pagos: "+br(g.rp),cell);add("small",g.codes.size+" código(s) de emenda",cell)}}
   if(!r.authors.length)add("p","Nenhum autor comum localizado no recorte validado. Isso não demonstra inexistência de emendas ou de autores comuns.",output);
   for(const a of r.authors){const detail=add("details",null,output);add("summary","Registros por município — "+a.author+" ("+a.authorCode+")",detail);for(const c of selected){const g=a.byCity[c.id];if(!g)continue;add("h4",c.nome,detail);const sw=add("div",null,detail);sw.style.overflowX="auto";const t=add("table",null,sw),h=add("tr",null,add("thead",null,t));for(const k of ["Ano","Código","Tipo","Ação orçamentária","Empenhado","Liquidado","Pago","Restos pagos"])add("th",k,h);const bd=add("tbody",null,t);for(const x of g.rows){const tr=add("tr",null,bd);for(const v of [x.year,x.code,x.kind,x.action,br(x.emp),br(x.liq),br(x.paid),br(x.rp)])add("td",v,tr)}}}
   add("h4","Cobertura e ressalvas da base federal",output);
   for(const q of r.coverage){const c=selected.find(c=>c.id===q.id);add("p",c.nome+": "+q.included+" linha(s) de emenda individual no recorte; "+q.excluded+" linha(s) segregada(s) por identificação inconsistente em todos os anos da base."+ (q.excluded?" Valores segregados (todos os anos): empenhado "+br(q.excludedValues.emp)+"; liquidado "+br(q.excludedValues.liq)+"; pago "+br(q.excludedValues.paid)+"; restos pagos "+br(q.excludedValues.rp)+".":""),output)}
   add("p","Agrupamento por código do autor SIAFI e nome registrado (sem distinguir maiúsculas e espaços repetidos). Somente emendas individuais com identificação validada. Bancadas, comissões, relator e apoiadores não são atribuídos a pessoas. Valores da CGU referem-se ao município de destinação; não comprovam recebimento pela prefeitura. A coincidência de localidade não estabelece vínculo entre parlamentar, fornecedor ou pagamento municipal, nem origem dos recursos. Não somar valores federais e municipais.",output);
   const a=add("a","Consultar dados oficiais da CGU",output);a.href="https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares";a.target="_blank";a.rel="noopener noreferrer";
   const h=add("p","SHA-256 do ZIP original: "+snapshot.archive_sha256,output);h.style.overflowWrap="anywhere";
  }catch(e){info.textContent="Quadro CGU indisponível: "+e.message;output.replaceChildren()}
 }
 async function load(selected,year){const token=++request;context={selected:[...selected],year};snapshot=null;box.hidden=false;output.replaceChildren();info.textContent="Consultando a base federal para os municípios selecionados…";loadButton.disabled=true;try{const d=await get("updates/emendas.json");if(token!==request)return;snapshot=d;render()}catch(e){if(token===request){snapshot=null;info.textContent="Não foi possível consultar a CGU: "+e.message+". Os pagamentos TCESP permanecem independentes."}}finally{if(token===request)loadButton.disabled=false}}
 period.onchange=scope.onchange=render;loadButton.onclick=()=>{if(context)load(context.selected,context.year)};
 return {load,clear(){request++;context=null;snapshot=null;box.hidden=true;output.replaceChildren();loadButton.disabled=false}};
})();
 const syncSupplierName=(function(){
 const field=form.elements.supplierName,list=host.querySelector("[data-supplier-options]"),note=host.querySelector("[data-supplier-status]");
 let catalog=null,pending=null,revision=0,selection=null,timer;
 function clear(){list.replaceChildren();list.hidden=true}
 async function load(){if(catalog)return catalog;if(!pending)pending=get("updates/suppliers.json").then(d=>{if(d.schema!==1||!Array.isArray(d.suppliers)||!d.coverage||typeof d.coverage!=="object"||d.suppliers.some(x=>TCESPData.companyId(x.id)!==x.id||!Array.isArray(x.names)||!x.names.length||!x.names.every(n=>typeof n==="string")||!Array.isArray(x.cities)||x.cities.some(id=>!cities.some(c=>c.id===id))))throw Error("Cadastro inválido");catalog=d;return d}).finally(()=>{pending=null});return pending}
 function select(e){selection=e.id;field.value=e.names[0];cnpj.value=form.elements.mode.value==="root"?e.id.slice(0,8):e.id;invalidateCross();clear();note.textContent="Fornecedor selecionado: "+e.names[0]+" · CNPJ "+e.id+". Escolha o período e os municípios para cruzar.";if(form.elements.mode.value==="exact")discover(e.id)}
 function lookup(){clearTimeout(timer);const token=++revision;clear();if(selection){cnpj.value="";selection=null}const q=field.value.trim();if(TCESPData.supplierNameKey(q).length<3){note.textContent="Digite pelo menos três caracteres do nome ou preencha diretamente o CNPJ.";return}note.textContent="Procurando fornecedores…";timer=setTimeout(async()=>{try{const d=await load();if(token!==revision)return;const found=TCESPData.supplierSearch(d.suppliers,q);note.textContent=found.length?"Selecione o fornecedor abaixo. A lista considera as competências publicadas de "+Object.keys(d.coverage).length+" municípios; cada CNPJ é separado.":"Nenhum nome localizado no cadastro de competências publicadas. Você pode informar o CNPJ diretamente.";for(const e of found){const b=add("button",null,list);b.type="button";b.dataset.supplierId=e.id;b.style.cssText="display:block;text-align:left;width:100%;margin:4px 0;white-space:normal";add("strong",e.names[0]+" — "+e.id,b);add("small"," · "+e.cities.map(id=>cities.find(c=>c.id===id)?.nome||id).join(", "),b);b.onclick=()=>{revision++;select(e)}}list.hidden=!found.length}catch(e){if(token===revision)note.textContent="Cadastro de nomes indisponível. Utilize o CNPJ diretamente: "+e.message}},180)}
 field.addEventListener("input",lookup);field.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();lookup()}if(e.key==="Escape"){revision++;clear()}});
 cnpj.addEventListener("input",()=>{revision++;clear();selection=null;field.value="";note.textContent="Consulta direta pelo CNPJ."});
 const sync=id=>{revision++;clear();selection=null;field.value="";note.textContent="CNPJ preenchido a partir da ficha do fornecedor."};sync.load=load;return sync;
})();
 // Discovery is independent from the comparison; changing identity clears stale results.
 const findLocations=add("button","Onde mais este fornecedor atua?",form);findLocations.type="button";findLocations.dataset.locationsFind="";
 const panel=document.createElement("section");panel.className="supplier-location-panel";panel.dataset.locationsPanel="";panel.hidden=true;form.after(panel);
 let locationToken=0,locationId="";
 function clearLocations(){locationToken++;locationId="";panel.hidden=true;panel.replaceChildren()}
 function externalLink(label,url,parent){const a=add("a",label,parent);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a}
 function compareWith(id,other){
  if(busy)return;form.elements.mode.value="exact";cnpj.value=id;for(const c of choices.querySelectorAll("input"))c.checked=c.value===CITY.id||c.value===other;
  invalidateCross();form.requestSubmit();status.scrollIntoView({block:"center",behavior:"smooth"})
 }
 async function discover(id){
  if(busy)return;
  if(TCESPData.companyId(id)!==id){clearLocations();status.textContent="Para localizar outros municípios, informe o CNPJ completo válido (14 dígitos).";return}
  const token=++locationToken;locationId=id;panel.hidden=false;panel.replaceChildren();
  add("h3","Onde mais este fornecedor atua?",panel);
  add("p","CNPJ "+id+" · Município de origem: "+CITY.nome,panel);
  const catalogStatus=add("p","Consultando o cadastro de fornecedores…",panel);catalogStatus.setAttribute("role","status");
  const catalogResult=add("div",null,panel);
  const separate=add("div",null,panel);separate.className="supplier-location-source";
  add("h4","Ampliar a busca para todo o Estado de São Paulo",separate);
  add("p","Consulta oficial de despesas por CNPJ, inclusive cidades que ainda não integram o portal. Empenhos e pagamentos são diferentes de contratos. A cobertura depende dos filtros e do que o TCESP publicou.",separate);
  const query=new URLSearchParams({nr_identificador_despesa:id,exercicio:"All",mes:"All",evento:"All",municipio:""});
  const source="https://transparencia.tce.sp.gov.br/despesas-fornecedor?"+query;
  const allCsv="https://transparencia.tce.sp.gov.br/despesas-fornecedor/csv?"+new URLSearchParams({...Object.fromEntries(query),page:"",_format:"csv"});
  const snapshotControls=add("div",null,separate);snapshotControls.className="report-dossier-tools";
  const snapshotLabel=add("label","Fotografia estadual publicada ",snapshotControls),snapshotYear=add("select",null,snapshotLabel);snapshotYear.disabled=true;snapshotYear.dataset.statewideYear="";
  const snapshotLoad=add("button","Carregar fotografia",snapshotControls);snapshotLoad.type="button";snapshotLoad.disabled=true;snapshotLoad.dataset.statewideLoad="";
  const snapshotStatus=add("p","Verificando cobertura estadual publicada…",separate);snapshotStatus.setAttribute("role","status");snapshotStatus.dataset.statewideStatus="";
  add("p","O catálogo estadual é atualizado em lotes com prioridade para CNPJs presentes em mais municípios da nossa base. Só os exercícios efetivamente extraídos são comparáveis; não é uma base integral de São Paulo.",separate);
  const links=add("div",null,separate);links.className="report-dossier-tools";
  externalLink("Abrir consulta oficial por CNPJ",source,links);
  const auto=add("button","Tentar importar dados estaduais automaticamente",links);auto.type="button";auto.dataset.locationsAuto="";
  add("p","Alternativa: na consulta oficial, escolha os filtros (deixe município em branco), baixe o CSV e importe-o abaixo. O TCESP limita a exportação a 10 mil linhas. Nenhum arquivo é enviado ao portal.",separate);
  const label=add("label","Importar CSV do TCESP ",separate);const file=add("input",null,label);file.type="file";file.accept=".csv,text/csv";file.dataset.locationsFile="";
  const csvStatus=add("p","Nenhum CSV consultado.",separate);csvStatus.setAttribute("role","status");
  const csvOut=add("div",null,separate);let csvRevision=0;
  async function consume(bytes,origin,revision){
   if(bytes.byteLength>15000000)throw Error("Arquivo maior que 15 MB");
   let text;try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes)}catch{text=new TextDecoder("windows-1252").decode(bytes)}
   const rows=TCESPData.supplierCsv(text,id),sha=await hash(bytes);if(token!==locationToken||revision!==csvRevision)return;
   showStatewideRows(rows,sha,origin,revision,source,{})
  }
  function showStatewideRows(rows,sha,origin,revision,sourceRef,provenanceInfo){
   if(token!==locationToken||revision!==csvRevision)return;
   const groups=TCESPData.supplierCsvSummary(rows);
   csvOut.replaceChildren();csvStatus.textContent=origin+" · "+rows.length.toLocaleString("pt-BR")+" lançamentos · "+groups.length+" município(s) no arquivo."+(rows.length>=10000?" Atenção: limite de exportação atingido; subdivida por exercício ou evento.":"")+" O arquivo pode conter filtros ou lacunas; ausência não significa zero.";
   if(!rows.length)return;
   const filter=add("div",null,csvOut);filter.className="report-dossier-tools";
   const yearLabel=add("label","Exercício ",filter),year=add("select",null,yearLabel);for(const y of [...new Set(rows.map(r=>r.year))].sort((a,b)=>b-a))year.add(new Option(String(y),String(y)));
   if([...year.options].some(o=>o.value===yr.value))year.value=yr.value;
   const searchLabel=add("label"," Buscar cidade ",filter),search=add("input",null,searchLabel);search.type="search";search.placeholder="Nome do município";search.dataset.locationsSearch="";search.maxLength=100;
   const sortLabel=add("label"," Ordenar por ",filter),sort=add("select",null,sortLabel);sort.dataset.locationsSort="";
   for(const [v,l] of [["paid","Maior valor pago líquido"],["positive","Mais pagamentos positivos"],["name","Município (A–Z)"],["records","Mais lançamentos"]])sort.add(new Option(l,v));
   const selected=new Set(),originKey=TCESPData.supplierNameKey(CITY.nome),body=add("div",null,csvOut),comparison=add("div",null,csvOut);comparison.dataset.locationsCompare="";
   const fmt=x=>x===null?"Sem pagamento no arquivo":br(x),fmtCell=c=>c===null?"Não localizado":c.paid===null?"Sem evento de pagamento":br(c.paid);
   const initial=()=>{selected.clear();if(TCESPData.supplierCsvSummary(rows,+year.value).some(g=>g.key===originKey))selected.add(originKey)};
   function draw(){
    const list=TCESPData.supplierCsvSummary(rows,+year.value);body.replaceChildren();comparison.replaceChildren();for(const k of [...selected])if(!list.some(g=>g.key===k))selected.delete(k);
    const q=TCESPData.supplierNameKey(search.value),filtered=list.filter(g=>g.key.includes(q));
    const byName=(a,b)=>a.city.localeCompare(b.city,"pt-BR");filtered.sort((a,b)=>sort.value==="name"?byName(a,b):sort.value==="records"?b.count-a.count||byName(a,b):sort.value==="positive"?b.positive-a.positive||byName(a,b):(b.paid===null?-Infinity:b.paid)-(a.paid===null?-Infinity:a.paid)||byName(a,b));
    add("p",filtered.length+" de "+list.length+" municípios neste exercício · "+selected.size+" selecionado(s): "+(list.filter(g=>selected.has(g.key)).map(g=>g.city).join(", ")||"nenhum"),body);
    const wrap=add("div",null,body);wrap.style.overflowX="auto";const t=add("table",null,wrap);t.dataset.locationsStateTable="";const head=add("tr",null,add("thead",null,t));for(const v of ["Município","Lançamentos","Pago líquido no arquivo","Cruzar"])add("th",v,head);
    const tb=add("tbody",null,t);
    for(const g of filtered){const tr=add("tr",null,tb);tr.dataset.cityKey=g.key;const c=add("td",g.city,tr);add("small",cities.some(x=>TCESPData.supplierNameKey(x.nome)===g.key)?" · na base do portal":" · fora da base do portal",c);add("td",g.count,tr);add("td",fmt(g.paid),tr);const cell=add("td",null,tr),b=add("button",selected.has(g.key)?"Selecionado ✓":"Cruzar cidade",cell);b.type="button";b.setAttribute("aria-pressed",String(selected.has(g.key)));b.onclick=()=>{if(selected.has(g.key))selected.delete(g.key);else if(selected.size<4)selected.add(g.key);else{selectionStatus.textContent="Selecione até quatro cidades; desmarque uma primeiro.";return}draw()}}
    if(!filtered.length)add("p","Nenhuma cidade corresponde ao filtro.",body);
    const selectionStatus=add("p","",body);selectionStatus.setAttribute("role","status");
    add("h4","Cruzamento do arquivo estadual — "+year.value,comparison);
    if(selected.size<2){add("p","Selecione pelo menos duas cidades da tabela. Se o município de origem não constar no arquivo, importe um recorte mais abrangente ou escolha duas cidades disponíveis.",comparison);return}
    const y=+year.value,chosen=list.filter(g=>selected.has(g.key)),activity=TCESPData.supplierCsvActivity(rows,chosen.map(g=>g.key),y);
    const notes=["Comparação exclusiva do mesmo CSV, sem atribuir zeros a competências ausentes. Os dados não se somam ao painel municipal.","Valores líquidos nominais: somente eventos Valor Pago, incluindo valores negativos. Um pagamento positivo estabelece presença mesmo quando há estorno que reduz o valor líquido a zero.","O CSV pode estar filtrado ou incompleto. O limite oficial é de 10.000 registros; ausência de lançamento não comprova ausência de pagamento ou contrato.","Coincidência de pagamentos no mesmo mês orienta a conferência de documentos; não comprova vínculo, irregularidade ou simultaneidade de contratos."];
    for(const note of notes)add("p",note,comparison);
    const summary=reportTable("Resumo por cidade — "+y,["Município","Meses com lançamentos","Meses com pagamento positivo","Pago líquido","Pagamentos positivos"],chosen.map((g,i)=>[g.city,activity.cities[i].recordMonths+"/12",activity.cities[i].positiveMonths+"/12",fmt(g.paid),g.positive]));
    renderReportTable(comparison,summary,"data-locations-summary");
    const coincidenceText=activity.coincident.length?activity.coincident.length+" mês(es) com pagamento positivo localizado em duas ou mais cidades: "+activity.coincident.map(m=>String(m.month).padStart(2,"0")+" ("+m.cities.join(", ")+")").join("; ")+".":"Nenhum mês com pagamento positivo localizado em duas ou mais cidades neste arquivo e exercício.";
    add("h4","Recorrência e presença concomitante",comparison);const co=add("p",coincidenceText,comparison);co.dataset.locationsCoincidence="";
    const monthly=reportTable("Pagamentos por competência — "+y,["Mês",...activity.cities.map(c=>c.city)],activity.monthRows.map(m=>[TCESPData.key(y,m.month),...m.cells.map(fmtCell)]));
    renderReportTable(comparison,monthly,"data-locations-monthly");
    add("h4","Histórico em todos os exercícios do CSV",comparison);
    add("p","Compare os valores registrados por exercício. O arquivo não comprova cobertura anual integral, nem torna valores de anos distintos equivalentes em poder de compra.",comparison);
    const annual=reportTable("Histórico anual nominal — arquivo estadual",["Exercício",...activity.cities.map(c=>c.city)],activity.annualRows.map(y=>[y.year,...y.cells.map(fmtCell)]));
    renderReportTable(comparison,annual,"data-locations-annual");
    const evidence=()=>({schema:1,portalVersion:APP_VERSION,cnpj:id,year:y,source:sourceRef,origin,sha256:sha,provenance:provenanceInfo,sourceRecords:rows.length,exportLimitReached:rows.length>=10000,selectedCities:chosen.map(g=>g.city),records:rows.filter(r=>r.year===y&&selected.has(r.cityKey)),historicalRecords:rows.filter(r=>r.year!==y&&selected.has(r.cityKey)),activity,notes});
    const dl=add("button","Baixar evidências do cruzamento (JSON)",comparison);dl.type="button";dl.dataset.locationsEvidence="";dl.onclick=()=>download("fornecedor-estadual-"+id+"-"+y+".json",JSON.stringify(evidence(),null,2));
    const pdf=add("button","Gerar relatório PDF / JSON do cruzamento estadual",comparison);pdf.type="button";pdf.dataset.locationsReport="";
    pdf.onclick=()=>crossReport(comparison,"Cruzamento estadual de fornecedor",{CNPJ:id,Exercício:String(y),Fornecedor:[...new Set(rows.filter(r=>r.name).map(r=>r.name))].slice(0,8).join(" · ")||"Não informado",Municípios:chosen.map(g=>g.city).join(" · "),Fonte:origin},[{label:"Municípios comparados",value:String(chosen.length)},{label:"Linhas no arquivo",value:rows.length.toLocaleString("pt-BR")},{label:"Meses com pagamentos positivos em 2 ou mais cidades",value:String(activity.coincident.length)}],[{title:"Pagamentos líquidos encontrados no arquivo — "+y,rows:chosen.map(g=>({label:g.city,value:g.paid===null?null:g.paid/100}))}],[summary,monthly,annual],[sourceRef],evidence(),notes,[coincidenceText,"SHA-256 do CSV original: "+sha,...(provenanceInfo.snapshotSha256?["SHA-256 da fotografia normalizada: "+provenanceInfo.snapshotSha256,"Extraída em "+provenanceInfo.checkedAt]:[]),"Limite de exportação: "+(rows.length>=10000?"atingido; recorte possivelmente truncado":"não atingido; completude não certificada")]);
   }
   year.onchange=()=>{initial();draw()};search.oninput=sort.onchange=draw;initial();draw();const provenance=add("p","SHA-256 do CSV de origem: "+sha+(provenanceInfo.snapshotSha256?" · SHA-256 da fotografia normalizada: "+provenanceInfo.snapshotSha256:""),csvOut);provenance.style.overflowWrap="anywhere";
  }
  let availableSnapshots=[];
  async function loadStatewideSnapshot(automatic=false){
   if(token!==locationToken||automatic&&csvRevision!==0)return;
   const y=Number(snapshotYear.value),item=availableSnapshots.find(x=>x.year===y);if(!item)return;
   const revision=++csvRevision;snapshotLoad.disabled=true;csvOut.replaceChildren();csvStatus.textContent="Validando fotografia estadual publicada…";
   try{
    const bytes=await get("updates/statewide/"+item.file,true),sha=await hash(bytes);
    if(sha!==item.sha256)throw Error("SHA-256 da fotografia divergente");
    const data=TCESPData.statewideSnapshot(JSON.parse(new TextDecoder().decode(bytes)),id,y,item);
    if(token!==locationToken||revision!==csvRevision)return;
    showStatewideRows(data.rows,data.sourceSha256,"Fotografia estadual TCESP — exercício "+y+" · extração "+new Date(data.checkedAt).toLocaleString("pt-BR"),revision,data.source,{snapshotSha256:sha,checkedAt:data.checkedAt,published:true});
   }catch(e){if(token===locationToken&&revision===csvRevision)csvStatus.textContent="Fotografia não validada: "+e.message+". Use a consulta oficial ou importe o CSV."}
   finally{snapshotLoad.disabled=false}
  }
  snapshotLoad.onclick=()=>loadStatewideSnapshot();
  (async()=>{
   try{
    const catalog=await get("updates/statewide/catalog.json");
    if(token!==locationToken)return;
    if(!catalog||catalog.schema!==1||!catalog.entries||!catalog.failures)throw Error("Catálogo inválido");
    const valid=Object.values(catalog.entries).filter(x=>x?.id===id&&Number.isInteger(x.year)&&x.file===x.year+"/"+id+"-"+String(x.sha256||"").slice(0,16)+".json"&&/^[a-f0-9]{64}$/.test(x.sha256||"")&&/^[a-f0-9]{64}$/.test(x.sourceSha256||"")&&Number.isFinite(Date.parse(x.checkedAt))&&Number.isInteger(x.count)&&x.count>0&&x.count<=10000).sort((a,b)=>b.year-a.year);
    availableSnapshots=valid;
    const distinct=new Set(Object.values(catalog.entries).filter(x=>x?.id&&TCESPData.companyId(x.id)===x.id).map(x=>x.id)).size;
    snapshotStatus.textContent="Cobertura estadual publicada: "+distinct+" CNPJ(s), "+Object.keys(catalog.entries).length+" recorte(s) anuais. "+(valid.length?"Este fornecedor: "+valid.map(x=>x.year+(x.limitReached?" (limite de exportação)":"")).join(", ")+".":"Este CNPJ ainda não tem fotografia publicada. Isso não comprova ausência de despesas.")+(catalog.lastRun?.status==="fonte indisponível"?" A última atualização da fonte ficou indisponível; as fotografias anteriores foram preservadas.":"");
    for(const x of valid)snapshotYear.add(new Option(x.year+" · "+x.count+" lançamentos"+(x.limitReached?" (limite)":""),String(x.year)));
    if(valid.length){snapshotYear.disabled=false;snapshotLoad.disabled=false;if(valid.some(x=>String(x.year)===yr.value))snapshotYear.value=yr.value;await loadStatewideSnapshot(true)}
   }catch(e){if(token===locationToken)snapshotStatus.textContent="Fotografias estaduais ainda indisponíveis; consulte a fonte oficial ou importe o CSV."}
  })();
  file.onchange=async()=>{const f=file.files?.[0],revision=++csvRevision;csvOut.replaceChildren();if(!f)return;csvStatus.textContent="Validando arquivo e CNPJ…";try{if(f.size>15000000)throw Error("Arquivo maior que 15 MB");await consume(await f.arrayBuffer(),"CSV importado neste aparelho (origem declarada)",revision)}catch(e){if(token===locationToken&&revision===csvRevision)csvStatus.textContent="Arquivo rejeitado: "+e.message}};
  auto.onclick=async()=>{const revision=++csvRevision;auto.disabled=true;csvOut.replaceChildren();csvStatus.textContent="Tentando consultar a exportação estadual…";try{await consume(await get(allCsv,true),"Resposta da exportação oficial TCESP",revision)}catch(e){if(token===locationToken&&revision===csvRevision)csvStatus.textContent="A exportação automática não respondeu ou não pôde ser validada. Abra a consulta oficial, baixe o CSV e importe acima."}finally{auto.disabled=false}};
  const contracts=add("div",null,panel);contracts.className="supplier-location-source";
  add("h4","Contratos publicados — PNCP",contracts);
  add("p","Registros de contratos são consultados separadamente; a busca local confirma o CNPJ completo do fornecedor e não confunde o CNPJ do órgão comprador com o do contratado. Não é busca nacional exaustiva.",contracts);
  externalLink("Pesquisar contratos no PNCP (todo o Brasil; confirme o CNPJ no resultado)","https://pncp.gov.br/app/contratos",contracts);
  const check=add("button","Verificar contratos nas bases publicadas",contracts);check.type="button";check.dataset.locationsContracts="";
  const cStatus=add("p","Consulta ainda não realizada.",contracts);cStatus.setAttribute("role","status");const cOut=add("div",null,contracts);
  check.onclick=async()=>{if(check.disabled)return;check.disabled=true;cOut.replaceChildren();let done=0,available=0,total=0,identified=0;const hits=[],queue=[...cities];
   cStatus.textContent="Consultando fotografias PNCP…";
   await Promise.all(Array.from({length:3},async()=>{while(queue.length&&token===locationToken){const c=queue.shift();try{const q=TCESPData.supplierContracts(await get("updates/pncp/"+c.id+".json"),c.id,id);available++;total+=q.total;identified+=q.identified;for(const r of q.rows)hits.push({city:c,record:r})}catch{}finally{done++;if(token===locationToken)cStatus.textContent="PNCP · "+done+"/"+cities.length+" bases consultadas."}}}));
   check.disabled=false;if(token!==locationToken)return;
   cStatus.textContent=available+"/"+cities.length+" fotografias disponíveis · "+total+" registros de contratos · "+identified+" com CNPJ empresarial validado · "+hits.length+" correspondência(s). Fotografias antigas podem não conter identificação do fornecedor; ausência não comprova inexistência.";
   if(!hits.length)return;const wrap=add("div",null,cOut);wrap.style.overflowX="auto";const t=add("table",null,wrap);const h=add("tr",null,add("thead",null,t));for(const v of ["Base municipal","Órgão","Objeto","Valor global declarado","Publicação","Documento"])add("th",v,h);
   const b=add("tbody",null,t);for(const {city,record:r} of hits.sort((a,b)=>b.record.dataPublicacaoPncp.localeCompare(a.record.dataPublicacaoPncp))){const tr=add("tr",null,b);for(const v of [city.nome,r.orgaoEntidade.razaoSocial||"Não informado",r.objetoContrato||"Não informado",Number.isFinite(r.valorGlobal)?br(Math.round(r.valorGlobal*100)):"Não informado",r.dataPublicacaoPncp])add("td",v,tr);const cell=add("td",null,tr),m=/^(\d{14})-2-(\d{1,6})\/(\d{4})$/.exec(r.numeroControlePNCP);externalLink(r.numeroControlePNCP,"https://pncp.gov.br/app/contratos/"+m[1]+"/"+m[3]+"/"+Number(m[2]),cell)}
  };
  const live=add("details",null,contracts);add("summary","Buscar contratos de outro órgão (inclusive fora de São Paulo)",live);
  add("p","Informe o CNPJ do órgão contratante (prefeitura, câmara, autarquia ou outro órgão público). A API oficial do PNCP é consultada por órgão e datas de publicação; o CNPJ do fornecedor acima é conferido em cada resposta. Não é uma busca irrestrita nacional.",live);
  const liveFields=add("div",null,live);liveFields.className="report-dossier-tools";
  const buyerLabel=add("label","CNPJ do órgão ",liveFields),buyerInput=add("input",null,buyerLabel);buyerInput.inputMode="numeric";buyerInput.maxLength=18;buyerInput.placeholder="14 dígitos";buyerInput.dataset.pncpBuyer="";
  const endLabel=add("label","Publicação até ",liveFields),endInput=add("input",null,endLabel);endInput.type="date";endInput.dataset.pncpBuyerEnd="";
  const startLabel=add("label","Publicação de ",liveFields),startInput=add("input",null,startLabel);startInput.type="date";startInput.dataset.pncpBuyerStart="";
  const today=new Date(),toDate=d=>{const f=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));return f.year+"-"+f.month+"-"+f.day};
  endInput.value=toDate(today);endInput.max=endInput.value;startInput.max=endInput.value;startInput.value=toDate(new Date(today.getTime()-29*86400000));
  const liveButton=add("button","Consultar contratos do órgão por CNPJ",liveFields);liveButton.type="button";liveButton.dataset.pncpBuyerQuery="";
  const liveStatus=add("p","Consulta sob demanda · até 90 dias e 500 contratos publicados por recorte.",live);liveStatus.dataset.pncpBuyerStatus="";liveStatus.setAttribute("role","status");const liveOut=add("div",null,live);liveOut.dataset.pncpBuyerOut="";
  let liveRevision=0;
  for(const field of [buyerInput,startInput,endInput])field.addEventListener("input",()=>{liveRevision++;liveOut.replaceChildren();liveStatus.textContent="Filtros alterados. Consulte novamente."});
  liveButton.onclick=async()=>{
   if(liveButton.disabled)return;const buyer=TCESPData.companyId(buyerInput.value),first=startInput.value,last=endInput.value,days=(Date.parse(last)-Date.parse(first))/86400000;
   liveOut.replaceChildren();if(!buyer||!first||!last||!Number.isFinite(days)||days<0||days>89||last>endInput.max){liveStatus.textContent="Informe o CNPJ válido do órgão e intervalo de até 90 dias, sem datas futuras.";return}
   const revision=++liveRevision,rawPages=[],sources=[];liveButton.disabled=true;liveStatus.textContent="Consultando a API oficial do PNCP…";
   try{
    let count=1;
    for(let page=1;page<=count;page++){
     if(token!==locationToken||revision!==liveRevision)return;
     const url="https://pncp.gov.br/api/consulta/v1/contratos?"+new URLSearchParams({dataInicial:first.replace(/-/g,""),dataFinal:last.replace(/-/g,""),cnpjOrgao:buyer,pagina:String(page),tamanhoPagina:"50"});
     const bytes=await get(url,true),digest=await hash(bytes),response=bytes.byteLength?JSON.parse(new TextDecoder().decode(bytes)):null;
     sources.push({url,sha256:digest,consultedAt:new Date().toISOString()});rawPages.push(response);
     if(page===1&&response!==null){const n=response?.totalRegistros,p=response?.totalPaginas;if(!Number.isInteger(n)||n<0||n>500||!Number.isInteger(p)||p<0||p>10)throw Error("Recorte superior a 500 contratos ou resposta inesperada; reduza o intervalo");count=Math.max(1,p)}
     if(token===locationToken&&revision===liveRevision)liveStatus.textContent="PNCP · página "+page+"/"+count+" consultada…"
    }
    const result=TCESPData.pncpBuyerMatches(rawPages,buyer,id,first,last);
    if(token!==locationToken||revision!==liveRevision)return;
    liveStatus.textContent=result.total+" contrato(s) retornado(s) para o órgão; "+result.identified+" com CNPJ empresarial validado; "+result.rows.length+" correspondência(s) exata(s) do fornecedor. Ausência não comprova inexistência de contrato.";
    const notes=["Consulta oficial PNCP por CNPJ do órgão e datas de publicação; comparação pelo CNPJ completo do fornecedor, somente pessoa jurídica validada.","A API declara os valores globais dos contratos. Não equivalem a pagamentos efetuados, e podem sofrer alterações ou aditivos.","A ausência de correspondência limita-se aos dados consultados e aos contratos com fornecedor identificável. Nenhum CPF de não correspondências está incluído no anexo."];
    for(const note of notes)add("p",note,liveOut);
    const modelRows=result.rows.map(r=>[r.organization||buyer,r.city+(r.uf?" / "+r.uf:"")||"Não informado",r.id,r.publication,r.object||"Não informado",Number.isFinite(r.value)?br(Math.round(r.value*100)):"Não informado"]);
    const model=reportTable("Contratos identificados no PNCP",["Órgão","Local informado","Controle PNCP","Publicação","Objeto","Valor global declarado"],modelRows);
    if(result.rows.length){
     const table=renderReportTable(liveOut,model,"data-pncp-buyer-table");
     for(const [i,row] of [...table.tBodies[0].rows].entries()){const r=result.rows[i],m=/^(\d{14})-2-(\d{1,6})\/(\d{4})$/.exec(r.id);row.cells[2].replaceChildren();externalLink(r.id,"https://pncp.gov.br/app/contratos/"+m[1]+"/"+m[3]+"/"+Number(m[2]),row.cells[2])}
    }
    const evidence={schema:1,portalVersion:APP_VERSION,buyer,supplier:id,first,last,sourceResponses:sources,returned:result.total,identified:result.identified,contracts:result.rows,notes};
    const save=add("button","Baixar evidências dos contratos (JSON)",liveOut);save.type="button";save.onclick=()=>download("contratos-pncp-"+id+"-"+buyer+".json",JSON.stringify(evidence,null,2));
    const pdf=add("button","Gerar relatório de contratos PDF / JSON",liveOut);pdf.type="button";pdf.onclick=()=>crossReport(liveOut,"Contratos de fornecedor — PNCP",{Fornecedor:id,"CNPJ do órgão":buyer,"Publicação":first+" a "+last},[{label:"Contratos retornados",value:String(result.total)},{label:"CNPJ empresarial identificado",value:String(result.identified)},{label:"Correspondências exatas",value:String(result.rows.length)}],[],[model,reportTable("Respostas de origem",["Consulta","SHA-256"],sources.map(x=>[x.url,x.sha256]))],sources.map(x=>x.url),evidence,notes);
   }catch(e){if(token===locationToken&&revision===liveRevision){liveOut.replaceChildren();liveStatus.textContent="Consulta PNCP indisponível ou não validada: "+e.message+". Nenhum resultado inferido. Utilize o link oficial ou reduza o intervalo."}}
   finally{liveButton.disabled=false}
  };
  try{const d=await syncSupplierName.load();if(token!==locationToken)return;const matches=d.suppliers.filter(e=>e.id===id),ids=[...new Set(matches.flatMap(e=>e.cities))],found=cities.filter(c=>ids.includes(c.id));
   catalogStatus.textContent=found.length+" município(s) localizado(s) no cadastro de competências publicadas · cobertura do catálogo: "+Object.keys(d.coverage).length+" municípios. Presença em lançamento de despesa, não confirmação de contrato ou pagamento no exercício selecionado.";
   if(matches.length)add("p",matches[0].names.join(" · "),catalogResult);
   if(!found.length)add("p","CNPJ não localizado no catálogo atual. Isso não demonstra inexistência de despesas; consulte a pesquisa estadual abaixo.",catalogResult);
   else{const list=add("div",null,catalogResult);list.dataset.locationsTable="";list.className="supplier-location-list";
    for(const c of found){const row=add("div",null,list);add("strong",c.nome,row);if(c.id===CITY.id)add("small","Município de origem",row);else{const b=add("button","Cruzar com "+c.nome,row);b.type="button";b.dataset.locationCity=c.id;b.onclick=()=>compareWith(id,c.id)}}
   }
  }catch(e){if(token===locationToken)catalogStatus.textContent="Catálogo indisponível. Utilize a consulta estadual oficial ou a opção de importação."}
 }
 findLocations.onclick=()=>discover(TCESPData.companyId(cnpj.value));
 cnpj.addEventListener("input",clearLocations);form.elements.mode.addEventListener("change",clearLocations);form.elements.supplierName.addEventListener("input",clearLocations);
 const original=showPaymentDetails;showPaymentDetails=function(key){original.apply(this,arguments);const id=TCESPData.companyId(key),root=document.querySelector("#paymentDetailBody .payment-detail");if(!id||!root)return;const box=add("div",null,root);root.prepend(box);box.className="report-dossier-tools";const b=add("button","Onde mais este fornecedor atua? Cruzar municípios e contratos",box);b.type="button";b.dataset.supplierLocations="";b.onclick=()=>{if(busy)return;document.getElementById("paymentDialog")?.close();form.elements.mode.value="exact";cnpj.value=id;syncSupplierName(id);invalidateCross();const current=String(document.getElementById("ano").value);if([...yr.options].some(o=>o.value===current)){yr.value=current;yr.onchange()}document.querySelector('nav button[data-tab="cruzar"]').click();discover(id);panel.scrollIntoView({block:"start"})}};
 let busy=false;
 function invalidateCross(){out.replaceChildren();amendmentCross.clear();status.textContent="Parâmetros alterados. Execute uma nova consulta."}
 form.addEventListener("input",()=>{if(!busy)invalidateCross()});
 form.addEventListener("change",()=>{if(!busy)invalidateCross()});
 form.elements.mode.addEventListener("change",()=>{const id=TCESPData.companyId(cnpj.value);if(form.elements.mode.value==="root"&&id)cnpj.value=id.slice(0,8);invalidateCross()});
 const radar=host.querySelector("[data-cross-radar]");
 radar.onclick=async()=>{
  if(busy)return;invalidateCross();
  const mode=form.elements.mode.value,selected=[...choices.querySelectorAll("input:checked")].map(x=>cities.find(c=>c.id===x.value)),year=Number(yr.value),first=+start.value,last=+end.value,org=form.elements.org.value;
  if(selected.length<2||selected.length>4||first<1||last>12||first>last||year===now.getFullYear()&&last>now.getMonth()+1){status.textContent="Selecione 2 a 4 municípios e intervalo válido.";return}
  busy=true;const inputs=[...form.elements];inputs.forEach(x=>x.disabled=true);
  const months=Array.from({length:last-first+1},(_,i)=>first+i),packs=[];let done=0,total=months.length*selected.length;
  status.textContent="Localizando fornecedores nas competências publicadas…";
  try{
   for(const c of selected){
    let manifest=null;try{const d=await get("updates/"+c.id+"/manifest.json");if(d.schema===1&&d.municipio===c.id&&d.months)manifest=d}catch{}
    const pack={id:c.id,name:c.nome,months:{},evidence:{}};packs.push(pack);
    const queue=[...months];await Promise.all(Array.from({length:2},async()=>{while(queue.length){const m=queue.shift(),key=TCESPData.key(year,m),item=manifest?.months?.[key];try{
     if(!item||item.file!==key+".json"||!/^[a-f0-9]{64}$/.test(item.sha256))throw Error("Competência não publicada");
     const source=new URL("updates/"+c.id+"/"+item.file,location.href).href,bytes=await get(source,true),sha=await hash(bytes);
     if(sha!==item.sha256)throw Error("Hash divergente");
     const rows=TCESPData.validate(JSON.parse(new TextDecoder().decode(bytes)),year,m,item).despesas;
     pack.months[m]=TCESPData.supplierMonth(rows,org,mode);
     pack.evidence[m]={competencia:key,source,sha256:sha,sourceRows:rows.length,checkedAt:item.checkedAt||null};
    }catch(e){pack.evidence[m]={competencia:key,status:"indisponível",reason:e.message||String(e)}}finally{done++;status.textContent="Radar: "+c.nome+" · "+done+"/"+total+" competências verificadas ou tentadas."}}}));
   }
   const result=TCESPData.commonSuppliers(packs,months),{common,rows}=result;
   add("h3","Radar de fornecedores em comum — "+year,out);
   add("p",selected.map(c=>c.nome).join(" · ")+" | "+org+" | "+(mode==="root"?"Raiz do CNPJ":"CNPJ completo")+".",out);
   add("p",common.length?"Competências verificadas em todos os municípios: "+common.map(m=>TCESPData.key(year,m)).join(", ")+" ("+common.length+"/"+months.length+").":"Nenhuma competência verificada em todos os municípios. Comparação indisponível.",out);
   add("p","Inclui apenas fornecedores com pelo menos um pagamento positivo em dois ou mais municípios no período comum. Valores líquidos nominais incluem estornos, inclusive nos municípios com apenas estornos. CNPJ validado; nomes auxiliares, sem inferência de irregularidade.",out);
   const controls=add("div",null,out);controls.className="report-dossier-tools";
   const evidence={schema:1,portalVersion:APP_VERSION,generatedAt:new Date().toISOString(),query:{year,first,last,org,mode,municipalities:selected.map(c=>({id:c.id,name:c.nome}))},commonMonths:common,coverage:packs.map(p=>({id:p.id,name:p.name,months:months.map(m=>p.evidence[m])})),rows,notes:["Somente competências publicadas e verificadas em todos os municípios; apenas CNPJ válido. Valores em centavos; estornos preservados. Pagamento positivo estabelece presença. Coincidência não comprova irregularidade."]};
   const j=add("button","Baixar radar completo (JSON)",controls);j.type="button";j.dataset.radarJson="";j.onclick=()=>download("radar-fornecedores-"+year+".json",JSON.stringify(evidence,null,2));
   const csv=add("button","Baixar radar completo (CSV)",controls);csv.type="button";csv.dataset.radarCsv="";csv.onclick=()=>{const lines=[["CNPJ ou raiz","Credor(es)","Estabelecimentos","Municípios com pagamentos positivos",...selected.map(c=>c.nome+" (R$ líquido)"),"Total líquido (R$)"]];for(const r of rows)lines.push([r.id,r.names.join(" / "),r.companies.join(" / "),r.citiesCount,...selected.map(c=>((r.cities[c.id]?.cents||0)/100).toFixed(2).replace(".",",")),(r.cents/100).toFixed(2).replace(".",",")]);download("radar-fornecedores-"+year+".csv","\ufeff"+lines.map(r=>r.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8")};
   const visible=add("p","",out),label=add("label","Filtrar resultados por nome ou CNPJ ",out),q=add("input",null,label);q.type="search";q.placeholder="Nome ou CNPJ";
   const wrap=add("div",null,out);wrap.style.overflowX="auto";const table=add("table",null,wrap);table.dataset.radarTable="";add("caption","Fornecedores em comum — resultado filtrado",table);const h=add("tr",null,add("thead",null,table));for(const k of ["CNPJ / raiz","Credor(es)","Municípios",...selected.map(c=>c.nome),"Total líquido"])add("th",k,h);const body=add("tbody",null,table);
   const refresh=()=>{const n=TCESPData.supplierNameKey(q.value),d=q.value.replace(/\D/g,""),filtered=rows.filter(r=>!n||r.names.some(a=>TCESPData.supplierNameKey(a).includes(n))||d&&r.id.includes(d));body.replaceChildren();visible.textContent=filtered.length+" fornecedor(es) localizado(s); exibindo "+Math.min(100,filtered.length)+". CSV e JSON incluem todos os "+rows.length+" resultados.";for(const r of filtered.slice(0,100)){const tr=add("tr",null,body);tr.dataset.radarId=r.id;const td=add("td",null,tr),b=add("button",r.id,td);b.type="button";b.title="Preencher CNPJ e consultar lançamentos por fornecedor";b.onclick=()=>{cnpj.value=r.id;syncSupplierName(r.id);invalidateCross();cnpj.focus();cnpj.scrollIntoView({block:"center"})};add("td",r.names.join(" / ")||"—",tr);add("td",r.citiesCount+"/"+selected.length,tr);for(const c of selected)add("td",br(r.cities[c.id]?.cents||0),tr);add("td",br(r.cents),tr)}};
   q.oninput=refresh;refresh();
   add("h4","Cobertura e fontes verificadas",out);
   const cw=add("div",null,out);cw.style.overflowX="auto";const ct=add("table",null,cw);add("caption","Competências e trilha de verificação",ct);const ch=add("tr",null,add("thead",null,ct));for(const k of ["Município","Competência","Situação","Fonte e SHA-256"])add("th",k,ch);const cb=add("tbody",null,ct);
   for(const p of packs)for(const m of months){const e=p.evidence[m],tr=add("tr",null,cb);add("td",p.name,tr);add("td",e.competencia,tr);add("td",e.sha256?(common.includes(m)?"Verificada, usada":"Verificada, fora do recorte comum"):e.reason,tr);const td=add("td",null,tr);if(e.sha256){const a=add("a","Arquivo",td);a.href=e.source;a.target="_blank";a.rel="noopener noreferrer";add("div",e.sha256,td).style.overflowWrap="anywhere"}else add("span","—",td)}
   status.textContent="Radar concluído: "+common.length+"/"+months.length+" competências comuns · "+rows.length+" fornecedores.";
  }catch(e){out.replaceChildren();status.textContent="Radar indisponível: "+e.message}finally{busy=false;inputs.forEach(x=>x.disabled=false)}
 };
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;invalidateCross();const mode=form.elements.mode.value,raw=cnpj.value.trim(),id=mode==="root"?TCESPData.companyRoot(raw):TCESPData.companyId(raw),selected=[...choices.querySelectorAll("input:checked")].map(x=>cities.find(c=>c.id===x.value)),year=Number(yr.value),first=+start.value,last=+end.value,org=form.elements.org.value;if(!id||selected.length<2||selected.length>4||first<1||last>12||first>last||year===now.getFullYear()&&last>now.getMonth()+1){status.textContent="Informe CNPJ completo válido ou raiz de oito dígitos, 2 a 4 municípios e intervalo válido.";return}
 busy=true;const inputs=[...form.elements];inputs.forEach(x=>x.disabled=true);out.replaceChildren();amendmentCross.clear();amendmentCross.load(selected,year);const months=Array.from({length:last-first+1},(_,i)=>first+i),results=[];let done=0;const total=selected.length*months.length;status.textContent="Preparando consulta de "+total+" competências…";
 try{for(const c of selected){let manifest=null;try{const m=await get("updates/"+c.id+"/manifest.json");if(m.schema===1&&m.municipio===c.id&&m.months)manifest=m}catch{}const result={c,months:[],missing:[],live:[],count:0,matches:0,cents:0,names:new Set(),companies:new Set(),byMonth:{},evidence:{}};
 const queue=[...months];await Promise.all(Array.from({length:2},async()=>{while(queue.length){const m=queue.shift(),key=TCESPData.key(year,m),item=manifest?.months?.[key];try{let rows,source,sha,method;
 if(item&&item.file===key+".json"&&/^[a-f0-9]{64}$/.test(item.sha256)){
  source=new URL("updates/"+c.id+"/"+item.file,location.href).href;const bytes=await get(source,true);sha=await hash(bytes);if(sha!==item.sha256)throw Error("Hash divergente");rows=TCESPData.validate(JSON.parse(new TextDecoder().decode(bytes)),year,m,item).despesas;method="manifesto";
 }else{
  source="https://transparencia.tce.sp.gov.br/api/json/despesas/"+c.apiSlug+"/"+year+"/"+m;const bytes=await get(source,true);sha=await hash(bytes);rows=TCESPData.normalize(JSON.parse(new TextDecoder().decode(bytes)),"despesas",year,m);method="API ao vivo";
 }
 const r=TCESPData.supplierPayments(rows,id,org,mode,true);if(!Number.isSafeInteger(result.cents+r.cents))throw Error("Total inválido");
 result.cents+=r.cents;result.count+=r.count;result.matches+=r.matches;r.names.forEach(n=>result.names.add(n));r.companies.forEach(n=>result.companies.add(n));result.months.push(m);result.byMonth[m]=r.cents;
 if(method==="API ao vivo")result.live.push(m);
 result.evidence[m]={competencia:key,source,sha256:sha,method,sourceRows:rows.length,consultedAt:new Date().toISOString(),checkedAt:method==="manifesto"?item.checkedAt||null:null,paidCents:r.cents,paymentCount:r.count,matchCount:r.matches,records:r.ledger};}catch(err){result.missing.push({m,reason:err.message||String(err)})}finally{done++;status.textContent="Consultando "+c.nome+" · "+done+"/"+total+" competências verificadas ou tentadas."}}}));result.months.sort((a,b)=>a-b);result.missing.sort((a,b)=>a.m-b.m);results.push(result)}
 add("h3",(mode==="root"?"Raiz CNPJ ":"CNPJ ")+id+" · "+year+" · competências "+first+" a "+last,out);add("p","Órgão: "+org+". Pagamentos nominais (incluindo estornos registrados como Valor Pago). Não equivalem a preço unitário.",out);const wrap=add("div",null,out);wrap.style.overflowX="auto";const table=add("table",null,wrap),h=add("thead",null,table),tr=add("tr",null,h);for(const k of ["Município","Credor na fonte","CNPJ(s) encontrados","Competências consultadas","Falhas","Registros do CNPJ","Pagamentos","Valor pago","Fonte"])add("th",k,tr);const body=add("tbody",null,table);for(const r of results){const tr=add("tr",null,body);tr.dataset.crossCity=r.c.id;tr.dataset.crossCents=r.months.length?String(r.cents):"";tr.dataset.crossMonths=String(r.months.length);for(const v of [r.c.nome,[...r.names].join(" / ")||"—",[...r.companies].sort().join(" / ")||"—",r.months.length+"/"+months.length+(r.live.length?" ("+r.live.length+" via API)":"")+(r.months.length?" · "+r.months.join(", "):""),r.missing.map(x=>x.m).join(", ")||"—",r.months.length?r.matches:"—",r.months.length?r.count:"—",r.months.length?br(r.cents)+(r.months.length<months.length?" (parcial)":""):"Indisponível"])add("td",v,tr);const td=add("td",null,tr),a=add("a","TCESP",td);a.href="https://transparencia.tce.sp.gov.br/municipio/"+r.c.apiSlug+"/"+year;a.target="_blank";a.rel="noopener noreferrer"}
 const common=months.filter(m=>results.every(r=>r.months.includes(m)));if(common.length){add("h3","Comparação no mesmo recorte de competências",out);add("p","Meses disponíveis em todos os municípios: "+common.join(", ")+".",out);for(const r of results)add("p",r.c.nome+": "+br(common.reduce((sum,m)=>sum+r.byMonth[m],0)),out)}else add("p","Não há competências verificadas em comum para comparação.",out);
 // Preserve the exact source and all corporate accounting entries, not only the net paid total.
 const evidence={schema:1,portalVersion:APP_VERSION,generatedAt:new Date().toISOString(),query:{mode,cnpj:id,year,first,last,org},commonMonths:common,municipalities:results.map(r=>({id:r.c.id,name:r.c.nome,months:months.map(m=>r.evidence[m]||{competencia:TCESPData.key(year,m),status:"indisponível",reason:r.missing.find(x=>x.m===m)?.reason||"não consultado"})})),notes:["Centavos inteiros; valores nominais conforme eventos da fonte; estornos preservados.","SHA-256 dos bytes recebidos; quando método manifesto, confrontado com o SHA-256 publicado. Hash de API ao vivo documenta bytes recebidos, não certifica autenticidade externa.","Não é certidão nem comprovação de vínculo com emenda, licitação ou objeto contratual. Falhas não equivalem a zero."]};
 add("h3","Pagamentos por competência",out);
 add("p","Compare mês a mês. Zero significa valor líquido de pagamentos igual a zero nos registros consultados; indisponível indica falta de informação verificável.",out);
 const mw=add("div",null,out);mw.style.overflowX="auto";const mt=add("table",null,mw);mt.dataset.crossMonthly="";const mh=add("tr",null,add("thead",null,mt));
 for(const k of ["Competência",...results.map(r=>r.c.nome)])add("th",k,mh);
 const mb=add("tbody",null,mt);
 for(const m of months){
  const tr=add("tr",null,mb);add("th",TCESPData.key(year,m),tr).scope="row";
  for(const r of results){const d=r.evidence[m],cell=add("td",d?br(d.paidCents):"Indisponível",tr);if(d){add("div",d.paymentCount+" pagamento(s) · "+d.matchCount+" lançamento(s)",cell);const a=add("a",d.method==="manifesto"?"Arquivo verificado":"Resposta oficial",cell);a.href=d.source;a.target="_blank";a.rel="noopener noreferrer";cell.dataset.paidCents=String(d.paidCents)}}
 }
 // Investigative comparison: verified coverage, recurring positive events and common-month ranking.
 const investigation=add("section",null,out);investigation.dataset.crossInvestigation="";investigation.className="supplier-location-source";
 add("h3","Recorrência de pagamentos entre municípios",investigation);
 const positive=(r,m)=>Boolean(r.evidence[m]?.records?.some(x=>x.evento==="Valor Pago"&&x.centavos>0));
 const simultaneous=common.map(m=>({month:m,cities:results.filter(r=>positive(r,m)).map(r=>r.c.nome)})).filter(x=>x.cities.length>=2);
 const repeated=simultaneous.length?simultaneous.length+" mês(es) verificado(s) em todos os municípios com pagamento positivo em duas ou mais cidades: "+simultaneous.map(x=>String(x.month).padStart(2,"0")+" ("+x.cities.join(", ")+")").join("; ")+".":common.length?"Nenhum mês com pagamento positivo localizado em duas ou mais cidades no recorte comum.":"Sem competências verificadas em todos os municípios: não é possível avaliar a recorrência no mesmo período.";
 const signal=add("p",repeated,investigation);signal.dataset.crossRecurrence="";
 add("p","Presença positiva é a ocorrência de pelo menos um evento de pagamento superior a zero, ainda que estornos reduzam o total líquido a zero. A coincidência não implica irregularidade.",investigation);
 const byCity=results.map(r=>({name:r.c.nome,covered:r.months.length,positiveMonths:r.months.filter(m=>positive(r,m)).length,commonPositive:common.filter(m=>positive(r,m)).length,allPaid:r.months.length?r.cents:null,commonPaid:common.length?common.reduce((n,m)=>n+r.byMonth[m],0):null}));
 const f=v=>v===null?"Indisponível":br(v);
 const recurrenceTable=reportTable("Recorrência e valores no recorte",["Município","Competências verificadas","Meses com pagamento positivo","Pago líquido nas competências verificadas","Meses positivos em comum","Pago líquido no período comum"],byCity.map(r=>[r.name,r.covered+"/"+months.length,r.positiveMonths+"/"+r.covered,f(r.allPaid),common.length?r.commonPositive+"/"+common.length:"Indisponível",f(r.commonPaid)]));
 renderReportTable(investigation,recurrenceTable);
 const reportMonthly=reportTable("Pagamentos por competência",["Competência",...results.map(r=>r.c.nome)],months.map(m=>[TCESPData.key(year,m),...results.map(r=>r.evidence[m]?br(r.evidence[m].paidCents):"Indisponível")]));
 const provenanceRows=results.flatMap(r=>months.map(m=>{const d=r.evidence[m];return [r.c.nome,TCESPData.key(year,m),d?d.method:"Indisponível",d?d.sha256:(r.missing.find(x=>x.m===m)?.reason||"Não consultado")]}));
 const reportProvenance=reportTable("Trilha de origem por competência",["Município","Competência","Método","SHA-256 do arquivo ou motivo da indisponibilidade"],provenanceRows);
 const studyNotes=["Valores nominais em reais, preservados os estornos lançados como Valor Pago. CNPJ completo identifica um estabelecimento; raiz agrupa CNPJs válidos com os mesmos oito primeiros dígitos.","A comparação de valores no período comum usa somente competências verificadas em todos os municípios. Falha de consulta não equivale a zero. A abrangência dos dados não é certificada pelo portal.","Presença positiva considera cada evento de pagamento maior que zero, não o saldo líquido. Coincidência de pagamentos em um mês não comprova vínculo entre fornecedores, gestores, contratos ou irregularidade.","São registros de despesa, não prova de contrato; confira os documentos originais. A tabela de origem informa os hashes dos bytes recebidos e o método de consulta. O anexo JSON inclui todos os lançamentos do CNPJ nos arquivos consultados."];
 const report=add("button","Gerar relatório investigativo PDF / JSON",investigation);report.type="button";report.dataset.crossReport="";
 report.onclick=()=>crossReport(investigation,"Cruzamento intermunicipal de fornecedor",{Identificação:(mode==="root"?"Raiz CNPJ ":"CNPJ ")+id,Exercício:String(year),"Período":String(first).padStart(2,"0")+" a "+String(last).padStart(2,"0"),Órgão:org,Fornecedor:[...new Set(results.flatMap(r=>[...r.names]))].slice(0,8).join(" · ")||"Não localizado",Municípios:results.map(r=>r.c.nome).join(" · ")},[{label:"Municípios",value:String(results.length)},{label:"Competências verificadas",value:results.reduce((n,r)=>n+r.months.length,0)+"/"+total},{label:"Meses comuns",value:common.length+"/"+months.length},{label:"Meses positivos em 2 ou mais cidades",value:common.length?String(simultaneous.length):"Indisponível"}],common.length?[{title:"Pagamentos líquidos — apenas competências comuns",rows:byCity.map(r=>({label:r.name,value:r.commonPaid===null?null:r.commonPaid/100}))}]:[],[recurrenceTable,reportMonthly,reportProvenance],results.flatMap(r=>months.map(m=>r.evidence[m]?.source).filter(Boolean)),{...evidence,activity:{byCity,simultaneous,commonMonths:common}},studyNotes,[repeated]);
 const tools=add("div",null,out);tools.className="report-dossier-tools";
 const jsonBtn=add("button","Baixar trilha documental JSON",tools);jsonBtn.type="button";jsonBtn.dataset.crossEvidence="";jsonBtn.onclick=()=>download("cruzamento-"+id+"-"+year+".json",JSON.stringify(evidence,null,2));
 const csvBtn=add("button","Baixar lançamentos por CNPJ (CSV)",tools);csvBtn.type="button";csvBtn.dataset.crossLedger="";
 csvBtn.onclick=()=>{const csv=[["Município","Competência","Órgão","Empenho","CNPJ","Credor","Data registrada","Evento","Valor (R$)","Fonte","SHA-256","Método"]];for(const r of results)for(const m of months){const d=r.evidence[m];if(!d)continue;for(const x of d.records)csv.push([r.c.nome,d.competencia,x.orgao,x.empenho,x.cnpj,x.credor,x.data,x.evento,(x.centavos/100).toFixed(2).replace(".",","),d.source,d.sha256,d.method])}download("cruzamento-lancamentos-"+id+"-"+year+".csv","\ufeff"+csv.map(r=>r.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8")};
 add("p","O anexo JSON inclui competências indisponíveis, hashes dos arquivos recebidos, datas de consulta, fontes, recorte e todos os lançamentos do CNPJ selecionado. O CSV contém os lançamentos individuais, incluindo empenho, liquidação, pagamento e estornos.",out);
 if(results.some(r=>r.missing.length)){const d=add("details",null,out);add("summary","Diagnóstico das competências indisponíveis",d);for(const r of results)for(const x of r.missing)add("p",r.c.nome+" · mês "+x.m+": "+x.reason,d)}
 add("p","Zero significa nenhum valor pago líquido localizado no recorte consultado, não inexistência de relação comercial. Falha de consulta não é zero. A modalidade CNPJ completo identifica um estabelecimento; a raiz agrupa somente CNPJs válidos com os mesmos oito primeiros dígitos. Nomes são auxiliares de pesquisa, não prova de identidade. Não se usam dados importados localmente.",out);
 const link=add("button","Comparar preços unitários no PNCP",out);link.type="button";link.onclick=()=>document.querySelector('nav button[data-tab="precos"]').click();status.textContent="Consulta concluída: "+results.reduce((sum,r)=>sum+r.months.length,0)+"/"+total+" competências verificadas.";
 }catch(err){status.textContent="Consulta interrompida: "+err.message}finally{busy=false;inputs.forEach(x=>x.disabled=false)}};
})();

/* Comparação territorial — exclusivamente competências publicadas e validadas. */
(function(){
 const host=document.createElement("section");host.id="peerCompare";host.className="card operational-card";
 const cities=[...window.TCESP_CITIES].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
 const yr=new Date().getFullYear();
 host.innerHTML=`<h2>Comparar municípios</h2><p>Compare pagamentos e receitas nas mesmas competências publicadas. A receita inclui todos os órgãos; despesas podem ser filtradas. Escolha até quatro municípios; nenhum valor é anualizado.</p><form class="peer-controls"><label>Exercício <select name="year">${Array.from({length:Math.max(1,yr-2024+1)},(_,i)=>`<option>${yr-i}</option>`).join("")}</select></label><label>Órgão das despesas <select name="org"><option>Prefeitura</option><option>Todos</option><option>Câmara</option></select></label><fieldset><legend>Municípios (2 a 4)</legend><div class="peer-cities">${cities.map(c=>`<label><input type="checkbox" value="${esc(c.id)}" ${c.id===CITY.id||c.id==="mendonca"||CITY.id==="mendonca"&&["adolfo","ubarana","sales"].includes(c.id)?"checked":""}> ${esc(c.nome)}</label>`).join("")}</div></fieldset><button type="button" data-peer-near>Selecionar municípios de população mais próxima</button><button type="submit">Comparar competências</button></form><p role="status" data-peer-status>Nenhuma comparação realizada.</p><div data-peer-results></div><p><small>Categorias de gastos são aproximações pelo nome do credor. Não há identificação do objeto, função orçamentária ou preço unitário. População, quando disponível, é a do exercício (IBGE), sem interpolação. A concentração considera pagamentos positivos a credores analisáveis, conforme metodologia da aba Sinais de auditoria.</small></p>`;
 const form=host.querySelector("form"),status=host.querySelector("[data-peer-status]"),out=host.querySelector("[data-peer-results]"),near=host.querySelector("[data-peer-near]");
 const controls=[...form.elements],boxes=[...form.querySelectorAll("input[type=checkbox]")],clear=()=>{out.replaceChildren();status.textContent="Parâmetros alterados. Execute nova comparação."};
 let busy=false;
 form.onchange=()=>{if(!busy)clear()};
 const get=async(url,binary=false)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);try{const r=await fetch(url,{cache:"no-store",signal:c.signal});if(!r.ok)throw Error("HTTP "+r.status);return binary?await r.arrayBuffer():await r.json()}finally{clearTimeout(t)}};
 const digest=async buf=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf)),v=>v.toString(16).padStart(2,"0")).join("");
 near.onclick=async()=>{if(busy)return;const year=+form.elements.year.value;try{const x=await loadIbgeSnapshot(),p=x.cities?.[CITY.id]?.population?.[year];if(!p)throw Error("Sem população confirmada para o município e exercício");const ranked=cities.filter(c=>c.id!==CITY.id&&x.cities?.[c.id]?.population?.[year]).sort((a,b)=>Math.abs(x.cities[a.id].population[year]-p)-Math.abs(x.cities[b.id].population[year]-p));const chosen=new Set([CITY.id,...ranked.slice(0,3).map(c=>c.id)]);boxes.forEach(b=>b.checked=chosen.has(b.value));clear();status.textContent="Seleção baseada na diferença absoluta de população IBGE. Confirme os municípios e compare."}catch(e){status.textContent="Seleção automática indisponível: "+e.message+". Selecione manualmente."}};
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;clear();const year=+form.elements.year.value,org=form.elements.org.value,selected=cities.filter(c=>boxes.some(b=>b.value===c.id&&b.checked));if(selected.length<2||selected.length>4){status.textContent="Selecione 2 a 4 municípios.";return}
  busy=true;controls.forEach(x=>x.disabled=true);const reports=[];status.textContent="Verificando arquivos publicados…";
  try{
   for(const c of selected){const result={c,byMonth:new Map(),errors:[]};reports.push(result);
    let manifest;try{manifest=await get("updates/"+c.id+"/manifest.json");if(manifest.schema!==1||manifest.municipio!==c.id||!manifest.months)throw Error("Manifesto inválido")}catch(err){result.errors.push(err.message);continue}
    const queue=Array.from({length:12},(_,i)=>i+1);
    await Promise.all(Array.from({length:2},async()=>{while(queue.length){const m=queue.shift(),key=TCESPData.key(year,m),item=manifest.months[key];if(!item){result.errors.push(MONTHS[m]+": não publicado");continue}
     try{if(item.file!==key+".json"||!/^[a-f0-9]{64}$/.test(item.sha256))throw Error("Manifesto inválido");const bytes=await get("updates/"+c.id+"/"+item.file,true);if(await digest(bytes)!==item.sha256)throw Error("SHA-256 divergente");const pack=TCESPData.validate(JSON.parse(new TextDecoder().decode(bytes)),year,m,item),d=pack.despesas.filter(r=>orgMatch(r.orgao,org));
      if(!d.length)throw Error("Sem registros do órgão");const paid=d.filter(r=>r.evento==="Valor Pago"),sum=rows=>rows.reduce((v,r)=>v+Math.round(r.valor*100),0),analysis=paid.filter(r=>r.valor>0&&!auditExcludedSupplier(r)),groups=new Map();for(const r of analysis)groups.set(supplierKey(r),(groups.get(supplierKey(r))||0)+Math.round(r.valor*100));
      result.byMonth.set(m,{rec:sum(pack.receitas),paid:sum(paid),fleet:sum(paid.filter(r=>expenseSector(r)==="Frota e combustíveis")),culture:sum(paid.filter(r=>expenseSector(r)==="Cultura e eventos")),publicity:sum(paid.filter(r=>/PUBLICIDADE|PROPAGANDA/.test(normalizedName(r)))),groups});
     }catch(err){result.errors.push(MONTHS[m]+": "+err.message)}status.textContent="Verificando "+c.nome+" · "+result.byMonth.size+" competência(s) disponíveis.";
    }}));
   }
   const common=Array.from({length:12},(_,i)=>i+1).filter(m=>reports.every(r=>r.byMonth.has(m))),snapshot=await loadIbgeSnapshot().catch(()=>null);
   const br=c=>brl(c/100),heads=["Município","Competências válidas","População IBGE","Receita (todos)","Pago ("+org+")","Pago/habitante","Frota e combustíveis*","Cultura e eventos*","Publicidade*","Top 5 / analisáveis"];
   const data=reports.map(r=>{let sums={rec:0,paid:0,fleet:0,culture:0,publicity:0},g=new Map();for(const m of common){const a=r.byMonth.get(m);for(const k of Object.keys(sums))sums[k]+=a[k];for(const [k,v] of a.groups)g.set(k,(g.get(k)||0)+v)}const values=[...g.values()].sort((a,b)=>b-a),total=values.reduce((a,b)=>a+b,0),pop=snapshot?.cities?.[r.c.id]?.population?.[year];const num=common.length>0?br(sums.paid):"Indisponível";return [r.c.nome,r.byMonth.size+"/12",pop?pop.toLocaleString("pt-BR"):"Indisponível",common.length?br(sums.rec):"Indisponível",num,pop&&common.length?br(sums.paid/pop):"Indisponível",...["fleet","culture","publicity"].map(k=>common.length?br(sums[k]):"Indisponível"),common.length&&total?(values.slice(0,5).reduce((a,b)=>a+b,0)/total*100).toLocaleString("pt-BR",{maximumFractionDigits:2})+"%":"—"]});
   out.innerHTML=`<h3>Comparação • ${year} • ${common.length}/12 competências comuns</h3><p>${common.length?"Período comum: "+esc(coverageLabel(common)):"Sem competências comuns verificadas; nenhum total comparativo calculado."} <strong>${common.length<12?"Recorte parcial.":""}</strong></p><div class="audit-tablewrap"><table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${data.map(row=>"<tr>"+row.map(v=>`<td>${esc(v)}</td>`).join("")+"</tr>").join("")}</tbody></table></div><details><summary>Competências indisponíveis e fontes</summary>${reports.map(r=>`<p><strong>${esc(r.c.nome)}</strong>: ${esc(r.errors.join("; ")||"Todas as competências verificadas")} · <a href="https://transparencia.tce.sp.gov.br/municipio/${esc(r.c.apiSlug)}/${year}" target="_blank" rel="noopener noreferrer">TCESP</a></p>`).join("")}</details><p>* Classificação indicativa por nome do credor; publicidade é uma busca por termos e pode sobrepor-se a outras categorias. Não somar as categorias sem validar o objeto.</p>`;
   status.textContent="Comparação concluída. "+common.length+" competências comuns verificadas.";
  }catch(err){out.replaceChildren();status.textContent="Comparação interrompida: "+err.message}
  finally{busy=false;controls.forEach(x=>x.disabled=false)}
 };
 const old=compareYears;compareYears=function(){old.apply(this,arguments);$("#compareSec").append(host)};
})();

/* Movement of corporate creditors across equal calendar months, using the local/loaded historical base. */
(function(){
 const host=document.createElement("section");host.id="supplierEvolution";host.className="card operational-card";
 host.innerHTML='<h2>Movimentação de credores entre exercícios</h2><p>Encontre aumentos, reduções e credores com pagamentos positivos em apenas um dos períodos. Compara os mesmos meses com registros do órgão nos dois anos. A identificação é feita exclusivamente por CNPJ válido.</p><form class="peer-controls"><label>Exercício inicial <select name="first"></select></label><label>Exercício final <select name="second"></select></label><label>Órgão <select name="org"><option>Prefeitura</option><option>Todos</option><option>Câmara</option></select></label><label>Identificação <select name="mode"><option value="exact">CNPJ completo</option><option value="root">Raiz (matriz e filiais)</option></select></label><button type="submit">Analisar mudanças entre exercícios</button></form><p role="status" data-evolution-status>Nenhuma comparação realizada.</p><div data-evolution-result></div>';
 const form=host.querySelector("form"),status=host.querySelector("[data-evolution-status]"),out=host.querySelector("[data-evolution-result]"),add=(tag,t,parent)=>{const e=document.createElement(tag);if(t!=null)e.textContent=String(t);parent.append(e);return e};
 let busy=false,initialized=false;
 function years(){if(initialized||busy)return;const list=[...new Set(db.exercicios)].filter(Number.isInteger).sort((a,b)=>b-a);if(!list.length)return;for(const x of [form.elements.first,form.elements.second])for(const y of list)x.add(new Option(String(y),String(y)));form.elements.first.value=String(list[1]||list[0]);form.elements.second.value=String(list[0]);initialized=true}
 form.onchange=()=>{if(!busy){out.replaceChildren();status.textContent="Parâmetros alterados; execute nova comparação."}};
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||localBusy||$("#ano").disabled){status.textContent="Aguarde a consulta em andamento.";return}
  out.replaceChildren();const first=+form.elements.first.value,second=+form.elements.second.value,org=form.elements.org.value,mode=form.elements.mode.value;
  if(first>=second){status.textContent="Escolha o exercício inicial anterior ao final.";return}
  busy=localBusy=true;const locked=[...form.elements,$("#ano"),$("#yearBtn"),$("#apiBtn")],states=locked.map(x=>x.disabled);locked.forEach(x=>x.disabled=true);
  try{
   status.textContent="Carregando as bases históricas disponíveis…";await ensureYearLoaded(first);await ensureYearLoaded(second);
   const r=TCESPData.samePeriodSupplierChanges(db.despesas.filter(x=>+x.ano===first),db.despesas.filter(x=>+x.ano===second),org,mode),money=v=>brl(v/100),percent=v=>v===null?"—":v.toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:2})+"%";
   const local=[first,second].map(y=>r.common.filter(m=>db._localEdits?.[TCESPData.key(y,m)]||db.apiUpdates?.[TCESPData.key(y,m)]));
   add("h3","Credores — "+first+" × "+second+" · "+org,out);
   add("p","Cobertura do órgão: "+first+" ("+coverageLabel(r.coverage[0])+") · "+second+" ("+coverageLabel(r.coverage[1])+").",out);
   add("p",r.common.length?"Recorte comum: "+coverageLabel(r.common)+" ("+r.common.length+"/12).":"Sem meses em comum; comparação indisponível.",out);
   if(!r.common.length){status.textContent="Não há competências comuns carregadas.";return}
   add("p","Total de pagamentos positivos a CNPJs válidos: "+first+" "+money(r.gross[0])+" | "+second+" "+money(r.gross[1])+". Participação calculada sobre esses totais positivos, sem estornos; valores líquidos e diferenças abaixo incluem estornos.",out);
   add("p","Registros carregados no aparelho (base histórica, arquivos publicados e eventuais importações). Marcas de atualização local no recorte: "+first+" — "+coverageLabel(local[0])+"; "+second+" — "+coverageLabel(local[1])+". Não há verificação integral da procedência desta base local. Valores nominais sem IPCA.",out);
   const counts=["Nos dois períodos","Somente no segundo","Somente no primeiro","Apenas valores não positivos"].map(k=>k+": "+r.rows.filter(z=>z.kind===k).length);add("p",counts.join(" · "),out);
   const tools=add("div",null,out);tools.className="report-dossier-tools";
   const json=add("button","Baixar análise integral (JSON)",tools);json.type="button";json.dataset.evolutionJson="";json.onclick=()=>download("evolucao-credores-"+first+"-"+second+".json",JSON.stringify({schema:1,portalVersion:APP_VERSION,generatedAt:new Date().toISOString(),municipality:CITY.id,query:{first,second,org,mode},localMonths:local,...r,notes:["Centavos inteiros; ausência de pagamentos positivos não comprova ausência de contratação. Mesmos meses com registros do órgão, não certificação de completude. Total positivo de CNPJs válidos é denominador da participação."]},null,2));
   const csv=add("button","Baixar análise integral (CSV)",tools);csv.type="button";csv.dataset.evolutionCsv="";csv.onclick=()=>{const n=v=>(v/100).toFixed(2).replace(".",","),arr=[["CNPJ ou raiz","Credor(es)","Situação no recorte",first+" líquido (R$)",second+" líquido (R$)","Diferença (R$)",first+" participação nos positivos",second+" participação nos positivos"]];for(const z of r.rows)arr.push([z.id,z.names.join(" / "),z.kind,n(z.periods[0].cents),n(z.periods[1].cents),n(z.difference),percent(z.share[0]),percent(z.share[1])]);download("evolucao-credores-"+first+"-"+second+".csv","\ufeff"+arr.map(x=>x.map(csvQuote).join(";")).join("\n"),"text/csv;charset=utf-8")};
   const report=add("button","Gerar PDF desta análise",tools);report.type="button";report.onclick=()=>openDocumentaryReport?.(out,"Movimentação de credores — "+first+" × "+second,true);
   const filters=add("div",null,out);filters.className="report-dossier-tools";const label=add("label","Situação ",filters),filter=add("select",null,label);for(const k of ["Todos","Nos dois períodos","Somente no segundo","Somente no primeiro","Apenas valores não positivos"])filter.add(new Option(k,k));const sl=add("label","Ordenar por ",filters),sort=add("select",null,sl);for(const k of ["Maior diferença absoluta","Maiores aumentos","Maiores reduções","Maior valor final"])sort.add(new Option(k,k));const ql=add("label","Credor ou CNPJ ",filters),q=add("input",null,ql);q.type="search";const note=add("p","",out);
   const wrap=add("div",null,out);wrap.className="audit-tablewrap";const table=add("table",null,wrap);table.dataset.evolutionTable="";add("caption","Mudanças de pagamentos por credor",table);
   const h=add("tr",null,add("thead",null,table));for(const k of ["CNPJ / raiz","Credor(es)","Situação",first+" líquido",second+" líquido","Diferença",first+" participação",second+" participação"])add("th",k,h);const body=add("tbody",null,table);
   const refresh=()=>{const term=TCESPData.supplierNameKey(q.value),digits=q.value.replace(/\D/g,""),data=r.rows.filter(z=>(filter.value==="Todos"||z.kind===filter.value)&&(!term||z.names.some(n=>TCESPData.supplierNameKey(n).includes(term))||digits&&z.id.includes(digits)));if(sort.value==="Maiores aumentos")data.sort((a,b)=>b.difference-a.difference);if(sort.value==="Maiores reduções")data.sort((a,b)=>a.difference-b.difference);if(sort.value==="Maior valor final")data.sort((a,b)=>b.periods[1].cents-a.periods[1].cents);note.textContent=data.length+" resultado(s) filtrado(s); exibindo até 100. CSV e JSON incluem os "+r.rows.length+" resultados do recorte.";body.replaceChildren();for(const z of data.slice(0,100)){const tr=add("tr",null,body);tr.dataset.evolutionId=z.id;for(const v of [z.id,z.names.join(" / "),z.kind,money(z.periods[0].cents),money(z.periods[1].cents),money(z.difference),percent(z.share[0]),percent(z.share[1])])add("td",v,tr)}};
   q.oninput=filter.onchange=sort.onchange=refresh;refresh();
   add("p","A classificação identifica somente presença de pagamento positivo no recorte. Não demonstra início ou fim de contrato, superfaturamento, favorecimento ou vínculo político. Confira períodos, procedimentos e documentos oficiais.",out);const a=add("a","Consultar despesas oficiais do TCESP",out);a.href=tceExpenseUrl(second);a.target="_blank";a.rel="noopener noreferrer";
   status.textContent="Comparação concluída: "+r.common.length+" meses em comum · "+r.rows.length+" credores.";
  }catch(err){out.replaceChildren();status.textContent="Comparação indisponível: "+err.message}
  finally{busy=localBusy=false;locked.forEach((x,i)=>x.disabled=states[i]);if(tab==="comparar")render();else $("#status").textContent="base histórica permanente + atualizações locais/API • "+APP_VERSION}
 };
 const old=compareYears;compareYears=function(){old.apply(this,arguments);years();$("#compareSec").prepend(host)};
})();

/* Reverse value search — independently scoped to the current municipality. */
(function(){
 const host=$("#valueSec"),form=$("#valueForm"),status=host.querySelector("[data-value-status]"),out=host.querySelector("[data-value-results]"),range=host.querySelector("[data-value-range]"),submit=form.querySelector("[type=submit]");
 const add=(tag,v,p)=>{const e=document.createElement(tag);if(v!=null)e.textContent=String(v);p.append(e);return e};
 const br=v=>brl(v/100),formatDate=v=>v||"—";
 let busy=false,current=null,yearList="",page=0;
 function options(){
  if(!db)return;const ys=[...new Set(db.exercicios||[])].map(Number).filter(Number.isInteger).sort((a,b)=>b-a),key=ys.join(",");
  if(key===yearList)return;yearList=key;for(const field of [form.elements.first,form.elements.last]){const before=field.value;field.replaceChildren();for(const y of ys)field.add(new Option(String(y),String(y)));field.value=ys.includes(+before)?before:ys.includes(+$("#ano").value)?$("#ano").value:String(ys[0]||"")}
 }
 function params(){const target=TCESPData.amountCents(form.elements.amount.value),tolerance=Number(form.elements.tolerance.value),first=Number(form.elements.first.value),last=Number(form.elements.last.value);return {target,tolerance,first,last,org:form.elements.org.value,pncp:form.elements.pncp.checked,supplierTotals:form.elements.supplier.checked}}
 function updateRange(){try{const {target,tolerance}=params(),b=TCESPData.valueBounds(target,tolerance);range.textContent="Faixa pesquisada: "+br(b.min)+" a "+br(b.max)+" (inclusive)."}catch{range.textContent="Digite um valor em reais (ex.: 500.000,00)."}}
 function invalidate(){if(busy)return;current=null;out.replaceChildren();status.textContent="Parâmetros alterados. Execute a busca.";updateRange()}
 form.addEventListener("input",invalidate);form.addEventListener("change",invalidate);
 $("#valueSearchShortcut").onclick=()=>{selectTab("valor");form.elements.amount.focus()};
 const oldRender=render;render=function(){oldRender.apply(this,arguments);if(tab==="valor")options()};
 const heads=["Tipo / estágio","Valor","Diferença","Exercício / data","Órgão","Credor / CNPJ","Empenho ou controle PNCP","Objeto (quando disponível)","Lançamentos"];
 const rowCells=r=>[r.kind+" — "+r.stage,br(r.cents),r.delta===0?"Exato":(r.delta>0?"+":"")+br(r.delta),r.year+" · "+formatDate(r.date),r.organization,r.name+(r.cnpj?" · "+r.cnpj:""),r.reference||"Não informado",r.object||"Não informado no TCESP",String(r.count)];
 const tableModel=(caption,header,rows)=>({caption,rows:[header,...rows].map((r,i)=>({header:i===0,cells:r.map(text=>({text:String(text),span:1}))}))});
 const notes=["Valores nominais: etapas contábeis são alternativas de busca, nunca somadas entre si. Pagamentos incluem estornos. A soma por empenho exige mesmo exercício, órgão e credor identificado; totais por CNPJ podem conter vários objetos.","Lançamentos coincidentes são pistas, não prova de que correspondem ao gasto anunciado. O TCESP não informa o objeto de cada registro nesta base. Editais representam valores estimados; contratos representam valores globais declarados, não pagamentos.","Cobertura TCESP indica competências com registros no aparelho para o órgão escolhido; ausências não significam zero. PNCP pesquisa exclusivamente as partições disponíveis, por data de publicação, sem aplicar filtro de órgão TCESP. Não é pesquisa exaustiva."];
 function report(){
  if(!current||busy)return;const {p,rows,coverage,pncp,summary}=current,selected=rows.slice(0,300),tables=[tableModel("Correspondências — até 300 mais próximas",heads,selected.map(rowCells)),tableModel("Cobertura TCESP",["Exercício","Competências com registros","Alterações/consulta local"],coverage.map(x=>[x.year,x.months.length?coverageLabel(x.months):"Nenhuma",coverageLabel(x.local)])),tableModel("Recortes PNCP publicados",["Tipo","Seletor","Início","Fim","Extração"],(pncp?.partitions||[]).map(x=>[x.kind,x.selector,x.start,x.end,x.extractedAt]))];
  openDocumentaryReport?.(out,"Busca documental por valor",true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:CITY.id,scope:"Busca por valor",portal:location.origin,globalFilters:{Valor:br(p.target),Faixa:br(TCESPData.valueBounds(p.target,p.tolerance).min)+" a "+br(TCESPData.valueBounds(p.target,p.tolerance).max),Exercícios:p.first+"–"+p.last,"Órgão TCESP":p.org},controls:[],metrics:[{label:"Correspondências",value:String(rows.length)},{label:"Exatas",value:String(rows.filter(r=>r.delta===0).length)}],charts:[],lines:[summary,"PDF: "+selected.length+"/"+rows.length+" correspondências. CSV/JSON integral disponível na consulta."],tables,sources:[...new Set([...coverage.map(x=>tceExpenseUrl(x.year)),...(p.pncp?[location.origin+"/updates/pncp/"+CITY.id+".json","https://pncp.gov.br/app/contratos"]:[])])],notes:[...notes,"O anexo integral é exportável separadamente. O hash do PDF corresponde ao anexo deste relatório, não à fonte externa."],evidence:{query:p,rows:selected,coverage,pncp:pncp?{examined:pncp.examined,withoutValue:pncp.withoutValue,partitions:pncp.partitions}:null}});
 }
 function jump(r,kind){
  if(busy||localBusy)return;
  if(kind==="empenho"){selectedYear=r.year;reflectExerciseInUrl(r.year);$("#ano").value=String(r.year);$("#orgao").value="Todos";$("#mes").value="0";$("#q").value="";selectTab("auditoria");openCommitment(r.reference)}
  else{selectTab("cruzar");const f=$("#crossSec form");f.elements.mode.value="exact";f.elements.cnpj.value=r.cnpj;f.elements.cnpj.dispatchEvent(new Event("input",{bubbles:true}));if([...f.elements.year.options].some(x=>+x.value===r.year))f.elements.year.value=String(r.year);host.hidden=true;$("#crossSec [data-locations-find]").click()}
 }
 function draw(){
  if(!current)return;const {rows,coverage,p,pncp,summary}=current;out.replaceChildren();const card=add("section",null,out);card.className="card value-result-card";
  add("h3","Correspondências encontradas",card);add("p",summary,card);
  const cov=add("details",null,card);add("summary","Ver competências e fontes pesquisadas",cov);
  for(const c of coverage)add("p",c.year+" — TCESP: "+c.months.length+"/12 competências ("+coverageLabel(c.months)+"). "+(c.local.length?"Com alterações/consulta local: "+coverageLabel(c.local)+".":""),cov);
  if(p.pncp){add("p",pncp?pncp.partitions.length+" partição(ões) PNCP · "+pncp.examined+" registros consultados · "+pncp.withoutValue+" sem valor verificável. Datas de publicação; cobertura parcial.":"PNCP indisponível ou não validado; não equivale a ausência de contratos.",cov);if(pncp)for(const x of pncp.partitions)add("p",x.kind+" · "+x.selector+" · "+x.start+" a "+x.end+" · extração "+x.extractedAt,cov)}
  for(const note of notes)add("p",note,cov);
  const tools=add("div",null,card);tools.className="report-dossier-tools";
  const pdf=add("button","Gerar relatório PDF / JSON",tools);pdf.type="button";pdf.dataset.valueReport="";pdf.onclick=report;
  const csv=add("button","Baixar resultados integrais (CSV)",tools);csv.type="button";csv.dataset.valueCsv="";csv.onclick=()=>csvDownload([heads,...rows.map(rowCells)]);
  const json=add("button","Baixar evidências integrais (JSON)",tools);json.type="button";json.dataset.valueJson="";json.onclick=()=>download("busca-valor-"+CITY.id+".json",JSON.stringify({schema:1,portalVersion:APP_VERSION,municipality:CITY.id,query:p,coverage,summary,pncp:pncp?{examined:pncp.examined,withoutValue:pncp.withoutValue,partitions:pncp.partitions}:null,rows,notes},null,2));
  const filters=add("div",null,card);filters.className="value-kind-filter";const label=add("label","Exibir ",filters),kind=add("select",null,label);kind.dataset.valueKind="";for(const k of ["Todos","Lançamento TCESP","Soma por empenho","Total anual por credor","Contrato PNCP","Edital PNCP"])kind.add(new Option(k,k));kind.value=current.kind||"Todos";
  const wrap=add("div",null,card);wrap.className="audit-tablewrap";const pages=add("div",null,card);pages.className="value-pages";
  const paint=()=>{wrap.replaceChildren();pages.replaceChildren();const data=rows.filter(r=>kind.value==="Todos"||r.kind===kind.value),n=Math.max(1,Math.ceil(data.length/40));page=Math.min(page,n-1);if(!data.length){add("p","Nenhuma correspondência neste filtro. Dados ausentes não significam ausência de gasto.",wrap);return}
   const t=add("table",null,wrap);t.dataset.valueTable="";add("caption","Resultados em ordem de proximidade com o valor pesquisado",t);const tr=add("tr",null,add("thead",null,t));for(const h of [...heads,"Consultar"])add("th",h,tr).scope="col";const body=add("tbody",null,t);
   for(const r of data.slice(page*40,page*40+40)){const row=add("tr",null,body);row.dataset.valueKind=r.kind;row.dataset.valueCents=String(r.cents);const cells=rowCells(r);cells.forEach((v,i)=>{const td=add("td",v,row);if(i===2&&r.delta===0)td.className="value-match-exact"});
    const a=add("td",null,row);if(r.kind.endsWith("PNCP")){const m=/^(\d{14})-[12]-(\d+)\/(\d{4})$/.exec(r.reference);if(m){const l=add("a","Documento PNCP",a);l.href="https://pncp.gov.br/app/"+(r.kind==="Contrato PNCP"?"contratos":"editais")+"/"+m[1]+"/"+m[3]+"/"+Number(m[2]);l.target="_blank";l.rel="noopener noreferrer"}}
    else if(r.reference&&r.reference!=="—"){const b=add("button","Raio-X do empenho",a);b.type="button";b.onclick=()=>jump(r,"empenho")}
    if(r.cnpj){const b=add("button","Cruzar CNPJ",a);b.type="button";b.onclick=()=>jump(r,"cnpj")}
    researchSaveButton(a,()=>{const pn=r.kind.endsWith("PNCP"),m=pn?/^(\d{14})-[12]-(\d+)\/(\d{4})$/.exec(r.reference):null,link=m?"https://pncp.gov.br/app/"+(r.kind==="Contrato PNCP"?"contratos":"editais")+"/"+m[1]+"/"+m[3]+"/"+Number(m[2]):tceExpenseUrl(r.year),details=r.details||[],timeline=details.flatMap(x=>{const date=TCESPData.caseIsoDate(x.date);return date?[{date,event:x.event,reference:x.reference||r.reference,cents:x.cents}]:[]});if(pn){const date=TCESPData.caseIsoDate(r.date);if(date)timeline.push({date,event:r.kind+" — publicação",reference:r.reference,cents:r.cents})}
     return {schema:1,kind:"Busca por valor",title:r.kind+" — "+r.stage+" · "+br(r.cents),municipality:CITY.nome,reference:r.reference||"",cnpj:r.cnpj||"",fields:[{label:"Exercício",value:String(r.year)},{label:"Órgão",value:r.organization},{label:"Credor",value:r.name},{label:"Valor",value:br(r.cents)},{label:"Valor procurado",value:br(p.target)},{label:"Margem",value:String(p.tolerance)+"%"},{label:"Diferença",value:br(r.delta)},{label:"Objeto",value:r.object||"Não informado"},{label:"Competências TCESP",value:coverageLabel(coverage.find(x=>x.year===r.year)?.months||[])},{label:"Hashes de competências publicadas",value:coverage.find(x=>x.year===r.year)?.hashes?.join("\n")||"Sem hash publicado disponível"},{label:"Recorte PNCP",value:r.partition?JSON.stringify(r.partition):"Não aplicável"}],tables:details.length?[{title:"Lançamentos que compõem a correspondência",head:["Mês","Data","Evento","Empenho","Valor"],rows:details.map(x=>[String(x.month),x.date,x.event,x.reference||r.reference,br(x.cents)])}]:[],timeline,sources:[link,...(pn?["https://transparencia-sp.github.io/updates/pncp/"+CITY.id+".json"]:[])],notes:["Valor igual ou aproximado é pista, não comprovação do objeto. Não somar estágios; os mesmos eventos podem aparecer em outros achados. "+summary],portalVersion:APP_VERSION}
    });

   }
   const prev=add("button","Anterior",pages);prev.type="button";prev.disabled=page===0;prev.onclick=()=>{page--;paint()};add("span",(page*40+1)+"–"+Math.min(data.length,page*40+40)+" de "+data.length+" · Página "+(page+1)+"/"+n,pages);const next=add("button","Próxima",pages);next.type="button";next.disabled=page+1>=n;next.onclick=()=>{page++;paint()};
  };kind.onchange=()=>{current.kind=kind.value;page=0;paint()};paint();
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||localBusy||!db||$("#ano").disabled){status.textContent="Aguarde o carregamento da base.";return}
  let p;try{p=params();TCESPData.valueBounds(p.target,p.tolerance);if(!Number.isInteger(p.first)||!Number.isInteger(p.last)||p.first>p.last||p.last-p.first>4||![...form.elements.first.options].some(x=>+x.value===p.first)||![...form.elements.last.options].some(x=>+x.value===p.last))throw Error("Selecione até cinco exercícios consecutivos válidos.")}catch(err){status.textContent=err.message;return}
  current=null;out.replaceChildren();busy=localBusy=true;const locks=[...form.elements,...["ano","yearBtn","apiBtn","addYearBtn","file","restore","resetBtn","batchYears"].map(id=>document.getElementById(id)).filter(Boolean)],states=locks.map(x=>x.disabled);locks.forEach(x=>x.disabled=true);const failures=[];
  try{
   const pncpPromise=p.pncp?loadPncpSnapshot().then(d=>TCESPData.reversePncpSearch(d,CITY.id,p)).catch(()=>null):Promise.resolve(null);
   for(let y=p.first;y<=p.last;y++){status.textContent="Carregando bases disponíveis de "+y+"…";try{await ensureYearLoaded(y)}catch{failures.push(y)}}
   const tc=TCESPData.reverseExpenseSearch(db.despesas,p),pncp=await pncpPromise,rows=[...tc.rows,...(pncp?.rows||[])].sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta)||b.year-a.year||a.kind.localeCompare(b.kind));
   const coverage=tc.coverage.map(c=>({...c,local:c.months.filter(m=>db._localEdits?.[TCESPData.key(c.year,m)]||db.apiUpdates?.[TCESPData.key(c.year,m)]&&!db._publishedHashes?.[TCESPData.key(c.year,m)]),hashes:c.months.flatMap(m=>{const k=TCESPData.key(c.year,m),h=db._publishedHashes?.[k];return !db._localEdits?.[k]&&/^[a-f0-9]{64}$/.test(h||"")?[k+" "+h]:[]})}));
   const summary=rows.length+" correspondência(s) · "+rows.filter(r=>r.delta===0).length+" exata(s) · "+tc.examined+" lançamentos TCESP examinados. "+(tc.invalid?tc.invalid+" registro(s) inválido(s) ignorado(s). ":"")+(failures.length?"Falha de carregamento: "+failures.join(", ")+". ":"")+(p.pncp?(pncp?"PNCP: "+pncp.examined+" registros publicados examinados. ":"PNCP indisponível ou não validado. "):"")+(coverage.every(x=>x.months.length===12)?"Meses com registros não garantem completude.":"Cobertura TCESP parcial; consulte as competências.") ;
   current={p,rows,coverage,pncp,summary};page=0;status.textContent=summary;draw();
  }catch(err){status.textContent="Busca não concluída: "+err.message;out.replaceChildren()}
  finally{busy=localBusy=false;locks.forEach((x,i)=>x.disabled=states[i]);if(tab==="valor")render();else $("#status").textContent="base histórica permanente + atualizações locais/API • "+APP_VERSION}
 };
 // Global report / export controls produce the same scoped result, not an unrelated page.
 const reportBtn=$("#reportBtn"),csvBtn=$("#csvBtn"),previousReport=reportBtn.onclick,previousCsv=csvBtn.onclick;
 reportBtn.onclick=function(e){if(tab==="valor"){if(current&&!busy)report();else alert("Execute a busca por valor antes de gerar o relatório.");return}return previousReport?.call(this,e)};
 csvBtn.onclick=function(e){if(tab==="valor"){if(current&&!busy)csvDownload([heads,...current.rows.map(rowCells)]);else alert("Execute a busca por valor antes de exportar.");return}return previousCsv?.call(this,e)};
 if(tab==="valor")options();updateRange();
})();

/* Private local casebook: immutable captured payload + editable review metadata. */
function researchSaveButton(parent,payloadFactory){
 const b=document.createElement("button");b.type="button";b.textContent="Guardar no caderno";b.dataset.caseSave="";parent.append(b);
 const note=document.createElement("small");note.className="case-inline-status";note.setAttribute("role","status");parent.append(note);
 b.onclick=async()=>{b.disabled=true;try{if(!saveResearchFinding)throw Error("Caderno indisponível");note.textContent=await saveResearchFinding(payloadFactory())}catch(e){note.textContent="Não guardado: "+e.message}finally{b.disabled=false}};
 return b
}
function researchReportPayload(p,hash){
 if(!/^[a-f0-9]{64}$/.test(hash))throw Error("Relatório original ainda não verificado");
 const sources=p.sources.map(s=>{try{return TCESPData.caseSource(s)}catch{try{const u=new URL(s,location.href);if(u.origin===location.origin&&u.pathname.startsWith("/updates/"))return "https://transparencia-sp.github.io"+u.pathname+u.search}catch{}return null}}).filter(Boolean);
 if(!sources.length)throw Error("Relatório sem fonte elegível");
 const tables=p.tables.map(t=>{const rows=t.rows.map(r=>r.cells.flatMap(c=>[String(c.text),...Array(Math.max(0,Math.min(20,Number(c.span)||1)-1)).fill("")]));if(!rows.length)throw Error("Tabela vazia");const width=Math.max(...rows.map(x=>x.length));if(width>20)throw Error("Tabela muito larga para o caderno");return {title:String(t.caption||"Tabela"),head:[...rows[0],...Array(width-rows[0].length).fill("—")].map(x=>x||"—"),rows:rows.slice(1).map(x=>[...x,...Array(width-x.length).fill("")])}});
 return {schema:1,kind:"Relatório documental",title:String(p.scope||"Relatório"),municipality:String(p.municipality||CITY.nome),reference:"",cnpj:TCESPData.companyId(p.globalFilters?.Fornecedor||p.globalFilters?.CNPJ||""),fields:[{label:"SHA-256 do anexo original",value:hash},{label:"Data de geração original",value:p.generatedAt},...Object.entries(p.globalFilters||{}).map(([label,value])=>({label,value:String(value)})),...p.metrics.map(m=>({label:String(m.label),value:String(m.value)}))],tables,timeline:[],sources,notes:[...p.notes,"Cópia documental das tabelas e parâmetros; o SHA-256 original refere-se ao JSON completo do relatório. Salve também o anexo original para verificá-lo independentemente.",...p.lines.map(String)],portalVersion:p.portalVersion}
}
(function(){
 const KEY="transparencia-sp-caderno-v1",MAX=3000000,host=$("#caseSec"),out=host.querySelector("[data-case-content]"),status=host.querySelector("[data-case-status]"),select=$("#caseSelect"),createForm=$("#caseCreate");
 const add=(tag,v,p)=>{const e=document.createElement(tag);if(v!=null)e.textContent=String(v);p.append(e);return e};
 const btn=(label,p,fn)=>{const b=add("button",label,p);b.type="button";b.onclick=fn;return b},now=()=>new Date().toISOString(),date=v=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
 const hash=async p=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(p)))),x=>x.toString(16).padStart(2,"0")).join("");
 const fresh=(title)=>({id:crypto.randomUUID(),title,notes:"",createdAt:now(),updatedAt:now(),items:[]});
 let revision=0,verifiedId="",verifiedState="",working=false;
 const state=()=>{const raw=localStorage.getItem(KEY);if(raw===null)return {schema:1,active:"",cases:[]};if(new TextEncoder().encode(raw).byteLength>MAX)throw Error("Caderno acima do limite de 3 MB");const d=JSON.parse(raw);if(d?.schema!==1||!Array.isArray(d.cases)||d.cases.length>20||typeof d.active!=="string")throw Error("Formato local inválido. Preserve uma cópia antes de restaurar.");const cases=d.cases.map(TCESPData.validateResearchCase),ids=new Set(cases.map(c=>c.id));if(ids.size!==cases.length||d.active&&!ids.has(d.active))throw Error("Identificação de caso inválida");return {schema:1,active:d.active,cases}};
 const commit=d=>{const raw=JSON.stringify(d);if(new TextEncoder().encode(raw).byteLength>MAX)throw Error("Limite de 3 MB atingido. Exporte e arquive casos antes de continuar.");localStorage.setItem(KEY,raw)};
 const active=d=>d.cases.find(c=>c.id===d.active)||null;
 const edit=(id,fn)=>{const d=state(),c=d.cases.find(x=>x.id===id);if(!c)throw Error("Caso não localizado");fn(c);c.updatedAt=now();commit(d);draw()};
 const message=msg=>status.textContent=msg;
 const validateHashes=async c=>{for(const i of c.items)if(await hash(i.payload)!==i.sha256)throw Error("Integridade divergente no achado: "+i.payload.title);return true};
 const officialLink=(label,url,parent)=>{const a=add("a",label,parent);a.href=TCESPData.caseSource(url);a.target="_blank";a.rel="noopener noreferrer";return a};
 const timeline=c=>c.items.flatMap(i=>i.payload.timeline.map(t=>({...t,municipality:i.payload.municipality,title:i.payload.title,sha256:i.sha256}))).sort((a,b)=>a.date.localeCompare(b.date)||a.reference.localeCompare(b.reference)||a.event.localeCompare(b.event));
 const money=x=>x==null?"—":brl(x/100);
 const timelineHead=["Data registrada","Município da pesquisa","Evento","Referência","Valor","Achado vinculado"];
 const timelineRows=c=>timeline(c).map(t=>[t.date,t.municipality,t.event,t.reference,money(t.cents),t.title+" · "+t.sha256.slice(0,12)]);
 function htmlTable(parent,head,rows,label){
  if(!rows.length)return;const wrap=add("div",null,parent);wrap.className="audit-tablewrap";const t=add("table",null,wrap);if(label)add("caption",label,t);const tr=add("tr",null,add("thead",null,t));for(const h of head)add("th",h,tr).scope="col";const body=add("tbody",null,t);for(const values of rows.slice(0,250)){const tr=add("tr",null,body);for(const v of values)add("td",v,tr)}if(rows.length>250)add("p","Prévia com 250 de "+rows.length+" registros. A cópia JSON contém o conjunto integral guardado.",parent)
 }
 const reportTable=(caption,head,rows)=>({caption,rows:[head,...rows].map((row,i)=>({header:i===0,cells:row.map(text=>({text:String(text??""),span:1}))}))});
 function report(c){
  const tables=[reportTable("Índice dos achados",["Tipo","Título","Município","Referência","CNPJ","Revisão","Registrado em","SHA-256"],c.items.map(i=>[i.payload.kind,i.payload.title,i.payload.municipality,i.payload.reference,i.payload.cnpj,i.review,date(i.capturedAt),i.sha256]))];
  const events=timelineRows(c);if(events.length)tables.push(reportTable("Linha do tempo — eventos não aditivos",timelineHead,events));
  for(const [idx,i] of c.items.entries()){
   const p=i.payload,label=(idx+1)+". "+p.title;tables.push(reportTable(label,["Campo","Registro"],[["Tipo",p.kind],["Município da pesquisa",p.municipality],["Referência",p.reference],["CNPJ",p.cnpj],...p.fields.map(f=>[f.label,f.value]),["Revisão (anotação do utilizador)",i.review],["Observação do utilizador",i.comment],["SHA-256",i.sha256],["Limitações",p.notes.join("\n")],["Fontes",p.sources.join("\n")]]));
   for(const t of p.tables)tables.push(reportTable(label+" — "+t.title,t.head,t.rows));
  }
  openDocumentaryReport?.(out,"Caderno de investigação",true,{schema:1,generatedAt:now(),portalVersion:APP_VERSION,municipality:"Caderno local — múltiplos municípios",municipalityId:"caderno",scope:"Caderno de investigação",portal:"https://transparencia-sp.github.io/",globalFilters:{Caso:c.title,"Criado em":date(c.createdAt),"Última alteração":date(c.updatedAt)},controls:[],metrics:[{label:"Achados guardados",value:String(c.items.length)},{label:"Conferidos pelo utilizador",value:String(c.items.filter(i=>i.review==="Conferido").length)},{label:"Municípios pesquisados",value:String(new Set(c.items.map(i=>i.payload.municipality)).size)}],charts:[],lines:["Anotações do utilizador (não são registros oficiais):",c.notes||"Sem anotações."],tables,sources:[...new Set(c.items.flatMap(i=>i.payload.sources))],notes:["Caderno privado, compilação de achados guardados em datas distintas. As notas e os estados de revisão são inseridos pelo utilizador, não pelo TCESP ou PNCP.","O SHA-256 de cada achado verifica o conteúdo guardado, não certifica a autoria externa. Valores contratuais e estágios contábeis não são somáveis; a mesma evidência pode aparecer em vários achados.","Consulte as fontes e documentos originais; não é certidão, laudo ou prova de irregularidade."],evidence:{type:"transparencia-sp-case",schema:1,case:c}});
 }
 function isVerified(c){return verifiedId===c.id&&verifiedState===JSON.stringify(c)}
 function draw(){
  const token=++revision;verifiedId="";verifiedState="";out.replaceChildren();select.replaceChildren();
  let d;try{d=state()}catch(e){message("Caderno indisponível: "+e.message);select.disabled=true;return}
  for(const c of d.cases)select.add(new Option(c.title+" ("+c.items.length+")",c.id));
  const c=active(d);select.disabled=!c;select.value=c?.id||"";
  const body=add("section",null,out);body.className="card case-body";const actions=add("div",null,body);actions.className="case-actions";
  const importLabel=add("label","Importar cópia JSON ",actions),file=add("input",null,importLabel);file.type="file";file.accept=".json,application/json";file.dataset.caseImport="";
  file.onchange=async()=>{const f=file.files?.[0];if(!f)return;try{
    if(f.size>MAX)throw Error("Arquivo acima de 3 MB");const v=JSON.parse(await f.text());if(v.type!=="transparencia-sp-case"||v.schema!==1)throw Error("Formato de cópia incompatível");
    const incoming=TCESPData.validateResearchCase(v.case);await validateHashes(incoming);const s=state();if(s.cases.length>=20)throw Error("Limite de 20 casos");
    // Import always creates a new independent case, never overwrites old notes.
    const copy={...incoming,id:crypto.randomUUID(),title:("Cópia — "+incoming.title).slice(0,150),updatedAt:now()};s.cases.push(copy);s.active=copy.id;commit(s);draw();message("Cópia importada e hashes verificados.")
   }catch(e){message("Importação recusada: "+e.message);file.value=""}};
  if(!c){add("p","Crie um caso para começar ou guarde um achado de uma consulta; o primeiro caso será criado automaticamente.",body);message("Nenhum caso criado.");return}
  const title=add("label","Título do caso",body),titleInput=add("input",null,title);titleInput.value=c.title;titleInput.maxLength=150;titleInput.dataset.caseTitle="";
  const label=add("label","Anotações privadas e perguntas a verificar",body),notes=add("textarea",null,label);notes.value=c.notes;notes.maxLength=20000;notes.dataset.caseNotes="";
  const controls=add("div",null,body);controls.className="case-actions";
  const save=btn("Salvar título e anotações",controls,()=>{try{if(!titleInput.value.trim())throw Error("Informe um título");edit(c.id,x=>{x.title=titleInput.value.trim();x.notes=notes.value});message("Título e notas salvos neste dispositivo.")}catch(e){message(e.message)}});save.dataset.caseNotesSave="";
  const pdf=btn("Gerar PDF / JSON consolidado",controls,()=>{if(!isVerified(c)){message("Aguarde a verificação dos hashes.");return}if(titleInput.value!==c.title||notes.value!==c.notes){message("Salve seu título e anotações antes de gerar o relatório.");return}report(c)});pdf.dataset.caseReport="";
  const exportBtn=btn("Exportar cópia do caso (JSON)",controls,()=>{if(!isVerified(c)){message("Aguarde a verificação dos hashes.");return}if(titleInput.value!==c.title||notes.value!==c.notes){message("Salve seu título e anotações antes de exportar.");return}download("caderno-"+c.id+".json",JSON.stringify({type:"transparencia-sp-case",schema:1,case:c},null,2))});exportBtn.dataset.caseExport="";
  const csv=btn("Exportar índice (CSV)",controls,()=>{if(!isVerified(c)){message("Aguarde a verificação dos hashes.");return}csvDownload([["Tipo","Título","Município","Referência","CNPJ","Revisão","Guardado em","SHA-256"],...c.items.map(i=>[i.payload.kind,i.payload.title,i.payload.municipality,i.payload.reference,i.payload.cnpj,i.review,i.capturedAt,i.sha256])])});csv.dataset.caseCsv="";
  pdf.disabled=exportBtn.disabled=csv.disabled=true;
  btn("Excluir caso",controls,()=>{if(!confirm("Excluir este caso do navegador? Exporte uma cópia antes, se desejar recuperá-lo."))return;try{const s=state();s.cases=s.cases.filter(x=>x.id!==c.id);s.active=s.cases[0]?.id||"";commit(s);draw();message("Caso excluído.")}catch(e){message(e.message)}});
  const metrics=add("div",null,body);metrics.className="case-metrics";for(const [l,v] of [["Achados",c.items.length],["Pendente",c.items.filter(x=>x.review==="Pendente").length],["Conferido",c.items.filter(x=>x.review==="Conferido").length],["Solicitar documentos",c.items.filter(x=>x.review==="Solicitar documentos").length]]){const b=add("div",null,metrics);add("small",l,b);add("strong",v,b)}
  const check=add("p","Verificando integridade dos achados…",body);check.dataset.caseIntegrity="";
  validateHashes(c).then(()=>{if(token!==revision)return;verifiedId=c.id;verifiedState=JSON.stringify(c);check.textContent=c.items.length+" achado(s) com SHA-256 conferido.";pdf.disabled=exportBtn.disabled=csv.disabled=false}).catch(e=>{if(token===revision)check.textContent=e.message+". Relatório e exportação desabilitados; preserve o arquivo original."});
  if(!c.items.length){add("p","Nenhum achado guardado. Volte a uma consulta e use “Guardar no caderno”.",body);return}
  const chronology=add("details",null,body);chronology.open=true;add("summary","Linha do tempo — "+timeline(c).length+" eventos datados",chronology);add("p","Datas e valores de cada fonte. Um evento pode aparecer em mais de um achado; não some a coluna.",chronology);htmlTable(chronology,timelineHead,timelineRows(c),"Cronologia documental");
  for(const [idx,i] of c.items.entries()){
   const p=i.payload,card=add("article",null,out);card.className="case-item";card.dataset.caseItem=i.sha256;
   add("small",p.kind+" · "+p.municipality+" · guardado em "+date(i.capturedAt),card);add("h3",p.title,card);
   add("p",[p.reference,p.cnpj?"CNPJ "+p.cnpj:""].filter(Boolean).join(" · "),card);
   const meta=add("details",null,card);add("summary","Ver conteúdo, fontes e integridade",meta);
   htmlTable(meta,["Campo","Registro"],p.fields.map(x=>[x.label,x.value]),"Dados guardados");
   for(const t of p.tables)htmlTable(meta,t.head,t.rows,t.title);
   for(const note of p.notes)add("p",note,meta);for(const u of p.sources){const line=add("p",null,meta);officialLink(u,u,line)}
   const h=add("p","SHA-256: "+i.sha256,meta);h.className="case-hash";
   const row=add("div",null,card);row.className="case-review";const reviewLabel=add("label","Revisão",row),review=add("select",null,reviewLabel);for(const x of ["Pendente","Conferido","Solicitar documentos"])review.add(new Option(x,x));review.value=i.review;review.dataset.caseReview="";
   const commentLabel=add("label","Observação privada",row),comment=add("textarea",null,commentLabel);comment.maxLength=4000;comment.value=i.comment;comment.dataset.caseComment="";
   btn("Salvar revisão",row,()=>{try{edit(c.id,cc=>{const item=cc.items.find(x=>x.sha256===i.sha256);if(!item)throw Error("Achado não localizado");item.review=review.value;item.comment=comment.value});message("Revisão salva.")}catch(e){message(e.message)}}).dataset.caseReviewSave="";
   btn("Remover achado",row,()=>{if(!confirm("Remover este achado do caso?"))return;try{edit(c.id,cc=>{cc.items=cc.items.filter(x=>x.sha256!==i.sha256)});message("Achado removido.")}catch(e){message(e.message)}}).className="case-delete";
   if(p.cnpj)btn("Pesquisar fornecedor em outras cidades",row,()=>{if(localBusy)return;selectTab("cruzar");const f=$("#crossSec form");f.elements.mode.value="exact";f.elements.cnpj.value=p.cnpj;f.elements.cnpj.dispatchEvent(new Event("input",{bubbles:true}));$("#crossSec [data-locations-find]").click()});
  }
 }
 select.onchange=()=>{try{const d=state();if(d.cases.some(c=>c.id===select.value)){d.active=select.value;commit(d);draw();message("Caso selecionado.")}}catch(e){message(e.message)}};
 createForm.onsubmit=e=>{e.preventDefault();try{const title=createForm.elements.title.value.trim(),d=state();if(!title||title.length>150)throw Error("Informe o título");if(d.cases.length>=20)throw Error("Limite de 20 casos");const c=fresh(title);d.cases.push(c);d.active=c.id;commit(d);createForm.reset();draw();message("Caso criado.")}catch(e){message(e.message)}};
 saveResearchFinding=async raw=>{
  if(working)throw Error("Outra gravação está em andamento");working=true;
  try{const payload=TCESPData.casePayload(raw),sha256=await hash(payload),d=state();let c=active(d);if(!c){if(d.cases.length>=20)throw Error("Limite de 20 casos");c=fresh("Pesquisa inicial");d.cases.push(c);d.active=c.id}
   if(c.items.some(i=>i.sha256===sha256))return "Este achado já está no caso “"+c.title+"”.";
   if(c.items.length>=100)throw Error("Limite de 100 achados no caso. Crie outro caso.");c.items.push({sha256,capturedAt:now(),review:"Pendente",comment:"",payload});c.updatedAt=now();commit(d);if(tab==="caderno")draw();return "Guardado no caso “"+c.title+"”.";
  }finally{working=false}
 };
 addEventListener("storage",e=>{if(e.key===KEY&&tab==="caderno"){draw();message("Caderno atualizado em outra aba.")}});
 const old=render;render=function(){old.apply(this,arguments);if(tab==="caderno")draw()};
 const prevReport=$("#reportBtn").onclick,prevCsv=$("#csvBtn").onclick;
 $("#reportBtn").onclick=function(e){if(tab==="caderno"){out.querySelector("[data-case-report]")?.click();return}return prevReport?.call(this,e)};
 $("#csvBtn").onclick=function(e){if(tab==="caderno"){out.querySelector("[data-case-csv]")?.click();return}return prevCsv?.call(this,e)};
 if(tab==="caderno")draw();
})();
