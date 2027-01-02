const t=require('node:test'),a=require('node:assert/strict'),C=require('../ciclo.js'),D=require('../data-core.js');
const y=2026,id='10558895000138',h='a'.repeat(64),time='2026-12-21T00:00:00Z';
const c={code:'0001/26',contractYear:2026,cnpj:id,name:'EMPRESA TESTE',number:'0001/26',process:'001/26',modality:'Pregão',object:'Pavimentação',signed:'2026-01-01',published:'',start:'',originalEnd:'',end:'',cancelled:'',closed:'',amounts:[10000,500,0,8000,0,7000,2500,3500]};
const d={number:'1',type:'OR',cnpj:id,date:'2026-01-01',code:c.code,reference:c.code,term:'',aditId:'',process:'',amount:8000,unit:'OBRAS',nature:'SERVIÇOS',source:C.detailUrl(y,'1','OR'),sourceSha256:h,checkedAt:time};
const p={schema:1,city:'mendonca',entity:'1',year:y,source:C.contractUrl(y),sourceSha256:h,checkedAt:time,sourceCount:1,excluded:0,contracts:[c],details:[d],scan:{source:C.generalUrl(y),sourceSha256:h,checkedAt:time,sourceCount:2,candidates:1,attempted:1,failed:0}};
const meta={file:'2026.json',sha256:h,checkedAt:time,count:1,details:1};
t('validates catalog and projected snapshot; rejects wrong location, repeat, and wrong source',()=>{a.equal(C.validateManifest({schema:1,city:'mendonca',entity:'1',years:{2026:meta}}).years[2026],meta);a.equal(C.validatePack(p,y,meta,D.companyId),p);for(const bad of [{...p,entity:'2'},{...p,source:'https://example.org'},{...p,contracts:[{...c,cnpj:'12345678901'}]},{...p,details:[{...d,source:'https://example.org'}]},{...p,details:[{...d,date:'2026-02-30'}]}])a.throws(()=>C.validatePack(bad,y,meta,D.companyId))});
t('searches CNPJ, object, adit and linked; null != zero',()=>{a.equal(C.search(p,'10.558.895/0001-38').length,1);a.equal(C.search(p,'pavimentacao').length,1);a.equal(C.search(p,'','adit').length,1);a.equal(C.search(p,'','saldo').length,0);a.equal(C.search(p,'','linked').length,1);a.equal(C.sum(100,null),null);a.equal(C.sum(100,-20),80)});
t('only explicit code and exact CNPJ link; no number normalization by name or amount',()=>{a.deepEqual(C.links(p,c),[d]);a.equal(C.links(p,{...c,code:'1/26'}).length,0);a.equal(C.links(p,{...c,cnpj:'11222333000181'}).length,0)});
const r={ano:y,mesNum:1,empenho:'1-2026',fornecedorId:id,fornecedor:'EMPRESA',orgao:'PREFEITURA MUNICIPAL',data:'01/01/2026',evento:'Empenhado',valor:80};
t('reconciles original date, exact CNPJ and Prefeitura, preserving signed events',()=>{const rows=[r,{...r,evento:'Valor Liquidado',valor:70},{...r,evento:'Valor Pago',valor:60},{...r,evento:'Valor Pago',valor:-3},{...r,orgao:'CÂMARA',evento:'Valor Pago',valor:800}];const g=C.tceGroup(rows,y,d,D.companyId,D.commitmentLedger);a.equal(g.paid,5700);a.equal(g.net,8000);a.equal(g.liq,7000);a.equal(g.events.length,4);a.equal(C.tceGroup(rows,y,{...d,date:'2026-01-02'},D.companyId,D.commitmentLedger),null);a.equal(C.tceGroup(rows,y,{...d,cnpj:'11222333000181'},D.companyId,D.commitmentLedger),null);a.equal(C.tceGroup(rows,y,{...d,number:'01'},D.companyId,D.commitmentLedger),null)});
t('validates published contract snapshots and SHA-256 when present',()=>{const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),dir=path.join(__dirname,'../updates/ciclo/mendonca'),mf=path.join(dir,'manifest.json');if(!fs.existsSync(mf))return;const m=C.validateManifest(JSON.parse(fs.readFileSync(mf)));for(const [y,z] of Object.entries(m.years)){const raw=fs.readFileSync(path.join(dir,z.file));a.equal(crypto.createHash('sha256').update(raw).digest('hex'),z.sha256);C.validatePack(JSON.parse(raw),+y,z,D.companyId)}});

