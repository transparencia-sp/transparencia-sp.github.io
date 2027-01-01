/* Rotinas compartilhadas entre navegador e atualizador. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TCESPData=api})(typeof globalThis!=='undefined'?globalThis:this,()=>{
const months=['','Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
function money(v){if(typeof v==='number'&&Number.isFinite(v))return v;if(typeof v!=='string'||!v.trim())throw Error('Valor monetário ausente');const s=v.trim();if(!/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(s)&&!(/^[+-]?\d+\.\d{1,2}$/.test(s)))throw Error('Valor monetário inválido');const n=Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'): /^[+-]?\d{1,3}(?:\.\d{3})+$/.test(s)?s.replace(/\./g,''):s);if(!Number.isFinite(n))throw Error('Valor não finito');return n}
function normalize(raw,type,ano,mesNum){if(!Array.isArray(raw)||!raw.length)throw Error(`${type}: resposta sem registros`);if(!['despesas','receitas'].includes(type))throw Error('Tipo inválido');return raw.map(x=>{if(!x||typeof x!=='object'||!('orgao' in x))throw Error('Registro inválido');const base={ano:+ano,mesNum:+mesNum,mes:x.mes||months[mesNum],orgao:x.orgao||''};if(type==='despesas'){if(!('evento' in x)||!('vl_despesa' in x))throw Error('Esquema de despesa inválido');return {...base,evento:x.evento||'',empenho:x.nr_empenho||'',fornecedorId:x.id_fornecedor||'',fornecedor:x.nm_fornecedor||'',data:x.dt_emissao_despesa||'',valor:money(x.vl_despesa)}}if(!('vl_arrecadacao' in x))throw Error('Esquema de receita inválido');return {...base,fonte:x.ds_fonte_recurso||'',aplicacao:x.ds_cd_aplicacao_fixo||'',alinea:x.ds_alinea||'',subalinea:x.ds_subalinea||'',valor:money(x.vl_arrecadacao)}})}
function key(y,m){return `${y}-${String(m).padStart(2,'0')}`}
function stats(rows){return {count:rows.length,totalCents:rows.reduce((s,x)=>s+Math.round(x.valor*100),0)}}
function validate(pack,y,m,expected){for(const t of ['despesas','receitas']){const a=pack[t];if(!Array.isArray(a)||!a.length||a.some(x=>+x.ano!==+y||+x.mesNum!==+m||!Number.isFinite(x.valor)))throw Error(`${t}: competência ou valores inválidos`);if(expected){const actual=stats(a),e=expected[t];if(!e||actual.count!==e.count||actual.totalCents!==e.totalCents)throw Error(`${t}: divergência de contagem ou total`)}}return pack}
function replace(db,pack,y,m){validate(pack,y,m);for(const t of ['despesas','receitas'])db[t]=db[t].filter(x=>!(+x.ano===+y&&+x.mesNum===+m)).concat(pack[t]);return db}
function fillMissing(db,pack){for(const t of ['despesas','receitas']){const existing=new Set(db[t].map(x=>key(x.ano,x.mesNum)));db[t]=db[t].concat(pack[t].filter(x=>!existing.has(key(x.ano,x.mesNum))))}return db}
function companyId(value){let s=String(value??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();s=s.replace(/^CNPJ\s*-\s*PESSOA JURIDICA\s*-\s*/,"");if(!/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/.test(s))return "";const d=s.replace(/\D/g,"");if(/^(\d)\1{13}$/.test(d))return "";const digit=(p,w)=>{const r=[...p].reduce((n,v,i)=>n+Number(v)*w[i],0)%11;return r<2?0:11-r};return digit(d.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2])===+d[12]&&digit(d.slice(0,13),[6,5,4,3,2,9,8,7,6,5,4,3,2])===+d[13]?d:""}
function companyRoot(value){const s=String(value??"").trim();if(/^\d{8}$/.test(s))return s;const full=companyId(s);return full?full.slice(0,8):""}
function supplierPayments(rows,id,org="Todos",mode="exact",includeLedger=false){
 if(!id||(mode==="root"?companyRoot(id)!==id||id.length!==8:mode!=="exact"||companyId(id)!==id))throw Error("CNPJ inválido");
 if(!["Todos","Prefeitura","Câmara"].includes(org))throw Error("Órgão inválido");
 let cents=0,count=0,matches=0,names=new Set(),companies=new Set(),ledger=[];
 for(const r of rows){
  const o=String(r.orgao||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if(org==="Prefeitura"&&!o.includes("PREFEITURA")||org==="Câmara"&&!o.includes("CAMARA"))continue;
  const cid=companyId(r.fornecedorId);if(!cid||(mode==="root"?cid.slice(0,8)!==id:cid!==id))continue;
  matches++;companies.add(cid);if(r.fornecedor)names.add(String(r.fornecedor));
  if(includeLedger||r.evento==="Valor Pago"){
   const v=Math.round(r.valor*100);if(!Number.isSafeInteger(v))throw Error("Valor inválido");
   if(includeLedger)ledger.push({cnpj:cid,credor:String(r.fornecedor||""),orgao:String(r.orgao||""),empenho:String(r.empenho||""),data:String(r.data||""),evento:String(r.evento||""),centavos:v});
   if(r.evento==="Valor Pago"){if(!Number.isSafeInteger(cents+v))throw Error("Valor inválido");cents+=v;count++}
  }
 }
 return {cents,count,matches,names:[...names],companies:[...companies],...(includeLedger?{ledger}:{})};
}
/* Only positive payment events establish presence; signed amounts include estornos. */
function supplierMonth(rows,org="Todos",mode="exact"){
 if(!["Todos","Prefeitura","Câmara"].includes(org)||!["exact","root"].includes(mode))throw Error("Filtro inválido");
 const map=new Map();
 for(const r of rows){
  if(r.evento!=="Valor Pago")continue;
  const o=String(r.orgao||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if(org==="Prefeitura"&&!o.includes("PREFEITURA")||org==="Câmara"&&!o.includes("CAMARA"))continue;
  const c=companyId(r.fornecedorId);if(!c)continue;
  const id=mode==="root"?c.slice(0,8):c,v=Math.round(r.valor*100);
  if(!map.has(id))map.set(id,{id,cents:0,gross:0,payments:0,positive:0,names:new Set(),companies:new Set()});
  const g=map.get(id);if(!Number.isSafeInteger(v)||!Number.isSafeInteger(g.cents+v))throw Error("Valor inválido");
  g.cents+=v;g.payments++;if(v>0){if(!Number.isSafeInteger(g.gross+v))throw Error("Total positivo inválido");g.positive++;g.gross+=v;}if(r.fornecedor)g.names.add(String(r.fornecedor));g.companies.add(c);
 }
 return [...map.values()].map(g=>({...g,names:[...g.names],companies:[...g.companies]}));
}
function commonSuppliers(packs,months){
 if(packs.length<2||packs.length>4||new Set(packs.map(p=>p.id)).size!==packs.length)throw Error("Municípios inválidos");
 const common=months.filter(m=>packs.every(p=>Array.isArray(p.months[m]))),map=new Map();
 for(const p of packs)for(const m of common)for(const g of p.months[m]){
  if(!map.has(g.id))map.set(g.id,{id:g.id,cents:0,names:new Set(),companies:new Set(),cities:{}});
  const x=map.get(g.id),c=x.cities[p.id]??={cents:0,payments:0,positive:0};
  if(!Number.isSafeInteger(c.cents+g.cents)||!Number.isSafeInteger(x.cents+g.cents))throw Error("Total inválido");
  x.cents+=g.cents;c.cents+=g.cents;c.payments+=g.payments;c.positive+=g.positive;g.names.forEach(n=>x.names.add(n));g.companies.forEach(n=>x.companies.add(n));
 }
 const rows=[...map.values()].map(x=>({...x,names:[...x.names].sort(),companies:[...x.companies].sort(),citiesCount:Object.values(x.cities).filter(c=>c.positive>0).length})).filter(x=>x.citiesCount>=2).sort((a,b)=>b.citiesCount-a.citiesCount||b.cents-a.cents||a.id.localeCompare(b.id));
 return {common,rows};
}
/* Compare same months with records for the selected organ, including signed payment events. */
function samePeriodSupplierChanges(a,b,org="Todos",mode="exact"){
 if(!["Todos","Prefeitura","Câmara"].includes(org)||!["exact","root"].includes(mode))throw Error("Filtro inválido");
 const parts=rows=>{const map=new Map();for(const r of rows){const o=String(r.orgao||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase(),m=+r.mesNum;if(m<1||m>12||!Number.isInteger(m)||org==="Prefeitura"&&!o.includes("PREFEITURA")||org==="Câmara"&&!o.includes("CAMARA"))continue;if(!map.has(m))map.set(m,[]);map.get(m).push(r)}return map};
 const maps=[parts(a),parts(b)],coverage=maps.map(p=>[...p.keys()].sort((a,b)=>a-b)),common=coverage[0].filter(m=>maps[1].has(m)),groups=new Map(),gross=[0,0];
 const sum=(x,y)=>{const v=x+y;if(!Number.isSafeInteger(v))throw Error("Total fora do intervalo seguro");return v};
 for(let i=0;i<2;i++)for(const m of common)for(const g of supplierMonth(maps[i].get(m),org,mode)){
  if(!groups.has(g.id))groups.set(g.id,{id:g.id,names:new Set(),companies:new Set(),periods:[{cents:0,gross:0,positive:0,count:0},{cents:0,gross:0,positive:0,count:0}]});
  const x=groups.get(g.id),z=x.periods[i];z.cents=sum(z.cents,g.cents);z.gross=sum(z.gross,g.gross);gross[i]=sum(gross[i],g.gross);z.positive+=g.positive;z.count+=g.payments;g.names.forEach(n=>x.names.add(n));g.companies.forEach(c=>x.companies.add(c));
 }
 const rows=[...groups.values()].map(g=>{const [a,b]=g.periods;return {...g,names:[...g.names].sort(),companies:[...g.companies].sort(),difference:sum(b.cents,-a.cents),share:g.periods.map((p,i)=>gross[i]>0?p.gross/gross[i]*100:null),kind:a.positive&&b.positive?"Nos dois períodos":b.positive?"Somente no segundo":a.positive?"Somente no primeiro":"Apenas valores não positivos"}}).sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference)||a.id.localeCompare(b.id));
 return {coverage,common,gross,rows};
}
/* Exact commitment number: retain distinct organs and supplier identifiers, all events, duplicates and unknown dates. */
function commitmentLedger(rows,year,number){
 const emp=String(number??"").trim();if(!emp||emp.length>80||!Number.isInteger(year))throw Error("Informe o número exato do empenho");
 const date=s=>{const a=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(String(s||"").trim()),b=/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(String(s||"").trim());const iso=a?a[3]+"-"+a[2].padStart(2,"0")+"-"+a[1].padStart(2,"0"):b?b[1]+"-"+b[2]+"-"+b[3]:null;if(!iso)return null;const t=Date.parse(iso+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===iso?iso:null};
 const groups=new Map();
 for(const r of rows){if(+r.ano!==year||String(r.empenho??"").trim()!==emp)continue;const id=companyId(r.fornecedorId)||String(r.fornecedorId||"").trim()||("NOME:"+String(r.fornecedor||"(sem nome)")),org=String(r.orgao||"(não informado)"),k=JSON.stringify([org,id]),v=Math.round(r.valor*100);if(!Number.isSafeInteger(v))throw Error("Valor inválido");
  if(!groups.has(k))groups.set(k,{org,id,names:new Set(),events:[],emp:0,reinforcement:0,cancellation:0,net:0,liq:0,paid:0});
  const g=groups.get(k);g.names.add(String(r.fornecedor||"(sem nome)"));g.events.push({month:+r.mesNum,date:String(r.data||""),iso:date(r.data),event:String(r.evento||""),cents:v});const field={"Empenhado":"emp","Reforço":"reinforcement","Anulação":"cancellation","Valor Liquidado":"liq","Valor Pago":"paid"}[r.evento];if(typeof field==="string"&&Object.hasOwn(g,field)){g[field]+=v;if(!Number.isSafeInteger(g[field]))throw Error("Total inválido")}
 }
 return [...groups.values()].map(g=>{g.net=g.emp+g.reinforcement-g.cancellation;if(!Number.isSafeInteger(g.net))throw Error("Total inválido");return {...g,names:[...g.names].sort(),events:g.events.sort((a,b)=>(a.iso||"9999").localeCompare(b.iso||"9999")||a.month-b.month)}}).sort((a,b)=>a.org.localeCompare(b.org,"pt-BR")||a.names[0].localeCompare(b.names[0],"pt-BR"));
}
function stageTimeline(rows){
 const groups=new Map(),date=s=>{const a=/^(\d{2})[\/.-](\d{2})[\/.-](\d{4})$/.exec(String(s||""))||/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(String(s||""));if(!a)return null;const iso=a[1].length===4?a[1]+"-"+a[2]+"-"+a[3]:a[3]+"-"+a[2]+"-"+a[1];const t=Date.parse(iso+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===iso?iso:null};
 for(const r of rows){if(!r.empenho||!r.orgao||!r.ano)continue;const id=r.fornecedorId||("NOME:"+(r.fornecedor||"(sem nome)")),k=JSON.stringify([r.ano,r.orgao,r.empenho,id]);let z=groups.get(k);if(!z){z={id,name:r.fornecedor||"(sem nome)",org:r.orgao,emp:r.empenho,year:r.ano,net:0,liq:0,paid:0,firstEmp:null,firstLiq:null,firstPaid:null,positiveEmp:0,positiveLiq:0,positivePaid:0,undatedEmp:0,undatedLiq:0};groups.set(k,z)}
 const v=Math.round(Number(r.valor)*100);if(!Number.isSafeInteger(v))continue;const d=date(r.data);
 if(r.evento==="Empenhado"||r.evento==="Reforço"){z.net+=v;if(r.evento==="Empenhado"&&v>0){z.positiveEmp++;if(!d)z.undatedEmp++;else if(!z.firstEmp||d<z.firstEmp)z.firstEmp=d}}else if(r.evento==="Anulação")z.net-=v;else if(r.evento==="Valor Liquidado"){z.liq+=v;if(v>0){z.positiveLiq++;if(!d)z.undatedLiq++;else if(!z.firstLiq||d<z.firstLiq)z.firstLiq=d}}else if(r.evento==="Valor Pago"){z.paid+=v;if(v>0){z.positivePaid++;if(d&&(!z.firstPaid||d<z.firstPaid))z.firstPaid=d}}
 }
 return [...groups.values()].map(z=>{const flags=[];if(z.paid>z.liq+1)flags.push("Pago líquido superior ao liquidado");if(z.liq>z.net+1)flags.push("Liquidado superior ao empenho líquido");if(z.positivePaid&&!z.positiveLiq)flags.push("Liquidação positiva não localizada");if(z.firstLiq&&z.firstEmp&&z.firstLiq<z.firstEmp&&!z.undatedEmp)flags.push("Data da primeira liquidação anterior ao primeiro empenho localizado");if(z.firstPaid&&z.firstLiq&&z.firstPaid<z.firstLiq&&!z.undatedLiq)flags.push("Data do primeiro pagamento anterior à primeira liquidação localizada");return {...z,flags}}).filter(z=>z.flags.length).sort((a,b)=>b.flags.length-a.flags.length||Math.abs(b.paid)-Math.abs(a.paid));
}
function supplierNameKey(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim()}
function supplierSearch(entries,query,limit=20){const q=supplierNameKey(query);if(q.length<3)return [];return entries.filter(e=>e.names.some(n=>supplierNameKey(n).includes(q))).sort((a,b)=>Number(!a.names.some(n=>supplierNameKey(n).startsWith(q)))-Number(!b.names.some(n=>supplierNameKey(n).startsWith(q)))||a.names[0].localeCompare(b.names[0],"pt-BR")||a.id.localeCompare(b.id)).slice(0,limit)}
function commonAmendmentAuthors(d,ids,year=null,min=2){
 if(!d||d.schema!==1||!d.cities||!/^[a-f0-9]{64}$/.test(d.archive_sha256)||!Number.isFinite(Date.parse(d.extracted_at)))throw Error("Base CGU inválida");
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||!Number.isInteger(min)||min<2||min>ids.length||year!==null&&!Number.isInteger(year))throw Error("Recorte inválido");
 const map=new Map(),coverage=[],fields=["emp","liq","paid","rp"];
 for(const id of ids){
  const rows=d.cities[id],q=d.excluded_identifiers?.[id];
  if(!Array.isArray(rows)||!q||!Number.isSafeInteger(q.count)||q.count<0||!fields.every(k=>Number.isSafeInteger(q[k])))throw Error("Base CGU incompleta: "+id);
  let included=0;
  for(const x of rows){
   if(!Number.isInteger(x.year)||!/^\d{12}$/.test(x.code)||x.code.slice(0,4)!==String(x.year)||!["author","kind","action"].every(k=>typeof x[k]==="string")||!fields.every(k=>Number.isSafeInteger(x[k])))throw Error("Registro CGU inválido");
   if(year!==null&&x.year!==year||!/^emenda individual\b/i.test(x.kind.trim())||!x.author.trim())continue;
   included++;
   const authorCode=x.code.slice(4,8),name=x.author.trim().replace(/\s+/g," "),key=authorCode+"|"+name.toUpperCase();
   if(!map.has(key))map.set(key,{key,authorCode,author:name,byCity:{}});
   const a=map.get(key),g=a.byCity[id]??={emp:0,liq:0,paid:0,rp:0,codes:new Set(),rows:[]};
   for(const k of fields){g[k]+=x[k];if(!Number.isSafeInteger(g[k]))throw Error("Total fora do intervalo seguro")}
   g.codes.add(x.code);g.rows.push(x);
  }
  coverage.push({id,included,excluded:q.count,excludedValues:Object.fromEntries(fields.map(k=>[k,q[k]]))});
 }
 return {authors:[...map.values()].filter(a=>Object.keys(a.byCity).length>=min).sort((a,b)=>a.author.localeCompare(b.author,"pt-BR")||a.authorCode.localeCompare(b.authorCode)),coverage};
}
/* PNCP publication-date coverage: a successful empty partition is distinct from a gap. */
function pncpDate(value){if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const t=Date.parse(value+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t:null}
function pncpSnapshotQuery(d,city,code,kind,selector,start,end,page=1,sphere="all"){
 const day=86400000,first=pncpDate(start),last=pncpDate(end);
 if(first===null||last===null||first>last||(last-first)/day>364||!Number.isInteger(page)||page<1)throw Error("Informe período válido de até 365 dias.");
 if(!d||d.schema!==1||d.city!==city||d.code!==code||!/^\d{7}$/.test(code)||!d.partitions||typeof d.partitions!=="object"||!d.orgs||typeof d.orgs!=="object")throw Error("Base PNCP não validada.");
 if(kind==="editais"?!["6","8","9"].includes(selector)||!/^\d{7}$/.test(code):kind!=="contratos"||!/^\d{14}$/.test(selector))throw Error("Filtro PNCP inválido.");
 if(!["all","M","E","F","unknown"].includes(sphere)||kind==="contratos"&&sphere!=="all")throw Error("Filtro de esfera inválido.");
 const target=kind==="editais"?code+":"+selector:selector,covered=new Set(),records=new Map(),ranges=[],failures=[];
 for(const [id,p] of Object.entries(d.partitions)){
  if(!p||p.kind!==kind||p.selector!==target)continue;
  const a=pncpDate(p.start),b=pncpDate(p.end);
  if(a===null||b===null||a>b||id!==kind+"|"+target+"|"+p.start||!Number.isFinite(Date.parse(p.extractedAt))||!Array.isArray(p.rows)||!Number.isSafeInteger(p.count)||p.rows.length!==p.count||p.count>5000)throw Error("Partição PNCP inválida.");
  if(b<first||a>last)continue;
  const ids=new Set();
  for(const r of p.rows){
   const date=pncpDate(r?.dataPublicacaoPncp),cnpj=r?.orgaoEntidade?.cnpj,key=r?.numeroControlePNCP,typ=kind==="editais"?"1":"2";
   const valid=typeof key==="string"&&new RegExp("^\\d{14}-"+typ+"-\\d{1,6}/\\d{4}$").test(key)&&typeof cnpj==="string"&&/^\d{14}$/.test(cnpj)&&key.startsWith(cnpj+"-")&&date!==null&&date>=a&&date<=b&&(kind==="editais"?String(r.unidadeOrgao?.codigoIbge)===code&&String(r.modalidadeId)===selector:cnpj===selector);
   if(!valid||ids.has(key))throw Error("Registro PNCP divergente.");ids.add(key);
   if(date>=first&&date<=last){if(records.has(key))throw Error("Conflito de identificador entre partições PNCP.");records.set(key,r)}
  }
  for(let t=Math.max(a,first);t<=Math.min(b,last);t+=day)covered.add(t);
  ranges.push({start:p.start,end:p.end,extractedAt:p.extractedAt,count:p.count});
 }
 for(const p of Object.values(d.failures||{})){if(p?.kind===kind&&p.selector===target&&p.start<=end&&p.end>=start)failures.push({start:p.start,end:p.end,attemptedAt:p.attemptedAt,reason:String(p.reason||"indisponível")})}
 const sphereOf=r=>["M","E","F"].includes(r.orgaoEntidade?.esferaId)?r.orgaoEntidade.esferaId:"unknown";
 const counts={M:0,E:0,F:0,unknown:0};for(const r of records.values())counts[sphereOf(r)]++;
 const rows=[...records.values()].filter(r=>sphere==="all"||sphereOf(r)===sphere).sort((a,b)=>b.dataPublicacaoPncp.localeCompare(a.dataPublicacaoPncp)||a.numeroControlePNCP.localeCompare(b.numeroControlePNCP)),required=(last-first)/day+1,pages=Math.ceil(rows.length/20);
 return {rows:rows.slice((page-1)*20,page*20),totalRegistros:rows.length,totalPaginas:pages,sphereCounts:counts,allRecords:records.size,covered:covered.size,required,ranges:ranges.sort((a,b)=>a.start.localeCompare(b.start)),failures,orgs:Object.entries(d.orgs).filter(([k,v])=>/^\d{14}$/.test(k)&&typeof v==="string")};
}
/* State-wide CSV: exact CNPJ and original events; never infer missing records as zero. */
function supplierCsv(text,id){
 if(companyId(id)!==id||typeof text!=="string"||text.length>15000000)throw Error("CNPJ ou arquivo inválido");
 text=text.replace(/^\uFEFF/,"");
 function parse(sep){
  const rows=[];let row=[],cell="",quoted=false,closed=false;
  const field=()=>{row.push(cell);cell="";closed=false};
  const line=()=>{field();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>10001)throw Error("Arquivo acima do limite de 10 mil registros")};
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
   if(c===sep){field();continue}if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;line();continue}
   if(c==='"'&&!cell&&!closed){quoted=true;continue}if(closed||c==='"')throw Error("Aspas inválidas no CSV");cell+=c
  }
  if(quoted)throw Error("Aspas não encerradas");if(cell||row.length||closed)line();return rows;
 }
 const aliases={year:["EXERCICIO","ANO","NR EXERCICIO"],city:["MUNICIPIO","NM MUNICIPIO"],org:["ORGAO","NM ORGAO"],month:["MES","NR MES"],event:["EVENTO","DS EVENTO"],id:["CPF CNPJ IDENT ESP","CPF CNPJ ID ESP","CPF CNPJ IDENTIFICACAO ESPECIAL","CNPJ","CPF CNPJ","ID FORNECEDOR","NR IDENTIFICADOR DESPESA"],name:["NOME DO FORNECEDOR","FORNECEDOR","NM FORNECEDOR"],date:["DATA DO EVENTO","DT EMISSAO DESPESA"],commitment:["NUMERO DO EMPENHO","NR EMPENHO","EMPENHO"],amount:["VALOR","VL DESPESA"]};
 let records=null,ix=null;
 for(const sep of [";",",","\t"]){try{const a=parse(sep);if(!a.length)continue;const h=a[0].map(supplierNameKey),indices=Object.fromEntries(Object.entries(aliases).map(([k,v])=>[k,h.findIndex(x=>v.includes(x))]));if(["year","city","month","event","id","amount"].every(k=>indices[k]>=0)){records=a;ix=indices;break}}catch(e){if(e.message.includes("10 mil"))throw e}}
 if(!records)throw Error("Cabeçalho CSV não reconhecido. Exporte a consulta Despesas por Fornecedor do TCESP.");
 const rows=[];
 for(const [i,r] of records.slice(1).entries()){
  if(r.length!==records[0].length)throw Error("Número de colunas inválido na linha "+(i+2));
  const val=k=>ix[k]<0?"":r[ix[k]].trim(),year=Number(val("year")),city=val("city"),cityKey=supplierNameKey(city),month=/^\d{1,2}$/.test(val("month"))?Number(val("month")):months.findIndex(m=>supplierNameKey(m)===supplierNameKey(val("month"))),event=val("event");
  if(companyId(val("id"))!==id)throw Error("O CSV contém linha sem o CNPJ completo consultado (linha "+(i+2)+").");
  if(!Number.isInteger(year)||year<2000||year>2100||!Number.isInteger(month)||month<1||month>12||!cityKey||!event)throw Error("Município, exercício, mês ou evento inválido na linha "+(i+2));
  const cents=Math.round(money(val("amount").replace(/^R\$\s*/,"").replace(/\u00a0/g,""))*100);if(!Number.isSafeInteger(cents))throw Error("Valor fora do intervalo seguro");
  rows.push({city,cityKey,year,month,event,cents,id,org:val("org"),name:val("name"),date:val("date"),commitment:val("commitment")})
 }
 return rows;
}
function supplierCsvSummary(rows,year=null){
 const groups=new Map();
 for(const r of rows){if(year!==null&&r.year!==year)continue;const g=groups.get(r.cityKey)||{city:r.city,key:r.cityKey,years:new Set(),months:new Set(),count:0,paid:null,positive:0};
  g.count++;g.years.add(r.year);g.months.add(key(r.year,r.month));
  if(supplierNameKey(r.event)==="VALOR PAGO"){g.paid=(g.paid??0)+r.cents;if(!Number.isSafeInteger(g.paid))throw Error("Total fora do intervalo seguro");if(r.cents>0)g.positive++}
  groups.set(r.cityKey,g);
 }
 return [...groups.values()].map(g=>({...g,years:[...g.years].sort((a,b)=>b-a),months:[...g.months].sort()})).sort((a,b)=>b.positive-a.positive||a.city.localeCompare(b.city,"pt-BR"));
}
/* A positive event establishes presence even if reversals bring the net total to zero.
 * An absent CSV cell is unknown, NOT a verified zero or a complete monthly period. */
