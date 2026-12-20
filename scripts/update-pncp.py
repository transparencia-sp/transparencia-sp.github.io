"""Validated quarterly snapshots from the public PNCP consultation API.
No credentials, no personal supplier fields, no guessed municipal CNPJs. Corporate suppliers only.
A failed or incomplete extraction never replaces a previously validated one.
"""
import ssl, calendar, datetime as dt, json, math, os, pathlib, re, sys, time, urllib.parse, urllib.request
from zoneinfo import ZoneInfo

ROOT=pathlib.Path(__file__).resolve().parent.parent
DEST=ROOT/"updates"/"pncp"
API="https://pncp.gov.br/api/consulta/v1/"
MODS=("6","8","9")
PAGE_SIZE=100
MAX_ROWS=5000
BUDGET=240
REQUEST_TIMEOUT=15

def utc(): return dt.datetime.now(dt.timezone.utc).isoformat()
def iso(v):
    if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T.*)?",v):raise ValueError("data ausente ou inválida")
    return dt.date.fromisoformat(v[:10]).isoformat()
def string(v):return v if isinstance(v,str) else ""
def clean_money(v):
    if type(v) not in (int,float) or not math.isfinite(v):return None
    return v

def normalized(row,kind,selector,start,end):
    org=row.get("orgaoEntidade") or {}
    unit=row.get("unidadeOrgao") or {}
    id=string(row.get("numeroControlePNCP") or row.get("numeroControle"))
    cnpj=string(org.get("cnpj"));date=iso(row.get("dataPublicacaoPncp"))
    typ="1" if kind=="editais" else "2"
    if not re.fullmatch(r"\d{14}-"+typ+r"-\d{1,6}/\d{4}",id) or not re.fullmatch(r"\d{14}",cnpj) or not id.startswith(cnpj+"-") or not start<=date<=end:raise ValueError("identificador, órgão ou data fora do recorte")
    if kind=="editais":
        code,mod=selector.split(":")
        if str(unit.get("codigoIbge",unit.get("municipioId","")))!=code or str(row.get("modalidadeId"))!=mod:raise ValueError("município ou modalidade divergente")
    elif cnpj!=selector:raise ValueError("CNPJ divergente")
    result={"numeroControlePNCP":id,"orgaoEntidade":{"cnpj":cnpj,"razaoSocial":string(org.get("razaoSocial")),"esferaId":string(org.get("esferaId"))},"dataPublicacaoPncp":date}
    if kind=="editais":
        result.update(unidadeOrgao={"codigoIbge":code},modalidadeId=int(mod),modalidadeNome=string(row.get("modalidadeNome")),situacaoCompraNome=string(row.get("situacaoCompraNome")),objetoCompra=string(row.get("objetoCompra")),valorTotalEstimado=clean_money(row.get("valorTotalEstimado")))
    else:
        result.update(objetoContrato=string(row.get("objetoContrato")),valorGlobal=clean_money(row.get("valorGlobal")),tipoContrato={"nome":string((row.get("tipoContrato") or {}).get("nome"))},dataVigenciaInicio=string(row.get("dataVigenciaInicio")),dataVigenciaFim=string(row.get("dataVigenciaFim")))
        supplier=string(row.get("niFornecedor"))
        if row.get("tipoPessoaFornecedor")=="PJ" and re.fullmatch(r"\d{14}",supplier):
            result.update(fornecedorCnpj=supplier,fornecedorNome=string(row.get("nomeRazaoSocialFornecedor")))
    return result

def api_get(kind,selector,start,end,page):
    params={"dataInicial":start.replace("-",""),"dataFinal":end.replace("-",""),"pagina":page,"tamanhoPagina":PAGE_SIZE}
    if kind=="editais":
        code,mod=selector.split(":");params.update(uf="SP",codigoMunicipioIbge=code,codigoModalidadeContratacao=mod)
    else:params["cnpjOrgao"]=selector
    url=API+("contratacoes/publicacao" if kind=="editais" else "contratos")+"?"+urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Transparencia-SP/1.8 (consulta de dados públicos)"}),timeout=REQUEST_TIMEOUT) as r:
        if r.status==204:return None
        return json.load(r)

