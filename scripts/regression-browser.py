"""Deterministic integration checks; synthetic fixtures only, no external writes."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from pathlib import Path
import json, hashlib, csv, io, os, re
root=Path(__file__).resolve().parent.parent
os.chdir(root)
version=re.search(r'APP_VERSION="([^"]+)"',(root/"app.js").read_text()).group(1)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(("127.0.0.1",0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()
port=server.server_address[1]
base=f"http://127.0.0.1:{port}"
def records(y,m):
 common={"ano":y,"mesNum":m,"mes":"Janeiro","orgao":"PREFEITURA MUNICIPAL"}
 ds=[{**common,"evento":"Valor Pago","empenho":f"{i}-{y}","fornecedorId":"CNPJ - PESSOA JURÍDICA - 10558895000138","fornecedor":"NOROMIX TESTE","data":f"02/01/{y}","valor":10} for i in range(250)]
 ds += [{**common,"evento":"Valor Pago","empenho":f"F-{y}","fornecedorId":"CNPJ - PESSOA JURÍDICA - 10558895001100","fornecedor":"NOROMIX TESTE FILIAL","data":f"02/01/{y}","valor":19}]
 return {"despesas":ds,"receitas":[{**common,"fonte":"TESTE","alinea":"TESTE","subalinea":"","aplicacao":"","valor":9999}]}
def pack(y,m):return json.dumps(records(y,m),ensure_ascii=False,separators=(",",":")).encode()
def manifest(city):
 b=pack(2026,1);p=records(2026,1)
 def stat(a):return {"count":len(a),"totalCents":sum(round(x["valor"]*100) for x in a)}
 return {"schema":1,"municipio":city,"months":{"2026-01":{"file":"2026-01.json","sha256":hashlib.sha256(b).hexdigest(),"checkedAt":"2026-12-18T00:00:00Z",**{k:stat(v) for k,v in p.items()}}}}
fixed_id="10558895000138"
state_source="https://transparencia.tce.sp.gov.br/despesas-fornecedor/csv?nr_identificador_despesa="+fixed_id+"&exercicio=1&mes=All&evento=All&municipio=&page=&_format=csv"
state_raw_sha=hashlib.sha256(b"synthetic statewide csv").hexdigest()
state_rows=[{"id":fixed_id,"year":2026,"city":city,"cityKey":key,"org":"PREFEITURA","month":1,"event":"Valor Pago","commitment":str(i),"name":"NOROMIX TESTE","date":"02/01/2026","cents":amount} for i,(city,key,amount) in enumerate([("Mendonça","MENDONCA",1000),("Cajamar","CAJAMAR",3000)])]
state={"schema":1,"id":fixed_id,"year":2026,"checkedAt":"2026-12-18T00:00:00Z","source":state_source,"sourceSha256":state_raw_sha,"count":2,"limitReached":False,"rows":state_rows}
state_bytes=json.dumps(state,ensure_ascii=False,separators=(",",":")).encode()
state_sha=hashlib.sha256(state_bytes).hexdigest()
state_file="2026/"+fixed_id+"-"+state_sha[:16]+".json"
state_catalog={"schema":1,"entries":{fixed_id+"|2026":{"id":fixed_id,"year":2026,"file":state_file,"checkedAt":state["checkedAt"],"sha256":state_sha,"sourceSha256":state_raw_sha,"count":2,"limitReached":False}},"failures":{}}
buyer_id="11222333000181"
def pncp_row(i,supplier):
 return {"numeroControlePNCP":buyer_id+"-2-"+str(i)+"/2026","orgaoEntidade":{"cnpj":buyer_id,"razaoSocial":"ÓRGÃO EXTERNO TESTE"},"dataPublicacaoPncp":"2026-01-02T00:00:00","tipoPessoaFornecedor":"PJ","niFornecedor":supplier,"nomeRazaoSocialFornecedor":"EMPRESA TESTE","objetoContrato":"CONTRATO TESTE","valorGlobal":1234,"unidadeOrgao":{"nomeMunicipio":"Curitiba","ufSigla":"PR"}}
ciclo_source="https://transparencia.mendonca.sp.gov.br/transparencia/VersaoJson/"
ciclo_con=ciclo_source+"LicitacoesEContratos/?ConectarExercicio=2026&Listagem=Contratos&Empresa=1&Ano=2026&MostraDadosConsolidado=False&ContratosApenasPublicados=False"
ciclo_det=ciclo_source+"Despesas/?ConectarExercicio=2026&Listagem=DetalhesEmpenhoPorNumeroEmpenho&Empresa=1&intNumeroEmpenho=1&strTipoEmpenho=OR&MostrarFornecedor=True"
ciclo_gen=ciclo_source+"Despesas/?ConectarExercicio=2026&Listagem=DespesasGerais&Empresa=1&Ano=2026&DiaInicioPeriodo=01&MesInicialPeriodo=01&DiaFinalPeriodo=31&MesFinalPeriodo=12&MostrarFornecedor=True&MostraDadosConsolidado=False&UFParaFiltroCOVID=&MostrarCNPJFornecedor=True&ApenasIDEmpenho=False"
ciclo_time="2026-12-21T00:00:00Z"
ciclo_c={"code":"0001/26","contractYear":2026,"cnpj":fixed_id,"name":"NOROMIX TESTE","number":"0001/26","process":"001/26","modality":"Pregão","object":"PAVIMENTAÇÃO TESTE","signed":"2026-01-01","published":"2026-01-03","start":"","originalEnd":"","end":"","cancelled":"","closed":"","amounts":[10000,500,0,8000,0,7000,2500,3500]}
ciclo_d={"number":"1","type":"OR","cnpj":fixed_id,"date":"2026-01-02","code":"0001/26","reference":"0001/26","term":"","aditId":"","process":"","amount":8000,"unit":"OBRAS","nature":"SERVIÇOS","source":ciclo_det,"sourceSha256":"a"*64,"checkedAt":ciclo_time}
ciclo_pack={"schema":1,"city":"mendonca","entity":"1","year":2026,"source":ciclo_con,"sourceSha256":"a"*64,"checkedAt":ciclo_time,"sourceCount":1,"excluded":0,"contracts":[ciclo_c],"details":[ciclo_d],"scan":{"source":ciclo_gen,"sourceSha256":"a"*64,"checkedAt":ciclo_time,"sourceCount":2,"candidates":1,"attempted":1,"failed":0}}
ciclo_bytes=json.dumps(ciclo_pack,ensure_ascii=False,separators=(",",":")).encode()
ciclo_manifest={"schema":1,"city":"mendonca","entity":"1","years":{"2026":{"file":"2026.json","sha256":hashlib.sha256(ciclo_bytes).hexdigest(),"count":1,"details":1,"checkedAt":ciclo_time}},"failures":{}}
ciclo_old={**ciclo_pack,"checkedAt":"2026-12-20T00:00:00Z","sourceSha256":"b"*64,"contracts":[{**ciclo_c,"amounts":[10000,0,0,8000,0,7000,2000,3000]}],"details":[],"scan":None}
ciclo_old_bytes=json.dumps(ciclo_old,ensure_ascii=False,separators=(",",":")).encode()
ciclo_old_hash=hashlib.sha256(ciclo_old_bytes).hexdigest()
ciclo_current_hash=ciclo_manifest["years"]["2026"]["sha256"]
ciclo_history={"schema":1,"city":"mendonca","entity":"1","years":{"2026":[{"file":"2026/"+ciclo_old_hash+".json","sha256":ciclo_old_hash,"signature":"b"*64,"checkedAt":ciclo_old["checkedAt"],"count":1,"details":0},{"file":"2026/"+ciclo_current_hash+".json","sha256":ciclo_current_hash,"signature":"c"*64,"checkedAt":ciclo_time,"count":1,"details":1}]}}
obras_time="2026-12-21T00:00:00Z"
obras_row=["2026.019.12345","Encerrada","Individual","Convênio","PARLAMENTAR TESTE","TESTE","PAVIMENTAÇÃO TESTE","PREFEITURA MUNICIPAL DE MENDONCA","MENDONÇA","R$ 80,00","R$ 80,00"]
obras_fields={"Número da Emenda":obras_row[0],"CNPJ do Beneficiário":"46.935.110/0001-46","Exercício":"2026","Origem":"Estadual","Localização do Gasto":"MENDONÇA","Descrição do Objeto:":obras_row[6],"Parlamentar":obras_row[4],"Valor Previsto:":"R$ 80,00","Valor da Contrapartida:":"R$ 20,00","Valor Global:":"R$ 100,00"}
obras_pack={"schema":1,"city":"mendonca","source":"https://www.transparencia.sp.gov.br/EmendasParlamentares/Concedidas","sourceSha256":"a"*64,"captureMethod":"browser-rendered-table","checkedAt":obras_time,"filter":{"location":"MENDONÇA","origin":"Estadual","years":"Todos"},"sourceCount":1,"rows":[obras_row],"details":[{"fields":obras_fields,"finance":[["2026","R$ 80,00","R$ 80,00","R$ 80,00"]],"documents":[{"title":"Termo teste","url":"https://demandas.spsempapel.sp.gov.br/demandas/documento/A12345"}]}]}
obras_bytes=json.dumps(obras_pack,ensure_ascii=False,separators=(",",":")).encode()
obras_manifest={"schema":1,"city":"mendonca","file":"emendas-estaduais.json","sha256":hashlib.sha256(obras_bytes).hexdigest(),"checkedAt":obras_time,"count":1,"details":1}
trace_bytes=(root/"updates/obras/mendonca/rastreamento-2026.json").read_bytes()
trace_manifest=json.loads((root/"updates/obras/mendonca/rastreamento-manifest.json").read_text())
history_root=root/"updates/obras/regional/history"
history_manifest=json.loads((history_root/"manifest.json").read_text())
# Freeze the initial published history so daily refreshes do not invalidate regression tests.
history_manifest["entries"]={k:{"versions":[v for v in e["versions"] if v["scope"]=="seletiva"][:1],"lastAttempt":None} for k,e in history_manifest["entries"].items() if "|2026|" in k}
initial_sales=json.loads((history_root/"manifest.json").read_text())["entries"]["sales|2026|cad"]["versions"]
first_full=next(v for v in initial_sales if v["scope"]=="lista")
history_manifest["entries"]["sales|2026|cad"]["versions"].append(first_full)
old_hist=json.loads((history_root/first_full["file"]).read_text())
new_hist=json.loads(json.dumps(old_hist));new_hist["checkedAt"]="2026-12-23T00:00:00Z";new_hist["rows"][0]["amounts"][4]=12345
new_hist_bytes=json.dumps(new_hist,ensure_ascii=False,separators=(",",":")).encode()
new_hist_sha=hashlib.sha256(new_hist_bytes).hexdigest()
new_hist_ver={**first_full,"sha256":new_hist_sha,"signature":"a"*64,"checkedAt":new_hist["checkedAt"],"file":"sales/2026/cad-"+new_hist_sha+".json"}
history_manifest["entries"]["sales|2026|cad"]["versions"].append(new_hist_ver)
def route(r):
 url=r.request.url
 if "/updates/obras/regional/history/manifest.json" in url:r.fulfill(json=history_manifest);return
 if "/updates/obras/regional/history/"+new_hist_ver["file"] in url:r.fulfill(content_type="application/json",body=new_hist_bytes);return
 if "/updates/obras/regional/history/" in url:
  file=url.split("/updates/obras/regional/history/",1)[1].split("?",1)[0]
  assert any(v["file"]==file for e in history_manifest["entries"].values() for v in e["versions"])
  r.fulfill(content_type="application/json",body=(history_root/file).read_bytes());return
 if "/updates/obras/regional/manifest.json" in url:r.fulfill(json=json.loads((root/"updates/obras/regional/manifest.json").read_text()));return
 if "/updates/obras/regional/regional-2026.json" in url:r.fulfill(content_type="application/json",body=(root/"updates/obras/regional/regional-2026.json").read_bytes());return
 if "/updates/obras/mendonca/rastreamento-manifest.json" in url:r.fulfill(json=trace_manifest);return
 if "/updates/obras/mendonca/rastreamento-2026.json" in url:r.fulfill(content_type="application/json",body=trace_bytes);return
 if "/updates/obras/mendonca/manifest.json" in url:r.fulfill(json=obras_manifest);return
 if "/updates/obras/mendonca/emendas-estaduais.json" in url:r.fulfill(content_type="application/json",body=obras_bytes);return
 if "/updates/ciclo/mendonca/history/manifest.json" in url:r.fulfill(json=ciclo_history);return
 if "/updates/ciclo/mendonca/history/2026/"+ciclo_old_hash+".json" in url:r.fulfill(content_type="application/json",body=ciclo_old_bytes);return
 if "/updates/ciclo/mendonca/manifest.json" in url:r.fulfill(json=ciclo_manifest);return
 if "/updates/ciclo/mendonca/2026.json" in url:r.fulfill(content_type="application/json",body=ciclo_bytes);return
 if "raw.githubusercontent.com" in url and "data-" in url:
  y=int(re.search(r"data-(\d{4})\.js",url).group(1));r.fulfill(status=200,headers={"Access-Control-Allow-Origin":"*"},content_type="text/javascript",body=f"window.TCESP_ANNUAL_DATA[{y}]="+json.dumps(records(y,1))+";");return
 if "/updates/pncp/mendonca.json" in url or "/updates/compras-pncp/mendonca.json" in url:
  r.fulfill(json={"schema":1,"source":"compras" if "/compras-pncp/" in url else "pncp","city":"mendonca","code":"3529500","orgs":{"10558895000138":"MUNICIPIO TESTE"},"partitions":{"editais|3529500:6|2026-10-01":{"kind":"editais","selector":"3529500:6","start":"2026-10-01","end":"2026-12-20","extractedAt":"2026-12-20T00:00:00Z","count":1,"rows":[{"numeroControlePNCP":"10558895000138-1-1/2026","orgaoEntidade":{"cnpj":"10558895000138","razaoSocial":"MUNICIPIO TESTE","esferaId":"M"},"unidadeOrgao":{"codigoIbge":"3529500"},"modalidadeId":6,"dataPublicacaoPncp":"2026-12-15","objetoCompra":"EDITAL SINTÉTICO","valorTotalEstimado":123}]}}, "failures":{}});return
 if "/updates/folha/" in url:
  city="mendonca" if "/mendonca/" in url else "sales" if "/sales/" in url else "jose-bonifacio"
  entity="2" if city=="jose-bonifacio" else "1"
  base_url={"mendonca":"https://transparencia.mendonca.sp.gov.br/transparencia","jose-bonifacio":"https://transparencia.josebonifacio.sp.gov.br","sales":"https://transparencia.sales.sp.gov.br/transparencia"}[city]
  months={}
  for key,label in [("2026-10","Outubro"),("2026-11","Novembro")]:
   if city=="sales" and key=="2026-10":continue
   mon=key[5:];src=base_url+"/VersaoJson/Pessoal/?ConectarExercicio=2026&Listagem=Servidores&Empresa="+entity+"&Ano=2026&MesFinalPeriodo="+mon
   rows=[["NOROMIX TESTE",100000,20000,80000,"CARGO TESTE","UNIDADE TESTE",40],["NOROMIX TESTE",None,None,0,"","",None],["PESSOA TESTE",200000 if key=="2026-11" else 100000,50000,150000 if key=="2026-11" else 50000,"CARGO TESTE","UNIDADE TESTE",40]] if city=="mendonca" else [["PESSOA TESTE",200000,50000,150000,"CARGO TESTE","UNIDADE TESTE",40]]
   pack_={"schema":1,"city":city,"entity":entity,"key":key,"source":src,"sourceSha256":"a"*64,"checkedAt":"2026-12-21T00:00:00Z","captureMethod":"api-http","reference":"Folha Mensal - "+label,"rows":rows}
   payload=json.dumps(pack_,ensure_ascii=False,separators=(",",":")).encode()
   months[key]={"file":key+".json","sha256":hashlib.sha256(payload).hexdigest(),**{k:pack_[k] for k in ("source","sourceSha256","checkedAt","captureMethod","reference")},"count":len(rows),"names":len(set(x[0] for x in rows)),"gross":sum(x[1] or 0 for x in rows),"discount":sum(x[2] or 0 for x in rows),"net":sum(x[3] or 0 for x in rows),"missing":[sum(x[i] is None for x in rows) for i in (1,2,3)],"positive":sum(bool(x[1] and x[1]>0) for x in rows),"mismatch":0}
   if url.endswith(key+".json"):r.fulfill(status=200,content_type="application/json",body=payload);return
  if url.endswith("manifest.json"):r.fulfill(json={"schema":1,"city":city,"entity":entity,"months":months,"failures":{}});return
  r.fulfill(status=404);return
 if "/updates/diarias/" in url:
  source="https://transparencia.mendonca.sp.gov.br/transparencia/VersaoJson/Despesas/?ConectarExercicio=2026&Listagem=Diarias&DiaInicioPeriodo=01&MesInicialPeriodo=01&DiaFinalPeriodo=31&MesFinalPeriodo=12&Ano=2026&Empresa=1&MostraDadosConsolidado=False"
  row={"emp":"1","liq":"1","order":"4","date":"2026-01-02","gross":1300,"cancelled":300,"name":"NOROMIX TESTE","role":"CARGO TESTE","org":"0201 - GABINETE","unit":"UNIDADE TESTE","element":"DIÁRIAS - CIVIL","category":"3.3.90.14.14","quantity":"","history":True,"topics":["Capacitação / evento"],"places":["Araçatuba"]}
  city="mendonca" if "mendonca.json" in url else "jose-bonifacio"
  entity="1" if city=="mendonca" else "2"
  if city!="mendonca":source=source.replace("transparencia.mendonca.sp.gov.br/transparencia","transparencia.josebonifacio.sp.gov.br").replace("Empresa=1","Empresa=2")
  rows=[row,{**row,"emp":"2","date":"2026-01-01"},{**row,"emp":"3","date":"2026-01-01","name":"DIARIAS LEI Nº 1725 DE 2018","gross":50000,"cancelled":0,"role":""}] if city=="mendonca" else [row]
  r.fulfill(json={"schema":1,"city":city,"entity":entity,"years":{"2026":{"source":source,"sourceSha256":"a"*64,"checkedAt":"2026-12-20T00:00:00Z","count":len(rows),"gross":sum(x["gross"] for x in rows),"cancelled":sum(x["cancelled"] for x in rows),"rows":rows}},"failures":{}});return
 if "/updates/statewide/catalog.json" in url:r.fulfill(json=state_catalog);return
 if "/updates/statewide/"+state_file in url:r.fulfill(content_type="application/json",body=state_bytes);return
 if url.startswith("https://pncp.gov.br/api/consulta/v1/contratos?"):
  r.fulfill(json={"totalRegistros":2,"totalPaginas":1,"data":[pncp_row(1,fixed_id),pncp_row(2,"10558895001100")]},headers={"Access-Control-Allow-Origin":"*"});return
 if "/updates/" in url:
  if "manifest.json" in url:
   city=re.search(r"/updates/([^/]+)/",url).group(1);r.fulfill(json=manifest(city));return
  if "2026-01.json" in url:r.fulfill(status=200,content_type="application/json",body=pack(2026,1));return
  if "suppliers.json" in url:r.fulfill(json={"schema":1,"coverage":{"mendonca":{},"sao-jose-do-rio-preto":{}},"suppliers":[{"id":"10558895000138","names":["NOROMIX TESTE"],"cities":["mendonca","sao-jose-do-rio-preto"]}]});return
  if "ibge.json" in url:r.fulfill(json={"schema":1,"cities":{"mendonca":{"code":"3529500","population":{"2026":5000},"census":False,"extractedAt":"2026-12-18"},"sao-jose-do-rio-preto":{"code":"3549805","population":{"2026":500000},"census":False,"extractedAt":"2026-12-18"}},"ipca":{"series":{"202601":10000},"extractedAt":"2026-12-18"}});return
  r.fulfill(status=404);return
 if not url.startswith(base):r.abort();return
 r.continue_()
def choose(page,t,mobile=False):
 if mobile:page.locator("#moduleSelect").select_option(t)
 else:page.locator(f'nav [data-tab="{t}"]').click()
def run(browser,mobile=False):
 context=browser.new_context(viewport={"width":390 if mobile else 1365,"height":844 if mobile else 900},accept_downloads=True)
 context.route("**/*",route);page=context.new_page();errors=[];page.on("pageerror",lambda err:errors.append(str(err)))
 page.goto(base+"/?municipio=mendonca");page.wait_for_function("(version)=>document.querySelector('#status').textContent.includes(version)",arg=version,timeout=120000)
 assert page.locator("#ano").input_value()=="2026", "O início deve escolher o exercício com dados, não um ano vazio do calendário"
 assert "1/12" in page.locator("#coverageNotice").inner_text()
 assert "Receita − empenho líquido" not in page.locator("#cards").inner_text()
 page.locator("#orgao").select_option("Todos");assert "Receita − empenho líquido" in page.locator("#cards").inner_text()
 page.locator("#mes").select_option("11");assert "Indisponível" in page.locator("#cards").inner_text() and "Dados indisponíveis" in page.locator("#painel").inner_text()
 page.locator("#mes").select_option("1");page.locator("#orgao").select_option("Prefeitura")
 choose(page,"despesas",mobile);assert page.locator("#tbody tr").count()==100;page.locator("#tableNext").click();assert "101–200" in page.locator("#tablePageInfo").inner_text()
 with page.expect_download() as a:page.locator("#csvBtn").click()
 body=Path(a.value.path()).read_text(encoding="utf-8-sig");assert len(list(csv.reader(io.StringIO(body),delimiter=";")))==252
 page.locator("#q").fill("10.558.895/0001-38");page.wait_for_function("document.querySelector('#tablePageInfo').textContent.includes('250 registros')")
 page.locator("#q").fill("");choose(page,"painel",mobile)
 with page.expect_popup() as w:page.locator("#quickReport").click()
 doc=w.value;doc.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 assert "NOROMIX TESTE" in doc.locator("body").inner_text() and ("Competências com registros" in doc.locator("body").inner_text() or "Cobertura" in doc.locator("body").inner_text())
 with doc.expect_download() as dw:doc.get_by_role("button",name="Baixar anexo JSON").click()
 data=Path(dw.value.path()).read_bytes();assert hashlib.sha256(data).hexdigest() in doc.locator("body").inner_text();assert len(json.loads(data)["charts"])==2
 with doc.expect_download() as pw:doc.get_by_role("button",name="Baixar PDF formatado").click()
 pdf=Path(pw.value.path()).read_bytes();assert pdf.startswith(b"%PDF-1.4") and pdf.endswith(b"%%EOF\n") and b"/Type /Page " in pdf and hashlib.sha256(data).hexdigest().encode().hex().encode() in pdf
 doc.close()
 choose(page,"auditoria",mobile)
 page.locator("[data-daily-run]").click()
 assert "251 com diferença" in page.locator("[data-daily-status]").inner_text()
 page.locator("[data-daily-filter]").select_option("blocked");assert "0 grupo(s)" in page.locator("[data-daily-count]").inner_text()
 page.locator("[data-daily-filter]").select_option("pay")
 page.locator("[data-daily-minimum]").select_option("100000");assert "0 grupo(s)" in page.locator("[data-daily-count]").inner_text()
 page.locator("[data-daily-minimum]").select_option("0")
 page.locator("[data-daily-search]").fill("0-2026")
 page.locator("[data-daily-table] tbody tr").filter(has_text="0-2026").first.get_by_role("button",name="Ver detalhes").click()
 assert page.locator("[data-daily-ledger] tbody tr").count()==1
 assert "Diferença no último dia registrado" in page.locator("[data-daily-summary]").inner_text()
 with page.expect_popup() as wp:page.locator("[data-daily-report]").click()
 daily=wp.value;daily.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with daily.expect_download() as dw:daily.get_by_role("button",name="Baixar anexo JSON").click()
 model=json.loads(Path(dw.value.path()).read_bytes());assert model["evidence"]["group"]["maxPay"]==1000 and model["evidence"]["group"]["closingPay"]==1000
 daily.close()
 with page.expect_download() as dw:page.locator("[data-daily-csv]").click()
 assert "Diferença P − L" in Path(dw.value.path()).read_text(encoding="utf-8-sig")
 page.locator('#dailyAudit [data-case-save]').click();page.get_by_text("Guardado no caso",exact=False).first.wait_for()
 page.evaluate("localStorage.removeItem('transparencia-sp-caderno-v1')")
 page.locator('#commitmentViewer input[name="number"]').fill("0-2026");page.locator('#commitmentViewer button[type=submit]').click()
 assert page.locator("[data-commitment-events] tbody tr").count()==1
 assert "R$" in page.locator("[data-commitment-summary]").inner_text()
 with page.expect_download() as dw:page.locator("[data-commitment-csv]").click()
 lines=list(csv.reader(io.StringIO(Path(dw.value.path()).read_text(encoding="utf-8-sig")),delimiter=";"));assert lines[1][1]=="0-2026" and lines[1][8]=="Valor Pago"
 with page.expect_popup() as w:page.get_by_role("button",name="Gerar PDF / JSON deste empenho").click()
 doc=w.value;doc.get_by_text("SHA-256 (JSON):",exact=False).wait_for();assert "0-2026" in doc.locator("body").inner_text();doc.close()
 choose(page,"painel",mobile)
 page.locator(".ranklink").first.click()
 page.locator("[data-supplier-locations]").click()
 assert page.locator('#crossSec [name="cnpj"]').input_value()=="10558895000138"
 page.locator('#crossSec [name="end"]').select_option("1")
 page.locator("[data-locations-find]").click()
 page.locator("[data-locations-table]").wait_for()
 page.locator('[data-location-city="sao-jose-do-rio-preto"]').click()
 page.locator('[data-cross-city="mendonca"]').wait_for(timeout=30000)
 assert page.locator('[data-cross-city="mendonca"]').get_attribute("data-cross-cents")=="250000"
 assert "1 mês(es)" in page.locator("[data-cross-recurrence]").inner_text()
 with page.expect_popup() as wp:page.locator("[data-cross-report]").click()
 report=wp.value; report.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with report.expect_download() as dw:report.get_by_role("button",name="Baixar anexo JSON").click()
 internal=Path(dw.value.path()).read_bytes();model=json.loads(internal)
 assert model["evidence"]["query"]["cnpj"]=="10558895000138" and model["evidence"]["activity"]["simultaneous"][0]["month"]==1
 assert hashlib.sha256(internal).hexdigest() in report.locator("body").inner_text()
 with report.expect_download() as dp:report.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dp.value.path()).read_bytes().startswith(b"%PDF-1.4")
 report.close()
 page.locator("[data-locations-state-table]").wait_for()
 page.get_by_text("Fotografia estadual TCESP — exercício",exact=False).first.wait_for()
 assert page.locator("[data-locations-state-table] tbody tr").count()==2
 page.locator('[data-city-key="CAJAMAR"] button').click()
 with page.expect_download() as dw:page.locator("[data-locations-evidence]").click()
 snapshot_evidence=json.loads(Path(dw.value.path()).read_text())
 assert snapshot_evidence["sha256"]==state_raw_sha and state_sha in json.dumps(snapshot_evidence)
 page.get_by_text("Buscar contratos de outro órgão (inclusive fora de São Paulo)",exact=True).click()
 page.locator("[data-pncp-buyer]").fill(buyer_id)
 page.locator("[data-pncp-buyer-start]").fill("2026-01-01")
 page.locator("[data-pncp-buyer-end]").fill("2026-01-31")
 page.locator("[data-pncp-buyer-query]").click()
 page.locator("[data-pncp-buyer-table]").wait_for()
 assert page.locator("[data-pncp-buyer-table] tbody tr").count()==1
 assert "Curitiba / PR" in page.locator("[data-pncp-buyer-table]").inner_text()
 assert "1.234,00" in page.locator("[data-pncp-buyer-table]").inner_text()
 dataCSV="Exercício;Município;Órgão;Mês;Evento;Número do Empenho;CPF / CNPJ / Ident.Esp.;Nome do Fornecedor;Data do evento;Valor\n2026;Mendonça;PREFEITURA;Janeiro;Valor Pago;1;10558895000138;NOROMIX TESTE;02/01/2026;10,00\n2026;Cajamar;PREFEITURA;Janeiro;Valor Pago;2;10558895000138;NOROMIX TESTE;02/01/2026;30,00"
 page.locator("[data-locations-file]").set_input_files({"name":"estado.csv","mimeType":"text/csv","buffer":dataCSV.encode()})
 page.get_by_text("CSV importado neste aparelho",exact=False).first.wait_for()
 page.locator("[data-locations-state-table]").wait_for()
 assert page.locator("[data-locations-state-table] tbody tr").count()==2
 page.locator("[data-locations-search]").fill("Cajamar")
 assert page.locator("[data-locations-state-table] tbody tr").count()==1
 page.locator('[data-city-key="CAJAMAR"] button').click()
 page.locator("[data-locations-search]").fill("")
 assert page.locator("[data-locations-monthly] tbody tr").count()==12
 assert "Não localizado" in page.locator("[data-locations-monthly]").inner_text()
 assert "1 mês(es)" in page.locator("[data-locations-coincidence]").inner_text()
 assert "Cajamar" in page.locator("[data-locations-compare]").inner_text()
 assert "Mendonça" in page.locator("[data-locations-compare]").inner_text()
 assert "30,00" in page.locator("[data-locations-compare]").inner_text()
 with page.expect_download() as dw:page.locator("[data-locations-evidence]").click()
 ext=json.loads(Path(dw.value.path()).read_text());assert len(ext["records"])==2 and ext["sha256"]==hashlib.sha256(dataCSV.encode()).hexdigest()
 assert ext["activity"]["coincident"][0]["month"]==1
 with page.expect_popup() as wp:page.locator("[data-locations-report]").click()
 doc=wp.value;doc.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with doc.expect_download() as dw:doc.get_by_role("button",name="Baixar anexo JSON").click()
 pp=Path(dw.value.path()).read_bytes();m=json.loads(pp)
 assert m["evidence"]["sha256"]==hashlib.sha256(dataCSV.encode()).hexdigest() and len(m["tables"])==3
 assert hashlib.sha256(pp).hexdigest() in doc.locator("body").inner_text()
 with doc.expect_download() as dp:doc.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dp.value.path()).read_bytes().startswith(b"%PDF-1.4")
 doc.close()
 choose(page,"cruzar",mobile);page.locator('#crossSec [name="mode"]').select_option("root");page.locator('#crossSec [name="cnpj"]').fill("10558895");page.locator('#crossSec [name="end"]').select_option("1");page.locator('#crossSec button[type=submit]').click()
 row=page.locator('#crossSec [data-cross-city="mendonca"]');row.wait_for();assert row.get_attribute("data-cross-cents")=="251900"
 assert page.locator("[data-cross-monthly] td[data-paid-cents='251900']").count()==2
 with page.expect_download() as dw:page.locator("[data-cross-evidence]").click()
 evidence=json.loads(Path(dw.value.path()).read_text());assert evidence["query"]["cnpj"]=="10558895";assert evidence["commonMonths"]==[1]
 for city in evidence["municipalities"]:
  m=city["months"][0];assert m["sha256"]==hashlib.sha256(pack(2026,1)).hexdigest() and m["paidCents"]==251900 and len(m["records"])==251
 with page.expect_download() as dw:page.locator("[data-cross-ledger]").click()
 ledger=list(csv.reader(io.StringIO(Path(dw.value.path()).read_text(encoding="utf-8-sig")),delimiter=";"));assert len(ledger)==503 and ledger[1][4]=="10558895000138"

 page.locator("[data-cross-radar]").click();page.locator("[data-radar-table]").wait_for(timeout=30000)
 assert page.locator('[data-radar-id="10558895"]').count()==1
 with page.expect_download() as dw:page.locator("[data-radar-json]").click()
 radar=json.loads(Path(dw.value.path()).read_text());assert radar["commonMonths"]==[1];assert radar["rows"][0]["id"]=="10558895" and radar["rows"][0]["cents"]==503800
 assert all(c["months"][0]["sha256"]==hashlib.sha256(pack(2026,1)).hexdigest() for c in radar["coverage"])
 page.locator('[data-radar-id="10558895"] button').click();assert page.locator('#crossSec [name="cnpj"]').input_value()=="10558895"
 page.locator('#crossSec [name="cnpj"]').fill("123");assert row.count()==0
 page.locator('#crossSec button[type=submit]').click();assert "Informe CNPJ" in page.locator("[data-cross-status]").inner_text()
 choose(page,"comparar",mobile)
 page.locator("#supplierEvolution select[name=first]").select_option("2025")
 page.locator("#supplierEvolution select[name=second]").select_option("2026")
 page.locator("#supplierEvolution button[type=submit]").click();page.locator("[data-evolution-table]").wait_for(timeout=50000)
 with page.expect_download() as dw:page.locator("[data-evolution-json]").click()
 change=json.loads(Path(dw.value.path()).read_text());assert change["common"]==[1] and len(change["rows"])==2
 assert all(x["difference"]==0 for x in change["rows"])
 page.locator("#peerCompare select[name=year]").select_option("2026")
 for box in page.locator("#peerCompare input[type=checkbox]").all():box.set_checked(box.get_attribute("value") in ["mendonca","sao-jose-do-rio-preto"])
 page.locator("#peerCompare button[type=submit]").click();page.locator("#peerCompare table").wait_for(timeout=30000);assert "1/12 competências comuns" in page.locator("#peerCompare").inner_text()
 choose(page,"pncp",mobile);page.locator('#pncpSec [name="start"]').fill("2026-12-01");page.locator('#pncpSec [name="end"]').fill("2026-12-31");page.locator("#pncpSec button[type=submit]").click()
 page.locator("#pncpSec [data-pncp-results] table").wait_for();assert "EDITAL SINTÉTICO" in page.locator("#pncpSec [data-pncp-results]").inner_text();assert "20/31 dias cobertos" in page.locator("[data-pncp-status]").inner_text()
 page.locator('#pncpSec [name="modal"]').select_option("8");assert page.locator("#pncpSec [data-pncp-results] table").count()==0
 page.locator("#pncpSec button[type=submit]").click();page.wait_for_function("document.querySelector('[data-pncp-status]').textContent.includes('sem cobertura')");assert "Não é um resultado zero" in page.locator("#pncpSec [data-pncp-results]").inner_text()
 page.locator('#pncpSec [name="source"]').select_option("compras");page.locator('#pncpSec [name="modal"]').select_option("6");page.locator("#pncpSec button[type=submit]").click()
 page.locator("#pncpSec [data-pncp-results] table").wait_for();assert "Compras.gov.br" in page.locator("[data-pncp-status]").inner_text();assert "Não representa necessariamente" in page.locator("[data-pncp-results]").inner_text()
 page.locator("#pncpSec [name=sphere]").select_option("E");page.locator("#pncpSec button[type=submit]").click();page.wait_for_function("document.querySelector('[data-pncp-status]').textContent.includes('0 registro(s)')");assert "1 municipal · 0 estadual" in page.locator("[data-pncp-results]").inner_text()
 choose(page,"valor",mobile)
 page.locator('#valueForm [name=amount]').fill("10,00")
 page.locator('#valueForm [name=tolerance]').select_option("0")
 page.locator('#valueForm [name=first]').select_option("2026")
 page.locator('#valueForm [name=last]').select_option("2026")
 page.locator('#valueForm button[type=submit]').click()
 page.locator("[data-value-table]").wait_for()
 assert page.locator("[data-value-table] tbody tr").count()==40
 assert "250 correspondência(s)" in page.locator("[data-value-status]").inner_text()
 with page.expect_download() as dw:page.locator("[data-value-csv]").click()
 assert len(list(csv.reader(io.StringIO(Path(dw.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==251
 first_value=page.locator('[data-value-table] tbody tr').first
 first_value.locator("[data-case-save]").click()
 first_value.get_by_text("Guardado no caso",exact=False).wait_for()
 first_value.locator("[data-case-save]").click()
 first_value.get_by_text("Este achado já está",exact=False).wait_for()
 page.locator('[data-value-table] tbody tr').first.get_by_role("button",name="Raio-X do empenho").click()
 page.locator("[data-commitment-events]").first.wait_for()
 page.locator("#commitmentViewer [data-case-save]").first.click()
 page.locator("#commitmentViewer").get_by_text("Guardado no caso",exact=False).wait_for()
 choose(page,"valor",mobile)
 page.locator('#valueForm [name=amount]').fill("2.500,00")
 page.locator('#valueForm [name=supplier]').check()
 page.locator('#valueForm button[type=submit]').click()
 page.locator('[data-value-table] tbody tr[data-value-kind="Total anual por credor"]').wait_for()
 assert page.locator("[data-value-table] tbody tr").count()==1
 with page.expect_download() as dw:page.locator("[data-value-json]").click()
 v=json.loads(Path(dw.value.path()).read_text());assert v["rows"][0]["count"]==250 and v["rows"][0]["cents"]==250000
 with page.expect_popup() as w:page.locator("[data-value-report]").click()
 report=w.value;report.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 assert "2.500,00" in report.locator("body").inner_text()
 report.get_by_role("button",name="Guardar relatório no caderno").click()
 report.get_by_text("Guardado no caso",exact=False).wait_for()
 with report.expect_download() as dp:report.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dp.value.path()).read_bytes().startswith(b"%PDF-1.4")
 report.close()
 page.locator('#valueForm [name=amount]').fill("123,00")
 page.locator('#valueForm [name=supplier]').uncheck()
 page.locator('#valueForm button[type=submit]').click()
 page.locator('[data-value-table] tbody tr[data-value-kind="Edital PNCP"]').wait_for()
 assert "EDITAL SINTÉTICO" in page.locator("[data-value-table]").inner_text()
 assert "Valor estimado" in page.locator("[data-value-table]").inner_text()
 page.locator('#valueForm [name=amount]').fill("124,00")
 assert page.locator("[data-value-table]").count()==0
 page.locator('#valueForm [name=tolerance]').select_option("1")
 page.locator('#valueForm button[type=submit]').click()
 page.locator('[data-value-table] tbody tr[data-value-kind="Edital PNCP"]').wait_for()
 page.locator('[data-value-table] tbody tr[data-value-kind="Edital PNCP"] [data-case-save]').click()
 page.locator('[data-value-table]').get_by_text("Guardado no caso",exact=False).wait_for()
 choose(page,"caderno",mobile)
 assert page.locator("[data-case-item]").count()==4
 page.get_by_text("4 achado(s) com SHA-256 conferido.",exact=True).wait_for()
 page.locator("[data-case-title]").fill("Caso de teste")
 page.locator("[data-case-notes]").fill("Verificar documentos do contrato.")
 page.locator("[data-case-notes-save]").click()
 page.locator("[data-case-review]").first.select_option("Solicitar documentos")
 page.locator("[data-case-comment]").first.fill("Verificar nota de empenho.")
 page.locator("[data-case-review-save]").first.click()
 page.get_by_text("4 achado(s) com SHA-256 conferido.",exact=True).wait_for()
 with page.expect_download() as dw:page.locator("[data-case-export]").click()
 backup=Path(dw.value.path()).read_bytes();c=json.loads(backup)
 assert c["type"]=="transparencia-sp-case" and c["case"]["title"]=="Caso de teste"
 assert c["case"]["notes"]=="Verificar documentos do contrato." and len(c["case"]["items"])==4
 assert c["case"]["items"][0]["review"]=="Solicitar documentos"
 for item in c["case"]["items"]:
  assert hashlib.sha256(json.dumps(item["payload"],ensure_ascii=False,separators=(",",":")).encode()).hexdigest()==item["sha256"]
 with page.expect_popup() as wp:page.locator("[data-case-report]").click()
 report=wp.value;report.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 assert "Caso de teste" in report.locator("body").inner_text()
 assert "Verificar documentos do contrato." in report.locator("body").inner_text()
 with report.expect_download() as dp:report.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dp.value.path()).read_bytes().startswith(b"%PDF-1.4")
 report.close()
 c["case"]["items"][0]["payload"]["title"]="Alterado"
 page.locator("[data-case-import]").set_input_files({"name":"alterado.json","mimeType":"application/json","buffer":json.dumps(c).encode()})
 page.get_by_text("Importação recusada:",exact=False).wait_for()
 assert page.locator("#caseSelect option").count()==1
 page.locator("[data-case-import]").set_input_files({"name":"copia.json","mimeType":"application/json","buffer":backup})
 page.get_by_text("Cópia importada e hashes verificados.",exact=True).wait_for()
 assert page.locator("#caseSelect option").count()==2
 page.reload()
 page.get_by_text("4 achado(s) com SHA-256 conferido.",exact=True).wait_for(timeout=120000)
 assert page.locator("[data-case-item]").count()==4
 assert page.locator("#caseSelect option").count()==2
 choose(page,"diarias",mobile)
 page.locator("#ano").select_option("2026");page.wait_for_function("new URL(location.href).searchParams.get('ano')==='2026'");page.locator("#mes").select_option("0");page.locator("#orgao").select_option("Prefeitura")
 page.locator("#q").fill("")
 page.locator("[data-diarias-table]").wait_for(timeout=15000)
 page.locator("[data-diarias-compare]").get_by_text("José Bonifácio",exact=True).first.wait_for()
 assert "Novembro" in page.locator("[data-diarias-compare]").inner_text()
 assert "Rubrica coletiva" in page.locator("[data-diarias-quality]").inner_text()
 assert "500,00" in page.locator("[data-diarias-quality]").inner_text()
 assert "DIARIAS LEI" not in page.locator("[data-diarias-rank]").inner_text()
 page.locator('[aria-label="Identificação na fonte"]').select_option("Rubrica coletiva")
 assert page.locator("[data-diarias-table] tr").count()==1
 page.locator('[aria-label="Identificação na fonte"]').select_option("")
 page.locator("[data-diarias-recurrence] summary").click()
 assert "2 grupos" not in page.locator("[data-diarias-recurrence]").inner_text()
 assert "NOROMIX TESTE" in page.locator("[data-diarias-recurrence]").inner_text()
 page.locator("[data-diarias-recurrence] button").first.click()
 assert page.locator("[data-diarias-table] tr").count()==2
 page.get_by_role("button",name="Limpar filtros locais").click()
 assert "Nº e nome coincidem" in page.locator("[data-diarias-table]").inner_text()
 page.locator("[data-diarias-table] button").first.click()
 assert "Detalhe orçamentário (OR)" in page.locator("[data-diarias-official]").inner_text()
 assert "Araçatuba" in page.locator("[data-diarias-official]").inner_text()
 assert "Notas fiscais da liquidação" in page.locator("[data-diarias-official]").inner_text()
 assert "Mesmo nome em José Bonifácio" in page.locator("[data-diarias-official]").inner_text()
 with page.expect_popup() as pw:page.get_by_role("button",name="PDF comparativo").click()
 cp=pw.value;cp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with cp.expect_download() as dw:cp.get_by_role("button",name="Baixar anexo JSON").click()
 comparison=json.loads(Path(dw.value.path()).read_text())["evidence"]["comparison"];assert comparison["months"]==11 and len(comparison["rows"])==2
 cp.close()
 with page.expect_download() as dl:page.locator("#csvBtn").click()
 assert "NOROMIX TESTE" in Path(dl.value.path()).read_text(encoding="utf-8-sig")
 choose(page,"folha",mobile)
 page.locator("[data-folha-table]").wait_for(timeout=15000)
 page.locator("[data-folha-compare-table]").wait_for(timeout=15000)
 assert page.locator("[data-folha-table] tbody tr").count()==3
 assert page.locator("[data-folha-compare-table] tbody tr").count()==2
 assert "3" in page.locator("[data-folha-official] .cards").inner_text()
 page.locator("[data-folha-coverage] summary").click()
 assert page.locator("[data-folha-coverage-table] tbody tr").count()>=2
 movement=page.locator("[data-folha-movement]")
 movement.locator("summary").click()
 movement.get_by_role("button",name="Comparar com Novembro/2026",exact=True).click()
 movement.locator("[data-folha-movement-list]").wait_for()
 assert movement.locator("[data-folha-movement-list] tbody tr").count()==2
 movement.locator("[data-folha-movement-summary] tbody tr").filter(has_text="Aumento").locator("button").click()
 assert movement.locator("[data-folha-movement-list] tbody tr").count()==1
 assert "PESSOA TESTE" in movement.locator("[data-folha-movement-list]").inner_text()
 with page.expect_download() as dl:movement.get_by_role("button",name="CSV da movimentação").click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 movement.locator("summary").click()
 page.locator("[data-folha-distribution] summary").click()
 assert page.locator("[data-folha-distribution-table] tbody tr").count()==5
 page.locator("[data-folha-intelligence] summary").click()
 page.get_by_role("button",name="Comparar remunerações",exact=True).click()
 page.locator("[data-folha-variations-table]").wait_for()
 assert page.locator("[data-folha-variations-table] tbody tr").count()==1
 assert "PESSOA TESTE" in page.locator("[data-folha-variations-table]").inner_text()
 page.get_by_role("button",name="Pesquisar coincidências de nomes",exact=True).click()
 page.locator("[data-folha-cross-table]").wait_for()
 assert page.locator("[data-folha-cross-table] tbody tr").count()==2
 page.get_by_label("Filtrar coincidências por nome",exact=True).fill("INEXISTENTE")
 assert page.locator("[data-folha-cross-table] tbody tr").count()==0
 page.get_by_label("Filtrar coincidências por nome",exact=True).fill("PESSOA")
 with page.expect_download() as dl:page.get_by_role("button",name="CSV de coincidências").click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==3
 page.locator("[data-folha-intelligence] summary").click()

 page.get_by_label("Pesquisar nome ou cargo",exact=True).fill("NOROMIX")
 assert page.locator("[data-folha-table] tbody tr").count()==2
 page.get_by_label("Valor mínimo (R$)",exact=True).fill("1000")
 assert page.locator("[data-folha-table] tbody tr").count()==1
 with page.expect_download() as dl:page.locator("#csvBtn").click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 page.locator("[data-folha-table] button").first.click()
 page.locator("[data-folha-profile]").wait_for(timeout=15000)
 assert page.locator("[data-folha-profile] tbody tr").count()==4
 page.get_by_text("Diárias municipais — coincidência por nome",exact=True).wait_for()
 page.get_by_role("button",name="Pesquisar este nome na região",exact=True).click()
 page.locator("[data-regional-table]").wait_for()
 assert page.locator("[data-regional-table] tbody tr").count()==4
 assert page.get_by_label("Período da pesquisa regional").input_value()=="all"
 page.get_by_label("Período da pesquisa regional").select_option("2026-11")
 page.get_by_label("Nome na região").fill("PESSOA TESTE")
 page.get_by_role("button",name="Pesquisar na região",exact=True).click()
 page.locator("[data-regional-table]").wait_for()
 assert page.locator("[data-regional-table] tbody tr").count()==3
 assert "Sales" in page.locator("[data-regional-table]").inner_text()
 with page.expect_download() as dl:page.get_by_role("button",name="CSV regional integral").click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==4
 with page.expect_popup() as wp:page.get_by_role("button",name="PDF / JSON regional").click()
 rp=wp.value;rp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with rp.expect_download() as dw:rp.get_by_role("button",name="Baixar anexo JSON").click()
 ev=json.loads(Path(dw.value.path()).read_text())["evidence"]
 assert len(ev["rows"])==3 and set(x["city"] for x in ev["rows"])=={"mendonca","jose-bonifacio","sales"}
 with rp.expect_download() as dw:rp.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 rp.close()
 page.get_by_label("Período da pesquisa regional").select_option("all")
 page.get_by_role("button",name="Cruzar nomes no mesmo mês",exact=True).click()
 page.locator("[data-regional-table]").wait_for()
 assert page.locator("[data-regional-table] tbody tr").count()==5
 assert page.locator("[data-regional-coverage]").inner_text().find("1/2")>=0
 page.get_by_label("Nome na região").fill("")
 page.get_by_label("Proventos regionais mínimos (R$)").fill("2000")
 page.get_by_role("button",name="Pesquisar na região",exact=True).click()
 page.locator("[data-regional-table]").wait_for()
 assert page.locator("[data-regional-table] tbody tr").count()==4
 page.locator("[data-folha-regional] > summary").click()
 # Source-specific synthetic data for the documentary dossier; do not modify the financial fixtures.
 trace_path=re.compile(r"/updates/mendonca/(manifest\.json|2026-01\.json)(?:\?.*)?$")
 def trace_route(rr):
  z=records(2026,1)
  base_row={**z["despesas"][0],"empenho":"1-2026","fornecedorId":"CPF - PESSOA FÍSICA - 11122233344","fornecedor":"NOROMIX TESTE","valor":13}
  z["despesas"]=[base_row,{**base_row,"evento":"Valor Liquidado","valor":13},{**base_row,"orgao":"CÂMARA MUNICIPAL"},{**base_row,"fornecedorId":"CNPJ - PESSOA JURÍDICA - 10558895000138"},{**base_row,"fornecedor":"OUTRA PESSOA"}]
  raw=json.dumps(z,ensure_ascii=False,separators=(",",":")).encode()
  def stat(a):return {"count":len(a),"totalCents":sum(round(x["valor"]*100) for x in a)}
  if "manifest.json" in rr.request.url:rr.fulfill(json={"schema":1,"municipio":"mendonca","months":{"2026-01":{"file":"2026-01.json","sha256":hashlib.sha256(raw).hexdigest(),"checkedAt":"2026-12-21T00:00:00Z",**{k:stat(v) for k,v in z.items()}}}})
  else:rr.fulfill(status=200,content_type="application/json",body=raw)
 page.route(trace_path,trace_route)
 page.get_by_role("button",name="Rastrear este nome nas fontes",exact=True).click()
 assert page.get_by_label("Nome completo para rastreio").input_value()=="NOROMIX TESTE"
 page.get_by_label("Município do rastreio").select_option("mendonca")
 page.get_by_role("button",name="Rastrear nome nas fontes",exact=True).click()
 page.locator("[data-trace-table]").wait_for(timeout=30000)
 assert page.locator("[data-trace-table] tbody tr").count()==8
 assert page.locator("[data-trace-table] tbody tr").filter(has_text="Nº e nome coincidem").count()==3
 assert "11122233344" not in page.locator("[data-trace-table]").inner_text()
 assert page.locator("[data-trace-coverage] tbody tr").count()==3
 page.get_by_label("Exibir fonte do rastreio").select_option("tcesp")
 assert page.locator("[data-trace-table] tbody tr").count()==2
 with page.expect_download() as dl:page.get_by_role("button",name="CSV integral do rastreio").click()
 trace_csv=Path(dl.value.path()).read_text(encoding="utf-8-sig")
 assert len(list(csv.reader(io.StringIO(trace_csv),delimiter=";")))==9 and "11122233344" not in trace_csv
 with page.expect_popup() as wp:page.get_by_role("button",name="PDF / JSON do rastreio").click()
 tp=wp.value;tp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with tp.expect_download() as dw:tp.get_by_role("button",name="Baixar anexo JSON").click()
 trace_json=Path(dw.value.path()).read_text();ev=json.loads(trace_json)["evidence"]
 assert len(ev["rows"])==8 and "11122233344" not in trace_json
 assert sum(x["candidate"] for x in ev["rows"])==3
 with tp.expect_download() as dw:tp.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 tp.close()
 page.unroute(trace_path,trace_route)
 page.locator("[data-folha-trace] > summary").click()
 with page.expect_popup() as wp:page.locator("#reportBtn").click()
 fp=wp.value;fp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with fp.expect_download() as dw:fp.get_by_role("button",name="Baixar anexo JSON").click()
 payload=json.loads(Path(dw.value.path()).read_text());assert len(payload["evidence"]["rows"])==1 and payload["evidence"]["rows"][0][0]=="NOROMIX TESTE"
 with fp.expect_download() as dw:fp.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 fp.close()
 page.get_by_role("button",name="Limpar filtros",exact=True).click()
 page.get_by_label("Competência da folha",exact=True).select_option("2026-10")
 page.locator("[data-folha-table]").wait_for(timeout=15000)
 assert "Outubro/2026" in page.locator("[data-folha-official]").inner_text()
 page.get_by_label("Município para comparar folha").select_option("sales")
 page.locator("[data-folha-compare-table]").wait_for()
 assert page.locator("[data-folha-compare-table] tbody tr").count()==1
 assert "Sales" in page.locator("[data-folha-compare-table]").inner_text()
 # Monitor uses separate synthetic month snapshots; all four criteria must be evaluated.
 monitor_path=re.compile(r"/updates/mendonca/(manifest\.json|2026-(?:08|09|10|11)\.json)(?:\?.*)?$")
 daily_path=re.compile(r"/updates/diarias/mendonca\.json$")
 def monitor_route(rr):
  data={};months={}
  for m in range(8,12):
   k=f"2026-{m:02d}";z=records(2026,m)
   a={**z["despesas"][0],"empenho":"1","fornecedor":"EMPRESA A TESTE","valor":20000 if m==11 else 1000}
   z["despesas"]=[a,{**a,"empenho":"2","fornecedorId":"CNPJ - PESSOA JURÍDICA - 10558895001100","fornecedor":"EMPRESA B TESTE","valor":5000},{**a,"valor":-100}]
   raw=json.dumps(z,ensure_ascii=False,separators=(",",":")).encode();data[k]=raw
   def stat(a):return {"count":len(a),"totalCents":sum(round(x["valor"]*100) for x in a)}
   months[k]={"file":k+".json","sha256":hashlib.sha256(raw).hexdigest(),"checkedAt":"2026-12-21T00:00:00Z",**{q:stat(v) for q,v in z.items()}}
  if "manifest.json" in rr.request.url:rr.fulfill(json={"schema":1,"municipio":"mendonca","months":months})
  else:rr.fulfill(status=200,content_type="application/json",body=data[re.search(r"2026-\d{2}",rr.request.url).group(0)])
 def monitor_daily(rr):
  source="https://transparencia.mendonca.sp.gov.br/transparencia/VersaoJson/Despesas/?ConectarExercicio=2026&Listagem=Diarias&DiaInicioPeriodo=01&MesInicialPeriodo=01&DiaFinalPeriodo=31&MesFinalPeriodo=12&Ano=2026&Empresa=1&MostraDadosConsolidado=False"
  rows=[]
  for m in range(8,12):
   for i in range(1,4 if m==11 else 2):
    rows.append({"emp":str(i),"liq":"1","order":"4","date":f"2026-{m:02d}-01","gross":1300,"cancelled":300,"name":"PESSOA TESTE","role":"CARGO TESTE","org":"0201 - GABINETE","unit":"UNIDADE TESTE","element":"DIÁRIAS - CIVIL","category":"3.3.90.14.14","quantity":"","history":True,"topics":[],"places":[]})
  rr.fulfill(json={"schema":1,"city":"mendonca","entity":"1","years":{"2026":{"source":source,"sourceSha256":"a"*64,"checkedAt":"2026-12-20T00:00:00Z","count":len(rows),"gross":sum(x["gross"] for x in rows),"cancelled":sum(x["cancelled"] for x in rows),"rows":rows}},"failures":{}})
 page.route(monitor_path,monitor_route);page.route(daily_path,monitor_daily)
 choose(page,"auditoria",mobile)
 page.get_by_label("Competência do monitor").select_option("2026-11")
 page.get_by_role("button",name="Executar monitor de padrões",exact=True).click()
 page.locator("[data-monitor-results]").wait_for(timeout=30000)
 assert page.locator("[data-monitor-results] tbody tr").count()==4
 assert page.locator("[data-monitor-evaluation] tbody tr").filter(has_text="Avaliado").count()==4
 assert page.locator("[data-monitor-coverage] tbody tr").count()==10
 page.get_by_label("Critério exibido").select_option("jump")
 page.locator("[data-monitor-results] button").click()
 assert page.locator("[data-monitor-evidence-table] tbody tr").count()==8
 with page.expect_download() as dl:page.get_by_role("button",name="CSV das evidências",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==9
 with page.expect_popup() as wp:page.get_by_role("button",name="PDF / JSON das evidências",exact=True).click()
 mp=wp.value;mp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with mp.expect_download() as dw:mp.get_by_role("button",name="Baixar anexo JSON").click()
 assert len(json.loads(Path(dw.value.path()).read_text())["evidence"]["rows"])==8
 with mp.expect_download() as dw:mp.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 mp.close()
 with page.expect_download() as dl:page.get_by_role("button",name="CSV integral do monitor",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==5
 page.unroute(monitor_path,monitor_route);page.unroute(daily_path,monitor_daily)
 choose(page,"pncp",mobile)
 page.get_by_label("Exercício da trilha contratual").select_option("2026")
 page.locator("[data-ciclo-run]").click()
 page.locator("[data-ciclo-results] tbody tr").wait_for()
 assert "1 de 1 contratos PJ" in page.locator("[data-ciclo-status]").inner_text()
 assert "Complemento documental de obras de 2026" in page.locator("[data-ciclo-status]").inner_text()
 page.locator("[data-regional-history] > summary").click()
 page.locator("[data-history-table] tbody tr").first.wait_for(timeout=30000)
 assert page.locator("[data-history-table] tbody tr").count()==17
 page.get_by_label("Buscar no histórico").fill("Pignatari")
 assert page.locator("[data-history-table] tbody tr").count()==1
 page.get_by_role("button",name="Comparar com fotografia anterior").click()
 page.locator("[data-history-diff] tbody tr").first.wait_for()
 assert page.locator("[data-history-diff] tbody tr").count()==1
 page.get_by_label("Buscar no histórico").fill("Coplan")
 page.get_by_label("Lista do histórico").select_option("contract")
 page.locator("[data-history-table] tbody tr").first.wait_for()
 page.locator("[data-history-table] tbody tr").first.get_by_role("button",name="Outras cidades").click()
 page.locator("[data-history-cross] tbody tr").first.wait_for()
 assert page.locator("[data-history-cross] tbody tr").count()==2
 with page.expect_download() as dw:page.get_by_role("button",name="CSV da fotografia").click()
 assert len(list(csv.reader(io.StringIO(Path(dw.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 page.locator("[data-regional-history] > summary").click()
 page.locator("[data-observatorio-regional] summary").first.click()
 page.locator("[data-observatorio-regional-table] tbody tr").first.wait_for(timeout=30000)
 assert "31 contratos" in page.locator("[data-observatorio-regional-status]").inner_text()
 page.get_by_label("Pesquisar observatório regional").fill("Pignatari")
 assert page.locator("[data-observatorio-regional-table] tbody tr").count()==3
 page.get_by_label("Evidência regional").select_option("documented")
 assert page.locator("[data-observatorio-regional-table] tbody tr").count()==2
 page.locator("[data-observatorio-regional-table] tbody tr").filter(has_text="Sales").get_by_role("button",name="Examinar contrato").click()
 assert "100514/2025" in page.locator("[data-observatorio-regional-details]").inner_text()
 assert "140.104,19" in page.locator("[data-observatorio-regional-details]").inner_text()
 with page.expect_popup() as pr:page.get_by_role("button",name="PDF / JSON da ficha regional",exact=True).click()
 rr=pr.value;rr.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with rr.expect_download() as dw:rr.get_by_role("button",name="Baixar anexo JSON").click()
 assert json.loads(Path(dw.value.path()).read_text())["evidence"]["record"]["city"]=="sales"
 with rr.expect_download() as dw:rr.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 rr.close()
 page.get_by_label("Pesquisar observatório regional").fill("Coplan")
 page.get_by_label("Evidência regional").select_option("regional")
 assert page.locator("[data-observatorio-regional-table] tbody tr").count()==2
 page.locator("[data-observatorio-regional-table] tbody tr").first.get_by_role("button",name="Examinar contrato").click()
 page.get_by_role("button",name="Outras cidades deste CNPJ").click()
 assert page.get_by_label("Pesquisar observatório regional").input_value()=="49681778000100"
 assert page.locator("[data-observatorio-regional-table] tbody tr").count()==2
 with page.expect_download() as dr:page.get_by_role("button",name="CSV regional",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dr.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==3
 page.get_by_label("Consulta regional").select_option("emendas")
 page.get_by_label("Pesquisar observatório regional").fill("Carlão Pignatari")
 assert page.locator("[data-observatorio-regional-table] tbody tr").count()>=3
 page.locator("[data-observatorio-regional] summary").first.click()
 page.locator("[data-rastreamento] summary").first.click()
 page.locator("[data-rastreamento-table] tbody tr").first.wait_for(timeout=30000)
 assert "32 empenhos originais" in page.locator("[data-rastreamento-status]").inner_text()
 page.get_by_label("Pesquisar rastreamento financeiro").fill("3992")
 page.locator("[data-rastreamento-table] tbody tr").filter(has_text="3992/2026").get_by_role("button",name="Abrir trilha financeira").click()
 assert "202623560001" in page.locator("[data-rastreamento-emenda]").inner_text()
 assert "2026-06-23" in page.locator("[data-rastreamento-receita-detalhe]").inner_text()
 assert "25586" in page.locator("[data-rastreamento-ordens]").inner_text()
 assert "377.303,38" in page.locator("[data-rastreamento-ordens]").inner_text()
 with page.expect_popup() as tp:page.get_by_role("button",name="PDF / JSON da trilha financeira",exact=True).click()
 tp0=tp.value;tp0.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with tp0.expect_download() as dw:tp0.get_by_role("button",name="Baixar anexo JSON").click()
 ev=json.loads(Path(dw.value.path()).read_text())["evidence"]["trace"]
 assert ev["orderTotals"]==[40224241,2493903,37730338]
 with tp0.expect_download() as dw:tp0.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 tp0.close()
 page.get_by_label("Pesquisar rastreamento financeiro").fill("")
 page.get_by_label("Filtro rastreamento financeiro").select_option("ambiguous")
 assert page.locator("[data-rastreamento-table] tbody tr").count()==1
 page.locator("[data-rastreamento-table] tbody tr button").click()
 assert "não atribuímos" in page.locator("[data-rastreamento-detail]").inner_text()
 page.locator("[data-rastreamento-cadastro] summary").click()
 page.get_by_label("Pesquisar cadastro municipal de emendas").fill("202623560001")
 assert page.locator("[data-rastreamento-cadastro-table] tbody tr").count()==2
 page.locator("[data-rastreamento] summary").first.click()
 page.locator("[data-obras] summary").first.click()
 page.locator("[data-obras-table] tbody tr").wait_for()
 page.get_by_label("Categoria de obra").select_option("building")
 assert page.locator("[data-obras-table] tbody tr").count()==0
 page.get_by_label("Categoria de obra").select_option("paving")
 assert page.locator("[data-obras-table] tbody tr").count()==1
 with page.expect_download() as dl:page.get_by_role("button",name="CSV de obras",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 page.locator("[data-obras-emendas] tbody tr button").click(timeout=30000)
 assert "R$ 100,00" in page.locator("[data-obras-emenda-fields]").inner_text()
 assert "NÃO VINCULADO" in page.locator("[data-obras-candidates]").inner_text()
 with page.expect_popup() as op:page.get_by_role("button",name="PDF / JSON da emenda estadual",exact=True).click()
 obs=op.value;obs.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with obs.expect_download() as dw:obs.get_by_role("button",name="Baixar anexo JSON").click()
 assert json.loads(Path(dw.value.path()).read_text())["evidence"]["linkage"]=="not-established"
 with obs.expect_download() as dw:obs.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 obs.close()
 page.locator("[data-obras] summary").first.click()
 page.locator("[data-ciclo-radar] summary").first.click()
 page.locator("[data-ciclo-radar-table] tbody tr").wait_for()
 assert "5%" in page.locator("[data-ciclo-radar-table]").inner_text()
 with page.expect_download() as dl:page.get_by_role("button",name="CSV do radar",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 page.get_by_label("Fotografia para comparação").select_option("version:"+ciclo_old_hash)
 page.get_by_role("button",name="Comparar fotografias",exact=True).click()
 page.locator("[data-ciclo-compare-table] tbody tr").wait_for()
 assert "1 com valores ou datas diferentes" in page.locator("[data-ciclo-history-status]").inner_text()
 with page.expect_popup() as rp:page.get_by_role("button",name="PDF / JSON da comparação",exact=True).click()
 rp0=rp.value;rp0.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with rp0.expect_download() as dw:rp0.get_by_role("button",name="Baixar anexo JSON").click()
 rm=json.loads(Path(dw.value.path()).read_text());assert rm["evidence"]["rows"][0]["aditDelta"]==500
 with rp0.expect_download() as dw:rp0.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 rp0.close()
 page.get_by_label("Pesquisar contratos municipais").fill("PAVIMENTAÇÃO")
 page.locator("[data-ciclo-results] button").click()
 assert page.locator("[data-ciclo-links] tbody tr").count()==1
 assert "R$" in page.locator("[data-ciclo-contract]").inner_text()
 page.locator("[data-ciclo-timeline] summary").click()
 page.locator("[data-ciclo-timeline-table] tbody tr").wait_for()
 assert "1 de 1 fotografias" in page.locator("[data-ciclo-timeline-status]").inner_text()
 with page.expect_download() as dl:page.get_by_role("button",name="CSV integral dos contratos").click()
 assert len(list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 # Positive original commitment with exact date and signed payments; use separate verified fixture.
 rec=records(2026,1); rec["despesas"].append({**rec["despesas"][1],"evento":"Empenhado","valor":80})
 rb=json.dumps(rec,ensure_ascii=False,separators=(",",":")).encode(); mm=manifest("mendonca")
 mm["months"]["2026-01"].update(sha256=hashlib.sha256(rb).hexdigest(),despesas={"count":len(rec["despesas"]),"totalCents":sum(round(x["valor"]*100) for x in rec["despesas"])})
 mpatt="**/updates/mendonca/manifest.json";ppatt="**/updates/mendonca/2026-01.json?sha=*"
 page.route(mpatt,lambda r:r.fulfill(json=mm)); page.route(ppatt,lambda r:r.fulfill(body=rb,content_type="application/json"))
 page.locator("[data-ciclo-tce-run]").click();page.locator("[data-ciclo-tce] tbody tr").wait_for()
 assert "1/1 vínculos conciliáveis" in page.locator("[data-ciclo-tce-status]").inner_text()
 assert "Conferido" in page.locator("[data-ciclo-tce]").inner_text()
 with page.expect_popup() as wp:page.locator("[data-ciclo-report]").click()
 cp=wp.value;cp.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with cp.expect_download() as dw:cp.get_by_role("button",name="Baixar anexo JSON").click()
 cm=json.loads(Path(dw.value.path()).read_text());assert cm["evidence"]["tcesp"]["results"][0]["group"]["paid"]==1000
 with cp.expect_download() as dw:cp.get_by_role("button",name="Baixar PDF formatado").click()
 assert Path(dw.value.path()).read_bytes().startswith(b"%PDF-1.4")
 cp.close()
 page.locator("[data-ciclo-bulk] > summary").click()
 page.locator("[data-ciclo-bulk-run]").click()
 page.locator("[data-ciclo-bulk-table] tbody tr").first.wait_for()
 assert "1/1 contratos com vínculo municipal" in page.locator("[data-ciclo-bulk-status]").inner_text()
 assert "Pagamento positivo anterior à publicação informada" in page.locator("[data-ciclo-bulk-table]").inner_text()
 page.get_by_label("Filtrar conciliação contratual").select_option("dates")
 assert page.locator("[data-ciclo-bulk-table] tbody tr").count()==1
 with page.expect_download() as dw:page.get_by_role("button",name="CSV da conciliação",exact=True).click()
 assert len(list(csv.reader(io.StringIO(Path(dw.value.path()).read_text(encoding="utf-8-sig")),delimiter=";")))==2
 with page.expect_popup() as wp:page.get_by_role("button",name="PDF / JSON da conciliação",exact=True).click()
 bulk=wp.value;bulk.get_by_text("SHA-256 (JSON):",exact=False).wait_for()
 with bulk.expect_download() as dw:bulk.get_by_role("button",name="Baixar anexo JSON").click()
 evbulk=json.loads(Path(dw.value.path()).read_text())["evidence"]
 assert evbulk["municipal"]["supplement"]["sha256"]==trace_manifest["sha256"]
 br=evbulk["results"][0]
 assert br["beforePublicationCents"]==1000 and br["matched"]==1 and len(br["beforePublication"])==1
 bulk.close();page.unroute(mpatt);page.unroute(ppatt)
 for t in ["receitas","gastos","diarias","folha","auditoria","precos","pergunte","pncp","emendas","eleitoral","qualidade","entenda"]:choose(page,t,mobile)
 page.goto(base+"/?municipio=mendonca&ano=2025#comparar");page.wait_for_function("(version)=>document.querySelector('#status').textContent.includes(version)",arg=version,timeout=120000)
 assert page.locator("#ano").input_value()=="2025"
 assert "cobertura parcial" in page.locator("#compareSec").inner_text()
 assert not errors,errors
 if mobile:assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 2")
 print("PASS", "mobile" if mobile else "desktop", "cobertura, cartões, paginação, CSV integral, CNPJ, relatório/hash, cruzamento, comparação, PNCP parcial/indisponível, busca reversa por valor, caderno privado, 17 seções")
 context.close()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN") or None,headless=True,args=["--no-sandbox"])
 try:run(browser);run(browser,True)
 finally:browser.close();server.shutdown()