function supplierCsvActivity(rows,cityKeys,year){
 if(!Array.isArray(rows)||!Array.isArray(cityKeys)||cityKeys.length<2||cityKeys.length>4||new Set(cityKeys).size!==cityKeys.length||!Number.isInteger(year))throw Error("Recorte territorial inválido");
 const keys=new Set(cityKeys),years=[...new Set(rows.map(r=>r.year))].sort((a,b)=>a-b),names=new Map(),monthly=new Map(),annual=new Map();
 const collect=(map,k,r)=>{
  if(!map.has(k))map.set(k,{records:0,paymentCount:0,positiveCount:0,paid:null});
  const cell=map.get(k);cell.records++;
  if(supplierNameKey(r.event)==="VALOR PAGO"){
   if(!Number.isSafeInteger(r.cents)||!Number.isSafeInteger((cell.paid??0)+r.cents))throw Error("Total fora do intervalo seguro");
   cell.paid=(cell.paid??0)+r.cents;cell.paymentCount++;if(r.cents>0)cell.positiveCount++;
  }
 };
 for(const r of rows){if(!keys.has(r.cityKey))continue;names.set(r.cityKey,r.city);collect(annual,JSON.stringify([r.cityKey,r.year]),r);if(r.year===year)collect(monthly,JSON.stringify([r.cityKey,r.month]),r)}
 const cities=cityKeys.map(k=>({key:k,city:names.get(k)||k}));
 const monthRows=Array.from({length:12},(_,i)=>({month:i+1,cells:cities.map(c=>monthly.get(JSON.stringify([c.key,i+1]))||null)}));
 const annualRows=years.map(y=>({year:y,cells:cities.map(c=>annual.get(JSON.stringify([c.key,y]))||null)}));
 const citiesStats=cities.map((c,i)=>({...c,recordMonths:monthRows.filter(m=>m.cells[i]).length,paymentMonths:monthRows.filter(m=>m.cells[i]?.paymentCount>0).length,positiveMonths:monthRows.filter(m=>m.cells[i]?.positiveCount>0).length}));
 const coincident=monthRows.filter(m=>m.cells.filter(c=>c?.positiveCount>0).length>=2).map(m=>({month:m.month,cities:cities.filter((c,i)=>m.cells[i]?.positiveCount>0).map(c=>c.city)}));
 return {cities:citiesStats,monthRows,annualRows,coincident};
}
/* Verify the published normalized snapshot and the exact supplier/year it claims.
 * File digest is checked by the caller against the public manifest. */