COMPRAS_API="https://dadosabertos.compras.gov.br/modulo-contratacoes/1_consultarContratacoes_PNCP_14133"
COMP_MOD={"6":5,"8":6,"9":7}
def compras_get(kind,selector,start,end,page):
    if kind!="editais":raise ValueError("Compras.gov.br: consulta limitada a editais")
    code,mod=selector.split(":")
    query={"dataPublicacaoPncpInicial":start,"dataPublicacaoPncpFinal":end,"codigoModalidade":COMP_MOD[mod],"unidadeOrgaoCodigoIbge":code,"unidadeOrgaoUfSigla":"SP","pagina":page,"tamanhoPagina":PAGE_SIZE}
    url=COMPRAS_API+"?"+urllib.parse.urlencode(query)
    with urllib.request.urlopen(urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Transparencia-SP/1.8 (consulta de dados públicos)"}),timeout=REQUEST_TIMEOUT) as r:
        if r.status==204:return None
        raw=json.load(r)
    if not isinstance(raw.get("resultado"),list):raise ValueError("Compras.gov.br: formato de resposta não reconhecido")
    rows=[]
    for r in raw["resultado"]:
        if str(r.get("codigoModalidade"))!=str(COMP_MOD[mod]):raise ValueError("modalidade Compras.gov.br divergente")
        rows.append({"numeroControlePNCP":r.get("numeroControlePNCP"),"orgaoEntidade":{"cnpj":r.get("orgaoEntidadeCnpj"),"razaoSocial":r.get("orgaoEntidadeRazaoSocial"),"esferaId":r.get("orgaoEntidadeEsferaId")},"unidadeOrgao":{"codigoIbge":r.get("unidadeOrgaoCodigoIbge")},"modalidadeId":r.get("modalidadeIdPncp"),"modalidadeNome":r.get("modalidadeNome"),"situacaoCompraNome":"Excluída na fonte" if r.get("contratacaoExcluida") is True else r.get("situacaoCompraNomePncp"),"objetoCompra":r.get("objetoCompra"),"valorTotalEstimado":r.get("valorTotalEstimado"),"dataPublicacaoPncp":r.get("dataPublicacaoPncp")})
    return {"totalRegistros":raw.get("totalRegistros"),"totalPaginas":raw.get("totalPaginas"),"data":rows}


def extract(kind,selector,start,end,get=api_get,deadline=float("inf"),source="pncp"):
    rows=[];ids=set();page=1;expected=None
    while True:
        if time.monotonic()>deadline:raise TimeoutError("limite de execução")
        data=get(kind,selector,start,end,page)
        if data is None:
            if page!=1:raise ValueError("página intermediária vazia")
            break
        n,pages=data.get("totalRegistros"),data.get("totalPaginas")
        if type(n)!=int or type(pages)!=int or not 0<=n<=MAX_ROWS or not 0<=pages<=math.ceil(MAX_ROWS/PAGE_SIZE) or not isinstance(data.get("data"),list):raise ValueError("paginação inválida/excede limite")
        if expected is None:expected=(n,pages)
        if expected!=(n,pages):raise ValueError("total mudou durante a paginação")
        if n==0:
            if data["data"] or page!=1 or pages>1:raise ValueError("resposta vazia incoerente")
            break
        if pages<1 or not data["data"]:raise ValueError("página incompleta")
        for raw in data["data"]:
            # Compras.gov.br code 5 may also return presencial PNCP 7.
            # Validate all returned records before excluding the known other modality.
            effective=selector
            if source=="compras" and selector.endswith(":6") and str(raw.get("modalidadeId"))=="7":effective=selector[:-1]+"7"
            r=normalized(raw,kind,effective,start,end)
            if r["numeroControlePNCP"] in ids:raise ValueError("registro repetido em páginas")
            ids.add(r["numeroControlePNCP"]);rows.append(r)
        if page>=pages:
            if len(rows)!=n:raise ValueError(f"contagem divergente: {len(rows)}/{n}")
            break
        page+=1
        time.sleep(.12)
    returned=len(rows)
    if source=="compras":rows=[r for r in rows if str(r["modalidadeId"])==selector.split(":")[1]]
    return {"kind":kind,"selector":selector,"start":start,"end":end,"source":source,"extractedAt":utc(),"count":len(rows),"sourceCount":returned,"rows":sorted(rows,key=lambda x:(x["dataPublicacaoPncp"],x["numeroControlePNCP"]),reverse=True)}

def quarter(today,offset):
    num=today.year*4+(today.month-1)//3-offset;y,q=divmod(num,4);m=q*3+1
    start=dt.date(y,m,1);last=dt.date(y,m+2,calendar.monthrange(y,m+2)[1])
    return start.isoformat(),min(last,today).isoformat()

def atomic(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8");os.replace(tmp,path)
def open_city(city,code):
    p=DEST/(city+".json")
    if p.exists():
        d=json.loads(p.read_text())
        if d.get("schema")!=1 or d.get("city")!=city or d.get("code")!=code or not isinstance(d.get("partitions"),dict):raise ValueError("base anterior incompatível; preservada")
        return d
    return {"schema":1,"city":city,"code":code,"partitions":{},"orgs":{},"failures":{}}
def municipal_org(row):
    o=row["orgaoEntidade"];name=o["razaoSocial"].upper()
    return o["esferaId"]=="M" or bool(re.search(r"\b(MUNICIPIO DE|MUNICÍPIO DE|PREFEITURA MUNICIPAL|CAMARA MUNICIPAL|CÂMARA MUNICIPAL)\b",name))
def main(source="pncp"):
    global DEST
    if source=="compras":DEST=ROOT/"updates"/"compras-pncp"
    cities=json.loads((ROOT/"municipios.js").read_text().strip().removeprefix("window.TCESP_CITIES=").removesuffix(";"))
    ibge=json.loads((ROOT/"updates"/"ibge.json").read_text())
    today=dt.datetime.now(ZoneInfo("America/Sao_Paulo")).date();deadline=time.monotonic()+BUDGET
    states={};requests=0;errors=0;consecutive=0;success=0
    for c in cities:
        id=c["id"];code=str(ibge.get("cities",{}).get(id,{}).get("code",""))
        if re.fullmatch(r"\d{7}",code):
            try:states[id]=open_city(id,code)
            except Exception as e:print(f"{id}: {e}",flush=True);errors+=1
    if not states:raise RuntimeError("sem códigos IBGE validados")
    # Interleave municipalities, so all receive recent coverage before historical backfill.
    def update(d,kind,selector,start,end):
        nonlocal requests,errors,consecutive,success
        if time.monotonic()>deadline or consecutive>=6:return False
        key=f"{kind}|{selector}|{start}";old=d["partitions"].get(key)
        if old and old.get("end")==end:
            age=(dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(old["extractedAt"])).total_seconds()
            if age<(18*3600 if end==today.isoformat() else 7*86400):return True
        requests+=1
        try:
            fresh=extract(kind,selector,start,end,get=compras_get if source=="compras" else api_get,deadline=deadline,source=source)
            d["partitions"][key]=fresh;d["failures"].pop(key,None);success+=1;consecutive=0
            if kind=="editais":
                for r in fresh["rows"]:
                    o=r["orgaoEntidade"]
                    if municipal_org(r):d["orgs"][o["cnpj"]]=o["razaoSocial"]
            print(f"OK {d['city']} {kind} {selector} {start} a {end}: {fresh['count']}",flush=True)
        except Exception as e:
            errors+=1;consecutive+=1
            if isinstance(getattr(e,"reason",None),ssl.SSLCertVerificationError):consecutive=6
            d["failures"][key]={"kind":kind,"selector":selector,"start":start,"end":end,"attemptedAt":utc(),"reason":str(e)[:250]}
            print(f"FALHA {d['city']} {kind} {selector} {start}: {str(e)[:220]}",flush=True)
        d["source"]=source;d["checkedAt"]=utc();atomic(DEST/(d["city"]+".json"),d)
        time.sleep(.16);return True
    # Recent quarter, then previous one. Contracts use discovered municipal bodies only.
    for offset in (0,1):
        start,end=quarter(today,offset)
        for mod in MODS:
            for d in states.values():
                if not update(d,"editais",d["code"]+":"+mod,start,end):break
        for d in states.values():
            if source=="compras":continue
            for org in sorted(d["orgs"],key=lambda x:(not any(t in d["orgs"][x].upper() for t in ("PREFEITURA","MUNICIPIO","MUNICÍPIO","CAMARA","CÂMARA")),x))[:6]:
                if not update(d,"contratos",org,start,end):break
    # One additional historical quarter per run, as budget permits.
    for d in states.values():
        for offset in range(2,9):
            start,end=quarter(today,offset)
            if all(f"editais|{d['code']}:{m}|{start}" in d["partitions"] for m in MODS):continue
            for mod in MODS:
                if not update(d,"editais",d["code"]+":"+mod,start,end):break
            for org in (sorted(d["orgs"])[:6] if source=="pncp" else []):
                if not update(d,"contratos",org,start,end):break
            break
    for d in states.values():
        if not (DEST/(d["city"]+".json")).exists():
            d["source"]=source;d["checkedAt"]=utc();atomic(DEST/(d["city"]+".json"),d)
    print(f"{source}: {success} partições extraídas, {errors} falhas, {requests} tentativas; dados anteriores preservados.",flush=True)
    if errors or not requests and not any(d["partitions"] for d in states.values()):sys.exit(1)

def self_test():
    r={"numeroControlePNCP":"10558895000138-1-1/2026","orgaoEntidade":{"cnpj":"10558895000138","razaoSocial":"MUNICIPIO DE TESTE","esferaId":"M"},"unidadeOrgao":{"codigoIbge":"3529500"},"modalidadeId":6,"dataPublicacaoPncp":"2026-10-10T00:00:00","valorTotalEstimado":12.34}
    args=("editais","3529500:6","2026-10-01","2026-12-31")
    assert extract(*args,get=lambda *a:None)["count"]==0
    assert extract(*args,get=lambda *a:{"data":[r],"totalRegistros":1,"totalPaginas":1})["count"]==1
    for bad in (dict(r,modalidadeId=8),dict(r,dataPublicacaoPncp="2026-09-01"),dict(r,numeroControlePNCP="bad")):
        try:extract(*args,get=lambda *a:{"data":[bad],"totalRegistros":1,"totalPaginas":1})
        except ValueError:pass
        else:raise AssertionError("registro inválido aceito")
    try:extract(*args,get=lambda *a:{"data":[r],"totalRegistros":2,"totalPaginas":1})
    except ValueError:pass
    else:raise AssertionError("contagem divergente aceita")
    assert quarter(dt.date(2026,12,20),1)==("2026-07-01","2026-09-30")
    presencial=dict(r,modalidadeId=7,numeroControlePNCP="10558895000138-1-2/2026")
    q=extract(*args,get=lambda *a:{"data":[r,presencial],"totalRegistros":2,"totalPaginas":1},source="compras")
    assert q["count"]==1 and q["sourceCount"]==2 and q["source"]=="compras"
    contract=dict(r,numeroControlePNCP="10558895000138-2-1/2026",tipoPessoaFornecedor="PJ",niFornecedor="11222333000181")
    args=("contratos","10558895000138","2026-10-01","2026-12-31")
    assert normalized(contract,*args)["fornecedorCnpj"]=="11222333000181"
    assert "fornecedorCnpj" not in normalized(dict(contract,tipoPessoaFornecedor="PF"),*args)
    print("PNCP self-test OK")
if __name__=="__main__":
    self_test() if "--self-test" in sys.argv else main("compras" if "--compras" in sys.argv else "pncp")
