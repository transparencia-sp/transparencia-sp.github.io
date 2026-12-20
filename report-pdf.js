/* PDF 1.4, text selectable, standard PDF fonts Helvetica/Helvetica-Bold with WinAnsi encoding. No external runtime or network. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.PortalPDF=api})(typeof globalThis!=="undefined"?globalThis:this,()=>{
const widths=[[761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],[761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,761,278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,611,278,556,500,1000,556,556,333,1000,667,333,1000,611,611,611,611,278,278,500,500,350,556,1000,333,1000,556,333,944,611,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]];
const mapping={"€":128,"‚":130,"ƒ":131,"„":132,"…":133,"†":134,"‡":135,"ˆ":136,"‰":137,"Š":138,"‹":139,"Œ":140,"Ž":142,"‘":145,"’":146,"“":147,"”":148,"•":149,"–":150,"—":151,"˜":152,"™":153,"š":154,"›":155,"œ":156,"ž":158,"Ÿ":159};
const hex=n=>Number(n).toString(16).padStart(2,"0");
function encoded(s){
 const bytes=[];for(const c of String(s??"").normalize("NFC")){
  const v=c.codePointAt(0),mapped=mapping[c];
  if(mapped!==undefined)bytes.push(mapped);else if(v>=32&&v<=126||v>=160&&v<=255)bytes.push(v);
  else if(c==="\t"||c==="\n"||c==="\r")bytes.push(32);else for(const t of "[U+"+v.toString(16).toUpperCase()+"]")bytes.push(t.charCodeAt(0));
 }return bytes
}
function measure(s,z,b=false){return encoded(s).reduce((a,n)=>a+(widths[b?1:0][n]||600),0)*z/1000}
function wrap(s,w,z,b=false){
 const out=[];for(const paragraph of String(s??"").split(/\r?\n/)){
  let line="";for(const word of paragraph.replace(/\t/g," ").trim().split(/\s+/)){
   if(!word)continue;const next=line?line+" "+word:word;
   if(measure(next,z,b)<=w){line=next;continue}
   if(line){out.push(line);line=""}
   if(measure(word,z,b)<=w){line=word;continue}
   let chunk="";for(const char of word){if(chunk&&measure(chunk+char,z,b)>w){out.push(chunk);chunk=""}chunk+=char}line=chunk;
  }out.push(line)
 }return out.length?out:[""]
}
function build(p,digest){
 if(!p||p.schema!==1||!Array.isArray(p.tables)||!Array.isArray(p.lines)||!Array.isArray(p.notes)||!Array.isArray(p.sources)||!/^[a-f0-9]{64}$/.test(digest||""))throw Error("Relatório ou SHA-256 inválido.");
 const aw=t=>Math.max(1,...t.rows.map(r=>r.cells.reduce((n,c)=>n+Math.max(1,Number(c.span)||1),0)));
 const maxColumns=Math.max(0,...p.tables.map(aw));if(maxColumns>24)throw Error("Tabela muito larga para o PDF direto; use a impressão ou CSV.");
 const wide=maxColumns>=7,W=wide?841.89:595.28,H=wide?595.28:841.89,M=38,usable=W-M*2,top=65,bottom=H-44;
 const theme={navy:[.067,.169,.23],teal:[.035,.416,.439],ink:[.09,.16,.21],muted:[.32,.39,.44],line:[.83,.87,.89],light:[.94,.96,.97],white:[1,1,1]};
 const pages=[];let page=[],y=top;
 const num=v=>Number(v.toFixed(3)).toString(),color=c=>c.map(num).join(" ");
 const fill=(x,t,w,h,c)=>page.push(color(c)+" rg "+[x,H-t-h,w,h].map(num).join(" ")+" re f");
 const rule=(x,t,w,c=theme.line)=>page.push(color(c)+" RG .6 w "+num(x)+" "+num(H-t)+" m "+num(x+w)+" "+num(H-t)+" l S");
 const txt=(x,t,s,z=10,b=false,c=theme.ink)=>{if(s==="")return;page.push("BT /"+(b?"F2":"F1")+" "+num(z)+" Tf "+color(c)+" rg 1 0 0 1 "+num(x)+" "+num(H-t-z)+" Tm <"+encoded(s).map(hex).join("")+"> Tj ET")};
 const clipOne=(s,w,z,b=false)=>{let out="";for(const c of String(s??"")){if(measure(out+c+"…",z,b)>w)return out+"…";out+=c}return out};
 function newPage(){
  if(page.length)pages.push(page);if(pages.length>=500)throw Error("Relatório excede 500 páginas; reduza o recorte ou exporte o CSV.");
  page=[];y=top;fill(0,0,W,6,theme.teal);txt(M,23,"TRANSPARÊNCIA SP",10,true,theme.teal);const brand=clipOne(p.municipality+" | "+p.scope,usable-150,9);txt(W-M-measure(brand,9),25,brand,9,false,theme.muted);rule(M,45,usable);
 }
 const ensure=h=>{if(y+h>bottom)newPage()};
 const heading=(s)=>{ensure(59);y+=13;txt(M,y,s,14,true,theme.navy);y+=21;rule(M,y,usable,theme.line);y+=10};
 const para=(s,size=10.5,b=false,c=theme.ink,indent=0)=>{const lines=wrap(s,usable-indent,size,b);for(const l of lines){ensure(size+4);txt(M+indent,y,l,size,b,c);y+=size+4}y+=5};
 const subheading=s=>{const ls=wrap(s,usable,11,true);ensure(Math.min(40,ls.length*15)+20);for(const l of ls){ensure(16);txt(M,y,l,11,true,theme.navy);y+=15}y+=5};
 function table(t){
  if(!t.rows.length)return;
  const n=aw(t),z=n>=10?8.2:n>=7?9:10,pad=5,lh=z+3.2;
  const weights=Array(n).fill(1);
  for(const row of t.rows.slice(0,100)){
   let col=0;for(const c of row.cells){const span=Math.min(n-col,Math.max(1,Number(c.span)||1));if(span<=0)break;if(span===1){const longest=Math.max(...String(c.text??"").split(/\s+/).map(v=>measure(v,z,row.header)),1);weights[col]=Math.max(weights[col],Math.min(5,1+longest/38))}col+=span}
  }
  const base=Math.min(33,usable/n*.65),extra=usable-base*n,ws=weights.map(q=>base+extra*q/weights.reduce((a,b)=>a+b,0));
  const lead=[];for(const r of t.rows){if(!r.header)break;lead.push(r)}
  const data=t.rows.slice(lead.length);
  const layout=r=>{let k=0;const cells=[];for(const c of r.cells){if(k>=n)break;const sp=Math.min(n-k,Math.max(1,Number(c.span)||1)),w=ws.slice(k,k+sp).reduce((a,b)=>a+b,0),lines=wrap(c.text,w-pad*2,z,Boolean(r.header));cells.push({x:M+ws.slice(0,k).reduce((a,b)=>a+b,0),w,lines});k+=sp}return {header:Boolean(r.header),cells,count:Math.max(1,...cells.map(c=>c.lines.length))}};
  const head=lead.map(layout),headH=head.reduce((a,r)=>a+r.count*lh+pad*2,0);
  if(headH>(bottom-top)*.44)throw Error("Cabeçalho de tabela muito extenso; use a impressão ou CSV.");
  const paint=(r,start,count,index)=>{const h=count*lh+2*pad;fill(M,y,usable,h,r.header?theme.teal:index%2?theme.light:theme.white);for(const c of r.cells){for(let i=0;i<count;i++){const line=c.lines[start+i];if(line===undefined)continue;const numeric=/^(?:R\$\s*)?-?[\d.,]+(?:\s?%)?$/.test(line);const x=numeric&&!r.header?c.x+c.w-pad-measure(line,z):c.x+pad;txt(x,y+pad+i*lh,line,z,r.header,r.header?theme.white:theme.ink)}}y+=h;rule(M,y,usable)};
  const showHead=()=>{for(const h of head)paint(h,0,h.count,0)};
  const cap=wrap(t.caption||"Tabela",usable,11,true);const captionH=cap.length*15+8;
  ensure(Math.min(captionH+headH+lh+2*pad,bottom-top));subheading(t.caption||"Tabela");showHead();
  if(!data.length){y+=9;return}
  for(let index=0;index<data.length;index++){
   const r=layout(data[index]);let offset=0;
   while(offset<r.count){
    const available=Math.floor((bottom-y-pad*2)/lh);
    if(available<=0||r.count<=Math.floor((bottom-top-headH-pad*2)/lh)&&r.count-offset>available&&offset===0){newPage();txt(M,y,clipOne((t.caption||"Tabela")+" (continuação)",usable,10,true),10,true,theme.navy);y+=18;showHead()}
    const count=Math.min(r.count-offset,Math.floor((bottom-y-pad*2)/lh));
    if(count<1)throw Error("Tabela não cabe na página.");
    paint(r,offset,count,index);offset+=count;
   }
  }y+=12
 }
 function chart(c){
  if(!c||!Array.isArray(c.rows)||!c.rows.length||c.rows.some(r=>r.value!==null&&!Number.isFinite(r.value)))return;
  const rows=c.rows.slice(0,12),max=Math.max(1,...rows.map(r=>Math.abs(r.value||0))),mixed=rows.some(r=>r.value<0),labelW=usable*.37,valueW=usable*.24,barW=usable-labelW-valueW-16,axis=M+labelW+8+(mixed?barW/2:0),fmt=v=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v);
  subheading(c.title);
  for(const r of rows){
   const labels=wrap(r.label,labelW-6,9.2),val=r.value===null?"Indisponível":fmt(r.value),ls=wrap(val,valueW,9.2,true),height=Math.max(22,labels.length*12+8,ls.length*12+8);
   if(y+height>bottom){newPage();subheading(c.title+" (continuação)")}
   const t=y+4;for(let i=0;i<labels.length;i++)txt(M,t+i*12,labels[i],9.2);
   fill(M+labelW+8,t+3,barW,10,theme.light);
   if(r.value!==null){const w=Math.abs(r.value)/max*barW*(mixed?.5:1);if(w>0)fill(r.value<0?axis-w:axis,t+3,w,10,r.value<0?[.69,.35,.16]:theme.teal)}
   if(mixed)fill(axis-.4,t+1,.8,14,theme.muted);
   for(let i=0;i<ls.length;i++)txt(W-M-measure(ls[i],9.2,true),t+i*12,ls[i],9.2,true);
   y+=height;rule(M,y,usable)
  }
  y+=10;para("Valores nominais em reais; escala proporcional ao maior valor absoluto do gráfico. Valores negativos preservados.",8.5,false,theme.muted);
 }
 newPage();
 const title=String(p.scope||"Relatório documental");for(const l of wrap(title,usable,23,true)){ensure(30);txt(M,y,l,23,true,theme.navy);y+=28}y+=6;
 para(p.municipality+" - Relatório documental",13,true,theme.teal);
 para("Emitido em "+new Date(p.generatedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+" (horário de Brasília) | "+p.portalVersion,9,false,theme.muted);y+=7;
 if(Array.isArray(p.metrics)&&p.metrics.length){
  const metrics=p.metrics.slice(0,8),cols=wide?4:2,gap=8,bw=(usable-gap*(cols-1))/cols;
  for(let i=0;i<metrics.length;i+=cols){
   const block=metrics.slice(i,i+cols).map(m=>({label:wrap(m.label,bw-16,9,true),value:wrap(m.value,bw-16,13,true)}));
   const h=Math.max(...block.map(m=>18+m.label.length*12+m.value.length*16));ensure(h+10);
   block.forEach((m,j)=>{const x=M+j*(bw+gap);fill(x,y,bw,h,theme.light);fill(x,y,3,h,theme.teal);let yy=y+8;for(const l of m.label){txt(x+9,yy,l,9,true,theme.muted);yy+=12}for(const v of m.value){txt(x+9,yy,v,13,true,theme.navy);yy+=16}});
   y+=h+gap
  }
 }
 heading("Parâmetros e escopo");for(const [k,v] of Object.entries(p.globalFilters||{}))para(k+": "+v,10);
 if(p.controls?.length){subheading("Controles da consulta");for(const c of p.controls)para(c.label+": "+c.value,9.5)}
 if(p.charts?.length){heading("Gráficos de pagamentos");for(const c of p.charts)chart(c)}
 if(p.lines.length||p.tables.length){heading("Resultados da consulta");for(const l of p.lines)para(l);for(const t of p.tables)table(t)}
 heading("Metodologia e limitações");for(const n of p.notes)para("• "+n,10);
 heading("Fontes e referências");for(const s of p.sources)para(s,9,false,theme.teal);
 heading("Integridade do anexo JSON");para("SHA-256 (JSON): "+digest,10,true);para("O hash identifica o anexo JSON, não é assinatura digital do PDF.",9,false,theme.muted);
 if(page.length)pages.push(page);
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
 const kids=[];
 for(let i=0;i<pages.length;i++){
  page=pages[i];rule(M,H-32,usable);txt(M,H-25,"Projeto independente | "+digest.slice(0,12),8,false,theme.muted);const label="Página "+(i+1)+" de "+pages.length;txt(W-M-measure(label,8),H-25,label,8,false,theme.muted);
  const contents=page.join("\n")+"\n",pageId=objects.length+1,contentId=pageId+1;kids.push(pageId+" 0 R");objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+W+" "+H+"] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+contentId+" 0 R >>","<< /Length "+contents.length+" >>\nstream\n"+contents+"endstream")
 }
 objects[1]="<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>";
 let pdf="%PDF-1.4\n",offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n"}
 const xref=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(v=>String(v).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 return {bytes:new TextEncoder().encode(pdf),pages:pages.length,landscape:wide};
}
return {build,measure,wrap};
});