function statewideSnapshot(d,id,year,item){
 if(!id||companyId(id)!==id||!Number.isInteger(year)||!item||item.id!==id||item.year!==year||item.file!==year+"/"+id+"-"+String(item.sha256||"").slice(0,16)+".json"||!/^[a-f0-9]{64}$/.test(item.sha256||"")||!/^[a-f0-9]{64}$/.test(item.sourceSha256||""))throw Error("Fotografia estadual não validada");
 if(!d||d.schema!==1||d.id!==id||d.year!==year||d.checkedAt!==item.checkedAt||!Number.isFinite(Date.parse(d.checkedAt))||d.sourceSha256!==item.sourceSha256||d.count!==item.count||!Array.isArray(d.rows)||!Number.isInteger(d.count)||d.count<1||d.count>10000||d.rows.length!==d.count||d.limitReached!==(d.count===10000)||item.limitReached!==d.limitReached)throw Error("Metadados divergentes da fotografia");
 const url=new URL(d.source);
 if(url.origin!=="https://transparencia.tce.sp.gov.br"||url.pathname!=="/despesas-fornecedor/csv"||url.searchParams.get("nr_identificador_despesa")!==id||!/^\d{1,4}$/.test(url.searchParams.get("exercicio")||"")||url.searchParams.get("mes")!=="All"||url.searchParams.get("evento")!=="All"||url.searchParams.get("municipio")!=="")throw Error("Fonte estadual não reconhecida");
 if(d.rows.some(r=>!r||r.id!==id||r.year!==year||typeof r.city!=="string"||!r.cityKey||supplierNameKey(r.city)!==r.cityKey||!Number.isInteger(r.month)||r.month<1||r.month>12||typeof r.event!=="string"||!r.event||!Number.isSafeInteger(r.cents)||!["org","name","date","commitment"].every(k=>typeof r[k]==="string")))throw Error("Registro inválido na fotografia");
 supplierCsvSummary(d.rows,year);return d
}
/* Validated PNCP contract search using only the documented contracting-body filter.
 * Supplier matching is performed locally; don't publish the CPF of nonmatches. */
