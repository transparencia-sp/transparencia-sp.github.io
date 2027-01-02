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
// Identical normalized public names are documentary coincidences, not identities.
// The projection deliberately discards supplier IDs and any private identifiers.
const traceTypes={folha:"Folha mensal",diarias:"Diárias municipais",tcesp:"Despesas TCESP"};
function traceName(s){const q=norm(s);return q.length>=5&&q.length<=180&&/^[\p{L}][\p{L}\s.'’\-]*$/u.test(q)&&q.split(/\s+/).length>=2?q:""}
const safeTraceText=v=>String(v??"").replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\b\d{8,}\b/g,"[identificação omitida]").slice(0,180);
function traceReference(v,y){const m=/^(\d+)(?:\s*[-/]\s*(\d{4}))?$/.exec(String(v??"").trim());return m&&(!m[2]||m[2]===y)&&m[1].length<=7?m[1].replace(/^0+(?=\d)/,""):null}
const tracePerson=r=>/CPF|PESSOA FISICA/.test(norm(r.fornecedorId))&&!/CNPJ|JURIDICA/.test(norm(r.fornecedorId));
function traceDate(v,key){const s=String(v??"").trim();if(/^\d{4}-\d\d-\d\d$/.test(s))return s;if(/^\d\d\/\d\d\/\d{4}$/.test(s))return s.split("/").reverse().join("-");return key}
function traceProject(kind,city,key,rows,name){
 const q=traceName(name);if(!q||!keyOK(key)||!traceTypes[kind])return [];
 const y=key.slice(0,4),out=[];
 for(const r of rows){
  const original=kind==="folha"?r[0]:kind==="diarias"?r.name:r.fornecedor;
  if(norm(original)!==q)continue;
  const common={kind,city,key,name:safeTraceText(original)};
  if(kind==="folha")out.push({...common,date:key,unit:safeTraceText([r[4],r[5]].filter(Boolean).join(" · ")),reference:"",stage:"Folha mensal normal",gross:r[1],discount:r[2],net:r[3],value:null});
  else if(kind==="diarias"){
   if(!r.date.startsWith(key+"-"))continue;
   out.push({...common,date:r.date,unit:safeTraceText([r.role,r.org,r.unit].filter(Boolean).join(" · ")),reference:traceReference(r.emp,y)||"",stage:"Bruto menos anulações",gross:r.gross,discount:r.cancelled,net:r.gross-r.cancelled,value:null})
  }else{
   if(!tracePerson(r)||!norm(r.orgao).includes("PREFEITURA")||+r.ano!==+y||+r.mesNum!==+key.slice(5))continue;
   const v=Math.round(r.valor*100);if(!Number.isSafeInteger(v))continue;
   out.push({...common,date:traceDate(r.data,key),unit:safeTraceText(r.orgao),reference:traceReference(r.empenho,y)||"",stage:safeTraceText(r.evento),gross:null,discount:null,net:null,value:v})
  }
 }
 return out
}
function traceJoin(rows){
 const refs=new Map();
 for(const r of rows){if(r.kind==="folha"||!r.reference)continue;const k=[r.city,r.key.slice(0,4),norm(r.name),r.reference].join("|");if(!refs.has(k))refs.set(k,new Set());refs.get(k).add(r.kind)}
 return rows.map(r=>({...r,candidate:r.kind!=="folha"&&!!r.reference&&(refs.get([r.city,r.key.slice(0,4),norm(r.name),r.reference].join("|"))?.size||0)>1})).sort((a,b)=>b.date.localeCompare(a.date)||a.city.localeCompare(b.city)||a.kind.localeCompare(b.kind)||a.reference.localeCompare(b.reference))
}
function validateTraceManifest(d,city){
 if(d?.schema!==1||d.municipio!==city||!d.months||typeof d.months!=="object"||Array.isArray(d.months))throw Error("Manifesto TCESP inválido");
 for(const [k,m] of Object.entries(d.months)){if(!keyOK(k)||m.file!==k+".json"||!hashOK(m.sha256)||!Number.isFinite(Date.parse(m.checkedAt||m.publishedAt))||!["despesas","receitas"].every(t=>Number.isInteger(m[t]?.count)&&m[t].count>0&&Number.isSafeInteger(m[t].totalCents)))throw Error("Competência TCESP inválida")}
 return d
}
// Explainable monthly monitoring; signals are observations, never a risk or guilt score.
const monitorRules={payroll:"Aumento de proventos",daily:"Frequência de diárias",share:"Concentração de pagamentos PJ",jump:"Salto de pagamentos PJ"};
function monitorKeys(key){if(!keyOK(key))throw Error("Competência inválida");const a=[key];for(let i=0;i<3;i++)a.push(previousKey(a[a.length-1]));return a}
const monitorMedian=a=>[...a].sort((x,y)=>x-y)[1];
const monitorObs=(key,name,ref,when,detail,value)=>({key,name:safeTraceText(name),reference:safeTraceText(ref),date:safeTraceText(when),detail:safeTraceText(detail),value});
function monitorDaily(rows,key){
 const a=new Map();
 for(const r of rows){const q=traceName(r.name),ref=traceReference(r.emp,key.slice(0,4)),net=r.gross-r.cancelled;
  if(!q||/^FOLHA (?:DE )?DIARIAS$/.test(q)||!ref||!r.date.startsWith(key+"-")||!(net>0)||!Number.isSafeInteger(net))continue;
  const g=a.get(q)||{name:safeTraceText(r.name),refs:new Set(),rows:[]};g.refs.add(ref);g.rows.push(monitorObs(key,r.name,ref,r.date,"Bruto menos anulações",net));a.set(q,g)
 }return a
}
function monitorCorporate(rows,key,companyId){
 const groups=new Map();let total=0,negative=0;
 for(const r of rows){
  if(r.evento!=="Valor Pago"||!norm(r.orgao).includes("PREFEITURA")||+r.ano!==+key.slice(0,4)||+r.mesNum!==+key.slice(5))continue;
  const id=companyId(r.fornecedorId),v=Math.round(r.valor*100);if(!id||!Number.isSafeInteger(v)||v===0)continue;
  const g=groups.get(id)||{id,name:safeTraceText(r.fornecedor||id),positive:0,negative:0,rows:[]};
  if(v>0){g.positive+=v;total+=v}else{g.negative+=v;negative+=v}
  g.rows.push(monitorObs(key,r.fornecedor,traceReference(r.empenho,key.slice(0,4))||"",traceDate(r.data,key),"Valor Pago · "+safeTraceText(r.orgao),v));groups.set(id,g)
 }return{groups,total,negative}
}
function monitorEvaluate(city,key,src,thresholds,companyId){
 const keys=monitorKeys(key),prev=keys[1],before=keys.slice(1),signals=[],evaluation=[];
 const status=(rule,available,reason="",count=0)=>evaluation.push({city,rule,available,reason,count});
 const has=(type,ks)=>ks.every(k=>src[type]?.has(k));
 const append=(rule,name,id,current,base,delta,ratio,denominator,obs,periods,note)=>signals.push({city,key,rule,name:safeTraceText(name),id,current,base,delta,ratio,denominator,observations:obs,periods,note});
 if(has("folha",keys.slice(0,2))){
  const x=variations(src.folha.get(prev),src.folha.get(key),thresholds.payMin,thresholds.payPct).out.filter(r=>r.delta>0&&traceName(r.name));
  for(const r of x)append("payroll",r.after[0],"",r.after[1],[r.before[1]],r.delta,r.pct,null,[monitorObs(prev,r.before[0],"",prev,r.before[4]||"Cargo não informado",r.before[1]),monitorObs(key,r.after[0],"",key,r.after[4]||"Cargo não informado",r.after[1])],keys.slice(0,2),"Nome único em cada competência, com proventos positivos. Pode haver pagamentos legítimos ou homônimos.");
  status("payroll",true,"",x.length)
 }else status("payroll",false,"Exige competência atual e imediatamente anterior verificadas.");
 if(has("diarias",keys)){
  const a=keys.map(k=>monitorDaily(src.diarias.get(k),k));let n=0;
  for(const [q,g] of a[0]){const counts=a.slice(1).map(z=>z.get(q)?.refs.size||0),base=monitorMedian(counts),cur=g.refs.size;
   if(cur<thresholds.dailyMin||cur<=base||cur<2*base)continue;
   const obs=a.flatMap(z=>z.get(q)?.rows||[]);append("daily",g.name,"",cur,counts,cur-base,base?100*(cur-base)/base:null,null,obs,keys,"Conta empenhos distintos com pelo menos um registro de diária de líquido aritmético positivo; não conta viagens nem comprova identidade.");n++
  }status("daily",true,"",n)
 }else status("daily",false,"Exige competência atual mais três meses anteriores de diárias verificados.");
 if(has("tcesp",[key])){
  const a=monitorCorporate(src.tcesp.get(key),key,companyId);let n=0;
  if(a.total>0){
   for(const [id,g] of a.groups){const pct=100*g.positive/a.total;if(g.positive<thresholds.corpMin||pct<thresholds.sharePct)continue;
    append("share",g.name,id,g.positive,[],null,pct,a.total,g.rows,[key],"Participação apenas nos pagamentos positivos da Prefeitura a CNPJs válidos. Não é participação na despesa total, nem mede irregularidade.");n++
   }status("share",true,"",n)
  }else status("share",false,"Sem denominador positivo de pagamentos a CNPJs válidos.");
  if(has("tcesp",keys)){
   const b=before.map(k=>monitorCorporate(src.tcesp.get(k),k,companyId));let n=0;
   for(const [id,g] of a.groups){const values=b.map(z=>z.groups.get(id)?.positive||0),base=monitorMedian(values),delta=g.positive-base;
    if(!(base>0)||g.positive<2*base||delta<thresholds.corpMin)continue;
    append("jump",g.name,id,g.positive,values,delta,100*delta/base,null,[...g.rows,...b.flatMap(z=>z.groups.get(id)?.rows||[])],keys,"Compara valor bruto positivo ao mesmo CNPJ com mediana dos três meses anteriores; estornos são exibidos à parte e não integram o numerador.");n++
   }status("jump",true,"",n)
  }else status("jump",false,"Exige competência atual mais três meses anteriores do TCESP verificados.")
 }else{status("share",false,"Competência atual do TCESP não verificada.");status("jump",false,"Competência atual do TCESP não verificada.")}
 return{signals:signals.sort((a,b)=>a.rule.localeCompare(b.rule)||b.current-a.current||a.name.localeCompare(b.name,"pt-BR")),evaluation}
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
function payrollMovement(before,after){
 const a=groups(before),b=groups(after);
 const categories=["Só no mês final","Só no mês inicial","Aumento","Redução","Sem mudança","Múltiplos registros","Proventos incompletos"];
 const summary=categories.map(label=>({label,names:0,lines:[0,0],gross:[0,0],missing:[0,0]}));
 const items=[];
 for(const name of new Set([...a.keys(),...b.keys()])){
  const left=a.get(name)||[],right=b.get(name)||[];
  const single=left.length===1&&right.length===1&&left[0][1]!==null&&right[0][1]!==null;
  const delta=single?right[0][1]-left[0][1]:null;
  const index=!left.length?0:!right.length?1:left.length>1||right.length>1?5:!single?6:delta>0?2:delta<0?3:4;
  const bucket=summary[index];bucket.names++;
  const gross=[left,right].map((rows,i)=>{
   const known=rows.filter(r=>r[1]!==null);
   const sum=known.reduce((v,r)=>v+r[1],0);
   bucket.lines[i]+=rows.length;bucket.missing[i]+=rows.length-known.length;bucket.gross[i]+=sum;
   return known.length===rows.length&&rows.length?sum:null
  });
  items.push({name,label:bucket.label,left,right,gross,delta,rate:single&&gross[0]>0?delta/gross[0]:null})
 }
 items.sort((x,y)=>Math.abs(y.delta??0)-Math.abs(x.delta??0)||x.name.localeCompare(y.name,"pt-BR"));
 return {summary,items}
}
const api={payrollMovement,configs,months,source,fmtMonth,norm,stats,validateManifest,validatePack,compare,amount,previousKey,variations,crossNames,payDistribution,yearComparison,regionalSearch,regionalCross,traceName,traceReference,tracePerson,traceProject,traceJoin,validateTraceManifest,monitorKeys,monitorMedian,monitorDaily,monitorCorporate,monitorEvaluate,monitorRules};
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
async function checkedBytes(path){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const r=await fetch(path,{cache:"no-store",credentials:"same-origin",signal:controller.signal});if(!r.ok)throw Error("HTTP "+r.status);const raw=await r.arrayBuffer();return {raw,data:JSON.parse(new TextDecoder().decode(raw))}}finally{clearTimeout(timer)}}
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
 function movementBox(p,a,loaded){
  const end=loaded.key,keys=Object.keys(a.months).filter(k=>k<end).sort().reverse();
  const d=card(p,"Movimentação da folha e mudanças nos proventos","data-folha-movement",false);
  if(!keys.length){add(d,"p","Selecione uma competência com pelo menos um mês anterior disponível.");return}
  const method="Comparamos nomes normalizados em duas folhas mensais, independentemente dos filtros gerais. Aparecer em apenas uma folha não comprova admissão ou desligamento. Coincidências podem ser homônimos. Variações dos proventos brutos não comprovam reajuste do salário-base.";
  const limits="Só calculamos a diferença individual para nomes com uma linha e proventos informados em ambos os meses. Percentuais exigem base positiva. Os totais somam apenas valores publicados. Linhas sem valor e nomes repetidos permanecem no resumo.";
  add(d,"p",method);
  const controls=add(d,"div",undefined,{class:"daily-filters"});
  const start=add(add(controls,"label","Mês inicial"),"select",undefined,{"aria-label":"Mês inicial da movimentação"});
  keys.forEach(k=>start.add(new Option(fmtMonth(k),k)));
  start.value=keys[0];
  const btn=button(controls,"Comparar com "+fmtMonth(end),run);
  const output=add(d,"div");
  let token=0;
  start.onchange=()=>{token++;btn.disabled=false;output.replaceChildren()};
  async function run(){
   const turn=++token,first=start.value;
   btn.disabled=true;output.replaceChildren();add(output,"p","Validando as competências…",{role:"status"});
   try{
    const prev=await pack(city,first);
    if(turn!==token||!output.isConnected)return;
    output.replaceChildren();
    if(!prev.rows.length||!loaded.rows.length){add(output,"p","Uma das folhas está vazia. Comparação indisponível.");return}
    const {summary,items}=payrollMovement(prev.rows,loaded.rows);
    const meta=[first,end].map(k=>({city,key:k,...a.months[k]}));
    add(output,"h3",fmtMonth(first)+" → "+fmtMonth(end));
    if(previousKey(end)!==first)add(output,"p","Comparação entre meses não consecutivos. Os meses intermediários não entram no cálculo.");
    for(const m of meta){
     const line=add(output,"p",fmtMonth(m.key)+" · "+fmt(m.count)+" linhas · "+observed(m,"gross",0)+" em proventos informados · "+m.missing[0]+" sem valor · extração "+date(m.checkedAt)+(a.failures?.[m.key]?" · última tentativa falhou, mantida a anterior. ":" · "));
     link(line,"Fonte municipal",m.source)
    }
    add(output,"p",limits,{class:"value-hint"});
    const heads=["Grupo","Nomes","Linhas iniciais","Linhas finais","Bruto inicial informado","Bruto final informado"];
    const totals=summary.map(z=>[z.label,fmt(z.names),...z.lines.map(fmt),...z.gross.map((v,i)=>z.lines[i]===z.missing[i]?"—":cash(v))]);
    const body=table(output,[...heads,"Consulta"],totals.map(r=>[...r,""]),"data-folha-movement-summary");
    const filters=add(output,"div",undefined,{class:"daily-filters"});
    const category=add(add(filters,"label","Grupo da movimentação"),"select");
    category.add(new Option("Todos",""));summary.forEach(z=>category.add(new Option(z.label,z.label)));
    const q=add(add(filters,"label","Pesquisar nome na comparação"),"input",undefined,{type:"search"});
    const list=add(output,"div");
    let page=0;
    function reset(){page=0;draw()}
    category.onchange=q.oninput=reset;
    [...body.rows].forEach((tr,i)=>{
     const z=summary[i];
     if(z.names)button(tr.lastElementChild,"Ver "+z.names,()=>{category.value=z.label;q.value="";reset();filters.scrollIntoView({block:"nearest"})})
    });
    const fields=["Nome informado","Grupo","Bruto inicial","Bruto final","Diferença","Variação"];
    const cells=x=>[(x.right[0]||x.left[0])[0],x.label,...x.gross.map((v,i)=>!(i?x.right:x.left).length?"Ausente":v===null?"Incompleto":cash(v)),x.delta===null?"—":cash(x.delta),x.rate===null?"—":x.rate.toLocaleString("pt-BR",{style:"percent",maximumFractionDigits:2})];
    function draw(){
     list.replaceChildren();
     const term=norm(q.value),found=items.filter(x=>(!category.value||x.label===category.value)&&x.name.includes(term));
     const offset=page*20,shown=found.slice(offset,offset+20);
     add(list,"p",found.length?fmt(offset+1)+"–"+fmt(offset+shown.length)+" de "+fmt(found.length)+" nomes · ordem de diferença absoluta":"Nenhum nome neste recorte.",{role:"status"});
     if(!found.length)return;
     const actions=add(list,"div",undefined,{class:"report-dossier-tools"});
     button(actions,"CSV da movimentação",()=>downloadRows(["Mês inicial","Mês final",...fields,"Linhas iniciais","Linhas finais","Fonte inicial","Fonte final","SHA-256 inicial","SHA-256 final"],found.map(x=>[first,end,...cells(x),x.left.length,x.right.length,...meta.map(m=>m.source),...meta.map(m=>m.sha256)])));
     button(actions,"PDF / JSON da movimentação",()=>report("Movimentação da folha",{Inicial:first,Final:end,Grupo:category.value||"Todos",Nome:q.value||"Todos"},[{label:"Nomes filtrados",value:fmt(found.length)}],[reportTable("Resumo geral dos dois meses",heads,totals),reportTable("Nomes filtrados · primeiros 200",fields,found.slice(0,200).map(cells))],meta,found,[method,limits,"Resumo geral sem filtros. PDF limitado a 200 nomes. JSON e CSV abrangem todos os nomes filtrados."]));
     const tb=table(list,[...fields,"Consultar"],shown.map(x=>[...cells(x),""]),"data-folha-movement-list");
     const history=add(list,"section");history.hidden=true;
     [...tb.rows].forEach((tr,i)=>button(tr.lastElementChild,"Histórico",()=>{profile(history,shown[i].name);history.scrollIntoView({block:"start"})}));
     const nav=add(list,"div",undefined,{class:"report-dossier-tools"});
     button(nav,"Anterior",()=>{page--;draw()}).disabled=page===0;
     button(nav,"Próxima",()=>{page++;draw()}).disabled=offset+shown.length>=found.length
    }
    draw()
   }catch(e){if(turn===token){output.replaceChildren();add(output,"p","Comparação indisponível. "+e.message,{role:"status"})}}
   finally{if(turn===token)btn.disabled=false}
  }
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
  if(traceName(name))button(p,"Rastrear este nome nas fontes",()=>traceJump?.(name));
  detailGuide(p,name);
  button(p,"CSV do histórico nominal",()=>downloadRows(["Competência",...rowHeads,"Fonte","SHA-256"],found.map(x=>[x.key,...rowCells(x.row),a.months[x.key].source,a.months[x.key].sourceSha256])));
  // Optional, conservative cross-check against the existing municipal per-diem snapshot.
  try{const r=await get("updates/diarias/"+city+".json"),d=root.MunicipalDiarias.validate(await r.json(),city);if(token!==profileToken||!p.isConnected)return;const candidates=Object.entries(d.years).map(([y,z])=>{const rows=z.rows.filter(x=>root.MunicipalDiarias.kind(x)==="Nome informado"&&norm(x.name)===norm(name));return{year:y,count:rows.length,net:root.MunicipalDiarias.totals(rows).net}}).filter(x=>x.count);add(p,"h4","Diárias municipais — coincidência por nome");if(candidates.length)table(p,["Exercício","Registros","Líquido aritmético (diárias)"],candidates.map(x=>[x.year,x.count,cash(x.net)]));else add(p,"p","Nenhuma coincidência nominal na base de diárias disponível.");add(p,"p",notes[4],{class:"value-hint"});link(p,"Abrir módulo de diárias","?municipio="+city+"#diarias")}catch{if(token===profileToken&&p.isConnected)add(p,"p","Cruzamento com diárias não disponível.")}
 }
  let monitorElement=null;
 const monitorNotes=[
  "Sinais de conferência documental, não classificações de risco, culpa, fraude ou ilegalidade. Não se somam sinais de critérios diferentes nem pagamentos de fontes distintas.",
  "Folha: proventos positivos, nome completo normalizado único em cada um de dois meses consecutivos, aumento nominal acima dos limites escolhidos. Exclui nomes ambíguos, entradas sem par e valores ausentes ou não positivos.",
  "Diárias: empenhos distintos por nome normalizado com pelo menos um registro de bruto menos anulações positivo. Mês atual versus mediana dos três anteriores verificados. Não equivale a quantidade de viagens ou pagamento efetivo.",
  "TCESP: eventos Valor Pago da Prefeitura com CNPJ válido. Apenas positivos compõem numerador e denominador; estornos negativos são mantidos nas evidências, à parte. Concentração sobre esse universo, não sobre o gasto total. Salto frente à mediana positiva dos três meses anteriores; ausência em mês verificado representa zero pagamentos positivos no recorte, mas mediana zero não gera percentual.",
  "Exige competências verificadas em cada comparação. Arquivos indisponíveis, inválidos ou não integrados nunca são tratados como zero. Consulta de dados publicados, não cache de importações locais. Não há alerta automático enviado ao usuário.",
  "A fonte deve ser conferida junto com folha detalhada, atos de concessão, processos de contratação, notas fiscais, empenhos e comprovantes. Não são inferidos vínculo, parentesco, sobrepreço ou fracionamento."
 ];
 function monitorBox(){
  const auditHost=document.getElementById("auditSec");if(!auditHost)return;
  if(monitorElement){auditHost.prepend(monitorElement);return}
  const d=monitorElement=card(auditHost,"Monitor de padrões — análise mensal com evidências","data-monitor",true);auditHost.prepend(d);
  add(d,"p","Compare períodos completos das fontes municipais e do TCESP. Cada resultado mostra qual critério foi satisfeito, a base de comparação e as referências oficiais.");
  add(d,"p",monitorNotes[0],{class:"value-hint"});
  const f=add(d,"div",undefined,{class:"daily-filters"}),sel=(label,opts)=>{const l=add(f,"label",label),e=add(l,"select",undefined,{"aria-label":label});opts.forEach(([v,t])=>e.add(new Option(t,v)));return e};
  const scope=sel("Municípios do monitor",[[city,traceCity(city)+" (atual)"],["region","Região: Mendonça, José Bonifácio e Sales"],["all","Todos os municípios (mais demorado)"],...Object.values(traceCatalog).filter(x=>x.id!==city).map(x=>[x.id,x.nome])]);
  const nowSP=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"numeric"}).formatToParts(new Date()),yn=+nowSP.find(x=>x.type==="year").value,mn=+nowSP.find(x=>x.type==="month").value,last=previousKey(yn+"-"+String(mn).padStart(2,"0"));
  const target=sel("Competência do monitor",(()=>{const a=[];for(let k=last;k>="2024-01";k=previousKey(k))a.push([k,fmtMonth(k)]);return a})());
  const num=(label,value,min,max,step)=>{const l=add(f,"label",label),e=add(l,"input",undefined,{type:"number","aria-label":label,min:String(min),max:String(max),step:String(step)});e.value=String(value);return e};
  const payMin=num("Aumento mínimo da folha (R$)",500,1,1000000,1),payPct=num("Aumento mínimo da folha (%)",30,1,10000,1),dailyMin=num("Mínimo de empenhos de diária",3,2,100,1),corpMin=num("Valor mínimo de pagamento ou aumento PJ (R$)",10000,1,100000000,1),sharePct=num("Participação mínima PJ (%)",30,1,100,1);
  add(d,"p","Além dos limites escolhidos, diárias e salto de pagamentos PJ devem atingir pelo menos o dobro da mediana dos três meses anteriores. A competência mais recente pode ainda não estar publicada.",{class:"value-hint"});
  const actions=add(d,"div",undefined,{class:"daily-actions"}),out=add(d,"section");let token=0;
  const invalidate=()=>{token++;out.replaceChildren();add(out,"p","Filtros alterados. Execute o monitor para atualizar.",{role:"status"})};
  for(const e of [scope,target,payMin,payPct,dailyMin,corpMin,sharePct])e.addEventListener("input",invalidate);
  const officialTC=(cc,k)=>"https://transparencia.tce.sp.gov.br/api/json/despesas/"+encodeURIComponent(traceCatalog[cc].apiSlug)+"/"+k.slice(0,4)+"/"+Number(k.slice(5));
  const sourceType=rule=>rule==="payroll"?"folha":rule==="daily"?"diarias":"tcesp";
  async function run(){
   const t=++token,k=target.value,cs=scope.value==="all"?Object.keys(traceCatalog):scope.value==="region"?Object.keys(configs):[scope.value],criteria={payMin:Math.round(Number(payMin.value)*100),payPct:Number(payPct.value),dailyMin:Number(dailyMin.value),corpMin:Math.round(Number(corpMin.value)*100),sharePct:Number(sharePct.value)};
   out.replaceChildren();const status=add(out,"p","",{role:"status"});
   if(!keyOK(k)||![payMin,payPct,dailyMin,corpMin,sharePct].every(e=>e.value!==""&&e.checkValidity())){status.textContent="Informe os limites válidos e uma competência encerrada.";return}
   const ks=monitorKeys(k),coverage=[],meta=[],signals=[],evaluation=[];
   const mark=(cc,type,key,state,reason="")=>coverage.push({city:cc,kind:type,key,status:state,reason});
   async function scan(cc){
    const src={folha:new Map(),diarias:new Map(),tcesp:new Map()},seen=(type,key,rows,z)=>{src[type].set(key,rows);meta.push({city:cc,kind:type,key,...z});mark(cc,type,key,"Verificada")};
    await Promise.all([
     (async()=>{const wanted=ks.slice(0,2);
      if(!configs[cc]){for(const x of wanted)mark(cc,"folha",x,"Não integrada");return}
      let a;try{a=validateManifest((await checkedBytes("updates/folha/"+cc+"/manifest.json")).data,cc)}catch{for(const x of wanted)mark(cc,"folha",x,"Catálogo indisponível");return}
      for(const x of wanted){if(t!==token)return;const z=a.months[x];if(!z){mark(cc,"folha",x,"Sem competência");continue}try{const b=await checkedBytes("updates/folha/"+cc+"/"+z.file);if(await digest(b.raw)!==z.sha256)throw Error("Hash divergente");const v=validatePack(b.data,cc,x,z);seen("folha",x,v.rows,z)}catch{mark(cc,"folha",x,"Falha de verificação")}}
     })(),
     (async()=>{const D=root.MunicipalDiarias;
      if(!D?.configs[cc]){for(const x of ks)mark(cc,"diarias",x,"Não integrada");return}
      try{const b=await checkedBytes("updates/diarias/"+cc+".json"),d=D.validate(b.data,cc),hash=await digest(b.raw);
       for(const x of ks){const a=d.years[x.slice(0,4)];if(!a||Number(x.slice(5))>D.closedMonths(a,+x.slice(0,4))){mark(cc,"diarias",x,"Sem competência");continue}
        seen("diarias",x,a.rows.filter(r=>D.kind(r)==="Nome informado"&&r.date.startsWith(x+"-")),{source:a.source,checkedAt:a.checkedAt,sourceSha256:a.sourceSha256,sha256:hash})}
      }catch{for(const x of ks)if(!src.diarias.has(x))mark(cc,"diarias",x,"Falha de verificação")}
     })(),
     (async()=>{let a;try{a=validateTraceManifest((await checkedBytes("updates/"+cc+"/manifest.json")).data,cc)}catch{for(const x of ks)mark(cc,"tcesp",x,"Catálogo indisponível");return}
      for(const x of ks){if(t!==token)return;const z=a.months[x];if(!z){mark(cc,"tcesp",x,"Sem competência");continue}
       try{const b=await checkedBytes("updates/"+cc+"/"+z.file+"?sha="+z.sha256);if(await digest(b.raw)!==z.sha256)throw Error("Hash divergente");
        const v=TCESPData.validate(b.data,+x.slice(0,4),+x.slice(5),z);seen("tcesp",x,v.despesas,{source:officialTC(cc,x),checkedAt:z.checkedAt||z.publishedAt,sha256:z.sha256,sourceSha256:null})
       }catch{mark(cc,"tcesp",x,"Falha de verificação")}
      }
     })()
    ]);
    if(t!==token)return;
    const r=monitorEvaluate(cc,k,src,criteria,TCESPData.companyId);signals.push(...r.signals);evaluation.push(...r.evaluation)
   }
   status.textContent="Verificando "+cs.length+" município(s), competência "+fmtMonth(k)+"…";
   for(let i=0;i<cs.length;i+=2){await Promise.all(cs.slice(i,i+2).map(scan));if(t!==token)return;status.textContent="Municípios processados: "+Math.min(i+2,cs.length)+"/"+cs.length+"…"}
   const ok=coverage.filter(x=>x.status==="Verificada").length,ev=evaluation.filter(x=>x.available).length;
   signals.sort((a,b)=>a.rule.localeCompare(b.rule)||a.city.localeCompare(b.city)||b.current-a.current||a.name.localeCompare(b.name,"pt-BR"));
   status.textContent=ok+"/"+(cs.length*10)+" competências/fonte verificadas · "+ev+"/"+(cs.length*4)+" critérios avaliados · "+signals.length+" sinais documentais."+(ev<cs.length*4?" Cobertura parcial: critérios não avaliados não indicam ausência de sinais.":"");
   const covHeads=["Município","Fonte","Competência","Situação"],covRows=coverage.sort((a,b)=>a.city.localeCompare(b.city)||a.kind.localeCompare(b.kind)||b.key.localeCompare(a.key)).map(x=>[traceCity(x.city),traceTypes[x.kind],fmtMonth(x.key),x.status]);
   const evalHeads=["Município","Critério","Situação","Sinais","Motivo se não avaliado"],evalRows=evaluation.sort((a,b)=>a.city.localeCompare(b.city)||a.rule.localeCompare(b.rule)).map(x=>[traceCity(x.city),monitorRules[x.rule],x.available?"Avaliado":"Não avaliado",x.available?x.count:"—",x.reason||"—"]);
   table(out,evalHeads,evalRows,"data-monitor-evaluation");
   const cv=card(out,"Cobertura e fontes por competência","data-monitor-coverage-detail",false),tb=table(cv,[...covHeads,"Fonte"],covRows.map(x=>[...x,""]),"data-monitor-coverage");
   const lookup=new Map(meta.map(x=>[[x.city,x.kind,x.key].join("|"),x]));[...tb.rows].forEach((tr,i)=>{const x=coverage[i],z=lookup.get([x.city,x.kind,x.key].join("|"));if(z)link(tr.cells[covHeads.length],"Abrir fonte",z.source)});
   const value=(s,v)=>v===null||v===undefined?"—":s.rule==="daily"?fmt(v)+" empenho(s)":cash(v),pct=v=>v===null?"—":v.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";
   const baseline=s=>s.rule==="share"?"Denominador: "+cash(s.denominator):s.base.map((v,i)=>fmtMonth(s.periods[i+1])+": "+value(s,v)).join(" · ");
   const measure=s=>s.rule==="share"?"Participação: "+pct(s.ratio):s.rule==="daily"?"Mediana: "+fmt(monitorMedian(s.base))+" · aumento: "+fmt(s.delta):"Aumento: "+cash(s.delta)+" ("+pct(s.ratio)+")";
   const heads=["Município","Critério","Nome informado / CNPJ","Mês analisado","Valor / frequência","Base de comparação","Medida"];
   const cells=s=>[traceCity(s.city),monitorRules[s.rule],s.name+(s.id?" · "+s.id:""),fmtMonth(s.key),value(s,s.current),baseline(s),measure(s)];
   const params={Municípios:cs.map(traceCity).join(", "),Competência:fmtMonth(k),"Aumento folha mínimo":cash(criteria.payMin)+" / "+criteria.payPct+"%","Empenhos distintos mínimos":criteria.dailyMin,"Valor PJ mínimo":cash(criteria.corpMin),"Participação PJ mínima":criteria.sharePct+"%"};
   const exp=add(out,"div",undefined,{class:"daily-actions"});
   button(exp,"CSV integral do monitor",()=>downloadRows([...heads,"Critério aplicado","Fontes verificadas"],signals.map(s=>[...cells(s),s.note,s.periods.map(x=>lookup.get([s.city,sourceType(s.rule),x].join("|"))?.source||"").join(" | ")]))).disabled=!signals.length;
   button(exp,"PDF / JSON do monitor",()=>report("Monitor de padrões de gastos",params,[{label:"Critérios avaliados",value:ev+"/"+(cs.length*4)},{label:"Sinais documentais",value:fmt(signals.length)}],[reportTable("Critérios e cobertura",evalHeads,evalRows),reportTable("Competências por fonte",covHeads,covRows),reportTable("Sinais documentais (até 120)",heads,signals.slice(0,120).map(cells))],meta,signals.length<=120?signals.map(({observations,...s})=>s):undefined,[...monitorNotes,"O resumo contém os critérios e as medidas; as linhas de evidência estão no detalhamento de cada sinal.",...(signals.length>120?["PDF limitado a 120 sinais; CSV integral disponível."]:[])]));
   if(!signals.length){add(out,"p",ev?"Nenhum sinal satisfez os limites escolhidos nos critérios avaliáveis.":"Nenhum critério pôde ser avaliado.");return}
   const filter=add(out,"div",undefined,{class:"daily-filters"}),fl=add(filter,"label","Critério exibido"),fs=add(fl,"select",undefined,{"aria-label":"Critério exibido"});fs.add(new Option("Todos","all"));for(const [id,n] of Object.entries(monitorRules))fs.add(new Option(n,id));
   const list=add(out,"div"),pg=add(out,"div",undefined,{class:"daily-actions"}),evidence=add(out,"section",undefined,{"data-monitor-evidence":""});let p=0;
   const prevBtn=button(pg,"Anterior (monitor)",()=>{p--;draw()}),counter=add(pg,"span"),nextBtn=button(pg,"Próxima (monitor)",()=>{p++;draw()});
   function detail(s){
    evidence.replaceChildren();add(evidence,"h3",monitorRules[s.rule]+" — "+s.name);add(evidence,"p",s.note+" "+monitorNotes[0]);add(evidence,"p",value(s,s.current)+" · "+baseline(s)+" · "+measure(s));
    const es=s.observations,eh=["Competência","Nome informado","Empenho","Data informada","Descrição","Valor informado"],ec=x=>[fmtMonth(x.key),x.name,x.reference||"—",x.date,x.detail,cash(x.value)],z=s.periods.map(x=>lookup.get([s.city,sourceType(s.rule),x].join("|"))).filter(Boolean);
    const st=table(evidence,[...eh,"Fonte"],es.slice(0,100).map(x=>[...ec(x),""]),"data-monitor-evidence-table");[...st.rows].forEach((tr,i)=>link(tr.cells[eh.length],"Abrir fonte",lookup.get([s.city,sourceType(s.rule),es[i].key].join("|")).source));
    if(es.length>100)add(evidence,"p","Exibidas 100 de "+fmt(es.length)+" linhas; CSV integral disponível.",{class:"value-hint"});
    const acts=add(evidence,"div",undefined,{class:"daily-actions"});
    button(acts,"CSV das evidências",()=>downloadRows([...eh,"Fonte","Extração UTC","SHA-256 arquivo","SHA-256 origem"],es.map(x=>{const a=lookup.get([s.city,sourceType(s.rule),x.key].join("|"));return [...ec(x),a.source,a.checkedAt,a.sha256,a.sourceSha256||""]})));
    button(acts,"PDF / JSON das evidências",()=>report("Evidência — "+monitorRules[s.rule],{...params,Município:traceCity(s.city),Nome:s.name,CNPJ:s.id||"Não utilizado","Medida":measure(s)},[],[reportTable("Sinal e medida",heads,[cells(s)]),reportTable("Registros de origem (até 100)",eh,es.slice(0,100).map(ec))],z,es.length<=100?es:undefined,[...monitorNotes,s.note,...(es.length>100?["PDF limitado a 100 linhas; CSV integral disponível."]:[])]));
    if(s.rule==="payroll"||s.rule==="daily")button(acts,"Abrir rastreio nominal",()=>api.openTrace(s.name));
    else link(acts,"Consultar cruzamento de fornecedores","?municipio="+s.city+"#cruzar");
    evidence.scrollIntoView({block:"nearest"})
   }
   function draw(){list.replaceChildren();evidence.replaceChildren();const a=signals.filter(s=>fs.value==="all"||s.rule===fs.value),shown=a.slice(p*20,(p+1)*20),t=table(list,[...heads,"Evidência"],shown.map(s=>[...cells(s),""]),"data-monitor-results");[...t.rows].forEach((tr,i)=>button(tr.cells[heads.length],"Ver evidências",()=>detail(shown[i])));counter.textContent=a.length?(p*20+1)+"–"+Math.min(a.length,(p+1)*20)+" de "+fmt(a.length):"Nenhum sinal";prevBtn.disabled=p===0;nextBtn.disabled=(p+1)*20>=a.length}
   fs.onchange=()=>{p=0;draw()};draw()
  }
  button(actions,"Executar monitor de padrões",run);
  const method=card(d,"Metodologia e limites dos sinais","data-monitor-method",false);for(const p of monitorNotes.slice(1))add(method,"p",p);
 }

 let traceElement=null,traceJump=null;
 const traceCatalog=Object.fromEntries((root.TCESP_CITIES||[]).map(x=>[x.id,x]));
 const traceCity=cc=>traceCatalog[cc]?.nome||configs[cc]?.name||cc;
 const traceNotes=[
  "Consulta por nome completo normalizado, realizada neste dispositivo. Coincidências são referências documentais, nunca confirmação de identidade, vínculo, conflito de interesses ou irregularidade.",
  "Folha mensal normal, diárias e despesas TCESP têm escopos e naturezas diferentes. Não existe total combinado. Empenho, liquidação e pagamento são fases distintas; o valor líquido da diária é bruto menos anulações, não prova de pagamento.",
  "Nas despesas, somente Prefeitura e identificação de pessoa física na respectiva fonte; nenhum CPF, identificador do credor ou dado bancário é exibido ou exportado. A busca não identifica sócios ou parentes de fornecedores.",
  "Coincidência de empenho = mesmo município, exercício, número normalizado e nome nas diárias e TCESP. Deve ser conferida na documentação original; registros não são fundidos.",
  "O TCESP é consultado exclusivamente nas competências mensais públicas com manifesto, SHA-256 e contagens validadas, não na cache ou em importações locais. A cobertura pode ser menor que a do painel contábil histórico.",
  "PNCP: a base do portal preserva somente fornecedores pessoas jurídicas; não é feita associação de pessoa física por nome a empresas ou contratos. O módulo de licitações permite consulta independente."
 ];
 function traceBox(p){
  if(traceElement){p.append(traceElement);return}
  const d=traceElement=card(p,"Rastreio nominal — folha, diárias e despesas","data-folha-trace",false);
  add(d,"p","Pesquise o nome completo para consultar as fontes públicas integradas e localizar coincidências documentais em diferentes municípios e tipos de registro.");
  add(d,"p",traceNotes[0]+" "+traceNotes[1],{class:"value-hint"});
  const f=add(d,"div",undefined,{class:"daily-filters"}),sel=(label,opts)=>{const l=add(f,"label",label),e=add(l,"select",undefined,{"aria-label":label});opts.forEach(([v,t])=>e.add(new Option(t,v)));return e};
  const l=add(f,"label","Nome completo para rastreio"),name=add(l,"input",undefined,{type:"search",maxlength:"180","aria-label":"Nome completo para rastreio",placeholder:"Nome completo, sem CPF"});
  const scope=sel("Município do rastreio",[["regional","Região: Mendonça, José Bonifácio e Sales"],["allcities","Todos os municípios do painel (um mês)"],...Object.values(traceCatalog).map(x=>[x.id,x.nome])]);
  const nowSP=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"numeric"}).formatToParts(new Date()),yearNow=+nowSP.find(x=>x.type==="year").value,monthNow=+nowSP.find(x=>x.type==="month").value;
  const years=Array.from({length:Math.max(1,yearNow-2024+1)},(_,i)=>String(yearNow-i));
  const year=sel("Exercício do rastreio",years.map(x=>[x,x])),month=sel("Mês do rastreio",[["all","Todos os meses encerrados"],...months.slice(1).map((m,i)=>[String(i+1).padStart(2,"0"),m])]);
  const defaultTraceYear=()=>{const y=document.getElementById("ano")?.value;return years.includes(y)?y:String(monthNow===1?yearNow-1:yearNow)};
  year.value=defaultTraceYear();month.value=monthNow===1?(+year.value===yearNow?"all":"12"):String(monthNow-1).padStart(2,"0");
  add(d,"p","O recorte anual pode carregar várias competências. Para uma consulta mais rápida, escolha um mês ou município.",{class:"value-hint"});
  const actions=add(d,"div",undefined,{class:"daily-actions"}),out=add(d,"section");
  let token=0;
  function invalidate(){token++;out.replaceChildren();add(out,"p","Filtros alterados. Execute o rastreio para atualizar.",{role:"status"})}
  for(const e of [name,scope,year,month])e.addEventListener("input",invalidate);
  const officialTC=(cc,k)=>"https://transparencia.tce.sp.gov.br/api/json/despesas/"+encodeURIComponent(traceCatalog[cc].apiSlug)+"/"+k.slice(0,4)+"/"+Number(k.slice(5));

  async function run(){
   const t=++token,q=traceName(name.value),y=year.value,m=month.value,cs=scope.value==="regional"?Object.keys(configs):scope.value==="allcities"?Object.keys(traceCatalog):[scope.value];
   out.replaceChildren();const status=add(out,"p","",{role:"status"});
   if(!q){status.textContent="Informe o nome completo (ao menos dois nomes, sem numerais ou CPF).";return}
   if(scope.value==="allcities"&&m==="all"){status.textContent="Selecione um mês para pesquisar em todos os municípios do painel.";return}
   const ks=(m==="all"?Array.from({length:+y===yearNow?monthNow-1:12},(_,i)=>y+"-"+String(i+1).padStart(2,"0")):[y+"-"+m]);
   if(!ks.length){status.textContent="Ainda não há mês encerrado neste exercício.";return}
   const coverage=[],records=[],metadata=[],jobs=[];
   const mark=(cc,type,k,state,reason="",n=0)=>coverage.push({city:cc,kind:type,key:k,status:state,reason,count:n});
   const scanned=(cc,type,k,rows,meta)=>{
    const found=traceProject(type,cc,k,rows,q);records.push(...found);metadata.push({city:cc,kind:type,key:k,...meta});mark(cc,type,k,"Verificada","",found.length)
   };
   status.textContent="Verificando catálogos de "+cs.map(traceCity).join(", ")+"…";
   await Promise.all(cs.map(async cc=>{
    // Monthly payroll catalog and validated packs. Existing site cache holds only hash-verified packs.
    if(configs[cc]){
     if(pending.has(cc))await pending.get(cc);
     const a=manifests.get(cc);
     for(const k of ks){if(a?.months[k])jobs.push(async()=>{try{const v=await pack(cc,k);scanned(cc,"folha",k,v.rows,a.months[k])}catch{mark(cc,"folha",k,"Falha de verificação","Arquivo não validado")}});else mark(cc,"folha",k,a?"Sem competência":"Catálogo indisponível")}
    }else for(const k of ks)mark(cc,"folha",k,"Não integrada");
    // Annual public per diem snapshot; mark only closed months explicitly covered.
    const D=root.MunicipalDiarias;
    if(D?.configs[cc]){
     jobs.push(async()=>{try{const b=await checkedBytes("updates/diarias/"+cc+".json"),v=D.validate(b.data,cc),a=v.years[y],hash=await digest(b.raw);for(const k of ks){
      if(!a||+k.slice(5)>D.closedMonths(a,+y)){mark(cc,"diarias",k,"Sem competência");continue}
      scanned(cc,"diarias",k,a.rows.filter(r=>D.kind(r)==="Nome informado"),{source:a.source,checkedAt:a.checkedAt,sourceSha256:a.sourceSha256,sha256:hash})
     }}catch{for(const k of ks)mark(cc,"diarias",k,"Falha de verificação","Catálogo/arquivo não validado")}});
    }else for(const k of ks)mark(cc,"diarias",k,"Não integrada");
    try{
     const r=await checkedBytes("updates/"+cc+"/manifest.json"),a=validateTraceManifest(r.data,cc);
     for(const k of ks){
      const meta=a.months[k];if(!meta){mark(cc,"tcesp",k,"Sem competência");continue}
      jobs.push(async()=>{try{
       const b=await checkedBytes("updates/"+cc+"/"+meta.file+"?sha="+meta.sha256);
       if(await digest(b.raw)!==meta.sha256)throw Error("SHA divergente");
       const v=TCESPData.validate(b.data,+k.slice(0,4),+k.slice(5),meta);
       scanned(cc,"tcesp",k,v.despesas,{source:officialTC(cc,k),checkedAt:meta.checkedAt||meta.publishedAt,sha256:meta.sha256,sourceSha256:null,publication:"https://transparencia-sp.github.io/updates/"+cc+"/"+meta.file})
      }catch{mark(cc,"tcesp",k,"Falha de verificação","Arquivo não validado")}})
     }
    }catch{for(const k of ks)mark(cc,"tcesp",k,"Catálogo indisponível")}
   }));
   if(t!==token)return;
   for(let i=0;i<jobs.length;i+=3){await Promise.all(jobs.slice(i,i+3).map(fn=>fn()));if(t!==token)return;status.textContent="Verificando arquivos: "+Math.min(i+3,jobs.length)+"/"+jobs.length+"…"}
   const rows=traceJoin(records),byKey=new Map(metadata.map(x=>[[x.city,x.kind,x.key].join("|"),x])),src=x=>byKey.get([x.city,x.kind,x.key].join("|"));
   const count=coverage.filter(x=>x.status==="Verificada").length,matched=rows.filter(x=>x.candidate).length;
   status.textContent=count+"/"+(cs.length*ks.length*3)+" recortes município/fonte/mês verificados · "+rows.length+" registros com o nome informado."+(count<cs.length*ks.length*3?" Cobertura parcial; ausência de retorno não prova ausência de registro.":"");
   const summary=[];
   for(const cc of cs)for(const type of Object.keys(traceTypes)){const a=coverage.filter(x=>x.city===cc&&x.kind===type),ok=a.filter(x=>x.status==="Verificada"),hits=rows.filter(x=>x.city===cc&&x.kind===type);summary.push([traceCity(cc),traceTypes[type],ok.length+"/"+ks.length,hits.length,ok.length===ks.length?"Verificada no recorte":[...new Set(a.filter(x=>x.status!=="Verificada").map(x=>x.status))].join(" · ")])}
   const ch=["Município","Fonte","Meses verificados","Registros nominais","Cobertura"];
   table(out,ch,summary,"data-trace-coverage");
   const detail=card(out,"Cobertura competência a competência","data-trace-coverage-detail",false),detailHeads=["Município","Fonte","Competência","Situação","Registros"];
   const detailRows=coverage.sort((a,b)=>a.city.localeCompare(b.city)||a.kind.localeCompare(b.kind)||b.key.localeCompare(a.key)).map(x=>[traceCity(x.city),traceTypes[x.kind],fmtMonth(x.key),x.status+(x.reason?" — "+x.reason:""),x.status==="Verificada"?x.count:"Não verificado"]);
   table(detail,detailHeads,detailRows);
   add(out,"p",matched+" registros com candidato de correspondência por empenho e nome entre diárias e TCESP. "+traceNotes[3],{class:"value-hint"});
   const heads=["Município","Fonte","Competência","Data informada","Nome informado","Cargo/unidade/órgão","Empenho","Natureza / evento","Proventos ou bruto","Descontos ou anulações","Líquido informado / aritmético","Valor do evento TCESP","Correspondência de empenho"];
   const cells=x=>[traceCity(x.city),traceTypes[x.kind],fmtMonth(x.key),x.date,x.name,x.unit||"Não informado",x.reference||"—",x.stage,x.kind==="tcesp"?"—":cash(x.gross),x.kind==="tcesp"?"—":cash(x.discount),x.kind==="tcesp"?"—":cash(x.net),x.kind==="tcesp"?cash(x.value):"—",x.candidate?"Nº e nome coincidem":"—"];
   const buttons=add(out,"div",undefined,{class:"daily-actions"});
   button(buttons,"CSV integral do rastreio",()=>downloadRows([...heads,"Fonte oficial","Extração UTC","SHA-256 da origem (quando disponível)","SHA-256 do arquivo validado"],rows.map(x=>{const z=src(x);return [...cells(x),z.source,z.checkedAt,z.sourceSha256||"",z.sha256]}))).disabled=!rows.length;
   const pdfRows=rows.slice(0,150),pdfTables=[
    reportTable("Cobertura por fonte",ch,summary),
    reportTable("Cobertura detalhada",detailHeads,detailRows)
   ];
   const basis=x=>[traceCity(x.city),fmtMonth(x.key),x.name];
   if(pdfRows.some(x=>x.kind==="folha"))pdfTables.push(reportTable("Folha mensal normal",["Município","Competência","Nome","Cargo/unidade","Proventos","Descontos","Líquido"],pdfRows.filter(x=>x.kind==="folha").map(x=>[...basis(x),x.unit||"Não informado",cash(x.gross),cash(x.discount),cash(x.net)])));
   if(pdfRows.some(x=>x.kind==="diarias"))pdfTables.push(reportTable("Diárias municipais",["Município","Data informada","Nome","Empenho","Bruto","Anulações","Líquido aritmético","Nº/nome coincidem?"],pdfRows.filter(x=>x.kind==="diarias").map(x=>[traceCity(x.city),x.date,x.name,x.reference||"—",cash(x.gross),cash(x.discount),cash(x.net),x.candidate?"Sim":"—"])));
   if(pdfRows.some(x=>x.kind==="tcesp"))pdfTables.push(reportTable("Despesas da Prefeitura — TCESP",["Município","Competência / data","Nome","Empenho","Evento","Valor do evento","Nº/nome coincidem?"],pdfRows.filter(x=>x.kind==="tcesp").map(x=>[traceCity(x.city),fmtMonth(x.key)+" · "+x.date,x.name,x.reference||"—",x.stage,cash(x.value),x.candidate?"Sim":"—"])));
   button(buttons,"PDF / JSON do rastreio",()=>report("Rastreio nominal — folha, diárias e TCESP",{Nome:q,Municípios:cs.map(traceCity).join(", "),Exercício:y,Meses:ks.map(fmtMonth).join(", "),"Recortes verificados":count+"/"+(cs.length*ks.length*3)},[{label:"Registros nominais",value:fmt(rows.length)},{label:"Registros com referência coincidente",value:fmt(matched)}],pdfTables,metadata,rows.length<=150?rows:undefined,[...traceNotes,...(rows.length>150?["PDF limitado a 150 registros; CSV integral disponível."]:[])]));
   if(!rows.length){add(out,"p",count?"Nenhuma coincidência nominal encontrada nos recortes verificados.":"Nenhuma fonte pôde ser verificada neste recorte.");return}
   const filters=add(out,"div",undefined,{class:"daily-filters"}),tl=add(filters,"label","Exibir fonte do rastreio"),ts=add(tl,"select",undefined,{"aria-label":"Exibir fonte do rastreio"});
   ts.add(new Option("Todas as fontes","all"));for(const [k,v] of Object.entries(traceTypes))ts.add(new Option(v,k));
   const list=add(out,"div"),pg=add(out,"div",undefined,{class:"daily-actions"});let page=0;
   const prev=button(pg,"Anterior (rastreio)",()=>{page--;draw()}),counter=add(pg,"span"),next=button(pg,"Próxima (rastreio)",()=>{page++;draw()});
   function draw(){list.replaceChildren();const chosen=rows.filter(x=>ts.value==="all"||x.kind===ts.value),shown=chosen.slice(page*30,(page+1)*30),tb=table(list,[...heads,"Fonte oficial"],shown.map(x=>[...cells(x),""]),"data-trace-table");
    [...tb.rows].forEach((tr,i)=>link(tr.cells[heads.length],"Abrir fonte",src(shown[i]).source));counter.textContent=chosen.length?(page*30+1)+"–"+Math.min(chosen.length,(page+1)*30)+" de "+fmt(chosen.length):"Nenhum registro nesta fonte";prev.disabled=page===0;next.disabled=(page+1)*30>=chosen.length}
   ts.onchange=()=>{page=0;draw()};draw();
  }
  const go=button(actions,"Rastrear nome nas fontes",run);
  name.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();run()}};
  const explanation=card(d,"Escopo, limitações e contratos públicos","data-trace-method",false);for(const n of traceNotes.slice(2))add(explanation,"p",n);link(explanation,"Consultar licitações e contratos — município atual","?municipio="+city+"#pncp");
  traceJump=n=>{d.open=true;name.value=n;scope.value="regional";year.value=defaultTraceYear();month.value="all";invalidate();d.scrollIntoView({block:"start"});name.focus()};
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
   function draw(){list.replaceChildren();const shown=hits.slice(n*pageSize,(n+1)*pageSize),tb=table(list,[...heads,"Fonte","Rastreio"],shown.map(x=>[...cells(x),"",""]),"data-regional-table");[...tb.rows].forEach((tr,i)=>{link(tr.cells[heads.length],"JSON oficial",byKey.get(shown[i].city+"|"+shown[i].key).source);if(traceName(shown[i].row[0]))button(tr.cells[heads.length+1],"Rastrear nome",()=>traceJump?.(shown[i].row[0]))});counter.textContent=(n*pageSize+1)+"–"+Math.min(hits.length,(n+1)*pageSize)+" de "+fmt(hits.length);prev.disabled=n===0;next.disabled=(n+1)*pageSize>=hits.length}draw()
  }
  for(const e of [scope,period,name,mode,lo,hi])e.addEventListener("input",()=>{token++;result.replaceChildren();add(result,"p","Filtros alterados. Execute a pesquisa para atualizar o recorte.",{role:"status"})});
  const searchButton=button(actions,"Pesquisar na região",()=>run(false));button(actions,"Cruzar nomes no mesmo mês",()=>run(true));
  [name,lo,hi].forEach(e=>e.onkeydown=ev=>{if(ev.key==="Enter"){ev.preventDefault();run(false)}});
  regionalJump=n=>{d.open=true;scope.value="all";period.value="all";name.value=n;mode.value="exact";lo.value=hi.value="";d.scrollIntoView({block:"start"});searchButton.click()};
 }
 function paint(){
  if(tab!=="folha")return;profileToken++;current=null;host.replaceChildren();const p=add(host,"section",undefined,{class:"card audit-section daily-audit","data-folha-official":""});add(p,"h2","Folha de pagamento municipal");
  Object.keys(configs).forEach(loadManifest);
  button(p,"Abrir monitor de padrões",()=>{selectTab("auditoria");monitorElement?.scrollIntoView({block:"start"})});traceBox(p);regionalBox(p);
  if(!c){add(p,"p","Integração local ainda não configurada para "+CITY.nome+". A pesquisa regional acima continua disponível; não representa a folha deste município.");return}
  add(p,"p","Prefeitura · folha mensal normal · filtros próprios, independentes do TCESP. Não representa folha de todos os poderes.");const src=add(p,"p");link(src,"Documentação oficial dos dados abertos",doc(city));
  const a=manifests.get(city),b=manifests.get(peer);if(!a){add(p,"p",mErrors.has(city)?"Base municipal indisponível: "+mErrors.get(city):"Carregando catálogo de competências…",{role:"status"});if(mErrors.has(city))button(p,"Tentar novamente",()=>{mErrors.delete(city);paint()});return}
  const keys=Object.keys(a.months).sort().reverse();if(!keys.length){add(p,"p","Nenhuma competência validada; indisponibilidade não representa folha zero.");return}
  if(!keys.includes(key))key=keys[0];const meta=a.months[key],controls=add(p,"div",undefined,{class:"daily-filters"});
  const ml=add(controls,"label","Competência da folha"),ms=add(ml,"select",undefined,{"aria-label":"Competência da folha"});keys.forEach(k=>ms.add(new Option(fmtMonth(k),k)));ms.value=key;ms.onchange=()=>{key=ms.value;role=unit="";page=0;paint()};
  add(p,"p",fmtMonth(key)+" · "+fmt(meta.count)+" registros · Extração "+date(meta.checkedAt)+" · "+(meta.captureMethod==="api-http"?"API automática":"captura da API pelo navegador")+(a.failures?.[key]?" · última tentativa automática falhou; preservada a base válida.":""));link(p,"Consultar JSON oficial desta competência",meta.source);
  coverageBox(p,a,b);analysisBox(p,a,b);detailGuide(p);
  const id=city+"|"+key,loaded=packs.get(id);if(!loaded){add(p,"p",packErrors.has(id)?"Falha ao verificar competência: "+packErrors.get(id):"Verificando arquivo e SHA-256…",{role:"status"});if(packErrors.has(id))button(p,"Tentar novamente",()=>{packErrors.delete(id);paint()});requestPack(key);return}
  const all=loaded.rows;movementBox(p,a,loaded);distributionBox(p,all);intelligenceBox(p,loaded,a,b);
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
 api.openTrace=name=>{if(!traceName(name))return;selectTab("folha");traceJump?.(name)};
 const old=render;render=function(){old.apply(this,arguments);if(tab==="folha")paint();else if(tab==="auditoria")monitorBox()};
 const beforeCSV=document.getElementById("csvBtn").onclick,beforeReport=document.getElementById("reportBtn").onclick;
 document.getElementById("csvBtn").onclick=function(e){if(tab==="folha")return exportCurrent();return beforeCSV?.call(this,e)};
 document.getElementById("reportBtn").onclick=function(e){if(tab==="folha")return reportCurrent();return beforeReport?.call(this,e)};
 if((tab==="folha"||tab==="auditoria")&&db)render();
};
})(typeof window!=="undefined"?window:globalThis);
