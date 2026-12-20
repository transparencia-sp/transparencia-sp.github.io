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
const api={configs,source,number,totals,validate,indexTC,match};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
root.MunicipalDiarias=api;
api.mount=function(){
 const host=document.getElementById("travelSec");if(!host||!root.TCESP_CITY)return;
 const city=CITY.id,c=configs[city], notes=["Fonte municipal: listagem Diárias, somente Prefeitura (não consolidada). O valor líquido exibido é bruto menos anulações; não equivale necessariamente ao total pago.","A data é a data da listagem, não necessariamente da viagem. O número de liquidação e a ordem de pagamento são referências da fonte, não prova de execução.","Correspondência por exercício, Prefeitura, número de empenho e nome normalizado. É candidato documental, não confirmação da identidade. Totais TCESP por empenho referem-se a todo exercício carregado, nunca são somados ao total municipal.","Temas e locais são menções extraídas por palavras-chave do histórico, não destinos verificados. Texto integral, CPF/CNPJ pessoal e dados potencialmente sensíveis não são republicados; consultar o histórico original na fonte.","Ausência de registro em qualquer fonte não significa ausência de gasto. Não há inferência de irregularidade."];
 let state=null,pending=null,err="",page=0,filter="",sort="date",org="",min="",max="",statusFilter="",scopeKey="",current=null;
 const add=(parent,tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));parent.append(e);return e};
 const captureLabel=p=>p.captureMethod==="browser-rendered-json"?"captura direta da API pelo navegador":"resposta da API por coleta automática";
 const cash=v=>brl(v/100),isoDate=s=>s?.split("-").reverse().join("/")||"—",localDate=s=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}),fmt=v=>v.toLocaleString("pt-BR"),link=(p,label,url)=>add(p,"a",label,{href:url,target:"_blank",rel:"noopener noreferrer"});
 const button=(p,label,fn)=>{const b=add(p,"button",label,{type:"button"});b.onclick=fn;return b};
 function ensure(){
  if(!c||state||pending||err)return;
  pending=fetch("updates/diarias/"+city+".json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()}).then(d=>{state=validate(d,city)}).catch(e=>{err="Base municipal ainda indisponível ("+e.message+")."}).finally(()=>{pending=null;if(tab==="diarias")render()});
 }
 function rowCells(r,m){return [isoDate(r.date),r.name||"Não informado",r.role||"—",r.emp,r.liq||"—",r.order||"—",r.org,r.unit||"—",r.element,r.category||"—",r.quantity||"—",cash(r.gross),cash(r.cancelled),cash(r.gross-r.cancelled),r.topics.join("; ")||"—",r.places.join("; ")||"—",m.status]}
 const heads=["Data na fonte","Favorecido","Cargo","Empenho","Liquidação","Ordem de pagamento","Órgão","Unidade","Elemento","Categoria","Quantidade informada","Bruto","Anulações","Líquido aritmético","Temas mencionados","Locais mencionados","Cotejo TCESP"];
 const csvRows=(items,pack,y)=>[[...heads,"Fonte","Extração (UTC)","SHA-256 da captura de origem"],...items.map(x=>[...rowCells(x.r,x.m),source(city,y),pack.checkedAt,pack.sourceSha256])];
 const shortHeads=["Data","Favorecido","Empenho","Órgão","Líquido","Cotejo TCESP","Ações"];
 function table(p,header,rows){const wrap=add(p,"div",undefined,{class:"audit-tablewrap"}),t=add(wrap,"table",undefined,{class:"audit-table"}),head=add(add(t,"thead"),"tr");header.forEach(x=>add(head,"th",x));const b=add(t,"tbody");rows.forEach(row=>{const tr=add(b,"tr");row.forEach(v=>add(tr,"td",v))});return b}
 function report(p,record=null){
  if(!current)return;
  const {y,items,pack,coverage}=current, data=record?[record]:items,v=totals(data.map(x=>x.r));
  const tables=[[0,1,3,4,5,11,12,13,16],[0,1,3,2,6,7,8,9,10],[0,1,3,14,15]].map((cols,j)=>({caption:["Valores e referências financeiras","Classificação do registro","Menções extraídas do histórico"][j],rows:[heads,...data.map(x=>rowCells(x.r,x.m))].map((r,i)=>({header:i===0,cells:cols.map(k=>({text:String(r[k]),span:1}))}))}));
  const summary={schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:CITY.nome,municipalityId:city,scope:record?"Diária municipal — empenho "+record.r.emp:"Diárias oficiais — "+y,portal:"https://transparencia-sp.github.io/",globalFilters:{Exercício:String(y),Entidade:"Prefeitura, código "+c.entity,Competência:document.getElementById("mes").value||"Todas",Pesquisa:filter||"Todas",Órgão:org||"Todos","Valor mínimo":min||"Sem filtro","Valor máximo":max||"Sem filtro",Cotejo:statusFilter||"Todos",CoberturaTCESP:coverage,Extração:localDate(pack.checkedAt),"Método de coleta":captureLabel(pack)},controls:[],metrics:[{label:"Registros",value:String(data.length)},{label:"Valor bruto",value:cash(v.gross)},{label:"Anulações",value:cash(v.cancelled)},{label:"Líquido aritmético",value:cash(v.net)}],charts:[],tables,sources:[c.portal,source(city,y),tceExpenseUrl(y)],notes,evidence:{municipality:city,entity:c.entity,captureMethod:captureLabel(pack),sourceSha256:pack.sourceSha256,checkedAt:pack.checkedAt,records:data},lines:[]};
  openDocumentaryReport?.(p,summary.scope,true,summary)
 }
 function detail(p,item){
  const {r,m}=item,{y,coverage,pack}=current;p.replaceChildren();
  add(p,"h3","Empenho "+r.emp+" · "+(r.name||"Favorecido não informado"));
  table(p,["Campo","Informação"],heads.map((h,i)=>[h,rowCells(r,m)[i]]));
  const sources=add(p,"p");link(sources,"Histórico e documentos na fonte municipal",c.portal);sources.append(" · ");link(sources,"Listagem JSON oficial do exercício",source(city,y));sources.append(" · ");if(/^[34]\./.test(r.category)){const detailUrl=c.base+"/VersaoJson/Despesas/?"+new URLSearchParams({ConectarExercicio:y,Listagem:"DetalhesEmpenhoPorNumeroEmpenho",intNumeroEmpenho:r.emp,strTipoEmpenho:"OR",Empresa:c.entity,MostrarFornecedor:"False"});link(sources,"Detalhe orçamentário (OR)",detailUrl);sources.append(" · ")}link(sources,"Consulta no TCESP",tceExpenseUrl(y));
  add(p,"p",r.history?"O histórico original existe na fonte; consulte pelo nº do empenho.":"A fonte não informou histórico.");
  add(p,"p","Cobertura TCESP carregada: "+coverage+". "+m.status+".");
  if(m.sums){table(p,["Estágio TCESP (exercício carregado)","Valor localizado"],["Empenhado","Reforço","Anulação","Valor Liquidado","Valor Pago"].map(k=>[k,k in m.sums?cash(m.sums[k]):"Não localizado"]));button(p,"Abrir Raio-X do empenho TCESP",()=>{selectTab("auditoria");openCommitment(m.reference)})}
  const tools=add(p,"div",undefined,{class:"report-dossier-tools"});button(tools,"PDF deste registro",()=>report(p,item));
  researchSaveButton(tools,()=>({schema:1,kind:"Relatório documental",title:"Diária — empenho "+r.emp+" · "+(r.name||"Não informado"),municipality:CITY.nome,reference:r.emp,cnpj:"",fields:[...heads.map((label,i)=>({label,value:rowCells(r,m)[i]})),{label:"Extração da fonte",value:pack.checkedAt},{label:"SHA-256 da captura municipal",value:pack.sourceSha256},{label:"Cobertura TCESP",value:coverage}],tables:[],timeline:[{date:r.date,event:"Data da listagem municipal",reference:r.emp,cents:r.gross-r.cancelled}],sources:[c.portal,source(city,y),tceExpenseUrl(y)],notes,portalVersion:APP_VERSION}));
  p.scrollIntoView({block:"start"})
 }
 function mountOfficial(){
  if(tab!=="diarias")return;
  const year=+document.getElementById("ano").value, month=+document.getElementById("mes").value, globalOrg=document.getElementById("orgao").value, q=norm(document.getElementById("q").value);
  const oldBody=Array.from(host.childNodes);const box=document.createElement("section");box.className="card audit-section";box.dataset.diariasOfficial="";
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
  const pack=state.years[String(year)],failure=state.failures?.[String(year)];
  if(!pack){add(box,"p",failure?"Consulta municipal indisponível para este exercício.":"Exercício ainda não extraído. A coleta inicial cobre os três exercícios mais recentes.",{role:"status"});return}
  add(box,"p","Extração: "+localDate(pack.checkedAt)+" · "+fmt(pack.count)+" registros no exercício · "+captureLabel(pack)+"."+(failure?" Última tentativa automática falhou; exibindo a última extração válida.":""));
  add(box,"p",notes[0]+" "+notes[1],{class:"value-hint"});
  if(!pack.rows.length)add(box,"p","A fonte devolveu lista vazia; isso não certifica inexistência de despesas.");
  const key=[year,month,globalOrg,q].join("|");if(scopeKey!==key){page=0;org="";scopeKey=key}
  const conv=v=>v.trim()===""?null:Number(v.replace(",","."));
  const moneyValid=v=>v===null||Number.isFinite(v)&&v>=0;
  const controls=add(box,"div",undefined,{class:"case-review"});
  function field(label,type,value,action){const l=add(controls,"label",label);const i=add(l,"input",undefined,{type,"aria-label":label});i.value=value;i.onchange=()=>{action(i.value);page=0;paint()};return i}
  const search=field("Pesquisar favorecido, cargo, empenho, tema ou local","search",filter,v=>filter=v);search.oninput=()=>{filter=search.value;page=0;paint()};
  const orgLabel=add(controls,"label","Órgão municipal"),orgSelect=add(orgLabel,"select",undefined,{"aria-label":"Órgão municipal"});orgSelect.add(new Option("Todos",""));for(const o of [...new Set(pack.rows.map(r=>r.org))].sort())orgSelect.add(new Option(o,o));orgSelect.value=org;orgSelect.onchange=()=>{org=orgSelect.value;page=0;paint()};
  field("Valor líquido mínimo (R$)","text",min,v=>min=v);field("Valor líquido máximo (R$)","text",max,v=>max=v);
  const sl=add(controls,"label","Ordenar por"),ss=add(sl,"select");for(const [v,t] of [["date","Data mais recente"],["value","Maior valor líquido"],["name","Favorecido"]])ss.add(new Option(t,v));ss.value=sort;ss.onchange=()=>{sort=ss.value;page=0;paint()};
  const ml=add(controls,"label","Cotejo com TCESP"),ms=add(ml,"select");for(const [v,t] of [["","Todos"],["Nº e nome coincidem","Nº e nome coincidem"],["Não localizado","Não localizado"],["Número localizado; nome diferente","Número localizado; nome diferente"],["Ambíguo; conferir documento","Ambíguo"]])ms.add(new Option(t,v));ms.value=statusFilter;ms.onchange=()=>{statusFilter=ms.value;page=0;paint()};
  button(controls,"Limpar filtros locais",()=>{filter=org=min=max=statusFilter="";sort="date";page=0;render()});
  const out=add(box,"div"),idx=indexTC(db?.despesas||[],year), cov=coverageLabel([...new Set((db?.despesas||[]).filter(r=>+r.ano===year&&norm(r.orgao).includes("PREFEITURA")).map(r=>+r.mesNum))].filter(m=>m>=1&&m<=12).sort((a,b)=>a-b));
  const all=pack.rows.map(r=>({r,m:match(r,idx,year)}));
  function paint(){
   out.replaceChildren();const low=conv(min),high=conv(max);
   if(!moneyValid(low)||!moneyValid(high)||(low!==null&&high!==null&&low>high)){current=null;add(out,"p","Informe uma faixa de valores válida.",{role:"status"});return}
   let items=all.filter(({r,m})=>{const amt=(r.gross-r.cancelled)/100,text=norm([r.name,r.role,r.emp,r.org,r.unit,r.element,...r.topics,...r.places].join(" "));return (!month||+r.date.slice(5,7)===month)&&(!q||text.includes(q))&&(!filter||text.includes(norm(filter)))&&(!org||r.org===org)&&(low===null||amt>=low)&&(high===null||amt<=high)&&(!statusFilter||m.status===statusFilter)});
   items.sort((a,b)=>sort==="value"?(b.r.gross-b.r.cancelled)-(a.r.gross-a.r.cancelled):sort==="name"?a.r.name.localeCompare(b.r.name,"pt-BR"):b.r.date.localeCompare(a.r.date)||Number(b.r.emp)-Number(a.r.emp));
   current={y:year,items,pack,coverage:cov};
   const v=totals(items.map(x=>x.r)),matchCount=items.filter(x=>x.m.sums).length,metrics=add(out,"div",undefined,{class:"cards"});metrics.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr));gap:8px;margin:12px 0";
   for(const [l,val] of [["Registros",fmt(items.length)],["Bruto informado",cash(v.gross)],["Anulações",cash(v.cancelled)],["Líquido aritmético",cash(v.net)],["Nº e nome coincidem",fmt(matchCount)]]){const m=add(metrics,"div",undefined,{class:"metric card"});add(m,"small",l);add(m,"strong",val)}
   add(out,"p","Competências TCESP carregadas: "+cov+". "+notes[2],{class:"value-hint"});
   const acts=add(out,"div",undefined,{class:"report-dossier-tools"});button(acts,"Exportar CSV integral",()=>csvDownload(csvRows(items,pack,year)));button(acts,"Gerar PDF / JSON integral",()=>report(box));
   if(!items.length){add(out,"p","Nenhum registro no recorte selecionado.");return}
   const rank=new Map();for(const {r} of items){const name=r.name||"Não informado",k=norm(name),z=rank.get(k)||{name,count:0,net:0};z.count++;z.net+=r.gross-r.cancelled;rank.set(k,z)}
   const rankBox=add(out,"details",undefined,{class:"card"});rankBox.open=true;add(rankBox,"summary","Ranking por favorecido (clique para pesquisar)");for(const [i,z] of [...rank.values()].sort((a,b)=>b.net-a.net).slice(0,12).entries()){const line=add(rankBox,"div",undefined,{class:"rankrow"});add(line,"span",String(i+1),{class:"badge"});button(line,z.name,()=>{filter=z.name;search.value=filter;page=0;paint()});add(line,"span",z.count+" registro(s)",{class:"rankmeta"});add(line,"b",cash(z.net))}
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