function pncpBuyerMatches(pages,buyer,supplier,start,end,max=500){
 if(companyId(buyer)!==buyer||!buyer||companyId(supplier)!==supplier||!supplier||pncpDate(start)===null||pncpDate(end)===null||start>end||(pncpDate(end)-pncpDate(start))/86400000>89||!Array.isArray(pages)||!pages.length||pages.length>10)throw Error("Recorte de contratos inválido");
 const seen=new Set(),rows=[];let total=0,identified=0;
 if(pages.length===1&&pages[0]===null)return {total:0,identified:0,rows};
 const n=pages[0]?.totalRegistros,expected=pages[0]?.totalPaginas;
 if(!Number.isInteger(n)||n<0||n>max||!Number.isInteger(expected)||expected<0||expected>10||pages.length!==Math.max(expected,1))throw Error("Paginação PNCP incompleta ou acima do limite; reduza o período");
 for(const page of pages){
  if(!page||page.totalRegistros!==n||page.totalPaginas!==expected||!Array.isArray(page.data)||expected>0&&n>0&&!page.data.length)throw Error("Página PNCP divergente");
  for(const r of page.data){const key=r?.numeroControlePNCP||r?.numeroControle,date=String(r?.dataPublicacaoPncp||"").slice(0,10),org=r?.orgaoEntidade;
   if(typeof key!=="string"||!/^\d{14}-2-\d{1,6}\/\d{4}$/.test(key)||!key.startsWith(buyer+"-")||org?.cnpj!==buyer||pncpDate(date)===null||date<start||date>end||seen.has(key))throw Error("Contrato fora do recorte ou repetido");
   seen.add(key);total++;
   const cid=r.tipoPessoaFornecedor==="PJ"?companyId(r.niFornecedor):"";
   if(!cid)continue;identified++;if(cid!==supplier)continue;
   const text=v=>typeof v==="string"?v:"";
   rows.push({id:key,publication:date,buyer,organization:text(org.razaoSocial),supplier,supplierName:text(r.nomeRazaoSocialFornecedor),object:text(r.objetoContrato),value:Number.isFinite(r.valorGlobal)&&Number.isSafeInteger(Math.round(r.valorGlobal*100))?r.valorGlobal:null,city:text(r.unidadeOrgao?.nomeMunicipio),uf:text(r.unidadeOrgao?.ufSigla),start:text(r.dataVigenciaInicio),end:text(r.dataVigenciaFim)})
  }
 }
 if(total!==n)throw Error("Total de contratos divergente: "+total+"/"+n);
 return {total,identified,rows:rows.sort((a,b)=>b.publication.localeCompare(a.publication)||a.id.localeCompare(b.id))}
}
/* Only actual PNCP contract records carrying the same verified corporate identity. */
function supplierContracts(d,city,id){
 if(companyId(id)!==id||!d||d.schema!==1||d.city!==city||!/^\d{7}$/.test(d.code)||!d.partitions||!d.orgs)throw Error("Base PNCP não validada");
 let total=0,identified=0;const rows=[],seen=new Set();
 for(const p of Object.values(d.partitions)){if(p?.kind!=="contratos")continue;
  if(!Array.isArray(p.rows)||p.rows.length!==p.count||p.count>5000||!/^\d{14}$/.test(p.selector)||!pncpDate(p.start)||!pncpDate(p.end)||p.start>p.end)throw Error("Partição de contratos inválida");
  for(const r of p.rows){const key=r?.numeroControlePNCP;if(typeof key!=="string"||!/^\d{14}-2-\d{1,6}\/\d{4}$/.test(key)||!key.startsWith(p.selector+"-")||r.orgaoEntidade?.cnpj!==p.selector||!pncpDate(r.dataPublicacaoPncp)||r.dataPublicacaoPncp<p.start||r.dataPublicacaoPncp>p.end||seen.has(key))throw Error("Registro divergente de contrato");seen.add(key);total++;
   if(!r.fornecedorCnpj||companyId(r.fornecedorCnpj)!==r.fornecedorCnpj)continue;identified++;
   if(r.fornecedorCnpj===id)rows.push(r)
  }
 }
 return {total,identified,rows};
}