t('bulk reconciles distinct references, positive date flags and signed net values without inferring completeness',()=>{
 const contract={...c,signed:"2026-01-03",published:"2026-01-04"},other={...c,code:"0002/26"};
 const rows=[r,{...r,evento:"Valor Pago",data:"02/01/2026",valor:60},{...r,evento:"Valor Pago",data:"04/01/2026",valor:20},{...r,evento:"Valor Pago",data:"03/01/2026",valor:-5},{...r,evento:"Valor Pago",data:"inválida",valor:10}];
 const out=C.reconcileContracts({...p,contracts:[contract,other]},rows,[contract,other],D.companyId,D.commitmentLedger);
 a.equal(out[0].contract.code,c.code);a.equal(out[0].matched,1);a.equal(out[0].paid,8500);a.equal(out[0].beforePublicationCents,6000);a.equal(out[0].beforePublication.length,1);a.equal(out[0].beforeSignature.length,1);a.equal(out[0].undated,1);a.equal(out[1].paid,null);a.equal(out[1].details,0);a.equal(out[1].beforePublicationCents,null)
});
t('bulk blocks ambiguous references even outside the selected contract subset',()=>{
 const other={...c,code:"0002/26"},detail={...d,code:other.code,type:"GL"};
 const x=C.reconcileContracts({...p,contracts:[c,other],details:[d,detail]},[r,{...r,evento:"Valor Pago",valor:50}],[c],D.companyId,D.commitmentLedger)[0];
 a.equal(x.matched,0);a.equal(x.ambiguous,1);a.equal(x.paid,null);a.match(x.results[0].reason,/repetido/)
});
t('bulk never treats missing source data or publication as zero or as a date violation',()=>{
 const x=C.reconcileContracts(p,[r,{...r,evento:"Valor Pago",valor:60}],[c],D.companyId,D.commitmentLedger)[0];
 a.equal(x.paid,6000);a.equal(x.beforePublicationCents,null);a.equal(x.beforePublication.length,0);a.ok(x.flags.includes("Publicação não informada na fotografia"));
 const y0=C.reconcileContracts(p,[],[c],D.companyId,D.commitmentLedger)[0];a.equal(y0.paid,null);a.equal(y0.matched,0);a.equal(y0.beforePublicationCents,null)
});

t('works snapshot contributes explicit references with separate provenance and no inflation of primary scan',()=>{
 const x={...d,number:"2",source:{url:C.detailUrl(y,"2","OR"),sourceSha256:h,checkedAt:time,capture:"browser-rendered-json"}},trace={year:y,city:"mendonca",entity:"1",scope:"Obras",checkedAt:time,details:[x]},info={file:"rastreamento-2026.json",sha256:h};
 const merged=C.withWorksDetails(p,trace,info);
 a.equal(merged.details.length,1);a.equal(merged.scan,p.scan);a.equal(merged.supplement.linked,1);a.equal(merged.supplement.sha256,h);a.equal(C.links(merged,c).length,2);a.equal(C.links(merged,c)[1].supplement,"obras-2026");
 const rr=[r,{...r,empenho:"2-2026"},{...r,empenho:"2-2026",evento:"Valor Pago",valor:21}];a.equal(C.reconcileContracts(merged,rr,[c],D.companyId,D.commitmentLedger)[0].matched,2)
});
t('complementary captures deduplicate identical identities and block divergent identities',()=>{
 const source={url:d.source,sourceSha256:h,checkedAt:time,capture:"browser-rendered-json"},trace={year:y,city:"mendonca",entity:"1",scope:"Obras",checkedAt:time,details:[{...d,source}]},info={file:"rastreamento-2026.json",sha256:h};
 const same=C.withWorksDetails(p,trace,info);a.equal(same.analysisDetails.length,1);a.equal(same.supplement.duplicated,1);
 const different=C.withWorksDetails(p,{...trace,details:[{...d,date:"2026-01-02",source}]},info);
 a.equal(different.supplement.conflicts,1);a.equal(C.reconcileContracts(different,[r],[c],D.companyId,D.commitmentLedger)[0].matched,0)
});
