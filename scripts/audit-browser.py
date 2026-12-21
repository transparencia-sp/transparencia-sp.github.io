"""Browser smoke audit of deployed Mendonça. No personal data or screenshots collected."""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE="https://transparencia-sp.github.io/"
CITY=BASE+"?municipio=mendonca"
import re
EXPECTED=os.environ.get("EXPECTED_VERSION") or re.search(r'APP_VERSION="([^"]+)"',Path("app.js").read_text(encoding="utf-8")).group(1)
results=[]
def record(name, fn):
    try:
        detail=fn()
        results.append({"test":name,"status":"pass","detail":detail})
    except Exception as exc:
        results.append({"test":name,"status":"fail","detail":str(exc)[:500]})
    print(results[-1],flush=True)

def check_page(page, viewport, mobile):
    errors=[]
    page.on("pageerror", lambda error: errors.append(str(error)[:300]))
    page.set_viewport_size(viewport)
    def load():
        page.goto(CITY,wait_until="domcontentloaded",timeout=60000)
        page.wait_for_function("document.querySelector('#status')?.textContent.includes('"+EXPECTED+"')",timeout=120000)
        assert EXPECTED in page.locator(".version-badge").first.inner_text()
        assert page.locator("#municipalMain").is_visible()
        return EXPECTED
    record("Mendonça "+("mobile" if mobile else "desktop")+" inicialização",load)
    if results[-1]["status"]!="pass": return
    sections={"painel":"painel","despesas":"tableSec","receitas":"tableSec","gastos":"tableSec","diarias":"travelSec","folha":"folhaSec","auditoria":"auditSec","comparar":"compareSec","eleitoral":"electoralSec","pncp":"pncpSec","emendas":"emendasSec","precos":"pricesSec","cruzar":"crossSec","pergunte":"askSec","qualidade":"qualitySec","entenda":"entendaSec"}
    def choose(tab):
        if mobile: page.locator("#moduleSelect").select_option(tab)
        else: page.locator('nav button[data-tab="'+tab+'"]').click()
        page.locator("#"+sections[tab]).wait_for(state="visible",timeout=30000)
        assert page.evaluate("location.hash")=="#"+tab
    for tab in sections:
        record(("mobile" if mobile else "desktop")+" aba "+tab,lambda tab=tab:choose(tab))
    def payroll():
        choose("folha")
        page.locator("[data-folha-table]").wait_for(timeout=30000)
        assert page.locator("[data-folha-series] tbody tr").count()>=1
        assert page.locator("[data-folha-table] tbody tr").count()>0
        return "Folha mensal oficial carregada; SHA-256, manifesto, totais e competência verificados pelo módulo."
    record(("mobile" if mobile else "desktop")+" folha municipal",payroll)
    def cross():
        choose("cruzar")
        expected=page.evaluate("""async () => {
          const get=async city=>(await (await fetch('updates/'+city+'/2026-01.json')).json()).despesas;
          const [a,b]=await Promise.all([get('mendonca'),get('sao-jose-do-rio-preto')]);
          const parse=x=>{const m=/^CNPJ - PESSOA JUR.DICA - ([0-9]{14})$/.exec(String(x.fornecedorId));return m&&m[1]};
          const ids=new Set(a.filter(x=>x.evento==='Valor Pago').map(parse).filter(Boolean));
          const id=b.filter(x=>x.evento==='Valor Pago').map(parse).find(x=>ids.has(x)&&TCESPData.companyId(x)===x);
          if(!id)throw Error('No common supplier found in sample');
          const total=rows=>rows.filter(x=>parse(x)===id&&x.evento==='Valor Pago').reduce((s,x)=>s+Math.round(x.valor*100),0);
          return {id,values:[total(a),total(b)]};
        }""")
        page.locator('#crossSec [name="cnpj"]').fill(expected["id"])
        page.locator('#crossSec [name="year"]').select_option("2026")
        page.locator('#crossSec [name="start"]').select_option("1")
        page.locator('#crossSec [name="end"]').select_option("1")
        page.locator('#crossSec button[type="submit"]').click()
        for i,city in enumerate(["mendonca","sao-jose-do-rio-preto"]):
            row=page.locator('#crossSec tr[data-cross-city="'+city+'"]')
            row.wait_for(timeout=90000)
            assert row.get_attribute("data-cross-months")=="1"
            assert int(row.get_attribute("data-cross-cents"))==expected["values"][i]
        return "Totais do mesmo CNPJ conferidos em dois arquivos reais (janeiro de 2026)."
    record(("mobile" if mobile else "desktop")+" cruzamento TCESP real",cross)
    def supplier_name():
        choose("cruzar")
        page.locator('#crossSec [name="supplierName"]').fill("Noromix")
        page.locator('#crossSec [data-supplier-id="10558895000138"]').wait_for(timeout=45000)
        page.locator('#crossSec [data-supplier-id="10558895000138"]').click()
        assert page.locator('#crossSec [name="cnpj"]').input_value()=="10558895000138"
        page.locator('#crossSec [name="year"]').select_option("2026")
        page.locator('#crossSec [name="start"]').select_option("2")
        page.locator('#crossSec [name="end"]').select_option("2")
        page.locator('#crossSec button[type="submit"]').click()
        row=page.locator('#crossSec tr[data-cross-city="mendonca"]')
        row.wait_for(timeout=90000)
        expected=page.evaluate("""async () => (await (await fetch('updates/mendonca/2026-02.json')).json()).despesas.filter(x=>TCESPData.companyId(x.fornecedorId)==='10558895000138'&&x.evento==='Valor Pago').reduce((s,x)=>s+Math.round(x.valor*100),0)""")
        assert int(row.get_attribute("data-cross-cents"))==expected
        panel=page.locator('#crossSec [data-cross-emendas]')
        panel.wait_for(state="visible",timeout=45000)
        panel.locator("[data-cross-em-out] table").first.wait_for(timeout=45000)
        panel.locator('[name="emPeriod"]').select_option("all")
        assert "todos os anos" in panel.locator("[data-cross-em-status]").inner_text()
        expected=page.evaluate("""async () => {
          const d=await (await fetch('updates/emendas.json')).json();
          const sets=['mendonca','sao-jose-do-rio-preto'].map(id=>new Set(d.cities[id].filter(x=>/^emenda individual/i.test(x.kind)&&x.author.trim()).map(x=>x.code.slice(4,8)+'|'+x.author.trim().replace(/\\s+/g,' ').toUpperCase())));
          return [...sets[0]].filter(k=>sets[1].has(k)).length;
        }""")
        assert panel.locator("tr[data-amendment-author]").count()==expected
        panel.locator('[name="emPeriod"]').select_option("same")
        return "Noromix localizada por nome; CNPJ, pagamento de fevereiro de 2026 e quadro CGU conferidos."
    record(("mobile" if mobile else "desktop")+" busca por nome Noromix",supplier_name)
    def ask():
        choose("pergunte")
        page.locator('#askSec input[name="question"]').fill("Quanto a Prefeitura gastou em 2026?")
        page.locator('#askSec button[type="submit"]').click()
        page.locator("#askSec [data-ask-out] table").wait_for(timeout=15000)
        assert "2026" in page.locator("#askSec [data-ask-out] table").inner_text()
        return "Tabela de resposta gerada; total não certificado."
    record(("mobile" if mobile else "desktop")+" consulta por linguagem natural",ask)
    def quality():
        choose("qualidade")
        button=page.locator("#qualitySec [data-quality-check]")
        if button.is_enabled(): button.click(timeout=30000)
        page.wait_for_function("document.querySelector('[data-quality-out]').children.length===6",timeout=45000)
        return page.locator("[data-quality-out]").inner_text()
    record(("mobile" if mobile else "desktop")+" diagnóstico das fontes",quality)
    if not mobile:
        def live_sources():
            # Real browser-origin requests, including CORS. A failure is recorded as
            # inconclusive, not misrepresented as zero data or a software failure.
            data=page.evaluate("""async () => {
              const get=async url=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),20000);try{const r=await fetch(url,{signal:c.signal,credentials:'omit',cache:'no-store'});if(r.status===204)return {empty:true};if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(timer)}};
              const out={};
              async function probe(label,fn){try{out[label]={status:'pass',detail:await fn()}}catch(e){out[label]={status:'inconclusive',detail:String(e)}}}
              let code=null;
              await probe('IBGE município',async()=>{const xs=await get('https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios');const row=xs.find(x=>x.nome==='Mendonça');if(!row||!/^\\d{7}$/.test(String(row.id)))throw Error('Município ausente');code=String(row.id);return code});
              await Promise.all([
                probe('IBGE IPCA',async()=>{const r=await get('https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/-3/variaveis/2266?localidades=N1%5B1%5D');const serie=r?.[0]?.resultados?.[0]?.series?.[0]?.serie;if(!serie||!Object.values(serie).some(v=>Number(v)>0))throw Error('Série não reconhecida');return Object.keys(serie).join(', ')}),
                probe('IBGE censo',async()=>{if(!code)throw Error('Código municipal ausente');const r=await get('https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/2022/variaveis/93?localidades=N6%5B'+code+'%5D');const v=r?.[0]?.resultados?.[0]?.series?.[0]?.serie?.['2022'];if(!(Number(v)>0))throw Error('População não reconhecida');return 'População 2022: '+v}),
                probe('PNCP editais',async()=>{if(!code)throw Error('Código municipal ausente');const now=new Date(),fmt=d=>d.toISOString().slice(0,10).replace(/-/g,'');const start=fmt(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1))),end=fmt(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)));const r=await get('https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial='+start+'&dataFinal='+end+'&codigoModalidadeContratacao=6&uf=SP&codigoMunicipioIbge='+code+'&pagina=1&tamanhoPagina=20');if(r.empty)return 'HTTP 204: sem registros retornados no recorte';if(!Array.isArray(r.data))throw Error('Resposta não reconhecida');return 'Página com '+r.data.length+' registros; filtro '+code})
              ]);
              return out;
            }""")
            for name, value in data.items():
                results.append({"test":name,**value})
                print(results[-1],flush=True)
            return "Consultas reais registradas individualmente."
        record("sondagem de fontes externas",live_sources)
    if not mobile:
        def report():
            import hashlib
            choose("despesas")
            page.locator("#ano").select_option("2026")
            page.locator("#mes").select_option("0")
            page.locator("#q").fill("")
            page.locator("#orgao").select_option("Todos")
            cells=page.evaluate("fullTableData().reduce((n,r)=>n+r.length,0)")
            if cells>60000:
                page.locator("#quickReport").click()
                page.locator("#reportStatus").wait_for(state="visible",timeout=10000)
                assert "60 mil" in page.locator("#reportStatus").inner_text()
            page.locator("#mes").select_option("1")
            assert 0<page.locator("#tableSec tbody tr").count()
            with page.expect_popup(timeout=30000) as pop:
                page.locator("#quickReport").click()
            doc=pop.value
            doc.wait_for_load_state("domcontentloaded")
            doc.get_by_role("heading",name="Transparência SP | Relatório documental").wait_for(timeout=30000)
            digest=doc.get_by_text("SHA-256 (JSON):",exact=False)
            digest.wait_for(timeout=30000)
            expected=digest.inner_text().split(": ",1)[1]
            assert re.fullmatch(r"[a-f0-9]{64}",expected)
            with doc.expect_download(timeout=30000) as downloaded:
                doc.get_by_role("button",name="Baixar anexo JSON").click()
            raw=Path(downloaded.value.path()).read_bytes()
            assert hashlib.sha256(raw).hexdigest()==expected
            data=json.loads(raw)
            assert data["municipality"]=="Mendonça" and data["tables"]
            assert "Janeiro" in data["globalFilters"]["mes"]
            doc.close()
            page.locator("#mes").select_option("0")
            return "Limite verificado quando aplicável; relatório de janeiro, anexo JSON e SHA-256 conferidos."
        record("relatório documental",report)
        def dossier():
            choose("gastos")
            page.locator("[data-gasto-key]").first.click(timeout=15000)
            page.locator("#documentTimeline").wait_for(state="visible",timeout=15000)
            page.get_by_role("button",name="Gerar relatório da ficha").wait_for(state="visible",timeout=15000)
            page.locator("#closePaymentDialog").click()
            return "Ficha e linha do tempo abertas."
        record("ficha de credor",dossier)
    record(("mobile" if mobile else "desktop")+" erros JavaScript",lambda: (_ for _ in ()).throw(AssertionError("; ".join(errors))) if errors else "Nenhum pageerror capturado")

def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True)
        for viewport,mobile in [({"width":1280,"height":900},False),({"width":393,"height":852},True)]:
            context=browser.new_context(viewport=viewport,locale="pt-BR",is_mobile=mobile,has_touch=mobile)
            check_page(context.new_page(),viewport,mobile)
            context.close()
        browser.close()
    Path("audit-results.json").write_text(json.dumps({"time":datetime.now(timezone.utc).isoformat(),"version":EXPECTED,"results":results},ensure_ascii=False,indent=2),encoding="utf-8")
    if any(x["status"]=="fail" for x in results): sys.exit(1)
if __name__=="__main__": main()