/* Reverse amount lookup: signed cents and independent accounting stages. */
function amountCents(value){
 const text=String(value??"").trim().replace(/^R\$\s*/i,"");
 const m=/^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(text);
 if(!m)throw Error("Informe um valor em reais, como 500000 ou 500.000,00");
 const cents=Number(m[1].replace(/\./g,""))*100+Number((m[2]||"").padEnd(2,"0"));
 if(!Number.isSafeInteger(cents)||cents<=0)throw Error("Informe um valor positivo válido");return cents
}
function valueBounds(target,tolerance){
 if(!Number.isSafeInteger(target)||target<=0||![0,1,5,10,20].includes(tolerance))throw Error("Valor ou tolerância inválida");
 // Tolerance rounded down to cents, no floating point boundary comparison.
 const radius=Number(BigInt(target)*BigInt(tolerance)/100n);if(!Number.isSafeInteger(target+radius))throw Error("Valor fora do limite");return {min:target-radius,max:target+radius}
}
function amountOrder(a,b){return Math.abs(a.delta)-Math.abs(b.delta)||b.year-a.year||a.kind.localeCompare(b.kind)||a.reference.localeCompare(b.reference,"pt-BR")}
function reverseExpenseSearch(rows,{target,tolerance=0,first,last,org="Todos",supplierTotals=false}){
 const {min,max}=valueBounds(target,tolerance);
 if(!Number.isInteger(first)||!Number.isInteger(last)||first>last||last-first>4||!["Todos","Prefeitura","Câmara"].includes(org)||!Array.isArray(rows))throw Error("Recorte inválido");
 const hits=[],groups=new Map(),suppliers=new Map(),coverage=new Map(),stages={"Empenhado":"Empenhado","Reforço":"Empenho líquido","Anulação":"Empenho líquido","Valor Liquidado":"Liquidado","Valor Pago":"Pago"},norm=s=>String(s??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 const match=(record,cents,kind,stage,count,details)=>{if(cents>=min&&cents<=max)hits.push({...record,kind,stage,cents,delta:cents-target,count,details})};
 const add=(map,k,record,stage,cents,event)=>{if(!map.has(k))map.set(k,{record,stages:new Map(),names:new Set()});const g=map.get(k);g.names.add(record.name);if(!g.stages.has(stage))g.stages.set(stage,{cents:0,details:[]});const a=g.stages.get(stage);a.cents+=cents;if(!Number.isSafeInteger(a.cents))throw Error("Total de registros fora do limite");a.details.push(event)};
 let examined=0,invalid=0;
 for(const r of rows){
  const year=Number(r.ano);if(year<first||year>last||!Number.isInteger(year))continue;
  const organization=String(r.orgao||"Não informado"),o=norm(organization);
  if(org==="Prefeitura"&&!o.includes("PREFEITURA")||org==="Câmara"&&!o.includes("CAMARA"))continue;
  const month=Number(r.mesNum);if(!Number.isInteger(month)||month<1||month>12){invalid++;continue}
  if(!coverage.has(year))coverage.set(year,new Set());coverage.get(year).add(month);examined++;
  const cents=Math.round(r.valor*100);if(typeof r.valor!=="number"||!Number.isSafeInteger(cents)||Math.abs(r.valor*100-cents)>0.001){invalid++;continue}
  const event=String(r.evento||"Não informado"),reference=String(r.empenho??"").trim(),cnpj=companyId(r.fornecedorId),name=String(r.fornecedor||"Não informado"),identity=cnpj||String(r.fornecedorId||"").trim()||"";
  const record={year,organization,reference,name,cnpj,date:String(r.data||""),month},detail={month,date:record.date,event,cents,reference};
  match(record,cents,"Lançamento TCESP",event,1,[detail]);
  if(!Object.hasOwn(stages,event))continue;
  const stage=event==="Empenhado"?"Empenho líquido":stages[event],signed=event==="Anulação"?-cents:cents;
  if(reference&&identity){const k=JSON.stringify([year,organization,reference,identity,cnpj?"":norm(name)]);add(groups,k,record,stage,signed,detail)}
  if(supplierTotals&&cnpj&&event==="Valor Pago"){const k=JSON.stringify([year,organization,cnpj]);add(suppliers,k,{...record,reference:"—"},"Pago",cents,detail)}
 }
 const aggregate=(map,kind)=>{for(const {record,stages,names} of map.values())for(const [stage,{cents,details}] of stages){if(details.length<2)continue;match({...record,name:[...names].sort().join(" / "),date:"—",month:null},cents,kind,stage,details.length,details)}};
 aggregate(groups,"Soma por empenho");aggregate(suppliers,"Total anual por credor");
 return {rows:hits.sort(amountOrder),examined,invalid,coverage:Array.from({length:last-first+1},(_,i)=>({year:first+i,months:[...(coverage.get(first+i)||[])].sort((a,b)=>a-b)}))}
}
/* Validate each publication partition and offer contractual and estimated values separately. */
function reversePncpSearch(d,city,{target,tolerance=0,first,last}){
 const {min,max}=valueBounds(target,tolerance);
 if(!d||d.schema!==1||d.city!==city||!/^\d{7}$/.test(d.code)||!d.partitions||!d.orgs||d.source&&d.source!=="pncp"||!Number.isInteger(first)||!Number.isInteger(last)||last<first||last-first>4)throw Error("Base PNCP inválida");
 const hits=[],partitions=[],seen=new Set();let examined=0,withoutValue=0;
 for(const [key,p] of Object.entries(d.partitions)){
  if(!p||!["editais","contratos"].includes(p.kind))continue;
  const a=pncpDate(p.start),b=pncpDate(p.end),contract=p.kind==="contratos",selector=String(p.selector||"");
  if(a===null||b===null||a>b||key!==p.kind+"|"+selector+"|"+p.start||!Number.isFinite(Date.parse(p.extractedAt))||!Array.isArray(p.rows)||p.count!==p.rows.length||p.count>5000||!(contract?/^\d{14}$/.test(selector):new RegExp("^"+d.code+":[689]$").test(selector)))throw Error("Partição PNCP inválida");
  if(p.end<first+"-01-01"||p.start>last+"-12-31")continue;
  const part={kind:p.kind,selector,start:p.start,end:p.end,extractedAt:p.extractedAt,count:p.count};partitions.push(part);
  for(const r of p.rows){
   const cnpj=r?.orgaoEntidade?.cnpj,id=r?.numeroControlePNCP,date=r?.dataPublicacaoPncp,t=pncpDate(date),pattern=new RegExp("^\\d{14}-"+(contract?"2":"1")+"-\\d{1,6}/\\d{4}$");
   if(typeof id!=="string"||!pattern.test(id)||!/^\d{14}$/.test(cnpj)||!id.startsWith(cnpj+"-")||t===null||t<a||t>b||seen.has(id)||!(contract?cnpj===selector:String(r.unidadeOrgao?.codigoIbge)===d.code&&String(r.modalidadeId)===selector.split(":")[1]))throw Error("Registro PNCP divergente");
   seen.add(id);const year=Number(date.slice(0,4));if(year<first||year>last)continue;examined++;
   const v=contract?r.valorGlobal:r.valorTotalEstimado,cents=typeof v==="number"?Math.round(v*100):null;if(!Number.isSafeInteger(cents)||Math.abs(v*100-cents)>0.001){withoutValue++;continue}
   if(cents<min||cents>max)continue;
   hits.push({kind:contract?"Contrato PNCP":"Edital PNCP",stage:contract?"Valor global declarado":"Valor estimado (não contratação)",year,month:null,date,organization:String(r.orgaoEntidade.razaoSocial||"Não informado"),reference:id,cnpj:contract?companyId(r.fornecedorCnpj):"",name:contract?(companyId(r.fornecedorCnpj)&&typeof r.fornecedorNome==="string"&&r.fornecedorNome.trim()?r.fornecedorNome:"Fornecedor: veja CNPJ/documento"):"Não se aplica",object:String((contract?r.objetoContrato:r.objetoCompra)||"Não informado"),cents,delta:cents-target,count:1,details:[],partition:part});
  }
 }
 return {rows:hits.sort(amountOrder),examined,withoutValue,partitions}
}

/* Canonical local research evidence. The digest covers this normalized payload,
 * not user notes, capture time or external authenticity. No executable content. */
function caseSource(raw){
 if(typeof raw!=="string"||raw.length>2000)throw Error("Fonte inválida");
 const u=new URL(raw),h=u.hostname.toLowerCase();
 if(u.protocol!=="https:"||u.username||u.password||!(h==="github.com"||h==="raw.githubusercontent.com"||h==="transparencia-sp.github.io"||h==="brasilapi.com.br"||h.endsWith(".gov.br")||h==="gov.br"))throw Error("Fonte não autorizada");
 return u.href
}
function casePayload(raw){
 const str=(v,max,required=false)=>{if(typeof v!=="string"||v.length>max||required&&!v.trim())throw Error("Campo do achado inválido");return v};
 const arr=(v,max)=>{if(!Array.isArray(v)||v.length>max)throw Error("Achado excede os limites");return v};
 if(!raw||raw.schema!==1||!["Busca por valor","Raio-X do empenho","Conferência diária","Edital PNCP","Contrato PNCP","Relatório documental"].includes(raw.kind))throw Error("Tipo de achado inválido");
 const fields=arr(raw.fields,40).map(x=>({label:str(x?.label,150,true),value:str(x?.value,8000)}));
 const tables=arr(raw.tables,25).map(t=>{
  const head=arr(t?.head,20).map(s=>str(s,300,true));if(!head.length)throw Error("Tabela sem colunas");
  return {title:str(t.title,300,true),head,rows:arr(t.rows,1000).map(row=>{if(arr(row,20).length!==head.length)throw Error("Tabela divergente");return row.map(s=>str(s,10000))})}
 });
 const timeline=arr(raw.timeline,1000).map(t=>{
  if(pncpDate(t?.date)===null||t.cents!==null&&!Number.isSafeInteger(t.cents))throw Error("Evento cronológico inválido");
  return {date:t.date,event:str(t.event,200,true),reference:str(t.reference,300),cents:t.cents}
 });
 const p={schema:1,kind:raw.kind,title:str(raw.title,300,true),municipality:str(raw.municipality,200,true),reference:str(raw.reference,300),cnpj:raw.cnpj===""?"":companyId(raw.cnpj),fields,tables,timeline,sources:[...new Set(arr(raw.sources,100).map(caseSource))],notes:arr(raw.notes,30).map(s=>str(s,4000)),portalVersion:str(raw.portalVersion,80,true)};
 if(raw.cnpj&&!p.cnpj||!p.sources.length)throw Error("CNPJ ou fonte não validado");
 if(new TextEncoder().encode(JSON.stringify(p)).byteLength>250000)throw Error("Achado acima de 250 KB; exporte o relatório integral ou guarde um item menor");
 return p
}
function caseIsoDate(value){
 const s=String(value??"").trim(),m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s),v=m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):s.slice(0,10);return pncpDate(v)===null?null:v
}
function validateResearchCase(c){
 if(!c||typeof c.id!=="string"||!/^[a-zA-Z0-9-]{12,80}$/.test(c.id)||typeof c.title!=="string"||!c.title.trim()||c.title.length>150||typeof c.notes!=="string"||c.notes.length>20000||!Number.isFinite(Date.parse(c.createdAt))||!Number.isFinite(Date.parse(c.updatedAt))||!Array.isArray(c.items)||c.items.length>100)throw Error("Caderno inválido ou acima dos limites");
 const seen=new Set();
 const items=c.items.map(x=>{if(!x||!/^[0-9a-f]{64}$/.test(x.sha256)||seen.has(x.sha256)||!Number.isFinite(Date.parse(x.capturedAt))||!["Pendente","Conferido","Solicitar documentos"].includes(x.review)||typeof x.comment!=="string"||x.comment.length>4000)throw Error("Registro do caderno inválido ou duplicado");seen.add(x.sha256);return {sha256:x.sha256,capturedAt:x.capturedAt,review:x.review,comment:x.comment,payload:casePayload(x.payload)}});
 return {id:c.id,title:c.title.trim(),notes:c.notes,createdAt:c.createdAt,updatedAt:c.updatedAt,items}
}

