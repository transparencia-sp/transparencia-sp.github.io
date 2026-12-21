/* Public works observatory. Thematic discovery is not documentary linkage. */
(function(root){
"use strict";
const source="https://www.transparencia.sp.gov.br/EmendasParlamentares/Concedidas",path="updates/obras/mendonca/",norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim(),hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),validStamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x)),integer=x=>Number.isSafeInteger(x)&&x>=0,plain=(s,n=500)=>typeof s==="string"&&s.length<=n&&!/[\x00-\x08\x0b-\x1f]/.test(s),code=x=>typeof x==="string"&&/^20\d{2}\.(?:\d{3}|A\d{8})\.\d{5}$/.test(x);
const categories={"paving":"Pavimentação e recapeamento","building":"Construção e reforma","sanitation":"Saneamento e drenagem","infrastructure":"Pontes, vias e infraestrutura","engineering":"Serviços de engenharia"};
function classify(s){
 const x=norm(s);
 // Exclude broad purchasing/inputs descriptions, unless explicit execution is identified.
 if(/^\s*(AQUISICAO|FORNECIMENTO|COMPRA|LOCACAO|REGISTRO DE PRECOS)\b/.test(x)||/\b(MATERIAL DE CONSUMO|EQUIPAMENTOS E MOBILIARIOS)\b/.test(x))return null;
 if(/\b(RECAPEA\w*|PAVIMENTA\w*|ASFALTAMENTO|TAPA BURACOS?)\b/.test(x))return "paving";
 if(/\b(DRENAGEM|SANEAMENTO|REDE DE ESGOTO|REDE DE AGUA|ADUTORA|ESTACAO ELEVATORIA)\b/.test(x))return "sanitation";
 if(/\b(PONTES?|VIADUTOS?|CALCADAS?|GALERIAS PLUVIAIS|INFRAESTRUTURA VIARIA)\b/.test(x))return "infrastructure";
 if(/\b(CONSTRUCAO|REFORMA|AMPLIACAO|EDIFICACAO|REVITALIZACAO|OBRAS? CIVIS)\b/.test(x))return "building";
 if(/\b(ENGENHARIA|PROJETO EXECUTIVO|PROJETO ESTRUTURAL|SERVICOS TECNICOS DE ENGENHARIA)\b/.test(x))return "engineering";
 return null;
}
function cents(s){
 if(s==="-")return null;
 if(typeof s!=="string"||!/^R\$\s*(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2}$/.test(s))throw Error("Valor estadual inválido");
 const v=Number(s.replace(/\D/g,""));if(!integer(v))throw Error("Valor estadual inválido");return v;
}
const allowedFields=["Ação Orçamentária","CNPJ do Beneficiário","Descrição do Objeto:","Exercício","Função","Grupo de Despesa","Localização do Gasto","Nota de Empenho","Nota de Liquidação","Nota de Pagamento","Número da Emenda","Número do Instrumento Jurídico","Origem","Parlamentar","Tipo da Emenda","Tipo do Instrumento Jurídico","Valor Global:","Valor Previsto:","Valor da Contrapartida:","Órgão"];
const docOK=x=>x&&Object.keys(x).length===2&&plain(x.title,200)&&/^https:\/\/demandas\.spsempapel\.sp\.gov\.br\/demandas\/documento\/[A-Z0-9]{5,50}$/.test(x.url);
function validateManifest(m){
 if(m?.schema!==1||m.city!=="mendonca"||m.file!=="emendas-estaduais.json"||!hash(m.sha256)||!validStamp(m.checkedAt)||!integer(m.count)||m.count>10000||!integer(m.details)||m.details>m.count)throw Error("Catálogo estadual inválido");return m;
}
function validatePack(p,m){
 if(p?.schema!==1||p.city!=="mendonca"||p.source!==source||p.captureMethod!=="browser-rendered-table"||!hash(p.sourceSha256)||p.checkedAt!==m.checkedAt||p.filter?.location!=="MENDONÇA"||p.filter?.origin!=="Estadual"||p.filter?.years!=="Todos"||p.sourceCount!==m.count||!Array.isArray(p.rows)||p.rows.length!==m.count||!Array.isArray(p.details)||p.details.length!==m.details)throw Error("Fotografia estadual divergente");
 const seen=new Set(),detailCodes=new Set();
 for(const r of p.rows){if(!Array.isArray(r)||r.length!==11||!r.every(x=>plain(x,1500))||!code(r[0])||seen.has(r[0])||norm(r[8])!=="MENDONCA"||!norm(r[7]).startsWith("PREFEITURA MUNICIPAL DE MENDONCA"))throw Error("Linha estadual inválida");seen.add(r[0]);cents(r[9]);cents(r[10]);}
 for(const d of p.details){const f=d.fields,n=f?.["Número da Emenda"],r=p.rows.find(x=>x[0]===n);
  if(!r||detailCodes.has(n)||!f||Object.keys(f).some(k=>!allowedFields.includes(k)||!plain(f[k],1500))||f["Exercício"]!==n.slice(0,4)||f["Origem"]!=="Estadual"||norm(f["Localização do Gasto"])!=="MENDONCA"||f["CNPJ do Beneficiário"]!=="46.935.110/0001-46"||norm(f["Descrição do Objeto:"])!==norm(r[6])||norm(f.Parlamentar)!==norm(r[4])||!Array.isArray(d.finance)||d.finance.length>30||!Array.isArray(d.documents)||d.documents.length>300||!d.documents.every(docOK))throw Error("Detalhe estadual inválido");
  detailCodes.add(n);for(const k of ["Valor Global:","Valor Previsto:","Valor da Contrapartida:"])cents(f[k]);
  const fy=new Set();for(const a of d.finance){if(!Array.isArray(a)||a.length!==4||!/^20\d{2}$|^TOTAL$/.test(a[0])||fy.has(a[0]))throw Error("Execução estadual inválida");fy.add(a[0]);a.slice(1).forEach(cents)}
 }
 return p;
}
function proposed(p){
 return p.contracts.map(c=>({contract:c,category:classify(c.object)})).filter(x=>x.category);
}
// Only a documented explicit work object, same category and amendment year or following year.
// Results are *candidates*, never inferred funding or contractor attribution.
function street(s){const m=norm(s).match(/\b(?:NA|NO|EM) (RUA|AVENIDA|AV\.) ([A-Z ]{5,})/);if(!m)return null;return {type:m[1]==="RUA"?"RUA":"AVENIDA",name:m[2].trim().replace(/\s+/g," ")};}
function sameStreet(a,b){const x=street(a),y=street(b);return !x||!y||x.type===y.type&&(x.name.startsWith(y.name)||y.name.startsWith(x.name));}
function candidates(row,pack){
 const category=classify(row[6]),year=+row[0].slice(0,4);
 if(!category||/CANCEL|IMPED/.test(norm(row[1]))||norm(row[8])!=="MENDONCA")return [];
 return proposed(pack).filter(x=>x.category===category&&x.contract.contractYear>=year&&x.contract.contractYear<=year+1&&sameStreet(row[6],x.contract.object)).sort((a,b)=>a.contract.code.localeCompare(b.contract.code));
}
const core={source,path,categories,norm,classify,cents,validateManifest,validatePack,proposed,candidates,sameStreet};
if(typeof module==="object"&&module.exports){module.exports=core;return}
root.ObrasObservatorio=core;
core.render=function(ctx){
 const {host,pack,meta,get,open,add,btn,cash,table,rt,csv}=ctx;
 const card=add(host,"details",undefined,{class:"card audit-section","data-obras":""});add(card,"summary","Observatório de obras públicas e emendas estaduais");
 let initialized=false;card.addEventListener("toggle",()=>{if(card.open&&!initialized){initialized=true;populate()}});
 const link=(p,title,url)=>add(p,"a",title,{href:url,target:"_blank",rel:"noopener noreferrer"}),stamp=s=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
 function populate(){
 add(card,"p","Localize obras e serviços de engenharia pela descrição do contrato, consulte a trilha contábil municipal e pesquise convênios estaduais. Um tema semelhante não comprova a origem do recurso nem a execução física da obra.");
 const all=proposed(pack),notes=["Classificação textual: pode omitir obras de descrição genérica ou abreviada e incluir serviços de engenharia. Não é cadastro oficial de obras.","Fotografia municipal do exercício "+pack.year+"; não somar valores de fotografias diferentes. Liquidação contábil não comprova execução física e não equivale a pagamento.","Candidatos estaduais: mesma categoria temática e contrato originário no ano da emenda ou seguinte, excluindo vias explicitamente diferentes, apenas no recorte de Mendonça. Não é vínculo documental e não se usa valor, partido ou fornecedor como chave.","Repasse pago pelo Estado ao Município não equivale a pagamento a empresa. Não se presume que recursos da emenda foram empregados no contrato. Documentos estaduais podem exigir autenticação."];
 const controls=add(card,"div",undefined,{class:"report-dossier-tools"}),q=add(add(controls,"label","Buscar obras "), "input",undefined,{type:"search",placeholder:"Objeto, fornecedor, CNPJ ou contrato","aria-label":"Pesquisar obras"}),category=add(add(controls,"label","Categoria "), "select",undefined,{"aria-label":"Categoria de obra"}),sort=add(add(controls,"label","Ordenar "), "select",undefined,{"aria-label":"Ordenar obras"});
 add(category,"option","Todas as categorias",{value:"all"});for(const [v,l] of Object.entries(categories))add(category,"option",l,{value:v});
 for(const [v,l] of [["original","Maior valor original"],["liquidado","Maior liquidação no exercício"],["code","Código contratual"]])add(sort,"option",l,{value:v});
 const metrics=add(card,"p",all.length+" de "+pack.contracts.length+" contratos classificados na fotografia de "+pack.year+" · "+stamp(pack.checkedAt));
 const body=add(card,"div"),head=["Contrato","Categoria","Fornecedor / CNPJ","Objeto conforme fonte","Original","Aditado informado","Liquidado no exercício","Empenhos com referência explícita"],cells=x=>{const c=x.contract;return [c.code,categories[x.category],c.name+" · "+c.cnpj,c.object,cash(c.amounts[0]),cash(c.amounts[1]),cash(c.amounts[5]),root.MunicipalCiclo.links(pack,c).length]};
 const report=(scope,heads,rows,evidence,sources,metrics,extra=[])=>openDocumentaryReport(card,scope,true,{schema:1,generatedAt:new Date().toISOString(),portalVersion:APP_VERSION,municipality:"Mendonça",municipalityId:"mendonca",scope,portal:location.origin,globalFilters:{Exercício:String(pack.year)},controls:[],metrics,charts:[],tables:[rt(scope,heads,rows),...extra],sources,notes,evidence,lines:[]});
 const prov={year:pack.year,checkedAt:pack.checkedAt,source:pack.source,sourceSha256:pack.sourceSha256,sha256:meta.sha256,sourceCapture:pack.sourceCapture||"http-response-bytes"};
 let page=0;
 function drawWorks(){body.replaceChildren();const ids=new Set(root.MunicipalCiclo.search(pack,q.value).map(c=>c.code+"|"+c.cnpj)),list=all.filter(x=>ids.has(x.contract.code+"|"+x.contract.cnpj)&&(category.value==="all"||x.category===category.value));
 const rank=x=>x.contract.amounts[sort.value==="liquidado"?5:0]??-Infinity;list.sort((a,b)=>sort.value==="code"?a.contract.code.localeCompare(b.contract.code):rank(b)-rank(a)||a.contract.code.localeCompare(b.contract.code));
 const bar=add(body,"div",undefined,{class:"report-dossier-tools"});add(bar,"span",list.length+" obras/serviços no recorte");btn(bar,"CSV de obras",()=>csv("obras-"+pack.year+".csv",[head,...list.map(cells)]));btn(bar,"PDF / JSON de obras",()=>report("Observatório de obras — contratos",head,list.map(cells),{municipal:prov,classification:"textual",filter:category.value,search:q.value,rows:list},[pack.source],[{label:"Contratos no recorte",value:String(list.length)}]));
 const prev=btn(bar,"Anterior",()=>{page--;drawWorks()}),next=btn(bar,"Próxima",()=>{page++;drawWorks()});prev.disabled=!page;next.disabled=(page+1)*15>=list.length;
 const rows=list.slice(page*15,(page+1)*15),tb=table(body,[...head,"Consultar"],rows.map(x=>[...cells(x),""]),"data-obras-table");[...tb.rows].forEach((tr,i)=>btn(tr.cells[head.length],"Abrir trilha da obra",()=>open(rows[i].contract)));if(!list.length)add(body,"p","Nenhum objeto classificado neste recorte. Isso não demonstra ausência de obras.");
 }
 q.oninput=category.onchange=sort.onchange=()=>{page=0;drawWorks()};drawWorks();
 const state=add(card,"section",undefined,{"data-obras-state":""});add(state,"h3","Emendas estaduais destinadas a Mendonça");const links=add(state,"p");link(links,"Consulta oficial do Estado de São Paulo",source);add(links,"span"," · Localização do gasto: Mendonça; origem estadual; todos os exercícios.");
 const status=add(state,"p","Carregando fotografia estadual verificada…",{role:"status","data-obras-state-status":""}),area=add(state,"div");
 (async()=>{try{const m=validateManifest((await get(path+"manifest.json")).data),b=await get(path+m.file+"?sha="+m.sha256);if(b.sha!==m.sha256)throw Error("SHA-256 divergente");const p=validatePack(b.data,m);status.textContent=p.rows.length+" registros da consulta oficial · "+p.details.length+" convênios com detalhes e documentos · captura "+stamp(p.checkedAt)+". Atualização pontual, não em tempo real.";
 const sc=add(area,"div",undefined,{class:"report-dossier-tools"}),sq=add(add(sc,"label","Pesquisar emenda "), "input",undefined,{type:"search",placeholder:"Número, parlamentar, objeto","aria-label":"Pesquisar emenda estadual"}),sf=add(add(sc,"label","Recorte estadual "), "select",undefined,{"aria-label":"Recorte de emendas estaduais"});for(const [v,l] of [["works","Objetos de obras identificáveis"],["all","Todos os registros"],["detailed","Com detalhe de convênio"]])add(sf,"option",l,{value:v});
 const listOut=add(area,"div"),detail=add(area,"section",undefined,{"data-obras-emenda-detail":""}),h=["Emenda","Situação estadual","Parlamentar / partido","Objeto","Previsto na fonte","Pago/transferido na fonte"],rowCells=r=>[r[0],r[1],r[4]+" · "+r[5],r[6],cash(cents(r[9])),cash(cents(r[10]))],evidence={source:p.source,filters:p.filter,checkedAt:p.checkedAt,sha256:m.sha256,sourceSha256:p.sourceSha256,sourceCapture:p.captureMethod};
 function show(r){detail.replaceChildren();add(detail,"h4","Emenda "+r[0]+" · "+r[4]);add(detail,"p",r[6]);const d=p.details.find(x=>x.fields["Número da Emenda"]===r[0]),c=candidates(r,pack),dh=["Campo estadual","Informação"],dr=d?Object.entries(d.fields):[],fh=["Exercício estadual","Empenhado","Liquidado","Pago"],fr=d?d.finance:[],ch=["Contrato candidato","Fornecedor / CNPJ","Objeto","Original","Qualificação"],cr=c.map(x=>[x.contract.code,x.contract.name+" · "+x.contract.cnpj,x.contract.object,cash(x.contract.amounts[0]),"Tema e período compatíveis — NÃO VINCULADO"]);
 if(d){table(detail,dh,dr,"data-obras-emenda-fields");add(detail,"h4","Execução financeira do Estado");table(detail,fh,fr,"data-obras-emenda-finance");const docs=add(detail,"details");add(docs,"summary","Documentos oficiais ("+d.documents.length+")");add(docs,"p","Links informados no detalhe estadual; a íntegra pode exigir reCAPTCHA/autenticação. A lista não comprova conteúdo nem vínculo contratual.");const ul=add(docs,"ul");d.documents.forEach(x=>link(add(ul,"li"),x.title,x.url))}
 else add(detail,"p","Detalhe do convênio não coletado. Consulte o portal estadual pelo número.");
 if(pack.year===2026&&root.FinanceTrace?.focusSearch)btn(detail,"Pesquisar número da emenda no rastreamento municipal",()=>root.FinanceTrace.focusSearch(r[0]));add(detail,"h4","Contratos para conferência documental na fotografia "+pack.year);add(detail,"p","Sem vínculo documental estabelecido. A seleção considera categoria do objeto e ano de origem, excluindo vias explicitamente diferentes. Não representa financiamento, execução, pagamento ou relação do parlamentar com fornecedor.");
 if(c.length){const tb=table(detail,[...ch,"Trilha"],cr.map(x=>[...x,""]),"data-obras-candidates");[...tb.rows].forEach((tr,i)=>btn(tr.cells[ch.length],"Examinar contrato",()=>open(c[i].contract)))}else add(detail,"p","Nenhum candidato pelos critérios desta fotografia; isso não exclui contratação em outro período ou com descrição diferente.");
 btn(detail,"PDF / JSON da emenda estadual",()=>report("Emenda estadual "+r[0],h,[rowCells(r)],{municipal:prov,estadual:evidence,row:r,detail:d||null,candidates:c,linkage:"not-established"},[source,pack.source,...(d?.documents.map(x=>x.url)||[])],[{label:"Valor estadual previsto",value:cash(cents(r[9]))},{label:"Valor estadual pago / transferido",value:cash(cents(r[10]))},{label:"Vínculo contratual",value:"Não estabelecido"}],[...(d?[rt("Campos oficiais",dh,dr),rt("Execução estadual",fh,fr)]:[]),rt("Candidatos sem vínculo documental",ch,cr)]));
 }
 function drawState(){listOut.replaceChildren();detail.replaceChildren();const t=norm(sq.value),rows=p.rows.filter(r=>(!t||norm(r.join(" ")).includes(t))&&(sf.value==="all"||sf.value==="works"&&classify(r[6])||sf.value==="detailed"&&p.details.some(d=>d.fields["Número da Emenda"]===r[0])));
 const bar=add(listOut,"div",undefined,{class:"report-dossier-tools"});add(bar,"span",rows.length+" registros no recorte");btn(bar,"CSV de emendas estaduais",()=>csv("emendas-estaduais-mendonca.csv",[h,...rows.map(rowCells)]));btn(bar,"PDF / JSON das emendas estaduais",()=>report("Emendas estaduais de Mendonça",h,rows.map(rowCells),{estadual:evidence,rows,details:p.details.filter(d=>rows.some(r=>r[0]===d.fields["Número da Emenda"]))},[source],[{label:"Registros no recorte",value:String(rows.length)}]));
 const tb=table(listOut,[...h,"Consultar"],rows.map(r=>[...rowCells(r),""]),"data-obras-emendas");[...tb.rows].forEach((tr,i)=>btn(tr.cells[h.length],"Abrir emenda",()=>show(rows[i])));if(!rows.length)add(listOut,"p","Nenhum registro no filtro.");
 }sq.oninput=sf.onchange=drawState;drawState();
 }catch(e){status.textContent="Fotografia estadual indisponível: "+e.message+". Acesse a fonte oficial; ausência de dados não significa ausência de emendas."}})();
 const method=add(card,"details");add(method,"summary","Critérios e limites do observatório");notes.forEach(n=>add(method,"p",n));
 }
};
})(typeof globalThis!=="undefined"?globalThis:this);
