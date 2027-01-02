"""Exercise the real published register, local only; no external requests."""
import os,json,hashlib
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
os.chdir(root)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(("127.0.0.1",0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_address[1]}"
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN") or None,args=["--no-sandbox"])
 for width in (1360,390):
  ctx=browser.new_context(viewport={"width":width,"height":900},accept_downloads=True)
  ctx.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
  page=ctx.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
  page.goto(base+"/?municipio=mendonca&ano=2026#emendas")
  status=page.locator("[data-convenios-status]")
  status.wait_for(timeout=30000)
  page.wait_for_function("document.querySelector('[data-convenios-status]').textContent.includes('1 de 1')")
  a=page.locator('[data-convenio-id="7AAGBX"]')
  a.wait_for(state="visible")
  rendered=" ".join(a.inner_text().split())
  assert "R$ 450.000,00" in rendered and "R$ 450.500,00" in rendered,rendered
  assert "R$ 0,00" in rendered and "18/12/2026" in rendered,rendered
  assert a.locator("[data-convenios-contracts] tbody tr").count()==3 and a.inner_text().count("Não verificado")==3
  assert a.locator('a[href="https://portaldatransparencia.gov.br/convenios/7AAGBX"]').count()==1
  q=page.get_by_role("searchbox",name="Pesquisar convênios federais")
  q.fill("7AAFFH");assert "0 de 1" in status.inner_text()
  q.fill("SPC");assert "1 de 1" in status.inner_text()
  q.fill("24.494.845/0001-49");assert "1 de 1" in status.inner_text()
  q.fill("")
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),f"horizontal overflow at {width}px"
  if width==1360:
   with page.expect_download() as dw:page.get_by_role("button",name="Baixar registro documental (JSON)").click()
   artifact=json.loads(Path(dw.value.path()).read_text())
   assert artifact["sha256"]==hashlib.sha256((root/"updates/convenios/mendonca.json").read_bytes()).hexdigest()
   with page.expect_popup() as pop:a.get_by_role("button",name="Gerar PDF / JSON deste convênio",exact=True).click()
   report=pop.value;report.get_by_role("button",name="Baixar anexo JSON").wait_for()
   assert "18/12/2026" in report.locator("body").inner_text()
   with report.expect_download() as dp:report.get_by_role("button",name="Baixar PDF formatado").click()
   assert Path(dp.value.path()).read_bytes().startswith(b"%PDF")
   report.close()
  page.screenshot(path=f"/tmp/convenios-{width}.png",full_page=True)
  assert not errors,errors
  ctx.close()
 ctx=browser.new_context();ctx.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base) else r.abort());page=ctx.new_page()
 page.goto(base+"/?municipio=sales&ano=2026#emendas")
 page.wait_for_function("document.querySelector('[data-convenios-status]')?.textContent.includes('não coberto')")
 assert page.locator("[data-convenios-contracts]").count()==0
 ctx.close()
 ctx=browser.new_context()
 def corrupt(r):
  if "/updates/convenios/mendonca.json" in r.request.url:r.fulfill(content_type="application/json",body=b"{}")
  elif r.request.url.startswith(base):r.continue_()
  else:r.abort()
 ctx.route("**/*",corrupt);page=ctx.new_page();page.goto(base+"/?municipio=mendonca&ano=2026#emendas")
 page.wait_for_function("document.querySelector('[data-convenios-status]')?.textContent.includes('SHA-256 divergente')")
 assert page.locator("[data-convenio-id]").count()==0
 ctx.close()
 # Test a synthetic accounting publication and blocked/mismatching months.
 # No synthetic payment is written to the repository's public data.
 def pack(m):
  common={"ano":2026,"mesNum":m,"mes":"Setembro" if m==9 else "Outubro","orgao":"PREFEITURA MUNICIPAL DE MENDONÇA"}
  creditor={**common,"fornecedor":"MINEIRINHO PRODUCOES LTDA","fornecedorId":"CNPJ - PESSOA JURÍDICA - 24494845000149","empenho":"5269-2026","data":"28/09/2026"}
  d=[{**creditor,"evento":"Empenhado","valor":200000},{**creditor,"evento":"Valor Pago","valor":30000},{**creditor,"orgao":"CÂMARA DE MENDONÇA","evento":"Valor Pago","valor":10000}]
  r=[{**common,"valor":1000,"fonte":"RECURSOS PRÓPRIOS","aplicacao":"GERAL","alinea":"Receita","subalinea":"Receita"}]
  raw=json.dumps({"ano":2026,"mesNum":m,"despesas":d,"receitas":r},ensure_ascii=False).encode()
  return raw,{"file":f"2026-{m:02d}.json","sha256":hashlib.sha256(raw).hexdigest(),"despesas":{"count":len(d),"totalCents":sum(x["valor"]*100 for x in d)},"receitas":{"count":len(r),"totalCents":sum(x["valor"]*100 for x in r)}}
 raw9,m9=pack(9);raw10,m10=pack(10)
 fixture=json.dumps({"schema":1,"municipio":"mendonca","months":{"2026-09":m9,"2026-10":m10}}).encode()
 for width in (1360,390):
  ctx=browser.new_context(viewport={"width":width,"height":900},accept_downloads=True)
  def accounting_route(r):
   path=r.request.url.split("?")[0]
   if path==base+"/updates/mendonca/manifest.json":r.fulfill(content_type="application/json",body=fixture)
   elif path==base+"/updates/mendonca/2026-09.json":r.fulfill(content_type="application/json",body=raw9)
   elif path==base+"/updates/mendonca/2026-10.json":r.fulfill(content_type="application/json",body=b"{}")
   elif r.request.url.startswith(base):r.continue_()
   else:r.abort()
  ctx.route("**/*",accounting_route)
  page=ctx.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
  page.goto(base+"/?municipio=mendonca&ano=2026#emendas")
  a=page.locator('[data-convenio-id="7AAGBX"]');a.wait_for(state="visible",timeout=30000)
  assert "5269-2026" in a.locator("[data-convenio-accounting-refs]").inner_text()
  assert a.locator("[data-convenio-accounting-refs] tbody tr").count()==5
  assert a.locator('a[href="https://transparencia.tce.sp.gov.br/despesas-fornecedor/detalhe/709019874"]').count()==1
  page.get_by_role("button",name="Rastrear despesas TCESP",exact=True).click()
  page.wait_for_function("document.querySelector('[data-convenio-accounting-status]')?.textContent.includes('1/4 competências verificadas')",timeout=30000)
  out=a.locator("[data-convenio-accounting-out]");rendered=" ".join(out.inner_text().split())
  assert "R$ 30.000,00" in rendered and "R$ 200.000,00" in rendered
  assert "R$ 40.000,00" not in rendered
  assert "2026-10" in rendered and "2026-11" in rendered and "2026-12" in rendered
  out.get_by_text("Fontes e cobertura das competências",exact=True).click()
  assert "SHA-256 divergente" in out.inner_text()
  with page.expect_download() as dw:out.get_by_role("button",name="Baixar rastreio TCESP (JSON)").click()
  data=json.loads(Path(dw.value.path()).read_text())
  assert data["covered"]==["2026-09"] and data["missing"]==["2026-10","2026-11","2026-12"]
  assert data["scope"]=="triagem-contabil-por-cnpj-sem-vinculo-automatico"
  assert data["candidates"][1]["totals"]["values"]["Valor Pago"]==3000000
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),f"accounting horizontal overflow at {width}px"
  assert not errors,errors
  ctx.close()
 browser.close()
print("OK: desktop/mobile, busca, dados, JSON, PDF, município sem cobertura e hash divergente")