/* Compare daily closing balances, not intra-day order or payment legality.
 * Zero opening balance is an analytical convention, not an accounting assertion. */
function cumulativeCommitmentAudit(rows,year){
 if(!Number.isInteger(year)||year<1900||year>2100)throw Error("Exercício inválido");
 const stages=new Map([["Empenhado","emp"],["Reforço","reinforcement"],["Anulação","cancellation"],["Valor Liquidado","liq"],["Valor Pago","paid"]]),groups=new Map();
 const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error("Total fora do intervalo seguro");return n};
 const blank=()=>({emp:0,reinforcement:0,cancellation:0,liq:0,paid:0});
 const reasons={missing:0,invalid:0,outside:0};let examined=0,excluded=0;
 for(const r of rows){
  if(+r.ano!==year||!stages.has(r.evento))continue;examined++;
  const cnpj=companyId(r.fornecedorId),org=String(r.orgao||"").trim(),reference=String(r.empenho||"").trim();
  if(!cnpj||!org||!reference){excluded++;continue}
  const key=JSON.stringify([org,reference,cnpj]);if(!groups.has(key))groups.set(key,{cnpj,org,reference,names:new Set(),events:[],days:new Map(),issues:{missing:0,invalid:0,outside:0},totals:blank()});
  const g=groups.get(key),cents=typeof r.valor==="number"?Math.round(r.valor*100):NaN,field=stages.get(r.evento),raw=String(r.data||"").trim(),valid=Number.isSafeInteger(cents);
  const iso=/^(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2}(?:T.*)?)$/.test(raw)?caseIsoDate(raw):null;
  let issue=!valid?"invalid":!iso?"missing":+iso.slice(0,4)!==year?"outside":null;
  if(issue){g.issues[issue]++;reasons[issue]++}
  if(r.fornecedor)g.names.add(String(r.fornecedor));
  g.events.push({date:raw,iso,month:+r.mesNum,event:r.evento,cents:valid?cents:null});
  if(valid)g.totals[field]=sum(g.totals[field],cents);
  if(issue)continue;
  if(!g.days.has(iso))g.days.set(iso,blank());
  const day=g.days.get(iso);day[field]=sum(day[field],cents);
 }
 const results=[];let evaluable=0,blocked=0;
 for(const g of groups.values()){
  const {cnpj,org,reference,issues,totals}=g,names=[...g.names].sort(),events=g.events.sort((a,b)=>(a.iso||"9999").localeCompare(b.iso||"9999")||a.month-b.month||a.event.localeCompare(b.event)||((a.cents??0)-(b.cents??0)));
  const base={cnpj,org,reference,names,issues,events,totals:{net:sum(sum(totals.emp,totals.reinforcement),-totals.cancellation),liq:totals.liq,paid:totals.paid}};
  if(Object.values(issues).some(Boolean)){blocked++;results.push({...base,status:"blocked",days:[],maxPay:null,maxLiq:null,firstPay:null,firstLiq:null,closingPay:null,closingLiq:null});continue}
  evaluable++;const cum={net:0,liq:0,paid:0},days=[];let maxPay=0,maxLiq=0,firstPay=null,firstLiq=null;
  for(const [date,d] of [...g.days].sort(([a],[b])=>a.localeCompare(b))){
   const change={net:sum(sum(d.emp,d.reinforcement),-d.cancellation),liq:d.liq,paid:d.paid};
   for(const k of ["net","liq","paid"])cum[k]=sum(cum[k],change[k]);
   // Do not call negative balances alone an unmatched payment or liquidation.
   const gapPay=cum.paid>0?Math.max(0,sum(cum.paid,-cum.liq)):0,gapLiq=cum.liq>0?Math.max(0,sum(cum.liq,-cum.net)):0;
   if(gapPay>0&&!firstPay)firstPay=date;if(gapLiq>0&&!firstLiq)firstLiq=date;
   maxPay=Math.max(maxPay,gapPay);maxLiq=Math.max(maxLiq,gapLiq);
   days.push({date,change:{...change},balance:{...cum},gapPay,gapLiq});
  }
  if(maxPay||maxLiq)results.push({...base,status:"difference",days,maxPay,maxLiq,firstPay,firstLiq,closingPay:days.at(-1)?.gapPay||0,closingLiq:days.at(-1)?.gapLiq||0});
 }
 results.sort((a,b)=>Number(a.status==="blocked")-Number(b.status==="blocked")||Math.max(b.maxPay||0,b.maxLiq||0)-Math.max(a.maxPay||0,a.maxLiq||0)||a.org.localeCompare(b.org)||a.reference.localeCompare(b.reference,"pt-BR",{numeric:true})||a.cnpj.localeCompare(b.cnpj));
 return {year,examined,excluded,groups:groups.size,evaluable,blocked,reasons,results}
}


