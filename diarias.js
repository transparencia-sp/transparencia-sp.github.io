/* Official municipal per-diem list — independent from TCESP heuristic triage. */
(function(root){
"use strict";
const configs={
 mendonca:{base:"https://transparencia.mendonca.sp.gov.br/transparencia",entity:"1",portal:"https://transparencia.mendonca.sp.gov.br/transparencia/?AcessoIndividual=lnkDiarias"},
 "jose-bonifacio":{base:"https://transparencia.josebonifacio.sp.gov.br",entity:"2",portal:"https://transparencia.josebonifacio.sp.gov.br/Default.aspx?AcessoIndividual=lnkDiarias"}
};
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
const number=(s,y)=>{const m=/^(\d+)(?:\s*[-/]\s*(\d{4}))?$/.exec(String(s??"").trim());return m&&(!m[2]||+m[2]===y)?m[1].replace(/^0+(?=\d)/,""):null};
const source=(city,y)=>configs[city].base+"/VersaoJson/Despesas/?"+new URLSearchParams({ConectarExercicio:y,Listagem:"Diarias",DiaInicioPeriodo:"01",MesInicialPeriodo:"01",DiaFinalPeriodo:"31",MesFinalPeriodo:"12",Ano:y,Empresa:configs[city].entity,MostraDadosConsolidado:"False"});
const totals=rows=>rows.reduce((a,r)=>({gross:a.gross+r.gross,cancelled:a.cancelled+r.cancelled,net:a.net+r.gross-r.cancelled}),{gross:0,cancelled:0,net:0});
function validate(data,city){
 const c=configs[city];if(!c||data?.schema!==1||data.city!==city||data.entity!==c.entity||!data.years||typeof data.years!=="object")throw Error("Base municipal inválida");
 for(const [y,p] of Object.entries(data.years)){
  if(!/^\d{4}$/.test(y)||p.source!==source(city,y)||!Array.isArray(p.rows)||p.rows.length!==p.count||!/^[a-f0-9]{64}$/.test(p.sourceSha256)||!Number.isFinite(Date.parse(p.checkedAt)))throw Error("Recorte municipal inválido");
  for(const r of p.rows){
   if(!/^\d+$/.test(r.emp)||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!r.date.startsWith(y+"-")||!Number.isSafeInteger(r.gross)||!Number.isSafeInteger(r.cancelled)||!Array.isArray(r.topics)||!Array.isArray(r.places)||typeof r.history!=="boolean"||["name","role","org","unit","element","category","quantity","liq","order"].some(k=>typeof r[k]!=="string")||!r.org.startsWith("02"))throw Error("Registro municipal inválido");
  }
  const v=totals(p.rows);if(v.gross!==p.gross||v.cancelled!==p.cancelled)throw Error("Total municipal incompatível");
 }
 return data
}
function indexTC(rows,y){
 const idx=new Map();
 for(const r of rows){
  if(+r.ano!==y||!norm(r.orgao).includes("PREFEITURA"))continue;
  const k=number(r.empenho,y);if(!k)continue;
  if(!idx.has(k))idx.set(k,[]);idx.get(k).push(r)
 }
 return idx
}
function match(row,idx,y){
 const same=idx.get(number(row.emp,y))||[], name=norm(row.name), a=same.filter(r=>name&&norm(r.fornecedor)===name);
 if(!same.length)return {status:"Não localizado"};
 if(!a.length)return {status:"Número localizado; nome diferente"};
 const identities=new Set(a.map(r=>norm(r.orgao)+"|"+String(r.fornecedorId||"NOME:"+name)));
 if(identities.size!==1||a.length!==same.length)return {status:"Ambíguo; conferir documento"};
 const sums={};for(const r of a){
  const v=Number(r.valor);if(Number.isFinite(v))sums[r.evento]=(sums[r.evento]||0)+Math.round(v*100)
 }
 return {status:"Nº e nome coincidem",reference:a[0].empenho,events:a.length,sums}
}
// Only classify explicit non-person labels. A named label does not establish identity.
const kind=r=>!norm(r.name)?"Sem favorecido informado":/^DIARIAS\s+LEI\s+N[º°O]?\s*\d+\s+DE\s+\d{4}$/.test(norm(r.name))||/^FOLHA (?:DE )?DIARIAS$/.test(norm(r.name))?"Rubrica coletiva":"Nome informado";
const monthOf=r=>+r.date.slice(5,7);
function parseCurrency(value){
 const s=String(value??"").trim();if(!s)return null;
 if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s))return Number(s.replace(/\./g,"").replace(",","."));
 if(/^\d+(?:[,.]\d{1,2})?$/.test(s))return Number(s.replace(",","."));
 return NaN
}
function aggregate(rows,key){
 const map=new Map();
 for(const r of rows){const k=key(r),z=map.get(k)||{key:k,count:0,gross:0,cancelled:0,net:0};z.count++;z.gross+=r.gross;z.cancelled+=r.cancelled;z.net+=r.gross-r.cancelled;map.set(k,z)}
 return [...map.values()].sort((a,b)=>b.net-a.net||String(a.key).localeCompare(String(b.key),"pt-BR"))
}
function recurrence(rows){
 const map=new Map();for(const r of rows){const net=r.gross-r.cancelled;if(kind(r)!=="Nome informado"||net<=0)continue;const k=norm(r.name)+"|"+net;const z=map.get(k)||{name:r.name,net,rows:[]};z.rows.push(r);map.set(k,z)}
 return [...map.values()].map(z=>({...z,commitments:new Set(z.rows.map(r=>number(r.emp,+r.date.slice(0,4)))).size,dates:new Set(z.rows.map(r=>r.date)).size})).filter(z=>z.commitments>1).sort((a,b)=>b.commitments-a.commitments||b.net-a.net)
}
function closedMonths(pack,y){
 const d=new Date(pack.checkedAt);if(!Number.isFinite(+d))return 0;
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"numeric"}).formatToParts(d), get=k=>+parts.find(p=>p.type===k)?.value;
 return get("year")>y?12:get("year")===y?get("month")-1:0
}
function comparative(data){
 const entries=data.flatMap(d=>Object.entries(d.years).map(([y,p])=>({city:d.city,year:+y,pack:p})));
 if(!entries.length)return {months:0,rows:[]};
 const months=Math.min(...entries.map(x=>closedMonths(x.pack,x.year)));
 return {months,rows:entries.map(({city,year,pack})=>{const rows=pack.rows.filter(r=>monthOf(r)<=months);return{city,year,checkedAt:pack.checkedAt,source:pack.source,hash:pack.sourceSha256,count:rows.length,...totals(rows),collective:totals(rows.filter(r=>kind(r)==="Rubrica coletiva")).net}}).sort((a,b)=>a.year-b.year||a.city.localeCompare(b.city))}
}
function documentLinks(city,y,r){
 const base=configs[city].base+"/VersaoJson/Despesas/?",common={ConectarExercicio:y,intNumeroEmpenho:r.emp,strTipoEmpenho:"OR",Empresa:configs[city].entity},period={DiaInicioPeriodo:"01",MesInicialPeriodo:"01",DiaFinalPeriodo:"31",MesFinalPeriodo:"12",Ano:y,IDButton:"lnkDespesasPor_NotaEmpenho",MostrarFornecedor:"False",MostraDadosConsolidado:"False"};
 if(!/^[34]\./.test(r.category))return [];
 const url=(Listagem,other={})=>base+new URLSearchParams({...common,Listagem,...other});
 const links=[["Detalhe orçamentário (OR)",url("DetalhesEmpenhoPorNumeroEmpenho",{MostrarFornecedor:"False"})],["Itens do empenho",url("ItensEmpenhoPorNumeroEmpenho")],["Empenhado",url("EmpenhosDespesas_Empenhado_PorNumeroEmpenho",period)],["Liquidado",url("EmpenhosDespesas_Liquidado_PorNumeroEmpenho",period)],["Pago",url("EmpenhosDespesas_Pago_PorNumeroEmpenho",period)]];
 // Avoid passing non-numeric values to a document-specific endpoint.
 if(/^\d+$/.test(r.order))links.push(["Detalhes da ordem de pagamento",url("OrdemPagto_Detalhes_PorNumeroEmpenho",{strNumeroPagto:r.order})],["Parcelas da ordem de pagamento",url("OrdemPagto_Parcelas_PorNumeroEmpenho",{strNumeroPagto:r.order})]);
 if(/^\d+$/.test(r.liq))links.push(["Notas fiscais da liquidação",url("NotasEmpenhoLiquidacao_PorNumeroEmpenho",{strNumeroLiquidacao:r.liq})]);
 return links
}
function dailyHistory(data,common=true){
 const years=Object.keys(data.years).sort();
 const end=common?Math.min(...years.map(y=>closedMonths(data.years[y],+y))):12;
 const groups=new Map();
 for(const y of years){
  for(const r of data.years[y].rows){
   if(monthOf(r)>end)continue;
   const type=kind(r),key=type+"|"+norm(r.name);
   if(!groups.has(key))groups.set(key,{type,label:r.name.trim()||type,rows:[],annual:{}});
   const g=groups.get(key);
   g.rows.push(r);
   g.annual[y]=(g.annual[y]??0)+r.gross-r.cancelled;
  }
 }
 const list=Array.from(groups.values(),g=>({...g,...totals(g.rows)}));
 return {years,end,list:list.sort((a,b)=>b.net-a.net||a.label.localeCompare(b.label,"pt-BR"))}
}
function collectiveRows(data,year="",org="",unit=""){
 return Object.entries(data.years).filter(([y])=>!year||year===y)
  .flatMap(([,pack])=>pack.rows)
  .filter(r=>kind(r)==="Rubrica coletiva"&&(!org||org===r.org)&&(!unit||unit===r.unit))
  .sort((a,b)=>a.date.localeCompare(b.date)||Number(a.emp)-Number(b.emp))
}
function collectiveRequest(city,rows){
 const groups=new Map();
 for(const r of rows){
  const key=[r.date.slice(0,4),r.org,r.unit,r.name].join(" · ");
  if(!groups.has(key))groups.set(key,new Set());
  groups.get(key).add(r.emp)
 }
 const refs=[...groups].map(([key,ids])=>key+" — empenhos "+[...ids].join(", ")+".");
 return [
  "À Prefeitura de "+city,
  "Assunto: identificação das diárias registradas em rubricas coletivas",
  "Solicito acesso aos registros que discriminam as diárias vinculadas aos empenhos abaixo, identificados na listagem municipal de diárias. Os números estão agrupados por exercício, órgão, unidade e rubrica.",
  refs.join("\n"),
  "Para cada empenho, solicito a relação dos beneficiários, com nome, cargo, destino, finalidade, datas da viagem, quantidade de diárias, valor unitário e total individual, além dos valores anulados ou restituídos, se houver.",
  "Solicito também as referências ou cópias das autorizações, liquidações, ordens de pagamento e prestações de contas correspondentes. Caso um documento abranja vários beneficiários, peço que seja indicada a vinculação dos valores a cada um.",
  "Prefiro receber os dados em formato aberto, se disponível, e os documentos por meio eletrônico. Podem ser ocultados dados bancários, CPF e outros dados pessoais desnecessários à consulta. Se as informações já estiverem publicadas, peço os links diretos ou o caminho para localizá-las."
 ].join("\n\n")
}
function compareCollective(data,first,last,org="",unit="",month=0){
 if(!data.years[first]||!data.years[last]||+first>=+last)throw Error("Escolha exercícios em ordem crescente.");
 const end=Math.min(closedMonths(data.years[first],+first),closedMonths(data.years[last],+last));
 if(!Number.isInteger(month)||month<0||month>end)throw Error("Mês fora do período comum.");
 const rows=collectiveRows(data,"",org,unit).filter(r=>[first,last].includes(r.date.slice(0,4))&&monthOf(r)<=end&&(!month||monthOf(r)===month));
 function difference(records){
  const values=[first,last].map(y=>{
   const a=records.filter(r=>r.date.startsWith(y+"-"));
   if(!a.length)return null;
   const count=new Set(a.map(r=>number(r.emp,+y))).size,net=totals(a).net;
   return {count,net,average:Math.round(net/count)}
  });
  const [a,b]=values,delta=a&&b?b.net-a.net:null;
  return {values,delta,rate:delta!==null&&a.net>0?delta/a.net:null}
 }
 const departments=aggregate(rows,r=>r.org).map(({key})=>({key,...difference(rows.filter(r=>r.org===key))}));
 const months=Array.from({length:end},(_,i)=>i+1).filter(m=>!month||m===month).map(m=>({key:m,...difference(rows.filter(r=>monthOf(r)===m))}));
 return {end,rows,departments,months,total:difference(rows)}
}
const api={compareCollective,collectiveRows,collectiveRequest,dailyHistory,configs,source,number,totals,validate,indexTC,match,kind,aggregate,recurrence,closedMonths,comparative,documentLinks,parseCurrency};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
root.MunicipalDiarias=api;
api.mount=function(){
 const host=document.getElementById("travelSec");if(!host||!root.TCESP_CITY)return;
 const city=CITY.id,c=configs[city],peer=Object.keys(configs).find(k=>k!==city),cityName=k=>k==="mendonca"?"Mendonça":"José Bonifácio", notes=["Fonte municipal: listagem Diárias, somente Prefeitura (não consolidada). O valor líquido exibido é bruto menos anulações; não equivale necessariamente ao total pago.","A data é a data da listagem, não necessariamente da viagem. O número de liquidação e a ordem de pagamento são referências da fonte, não prova de execução.","Correspondência por exercício, Prefeitura, número de empenho e nome normalizado. É candidato documental, não confirmação da identidade. Totais TCESP por empenho referem-se a todo exercício carregado, nunca são somados ao total municipal.","Temas e locais são menções extraídas por palavras-chave do histórico, não destinos verificados. Texto integral, CPF/CNPJ pessoal e dados potencialmente sensíveis não são republicados; consultar o histórico original na fonte.","Ausência de registro em qualquer fonte não significa ausência de gasto. Não há inferência de irregularidade."];
 let state=null,pending=null,err="",page=0,filter="",sort="date",org="",min="",max="",statusFilter="",scopeKey="",current=null,kindFilter="",exactName="",exactNet=null,localMonth=0,peerState=null,peerPending=null,peerError="";
 const add=(parent,tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));parent.append(e);return e};
 const captureLabel=p=>p.captureMethod==="browser-rendered-json"?"captura direta da API pelo navegador":"resposta da API por coleta automática";
 const cash=v=>brl(v/100),isoDate=s=>s?.split("-").reverse().join("/")||"—",localDate=s=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}),fmt=v=>v.toLocaleString("pt-BR"),link=(p,label,url)=>add(p,"a",label,{href:url,target:"_blank",rel:"noopener noreferrer"});
 const button=(p,label,fn)=>{const b=add(p,"button",label,{type:"button"});b.onclick=fn;return b};
 function ensurePeer(){
  if(!c||peerState||peerPending||peerError)return;
  peerPending=fetch("updates/diarias/"+peer+".json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()}).then(d=>{peerState=validate(d,peer)}).catch(e=>{peerError=e.message}).finally(()=>{peerPending=null;if(tab==="diarias")render()});
 }
 function ensure(){
  if(!c||state||pending||err)return;
  pending=fetch("updates/diarias/"+city+".json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()}).then(d=>{state=validate(d,city)}).catch(e=>{err="Base municipal ainda indisponível ("+e.message+")."}).finally(()=>{pending=null;if(tab==="diarias")render()});
 }
 function rowCells(r,m){return [isoDate(r.date),r.name||"Não informado",r.role||"—",r.emp,r.liq||"—",r.order||"—",r.org,r.unit||"—",r.element,r.category||"—",r.quantity||"—",cash(r.gross),cash(r.cancelled),cash(r.gross-r.cancelled),r.topics.join("; ")||"—",r.places.join("; ")||"—",m.status,kind(r)]}
 const heads=["Data na fonte","Favorecido","Cargo","Empenho","Liquidação","Ordem de pagamento","Órgão","Unidade","Elemento","Categoria","Quantidade informada","Bruto","Anulações","Líquido aritmético","Temas mencionados","Locais mencionados","Cotejo TCESP","Tipo de identificação"];
 const csvRows=(items,pack,y)=>[[...heads,"Fonte","Extração (UTC)","SHA-256 da captura de origem"],...items.map(x=>[...rowCells(x.r,x.m),source(city,y),pack.checkedAt,pack.sourceSha256])];
 const shortHeads=["Data","Favorecido","Empenho","Órgão","Líquido","Cotejo TCESP","Ações"];
 function table(p,header,rows){const wrap=add(p,"div",undefined,{class:"audit-tablewrap"}),t=add(wrap,"table",undefined,{class:"audit-table"}),head=add(add(t,"thead"),"tr");header.forEach(x=>add(head,"th",x));const b=add(t,"tbody");rows.forEach(row=>{const tr=add(b,"tr");row.forEach(v=>add(tr,"td",v))});return b}
 function report(p,record=null){
  if(!current)return;
  const {y,items,pack,coverage}=current, data=record?[record]:items,v=totals(data.map(x=>x.r));
  const tables=[[0,1,3,4,5,11,12,13,16],[0,1,3,2,6,7,8,9,10,17],[0,1,3,14,15]].map((cols,j)=>({caption:["Valores e referências financeiras","Classificação do registro","Menções extraídas do histórico"][j],rows:[heads,...data.map(x=>rowCells(x.r,x.m))].map((r,i)=>({header:i===0,cells:cols.map(k=>({text:String(r[k]),span:1}))}))}));
  if(!record){const summaryRows=[["Tipo de identificação","Registros","Bruto","Anulações","Líquido aritmético"],...aggregate(data.map(x=>x.r),kind).map(z=>[z.key,z.count,cash(z.gross),cash(z.cancelled),cash(z.net)])];tables.unshift({caption:"Identificação na fonte municipal",rows:summaryRows.map((r,i)=>({header:i===0,cells:r.map(t=>({text:String(t),span:1}))}))})}
  const summary={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:city,scope:record?"Diária municipal — empenho "+record.r.emp:"Diárias oficiais — "+y,portal:"https://transparencia-sp.github.io/",globalFilters:{Exercício:String(y),Entidade:"Prefeitura, código "+c.entity,Competência:document.getElementById("mes").value||"Todas",Pesquisa:filter||"Todas",Órgão:org||"Todos","Valor mínimo":min||"Sem filtro","Valor máximo":max||"Sem filtro",Cotejo:statusFilter||"Todos","Tipo de identificação":kindFilter||"Todos","Nome exato":exactName||"Todos","Valor líquido exato":exactNet===null?"Todos":cash(exactNet),"Mês local":localMonth?MONTHS[localMonth]:"Todos",CoberturaTCESP:coverage,Extração:localDate(pack.checkedAt),"Método de coleta":captureLabel(pack)},controls:[],metrics:[{label:"Registros",value:String(data.length)},{label:"Valor bruto",value:cash(v.gross)},{label:"Anulações",value:cash(v.cancelled)},{label:"Líquido aritmético",value:cash(v.net)}],charts:[],tables,sources:[c.portal,source(city,y),tceExpenseUrl(y),...(record?documentLinks(city,y,record.r).map(x=>x[1]):[])],notes:[...notes,"Rubrica coletiva identifica apenas denominações expressamente coletivas, não uma pessoa. Nome informado não confirma identidade."],evidence:{municipality:city,entity:c.entity,captureMethod:captureLabel(pack),sourceSha256:pack.sourceSha256,checkedAt:pack.checkedAt,records:data},lines:[]};
  openDocumentaryReport?.(p,summary.scope,true,summary)
 }
 function detail(p,item){
  const {r,m}=item,{y,coverage,pack}=current;p.replaceChildren();
  add(p,"h3","Empenho "+r.emp+" · "+(r.name||"Favorecido não informado"));
  table(p,["Campo","Informação"],heads.map((h,i)=>[h,rowCells(r,m)[i]]));
  const sources=add(p,"p");link(sources,"Histórico e documentos na fonte municipal",c.portal);sources.append(" · ");link(sources,"Listagem JSON oficial do exercício",source(city,y));sources.append(" · ");for(const [label,url] of documentLinks(city,y,r)){link(sources,label,url);sources.append(" · ")}link(sources,"Consulta no TCESP",tceExpenseUrl(y));
  add(p,"p","Atalhos documentais oficiais por empenho (tipo OR quando classificação orçamentária); a disponibilidade e o conteúdo devem ser conferidos na origem.");
  if(kind(r)==="Nome informado"&&root.MunicipalFolha?.traceName(r.name))button(p,"Rastrear nome na folha e despesas",()=>root.MunicipalFolha.openTrace(r.name));
  if(kind(r)==="Rubrica coletiva")add(p,"p","Rubrica coletiva: o registro municipal não discrimina beneficiários individuais. Não atribua este valor a uma pessoa.",{class:"value-hint"});
  if(peerState&&kind(r)==="Nome informado"){
   const hits=Object.entries(peerState.years).flatMap(([yr,p])=>p.rows.filter(x=>kind(x)==="Nome informado"&&norm(x.name)===norm(r.name)).map(x=>({yr,x})));
   if(hits.length){add(p,"h4","Mesmo nome em "+cityName(peer)+" (não confirma identidade)");table(p,["Exercício","Registros","Líquido aritmético"],aggregate(hits.map(h=>h.x),x=>x.date.slice(0,4)).map(z=>[z.key,z.count,cash(z.net)]));link(p,"Consultar outro município","?municipio="+peer+"#diarias")}
  }
  add(p,"p",r.history?"O histórico original existe na fonte; consulte pelo nº do empenho.":"A fonte não informou histórico.");
  add(p,"p","Cobertura TCESP carregada: "+coverage+". "+m.status+".");
  if(m.sums){table(p,["Estágio TCESP (exercício carregado)","Valor localizado"],["Empenhado","Reforço","Anulação","Valor Liquidado","Valor Pago"].map(k=>[k,k in m.sums?cash(m.sums[k]):"Não localizado"]));button(p,"Abrir Raio-X do empenho TCESP",()=>{selectTab("auditoria");openCommitment(m.reference)})}
  const tools=add(p,"div",undefined,{class:"report-dossier-tools"});button(tools,"PDF deste registro",()=>report(p,item));
  researchSaveButton(tools,()=>({schema:1,kind:"Relatório documental",title:"Diária — empenho "+r.emp+" · "+(r.name||"Não informado"),municipality:CITY.nome,reference:r.emp,cnpj:"",fields:[...heads.map((label,i)=>({label,value:rowCells(r,m)[i]})),{label:"Extração da fonte",value:pack.checkedAt},{label:"SHA-256 da captura municipal",value:pack.sourceSha256},{label:"Cobertura TCESP",value:coverage}],tables:[],timeline:[{date:r.date,event:"Data da listagem municipal",reference:r.emp,cents:r.gross-r.cancelled}],sources:[c.portal,source(city,y),tceExpenseUrl(y),...documentLinks(city,y,r).map(x=>x[1])],notes,portalVersion:APP_VERSION}));
  p.scrollIntoView({block:"start"})
 }
 const selection={year:"",org:"",unit:"",open:new URLSearchParams(location.search).get("coletivas")==="1"};
 function collectivePanel(parent){
  const all=collectiveRows(state);
  if(!all.length)return;
  const panel=add(parent,"details",undefined,{class:"card audit-section","data-diarias-collective":""});
  panel.open=selection.open;
  panel.ontoggle=()=>{if(panel.isConnected)selection.open=panel.open};
  add(panel,"summary","Diárias coletivas por órgão · "+cash(totals(all).net)+" em "+fmt(all.length)+" registros na base");
  const note="Consulta independente dos filtros anuais. Confira o período e as datas de coleta abaixo. A data é a da listagem. O líquido corresponde ao bruto menos anulações. A rubrica não identifica beneficiários nem confirma pagamento.";
  add(panel,"p",note);
  const available=Object.keys(state.years).sort();
  const initial=new URLSearchParams(location.search);
  if(!selection.ready){
   selection.ready=true;
   selection.last=available.at(-1);
   selection.first=available.at(-2);
   selection.month=0;
   selection.compare=available.length>1&&initial.get("comparar")==="1";
   if(selection.compare){
    selection.open=panel.open=true;
    const a=initial.get("de"),b=initial.get("ate");
    if(available.includes(a)&&available.includes(b)&&a<b){selection.first=a;selection.last=b}
    const organ=initial.get("orgDiarias");
    if(all.some(r=>r.org===organ))selection.org=organ
   }
  }
  const mode=add(panel,"div",undefined,{class:"report-dossier-tools"});
  const toggle=button(mode,"Comparar exercícios",()=>{
   selection.compare=!selection.compare;
   selection.year="";selection.month=0;draw()
  });
  toggle.hidden=available.length<2;
  const pair=add(panel,"div",undefined,{class:"daily-filters"});
  function yearSelect(label,key){
   const s=add(add(pair,"label",label),"select");
   s.onchange=()=>{
    selection[key]=s.value;
    if(selection.first>=selection.last)selection.last=available.find(y=>y>selection.first);
    selection.month=0;draw()
   };
   return options=>{s.replaceChildren();for(const y of options)s.add(new Option(y,y));s.value=selection[key]}
  }
  const from=yearSelect("Ano-base","first"),to=yearSelect("Ano de comparação","last");

  const controls=add(panel,"div",undefined,{class:"daily-filters"});
  function pick(label,key,empty){
   const s=add(add(controls,"label",label),"select");
   s.onchange=()=>{selection[key]=s.value;if(key==="year")selection.org="";if(key!=="unit")selection.unit="";draw()};
   return values=>{
    s.replaceChildren();s.add(new Option(empty,""));
    for(const v of [...new Set(values)].filter(Boolean).sort())s.add(new Option(v,v));
    s.value=selection[key]
   }
  }
  const years=pick("Exercício das diárias coletivas","year","Todos os exercícios");
  const orgs=pick("Órgão das diárias coletivas","org","Todos os órgãos");
  const units=pick("Unidade das diárias coletivas","unit","Todas as unidades");
  const out=add(panel,"div");
  function draw(){
   toggle.textContent=selection.compare?"Voltar à consulta por exercício":"Comparar exercícios";
   pair.style.display=selection.compare?"grid":"none";
   controls.childNodes[0].style.display=selection.compare?"none":"";
   if(selection.compare){
    from(available.slice(0,-1));to(available.filter(y=>y>selection.first))
   }
   years(all.map(r=>r.date.slice(0,4)));
   const base=collectiveRows(state,selection.year);
   orgs(base.map(r=>r.org));
   units(base.filter(r=>!selection.org||selection.org===r.org).map(r=>r.unit));
   const comparison=selection.compare?compareCollective(state,selection.first,selection.last,selection.org,selection.unit,selection.month):null;
   const rows=comparison?comparison.rows:collectiveRows(state,selection.year,selection.org,selection.unit);
   const extra=[];
   let period=selection.year||"Todos os exercícios até cada extração";
   const method="Usamos meses encerrados antes das duas coletas, com cobertura possivelmente parcial. Valores nominais. Traço indica ausência de registros ou cálculo indisponível. Só calculamos o percentual com base positiva. Um empenho pode reunir várias pessoas ou viagens.";
   out.replaceChildren();
   if(comparison){
    const {first,last}=selection;
    const {end,total,departments,months}=comparison;
    if(!end){add(out,"p","Ainda não há mês encerrado em comum entre as duas extrações.");return}
    period=(selection.month?MONTHS[selection.month]:end===1?"Janeiro":"Janeiro a "+MONTHS[end].toLowerCase())+" · "+first+" e "+last;
    add(out,"h3",period);
    add(out,"p",method,{class:"value-hint"});
    if(selection.month)button(out,"Voltar aos meses em comum",()=>{selection.month=0;draw()});
    if(selection.org||selection.unit)button(out,"Mostrar todos os órgãos",()=>{selection.org=selection.unit="";draw()});
    const percent=r=>r===null?"—":r.toLocaleString("pt-BR",{style:"percent",maximumFractionDigits:1});
    const metric=(x,field)=>x?field==="count"?fmt(x.count):cash(x[field]):"—";
    const head=label=>[label,"Líquido "+first,"Líquido "+last,"Diferença","Variação","Empenhos "+first,"Empenhos "+last];
    const line=(key,z)=>[key,...z.values.map(x=>metric(x,"net")),z.delta===null?"—":cash(z.delta),percent(z.rate),...z.values.map(x=>metric(x,"count"))];
    const byDept=[head("Órgão"),...departments.map(z=>line(z.key,z)),line("Total do recorte",total)];
    const monthly=[head("Mês"),...months.map(z=>line(MONTHS[z.key],z))];
    const mean=[["Exercício","Empenhos","Líquido médio por empenho"],...[first,last].map((y,i)=>[y,metric(total.values[i],"count"),metric(total.values[i],"average")])];
    function drill(grid,items,action){
     const tb=table(out,[...grid[0],"Detalhar"],grid.slice(1).map(r=>[...r,""]));
     items.forEach((z,i)=>{
      if(z.values.some(Boolean))button(tb.rows[i].lastElementChild,"Detalhar "+(typeof z.key==="number"?MONTHS[z.key]:z.key),()=>{action(z.key);draw()})
     })
    }
    if(!selection.org)drill(byDept,departments,key=>{selection.org=key});
    else table(out,byDept[0],byDept.slice(1,-1));
    table(out,mean[0],mean.slice(1));
    if(!selection.month){
     add(out,"h3","Evolução mês a mês");
     drill(monthly,months,key=>{selection.month=key})
    }
    extra.push(["Comparação por órgão",byDept],["Média por empenho",mean],["Comparação mensal",monthly]);
    if(rows.length)button(out,"CSV da comparação",()=>csvDownload([["Município",CITY.nome],["Período",period],["Órgão",selection.org||"Todos"],["Unidade",selection.unit||"Todas"],[method],...extra.flatMap(([caption,grid])=>[[caption],...grid]),...[first,last].map(y=>[y,state.years[y].checkedAt,state.years[y].source])]))
   }

   if(!rows.length){add(out,"p","Sem registros coletivos neste recorte.");return}
   const v=totals(rows),byOrg=aggregate(rows,r=>r.org);
   const count=new Set(rows.map(r=>r.date.slice(0,4)+"/"+r.emp)).size;
   add(out,"p",fmt(rows.length)+" registros · "+fmt(count)+" empenhos por exercício e número · "+cash(v.net)+" líquidos no recorte",{role:"status"});
   const summary=[["Órgão","Registros","Bruto","Anulações","Líquido","% do líquido filtrado"],...byOrg.map(z=>[z.key,fmt(z.count),cash(z.gross),cash(z.cancelled),cash(z.net),v.net>0&&byOrg.every(x=>x.net>=0)?(z.net/v.net).toLocaleString("pt-BR",{style:"percent",maximumFractionDigits:1}):"—"])];
   if(!comparison)table(out,summary[0],summary.slice(1));
   const annual=aggregate(rows,r=>r.date.slice(0,4)).sort((a,b)=>a.key.localeCompare(b.key));
   if(comparison)for(const key of [selection.first,selection.last])if(!annual.some(z=>z.key===key))annual.push({key,count:0,net:null});
   annual.sort((a,b)=>a.key.localeCompare(b.key));
   const sources=annual.map(z=>state.years[z.key]);
   const breakdown=[["Ano","Registros","Líquido","Extração","Última tentativa"],...annual.map((z,i)=>[z.key,fmt(z.count),z.net===null?"—":cash(z.net),localDate(sources[i].checkedAt),state.failures?.[z.key]?"Falhou · mantida a coleta anterior":"Sem falha indicada"])];
   table(out,breakdown[0],breakdown.slice(1));
   const tools=add(out,"div",undefined,{class:"report-dossier-tools"});
   const ledger=[["Data","Empenho","Liquidação","Ordem","Unidade","Bruto","Anulações","Líquido"],...rows.map(r=>[isoDate(r.date),r.emp,r.liq||"—",r.order||"—",r.unit||"—",cash(r.gross),cash(r.cancelled),cash(r.gross-r.cancelled)])];
   button(tools,"CSV dos empenhos",()=>csvDownload([["Município","Órgão","Rubrica",...ledger[0],"Fonte","Extração","SHA-256"],...rows.map((r,i)=>{
    const p=state.years[r.date.slice(0,4)];
    return [CITY.nome,r.org,r.name,...ledger[i+1].slice(0,5),...[r.gross,r.cancelled,r.gross-r.cancelled].map(x=>(x/100).toFixed(2).replace(".",",")),p.source,p.checkedAt,p.sourceSha256]
   })]));
   button(tools,"PDF / JSON das diárias coletivas",()=>{
    const scope="Diárias coletivas · "+CITY.nome;
    const tables=[summary,breakdown,ledger].map((grid,i)=>({caption:["Distribuição por órgão","Exercícios e cobertura","Empenhos da listagem municipal"][i],rows:grid.map((row,j)=>({header:j===0,cells:row.map(text=>({text:String(text),span:1}))}))}));
    for(const [caption,grid] of extra)tables.push({caption,rows:grid.map((row,j)=>({header:j===0,cells:row.map(text=>({text:String(text),span:1}))}))});
    openDocumentaryReport(panel,scope,true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:city,scope,portal:"https://transparencia-sp.github.io/",globalFilters:{Período:period,Órgão:selection.org||"Todos",Unidade:selection.unit||"Todas"},controls:[],metrics:[{label:"Registros",value:String(rows.length)},{label:"Empenhos",value:String(count)},{label:"Líquido",value:cash(v.net)}],charts:[],tables,sources:[c.portal,...sources.map(p=>p.source)],notes:comparison?[note,method]:[note],lines:[],evidence:{records:rows,captures:sources.map(({source,checkedAt,sourceSha256})=>({source,checkedAt,sourceSha256}))}})
   });
   const request=add(out,"details");
   add(request,"summary","Preparar pedido de informação para estes empenhos");
   add(request,"p","Confira a minuta antes de protocolar. O portal não envia o pedido.");
   const area=add(request,"textarea",undefined,{rows:10,"aria-label":"Minuta por órgão e exercício"});
   area.style.cssText="width:100%;margin:10px 0";
   area.value=collectiveRequest(CITY.nome,rows);
   area.readOnly=true;
   const actions=add(request,"div",undefined,{class:"report-dossier-tools"});
   const status=add(request,"p","",{role:"status"});
   button(actions,"Copiar minuta",async()=>{try{await navigator.clipboard.writeText(area.value);status.textContent="Minuta copiada."}catch{area.focus();area.select();status.textContent="Texto selecionado para cópia manual."}});
   button(actions,"Baixar minuta em TXT",()=>download("pedido-diarias-"+city+"-"+(selection.year||"todos")+".txt",area.value,"text/plain;charset=utf-8"));
   link(actions,"Portal municipal",c.portal);
   const list=add(out,"details");
   add(list,"summary","Conferir registros e fontes ("+rows.length+")");
   list.open=!!comparison&&!!selection.month;
   const body=table(list,[...ledger[0],"Fonte"],ledger.slice(1).map(row=>[...row,""]));
   [...body.rows].forEach((tr,i)=>{
    const r=rows[i],y=r.date.slice(0,4);
    link(tr.lastElementChild,"Listagem "+y,state.years[y].source)
   })
  }
  draw()
 }
 const historyState={open:false,query:"",common:true,type:"",page:0};
 function historyPanel(parent){
  const h=historyState;
  const panel=add(parent,"details",undefined,{class:"card audit-section","data-diarias-history":""});
  panel.open=h.open;
  panel.ontoggle=()=>{if(panel.isConnected)h.open=panel.open};
  add(panel,"summary","Histórico por favorecido e rubrica coletiva · "+CITY.nome);
  add(panel,"p","Consulta independente dos filtros anuais. Agrupa grafias sem distinguir acentos e maiúsculas. Pode reunir homônimos. Rubricas coletivas não identificam pessoas.");
  const controls=add(panel,"div",undefined,{class:"daily-filters"});
  const field=add(controls,"label","Nome ou rubrica");
  const input=add(field,"input",undefined,{type:"search",placeholder:"Digite parte do nome"});
  input.value=h.query;
  const select=(label,options,value,change)=>{
   const s=add(add(controls,"label",label),"select");
   for(const [k,v] of options)s.add(new Option(v,k));
   s.value=value;s.onchange=()=>{change(s.value);refresh()};return s
  };
  select("Identificação",[["","Todas"],...["Nome informado","Rubrica coletiva","Sem favorecido informado"].map(t=>[t,t])],h.type,v=>h.type=v);
  select("Período",[["common","Meses encerrados em comum"],["full","Tudo até cada extração"]],h.common?"common":"full",v=>h.common=v==="common");
  input.oninput=()=>{h.query=input.value;refresh()};
  const sources=add(panel,"p",undefined,{class:"value-hint"});
  for(const [y,p] of Object.entries(state.years)){
   link(sources,y+" · "+localDate(p.checkedAt),p.source);
   sources.append(state.failures?.[y]?" (última coleta falhou, mantida a anterior) ":" ")
  }
  const output=add(panel,"div");
  let data=dailyHistory(state,h.common);
  function refresh(){h.page=0;data=dailyHistory(state,h.common);draw()}
  function draw(){
   output.replaceChildren();
   const {years,end,list}=data;
   if(!end){add(output,"p","Sem mês encerrado comum. Selecione tudo até cada extração.");return}
   const term=norm(h.query);
   const found=list.filter(g=>(!h.type||g.type===h.type)&&norm(g.label).includes(term));
   const rows=found.flatMap(g=>g.rows),total=totals(rows);
   add(output,"p",(h.common?"Janeiro a "+MONTHS[end].toLowerCase()+" de cada ano.":"Os anos podem cobrir períodos diferentes.")+" A data é a da listagem. A cobertura pode ser parcial. Traço indica ausência de registro. Líquido = bruto menos anulações, sem confirmação de pagamento.");
   add(output,"p",fmt(found.length)+" grupos · "+fmt(rows.length)+" registros · "+cash(total.net)+" líquidos no recorte",{role:"status"});
   if(!found.length)return;
   function exportRows(records){
    csvDownload([["Município",...heads.filter(x=>x!=="Cotejo TCESP"),"Fonte","Extração","SHA-256 da fonte"],...records.map(r=>{
     const pack=state.years[r.date.slice(0,4)];
     const cells=rowCells(r,{status:""});
     cells.splice(heads.indexOf("Cotejo TCESP"),1);
     cells.splice(11,3,...[r.gross,r.cancelled,r.gross-r.cancelled].map(v=>(v/100).toFixed(2).replace(".",",")));
     return [CITY.nome,...cells,pack.source,pack.checkedAt,pack.sourceSha256]
    })])
   }
   const tools=add(output,"div",undefined,{class:"report-dossier-tools"});
   button(tools,"CSV do histórico filtrado",()=>exportRows(rows));
   const size=12,start=h.page*size,shown=found.slice(start,start+size);
   const body=table(output,["Nome ou rubrica","Identificação",...years,"Líquido acumulado","Registros"],shown.map(g=>[g.label,g.type,...years.map(y=>g.annual[y]===undefined?"—":cash(g.annual[y])),cash(g.net),""]));
   const nav=add(output,"div",undefined,{class:"report-dossier-tools"});
   button(nav,"Anterior",()=>{h.page--;draw()}).disabled=!start;
   add(nav,"span",(start+1)+"–"+(start+shown.length)+" de "+found.length);
   button(nav,"Próxima",()=>{h.page++;draw()}).disabled=start+size>=found.length;
   const detail=add(output,"section",undefined,{tabindex:"-1"});
   [...body.rows].forEach((tr,i)=>{
    const g=shown[i];
    button(tr.lastElementChild,"Ver "+g.rows.length,()=>{
     detail.replaceChildren();
     add(detail,"h3",g.label);
     add(detail,"p","Bruto "+cash(g.gross)+" · Anulações "+cash(g.cancelled)+" · Líquido "+cash(g.net));
     button(detail,"CSV deste grupo",()=>exportRows(g.rows));
     const records=[...g.rows].sort((a,b)=>b.date.localeCompare(a.date));
     const tb=table(detail,["Data","Empenho","Órgão","Cargo","Bruto","Anulações","Líquido","Fonte"],records.map(r=>[isoDate(r.date),r.emp,r.org,r.role||"—",cash(r.gross),cash(r.cancelled),cash(r.gross-r.cancelled),""]));
     [...tb.rows].forEach((row,j)=>{
      const r=records[j],y=r.date.slice(0,4),cell=row.lastElementChild;
      link(cell,"Listagem "+y,state.years[y].source);
      const docs=documentLinks(city,+y,r);
      if(docs.length){const links=add(cell,"details");add(links,"summary","Documentos");for(const [name,url] of docs)link(add(links,"p"),name,url)}
     });
     detail.focus()
    })
   })
  }
  draw()
 }
 function mountOfficial(){
  if(tab!=="diarias")return;
  const year=+document.getElementById("ano").value, month=+document.getElementById("mes").value, globalOrg=document.getElementById("orgao").value, q=norm(document.getElementById("q").value);
  const oldBody=Array.from(host.childNodes);const box=document.createElement("section");box.className="card audit-section daily-audit";box.dataset.diariasOfficial="";
  host.prepend(box);
  const old=add(host,"details",undefined,{class:"card"});add(old,"summary","Triagem TCESP — pagamentos pessoais eventuais (não são diárias confirmadas)");oldBody.forEach(e=>old.append(e));
  document.getElementById("workspaceTitle").textContent="Diárias e viagens";
  document.getElementById("workspaceDescription").textContent="Dados de origem municipal e cotejo documental com o TCESP.";
  current=null;
  add(box,"h2","Diárias e viagens — fonte municipal");
  if(!c){add(box,"p","Integração documental ainda não configurada para "+CITY.nome+". Disponível inicialmente em Mendonça e José Bonifácio. A triagem TCESP fica abaixo, separada.");return}
  add(box,"p","Prefeitura · exercício "+year+" · fonte oficial não consolidada.");
  const src=add(box,"p");link(src,"Portal municipal de diárias",c.portal);src.append(" · ");link(src,"Dados abertos (JSON)",source(city,year));
  if(globalOrg==="Câmara"){add(box,"p","A Câmara não está incluída nesta integração. Selecione Prefeitura ou Todos.");return}
  if(!state){add(box,"p",err||"Carregando dados oficiais…",{role:"status"});if(err)button(box,"Tentar novamente",()=>{err="";ensure();render()});ensure();return}
  collectivePanel(box);
  historyPanel(box);
  const pack=state.years[String(year)],failure=state.failures?.[String(year)];
  if(!pack){add(box,"p",failure?"Consulta municipal indisponível para este exercício.":"Exercício ainda não extraído. A coleta inicial cobre os três exercícios mais recentes.",{role:"status"});return}
  add(box,"p","Extração: "+localDate(pack.checkedAt)+" · "+fmt(pack.count)+" registros no exercício · "+captureLabel(pack)+"."+(failure?" Última tentativa automática falhou; exibindo a última extração válida.":""));
  add(box,"p",notes[0]+" "+notes[1],{class:"value-hint"});
  if(!pack.rows.length)add(box,"p","A fonte devolveu lista vazia; isso não certifica inexistência de despesas.");
  const key=[year,month,globalOrg,q].join("|");if(scopeKey!==key){page=0;org="";exactName="";exactNet=null;localMonth=0;scopeKey=key}
  const conv=parseCurrency;
  const moneyValid=v=>v===null||Number.isFinite(v)&&v>=0;
  // Municipal comparisons are not constrained by local filters and explicitly identify the common period.
  ensurePeer();
  const compare=add(box,"details",undefined,{class:"card audit-section","data-diarias-compare":""});compare.open=true;add(compare,"summary","Comparativo histórico e entre municípios");
  const comp=comparative(peerState?[state,peerState]:[state]);
  add(compare,"p",comp.months?"Jan a "+MONTHS[comp.months]+" de cada exercício (meses encerrados antes das extrações). Recorte independente dos filtros abaixo; não comprova cobertura integral.":"Nenhum mês encerrado comum disponível.");
  if(peerPending)add(compare,"p","Carregando comparação com "+cityName(peer)+"…",{role:"status"});
  if(peerError){add(compare,"p","Comparação externa indisponível; nenhum resultado zero foi presumido.");button(compare,"Tentar comparação novamente",()=>{peerError="";ensurePeer();render()})}
  if(comp.months){table(compare,["Município","Exercício","Registros","Bruto","Anulações","Líquido aritmético","Rubrica coletiva","Fonte"],comp.rows.map(z=>[cityName(z.city),String(z.year),fmt(z.count),cash(z.gross),cash(z.cancelled),cash(z.net),cash(z.collective),localDate(z.checkedAt)]));const links=add(compare,"p");link(links,"Abrir diárias de "+cityName(peer),"?municipio="+peer+"#diarias");links.append(" · ");button(links,"CSV comparativo com fontes",()=>csvDownload([["Município","Exercício","Meses (jan até)","Registros","Bruto","Anulações","Líquido aritmético","Rubrica coletiva","Extração UTC","Fonte","SHA-256"],...comp.rows.map(z=>[cityName(z.city),z.year,comp.months,z.count,cash(z.gross),cash(z.cancelled),cash(z.net),cash(z.collective),z.checkedAt,z.source,z.hash])]));button(links,"PDF comparativo",()=>{const cols=["Município","Exercício","Registros","Bruto","Anulações","Líquido aritmético","Rubrica coletiva","Extração"],rows=[cols,...comp.rows.map(z=>[cityName(z.city),z.year,z.count,cash(z.gross),cash(z.cancelled),cash(z.net),cash(z.collective),localDate(z.checkedAt)])];openDocumentaryReport(compare,"Comparativo de diárias — meses equivalentes",true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:peerState?cityName(city)+" / "+cityName(peer):cityName(city),municipalityId:city,scope:"Comparativo de diárias — meses equivalentes",portal:"https://transparencia-sp.github.io/",globalFilters:{Período:"Janeiro a "+MONTHS[comp.months],Entidade:"Prefeitura, não consolidada"},metrics:[],controls:[],charts:[],tables:[{caption:"Valores nominais em meses equivalentes",rows:rows.map((r,i)=>({header:i===0,cells:r.map(t=>({text:String(t),span:1}))}))}],sources:[...new Set(comp.rows.map(z=>z.source))],notes:[notes[0],"Meses encerrados antes das extrações; não certifica que cada fonte publicou todos os registros. Comparação nominal, sem correção inflacionária ou demográfica. Não aplica os filtros locais. A ausência de um município/exercício equivale a base indisponível, não zero."],evidence:{comparison:comp},lines:[]})})}
  const controls=add(box,"div",undefined,{class:"daily-filters"});
  function field(label,type,value,action){const l=add(controls,"label",label);const i=add(l,"input",undefined,{type,"aria-label":label});i.value=value;i.onchange=()=>{action(i.value);page=0;paint()};return i}
  const search=field("Pesquisar favorecido, cargo, empenho, tema ou local","search",filter,v=>filter=v);search.oninput=()=>{filter=search.value;exactName="";page=0;paint()};
  const orgLabel=add(controls,"label","Órgão municipal"),orgSelect=add(orgLabel,"select",undefined,{"aria-label":"Órgão municipal"});orgSelect.add(new Option("Todos",""));for(const o of [...new Set(pack.rows.map(r=>r.org))].sort())orgSelect.add(new Option(o,o));orgSelect.value=org;orgSelect.onchange=()=>{org=orgSelect.value;page=0;paint()};
  field("Valor líquido mínimo (R$)","text",min,v=>min=v);field("Valor líquido máximo (R$)","text",max,v=>max=v);
  const sl=add(controls,"label","Ordenar por"),ss=add(sl,"select");for(const [v,t] of [["date","Data mais recente"],["value","Maior valor líquido"],["name","Favorecido"]])ss.add(new Option(t,v));ss.value=sort;ss.onchange=()=>{sort=ss.value;page=0;paint()};
  const ml=add(controls,"label","Cotejo com TCESP"),ms=add(ml,"select");for(const [v,t] of [["","Todos"],["Nº e nome coincidem","Nº e nome coincidem"],["Não localizado","Não localizado"],["Número localizado; nome diferente","Número localizado; nome diferente"],["Ambíguo; conferir documento","Ambíguo"]])ms.add(new Option(t,v));ms.value=statusFilter;ms.onchange=()=>{statusFilter=ms.value;page=0;paint()};
  const kl=add(controls,"label","Identificação na fonte"),ks=add(kl,"select",undefined,{"aria-label":"Identificação na fonte"});for(const v of ["","Nome informado","Rubrica coletiva","Sem favorecido informado"])ks.add(new Option(v||"Todas",v));ks.value=kindFilter;ks.onchange=()=>{kindFilter=ks.value;page=0;paint()};
  button(controls,"Limpar filtros locais",()=>{filter=org=min=max=statusFilter=kindFilter=exactName="";exactNet=null;localMonth=0;sort="date";page=0;render()});
  const out=add(box,"div"),idx=indexTC(db?.despesas||[],year), cov=coverageLabel([...new Set((db?.despesas||[]).filter(r=>+r.ano===year&&norm(r.orgao).includes("PREFEITURA")).map(r=>+r.mesNum))].filter(m=>m>=1&&m<=12).sort((a,b)=>a-b));
  const all=pack.rows.map(r=>({r,m:match(r,idx,year)}));
  function paint(){
   out.replaceChildren();const low=conv(min),high=conv(max);
   if(!moneyValid(low)||!moneyValid(high)||(low!==null&&high!==null&&low>high)){current=null;add(out,"p","Informe uma faixa de valores válida.",{role:"status"});return}
   let items=all.filter(({r,m})=>{const amt=(r.gross-r.cancelled)/100,text=norm([r.name,r.role,r.emp,r.org,r.unit,r.element,...r.topics,...r.places].join(" "));return (!month||monthOf(r)===month)&&(!localMonth||monthOf(r)===localMonth)&&(!kindFilter||kind(r)===kindFilter)&&(!exactName||norm(r.name)===exactName)&&(exactNet===null||r.gross-r.cancelled===exactNet)&&(!q||text.includes(q))&&(!filter||text.includes(norm(filter)))&&(!org||r.org===org)&&(low===null||amt>=low)&&(high===null||amt<=high)&&(!statusFilter||m.status===statusFilter)});
   items.sort((a,b)=>sort==="value"?(b.r.gross-b.r.cancelled)-(a.r.gross-a.r.cancelled):sort==="name"?a.r.name.localeCompare(b.r.name,"pt-BR"):b.r.date.localeCompare(a.r.date)||Number(b.r.emp)-Number(a.r.emp));
   current={y:year,items,pack,coverage:cov};
   const active=add(out,"div",undefined,{class:"daily-actions"});
   if(exactName)button(active,"Remover nome exato: "+exactName,()=>{exactName="";page=0;paint()});
   if(exactNet!==null)button(active,"Remover valor exato: "+cash(exactNet),()=>{exactNet=null;page=0;paint()});
   if(localMonth)button(active,"Remover mês local: "+MONTHS[localMonth],()=>{localMonth=0;page=0;paint()});
   const v=totals(items.map(x=>x.r)),matchCount=items.filter(x=>x.m.sums).length,metrics=add(out,"div",undefined,{class:"cards"});metrics.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr));gap:8px;margin:12px 0";
   for(const [l,val] of [["Registros",fmt(items.length)],["Bruto informado",cash(v.gross)],["Anulações",cash(v.cancelled)],["Líquido aritmético",cash(v.net)],["Nº e nome coincidem",fmt(matchCount)],["Rubricas coletivas",cash(totals(items.map(x=>x.r).filter(r=>kind(r)==="Rubrica coletiva")).net)]]){const m=add(metrics,"div",undefined,{class:"metric card"});add(m,"small",l);add(m,"strong",val)}
   add(out,"p","Competências TCESP carregadas: "+cov+". "+notes[2],{class:"value-hint"});
   const acts=add(out,"div",undefined,{class:"report-dossier-tools"});button(acts,"Exportar CSV integral",()=>csvDownload(csvRows(items,pack,year)));button(acts,"Gerar PDF / JSON integral",()=>report(box));
   if(!items.length){add(out,"p","Nenhum registro no recorte selecionado.");return}
   const rr=items.map(x=>x.r),kinds=aggregate(rr,kind),quality=add(out,"details",undefined,{class:"card audit-section","data-diarias-quality":""});quality.open=true;add(quality,"summary","Identificação e qualidade da informação");
   const kb=table(quality,["Identificação","Registros","Líquido aritmético","Parcela do líquido","Ver registros"],kinds.map(z=>[z.key,fmt(z.count),cash(z.net),v.net>0&&z.net>=0&&z.net<=v.net?(100*z.net/v.net).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—",""]));
   [...kb.rows].forEach((tr,i)=>button(tr.cells[4],"Filtrar",()=>{kindFilter=kinds[i].key;ks.value=kindFilter;page=0;paint()}));
   const counts=[["Sem cargo",rr.filter(r=>!r.role.trim()).length],["Sem quantidade",rr.filter(r=>!r.quantity.trim()).length],["Sem menção de local",rr.filter(r=>!r.places.length).length],["Sem histórico",rr.filter(r=>!r.history).length],["Com anulações",rr.filter(r=>r.cancelled!==0).length]];
   add(quality,"p",counts.map(([l,n])=>l+": "+fmt(n)).join(" · ")+". Ausência de campo não é irregularidade; consulte a fonte.");
   if(kinds.some(z=>z.key==="Rubrica coletiva")){
    add(quality,"p","Rubricas coletivas não identificam os beneficiários pessoais e ficam fora do ranking de nomes. A API pública Servidores consultada em Mendonça retorna totais da folha, não as rubricas individuais.");
    const req=add(quality,"details");add(req,"summary","Modelo de pedido de informação (e-SIC)");const collective=rr.filter(r=>kind(r)==="Rubrica coletiva");
    const textarea=add(req,"textarea",undefined,{readonly:"",rows:"6","aria-label":"Modelo de pedido de informação"});textarea.style.cssText="width:100%;margin:10px 0";textarea.value="Solicito, em formato aberto, a individualização das diárias registradas sob rubricas coletivas no exercício "+year+" (Prefeitura de "+CITY.nome+"), conforme a listagem municipal: empenhos "+[...new Set(collective.map(r=>r.emp))].join(", ")+". Informar favorecido, cargo, data e finalidade da viagem, destino, quantidade, valor individual, fundamento normativo, autorização, liquidação e pagamento, quando existentes, sem dados pessoais desnecessários. Solicito também a relação entre rubrica coletiva e lançamentos individuais, para evitar dupla contagem. Fonte: "+source(city,year);
    button(req,"Copiar texto",async()=>{try{await navigator.clipboard.writeText(textarea.value);add(req,"p","Texto copiado.",{role:"status"})}catch{textarea.focus();textarea.select();add(req,"p","Selecione e copie o texto manualmente.",{role:"status"})}});link(req,"Acessar portal municipal",c.portal)
   }
   const monthly=aggregate(rr,monthOf).sort((a,b)=>a.key-b.key),mb=add(out,"details",undefined,{class:"card audit-section","data-diarias-monthly":""});mb.open=true;add(mb,"summary","Evolução mensal no recorte atual");add(mb,"p","Data da listagem, não data da viagem. Meses sem linhas no recorte não são presumidos como despesa zero.");
   const b=table(mb,["Mês","Registros","Bruto","Anulações","Líquido aritmético","Ver registros"],monthly.map(z=>[MONTHS[z.key],fmt(z.count),cash(z.gross),cash(z.cancelled),cash(z.net),""]));[...b.rows].forEach((tr,i)=>button(tr.cells[5],"Filtrar",()=>{localMonth=monthly[i].key;page=0;paint()}));
   const rank=new Map();for(const r of rr){if(kind(r)!=="Nome informado")continue;const name=r.name,k=norm(name),z=rank.get(k)||{name,count:0,net:0};z.count++;z.net+=r.gross-r.cancelled;rank.set(k,z)}
   const rankBox=add(out,"details",undefined,{class:"card audit-section","data-diarias-rank":""});rankBox.open=true;add(rankBox,"summary","Ranking por nome informado");add(rankBox,"p","Agrupado por nome normalizado, não por identidade confirmada. Rubricas coletivas e registros sem nome ficam separados.");
   const ranks=[...rank.entries()].sort((a,b)=>b[1].net-a[1].net).slice(0,20);
   const rb=table(rankBox,["Nome informado","Registros","Líquido aritmético","Ver registros"],ranks.map(([,z])=>[z.name,fmt(z.count),cash(z.net),""]));[...rb.rows].forEach((tr,i)=>button(tr.cells[3],"Filtrar",()=>{exactName=ranks[i][0];page=0;paint()}));
   const repeated=recurrence(rr),rep=add(out,"details",undefined,{class:"card audit-section","data-diarias-recurrence":""});add(rep,"summary","Valores iguais em empenhos distintos ("+fmt(repeated.length)+" grupos)");add(rep,"p","Mesmo nome normalizado e mesmo valor líquido positivo em dois ou mais empenhos distintos. Repetição pode ser normal, por exemplo tarifas padronizadas. Não é indício automático de irregularidade, duplicidade nem identidade confirmada.");
   const re=table(rep,["Nome informado","Valor por registro","Empenhos distintos","Datas distintas","Registros","Ver registros"],repeated.slice(0,40).map(z=>[z.name,cash(z.net),fmt(z.commitments),fmt(z.dates),fmt(z.rows.length),""]));[...re.rows].forEach((tr,i)=>button(tr.cells[5],"Filtrar",()=>{exactName=norm(repeated[i].name);exactNet=repeated[i].net;page=0;paint()}));
   add(out,"h3","Registros municipais");const maxPage=Math.ceil(items.length/25);page=Math.max(0,Math.min(page,maxPage-1));const shown=items.slice(page*25,page*25+25);
   const body=table(out,shortHeads,shown.map(({r,m})=>[isoDate(r.date),r.name||"—",r.emp,r.org,cash(r.gross-r.cancelled),m.status,""]));body.dataset.diariasTable="";
   const detailPanel=add(out,"section",undefined,{class:"card"});detailPanel.hidden=true;
   [...body.rows].forEach((tr,i)=>button(tr.cells[6],"Detalhes",()=>{detailPanel.hidden=false;detail(detailPanel,shown[i])}));
   const pages=add(out,"div",undefined,{class:"report-dossier-tools"});button(pages,"Anterior",()=>{page--;paint()}).disabled=page===0;add(pages,"span",(page*25+1)+"–"+Math.min((page+1)*25,items.length)+" de "+items.length);button(pages,"Próxima",()=>{page++;paint()}).disabled=page+1>=maxPage;
   add(out,"p",notes[3]+" "+notes[4],{class:"value-hint"})
  }
  paint()
 }
 const oldRender=render;render=function(){oldRender.apply(this,arguments);mountOfficial()};
 const beforeCSV=document.getElementById("csvBtn").onclick,beforeReport=document.getElementById("reportBtn").onclick;
 document.getElementById("csvBtn").onclick=function(e){if(tab==="diarias"&&c){if(current)csvDownload(csvRows(current.items,current.pack,current.y));else alert("Nenhum recorte municipal disponível.");return}return beforeCSV?.call(this,e)};
 document.getElementById("reportBtn").onclick=function(e){if(tab==="diarias"&&c){if(current)report(host);else alert("Nenhum recorte municipal disponível.");return}return beforeReport?.call(this,e)};
 if(tab==="diarias"&&db){render()}
};
})(typeof window!=="undefined"?window:globalThis);
