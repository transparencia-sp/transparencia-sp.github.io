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
  assert a.locator("tbody tr").count()==3 and a.inner_text().count("Não verificado")==3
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
 ctx.close();browser.close()
print("OK: desktop/mobile, busca, dados, JSON, PDF, município sem cobertura e hash divergente")