/* Exercise selection is based on actual records or a published/archived candidate,
   never on the calendar alone. An explicit valid link always takes precedence. */
function validExercise(value,now){
 if(typeof value!=="number"&&!(typeof value==="string"&&/^\d{4}$/.test(value)))return null;
 const y=Number(value);return Number.isInteger(y)&&y>=2008&&y<=now?y:null
}
function loadedExerciseYears(db,now){
 const years=new Set();
 for(const kind of ["despesas","receitas"])for(const row of db?.[kind]||[]){
  const y=validExercise(row?.ano,now);if(y!==null)years.add(y)
 }
 return [...years].sort((a,b)=>b-a)
}
function exerciseCandidates(db,publication,baseline,now){
 const years=new Set(loadedExerciseYears(db,now));
 for(const [key,item] of Object.entries(publication?.months||{})){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)||item?.file!==key+".json"||!/^[a-f0-9]{64}$/.test(item?.sha256||"")||!(item?.despesas?.count>0)||!(item?.receitas?.count>0))continue;
  const y=validExercise(key.slice(0,4),now);if(y!==null)years.add(y)
 }
 for(const item of baseline?.arquivos||[]){
  const y=validExercise(item?.ano,now);
  if(y!==null&&!(item?.despesas===0&&item?.receitas===0))years.add(y)
 }
 return [...years].sort((a,b)=>b-a)
}
async function startupExercise({db,publication,baseline,now,requested,load}){
 const explicit=validExercise(requested,now);
 if(explicit!==null){await load(explicit);return explicit}
 const candidates=exerciseCandidates(db,publication,baseline,now),tried=new Set();
 // Limit automatic network fallback. Older exercises remain accessible manually.
 for(const y of candidates.slice(0,2)){
  tried.add(y);await load(y);
  if(loadedExerciseYears(db,now).includes(y))return y
 }
 const local=loadedExerciseYears(db,now)[0];
 if(local!==undefined){if(!tried.has(local))await load(local);return local}
 const fallback=candidates[0]??now;
 if(!tried.has(fallback))await load(fallback);
 return fallback
}

return {validExercise,loadedExerciseYears,exerciseCandidates,startupExercise,cumulativeCommitmentAudit,caseSource,casePayload,caseIsoDate,validateResearchCase,amountCents,valueBounds,reverseExpenseSearch,reversePncpSearch,supplierCsv,supplierCsvSummary,supplierCsvActivity,statewideSnapshot,pncpBuyerMatches,supplierContracts,money,normalize,key,stats,validate,replace,fillMissing,companyId,companyRoot,supplierPayments,supplierMonth,commonSuppliers,samePeriodSupplierChanges,commitmentLedger,stageTimeline,supplierNameKey,supplierSearch,commonAmendmentAuthors,pncpSnapshotQuery};});
