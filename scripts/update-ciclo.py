"""Mendonça municipal public contract and commitment references, projected fields only."""
import argparse, concurrent.futures as cf, datetime as dt, hashlib, json, re, time, urllib.parse, urllib.request
from pathlib import Path
from decimal import Decimal
from zoneinfo import ZoneInfo

BASE="https://transparencia.mendonca.sp.gov.br/transparencia"
OUT=Path(__file__).resolve().parents[1]/"updates"/"ciclo"/"mendonca"
ENTITY="1"
AMOUNTS=("VALCON","ADITADO","EMPENHADOANT","EMPENHADO","LIQUIDADOANT","LIQUIDADO","SALDOEMPENHAR","SALDOLIQUIDAR")
def now():return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
def canonical(obj):return (json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
def sha(raw):return hashlib.sha256(raw).hexdigest()
def write(path,obj):
    raw=canonical(obj);path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix(".tmp");tmp.write_bytes(raw);tmp.replace(path);return sha(raw)
def url(kind,y,**extra):
    route="LicitacoesEContratos" if kind=="Contratos" else "Despesas"
    p=dict(ConectarExercicio=y,Listagem=kind,Empresa=ENTITY,**extra)
    return BASE+"/VersaoJson/"+route+"/?"+urllib.parse.urlencode(p)
def contract_url(y):return url("Contratos",y,Ano=y,MostraDadosConsolidado="False",ContratosApenasPublicados="False")
def general_url(y):return url("DespesasGerais",y,Ano=y,DiaInicioPeriodo="01",MesInicialPeriodo="01",DiaFinalPeriodo="31",MesFinalPeriodo="12",MostrarFornecedor="True",MostraDadosConsolidado="False",UFParaFiltroCOVID="",MostrarCNPJFornecedor="True",ApenasIDEmpenho="False")
def detail_url(y,num,typ):return url("DetalhesEmpenhoPorNumeroEmpenho",y,intNumeroEmpenho=num,strTipoEmpenho=typ,MostrarFornecedor="True")
def get(u,timeout=25):
    with urllib.request.urlopen(urllib.request.Request(u,headers={"Accept":"application/json","User-Agent":"Transparencia-SP (dados abertos)"}),timeout=timeout) as r:
        if urllib.parse.urlparse(r.geturl()).hostname!=urllib.parse.urlparse(u).hostname:raise ValueError("redirecionamento")
        raw=r.read(50_000_001)
    if len(raw)>50_000_000:raise ValueError("resposta excessiva")
    data=json.loads(raw.decode("utf-8-sig"))
    if not isinstance(data,list) or not data or any(not isinstance(x,dict) for x in data):raise ValueError("lista vazia/incompatível")
    return data,sha(raw)
def cnpj(v):
    s=str(v or "").strip()
    if not re.fullmatch(r"\d{14}|\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}",s):return ""
    s=re.sub(r"\D","",s)
    if len(set(s))==1:return ""
    def digit(p,w):
        n=sum(int(a)*b for a,b in zip(p,w))%11
        return str(0 if n<2 else 11-n)
    return s if digit(s[:12],[5,4,3,2,9,8,7,6,5,4,3,2])==s[12] and digit(s[:13],[6,5,4,3,2,9,8,7,6,5,4,3,2])==s[13] else ""
def label(s,limit=300):
    s=" ".join(str(s or "").split())
    s=re.sub(r"(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11,})(?!\d)","[identificação omitida]",s)
    return s[:limit]
def date(s):
    s=str(s or "").strip()
    if not s:return ""
    try:return dt.datetime.strptime(s[:10],"%d/%m/%Y").date().isoformat()
    except ValueError:return "" # keep unavailable, not inferred
def money(v):
    if v is None or str(v).strip()=="":return None
    s=str(v).strip()
    if not re.fullmatch(r"-?\d+(?:,\d{1,12})?",s):raise ValueError("valor inválido")
    n=Decimal(s.replace(",","."))*100
    rounded=round(n)
    if abs(n-rounded)>Decimal("0.0001") or abs(rounded)>9_000_000_000_000:raise ValueError("centavos inválidos")
    return int(rounded)
def contracts(raw,y):
    seen=set();out=[];rejected=0
    for x in raw:
        if str(x.get("EMPRESA"))!=ENTITY or not re.fullmatch(r"PREFEITURA MUNICIPAL DE MENDON[CÇ]A",str(x.get("ENTIDADE","")).strip(),re.I) or not {"CODIGO","ANO","INSMF","VALCON","ADITADO","EMPENHADO","LIQUIDADO"}.issubset(x):raise ValueError("entidade/esquema divergente")
        cid=cnpj(x["INSMF"])
        if not cid:rejected+=1;continue
        code=label(x["CODIGO"],40);year=int(x["ANO"])
        if not re.fullmatch(r"\d{1,8}/\d{2,4}",code) or not 1900<=year<=y:raise ValueError("identificação contratual inválida")
        k=(code,cid)
        if k in seen:raise ValueError("contrato repetido")
        seen.add(k)
        out.append(dict(code=code,contractYear=year,cnpj=cid,name=label(x.get("FORNECEDOR"),180),number=label(x.get("CONTRATONUM"),60),process=label(x.get("PROCLIC"),60),modality=label(x.get("LICIT") or x.get("MODALI"),100),object=label(x.get("OBJETO_COMPLETO") or x.get("OBJETO"),500),signed=date(x.get("DTASSI")),published=date(x.get("DTPUBL")),start=date(x.get("VIGENI")),originalEnd=date(x.get("VIGENF")),end=date(x.get("VENCIMENTO_ATUAL")),cancelled=date(x.get("DTANULA")),closed=date(x.get("DTENCERRAMENTO")),amounts=[money(x.get(k)) for k in AMOUNTS]))
    return out,rejected
def candidates(raw,contracts_,y):
    ids={x["cnpj"] for x in contracts_};out={}
    for x in raw:
        if str(x.get("EMPRESA"))!=ENTITY or "CODIGO" not in x or "TPEM" not in x or "CPFFORMATADO" not in x:raise ValueError("lista de empenhos divergente")
        cid=cnpj(x["CPFFORMATADO"]);num=str(x["CODIGO"]).strip();typ=str(x["TPEM"]).strip()
        if cid not in ids or typ not in ("OR","GL","ES") or not re.fullmatch(r"\d{1,9}",num):continue
        if not date(x.get("DATAE")).startswith(str(y)+"-"):continue
        value=max(abs(money(x.get(k)) or 0) for k in ("EMPENHADO","LIQUIDADO","PAGO"))
        ident=typ+"|"+num
        prev=out.get(ident)
        if prev and prev[1]!=cid:out[ident]=(-1,"",num,typ)
        elif not prev or prev[0]>=0 and value>prev[0]:out[ident]=(value,cid,num,typ)
    return sorted((r for r in out.values() if r[0]>=0),key=lambda x:(-x[0],x[3],x[2]))
def detail(raw,y,num,typ,cid):
    if len(raw)!=1:raise ValueError("detalhe ambíguo")
    x=raw[0]
    if str(x.get("ANO"))!=str(y) or str(x.get("EMPRESA"))!=ENTITY or str(x.get("NEMPG"))!=num or str(x.get("TPEM"))!=typ or cnpj(x.get("INSMF"))!=cid or "CONTRATONUMDETALHADO" not in x:raise ValueError("identidade do empenho divergente")
    return dict(number=num,type=typ,cnpj=cid,date=date(x.get("DATAE")),code=label(x.get("CONTRATONUMDETALHADO"),60),reference=label(x.get("NUMCONTRATO"),60),term=label(x.get("TERMO"),60),aditId=label(x.get("CONTRATO_ADIT_ID"),60),process=label(x.get("PROCLIC"),60),amount=money(x.get("EMPENHADO")),unit=label(x.get("ORGAO"),140),nature=label(x.get("NATUREZA"),140))
def update(y,batch=28):
    path=OUT/f"{y}.json";index=OUT/"manifest.json"
    m=json.loads(index.read_text()) if index.exists() else dict(schema=1,city="mendonca",entity=ENTITY,years={},failures={})
    if m.get("schema")!=1 or m.get("city")!="mendonca" or m.get("entity")!=ENTITY:raise ValueError("manifesto inválido")
    try:
        raw,digest=get(contract_url(y));rows,excluded=contracts(raw,y)
        p=dict(schema=1,city="mendonca",entity=ENTITY,year=y,source=contract_url(y),sourceSha256=digest,checkedAt=now(),sourceCount=len(raw),excluded=excluded,contracts=rows,details=[],scan=None)
        if path.exists():
            old=json.loads(path.read_bytes())
            if sha(path.read_bytes())==m.get("years",{}).get(str(y),{}).get("sha256") and old.get("year")==y:
                p["details"]=old.get("details",[]);p["scan"]=old.get("scan")
        def persist():
            h=write(path,p);m["years"][str(y)]=dict(file=path.name,sha256=h,checkedAt=p["checkedAt"],count=len(rows),details=len(p["details"]));m["failures"].pop(str(y),None);write(index,m)
        persist()
        if batch:
            try:
                raw,gh=get(general_url(y),45);cs=candidates(raw,rows,y)
                old={(x["type"],x["number"]):x for x in p["details"]}
                valid={(x[3],x[2]):x[1] for x in cs}
                old={k:x for k,x in old.items() if valid.get(k)==x["cnpj"]}
                jobs=[r for r in cs if (r[3],r[2]) not in old][:batch]
                if not jobs:jobs=cs[:min(batch,8)]
                def one(r):
                    _,cid,num,typ=r;u=detail_url(y,num,typ)
                    try:
                        raw,h=get(u,15);return {**detail(raw,y,num,typ,cid),"source":u,"sourceSha256":h,"checkedAt":now()}
                    except Exception:return None
                failures=0
                with cf.ThreadPoolExecutor(max_workers=3) as ex:
                    for r,d in zip(jobs,ex.map(one,jobs)):
                        if d:old[(d["type"],d["number"])]=d
                        else:failures+=1
                p["details"]=sorted(old.values(),key=lambda d:(d["type"],int(d["number"])))
                p["scan"]=dict(source=general_url(y),sourceSha256=gh,checkedAt=now(),sourceCount=len(raw),candidates=len(cs),attempted=len(jobs),failed=failures)
                persist()
            except Exception as e:
                print(f"::warning::{y}: varredura dos empenhos indisponível ({type(e).__name__}); contratos preservados")
        print(f"{y}: {len(rows)} contratos PJ, {excluded} excluídos; {len(p['details'])} detalhes projetados")
        return True
    except Exception as e:
        m["failures"][str(y)]={"checkedAt":now(),"reason":type(e).__name__};write(index,m)
        print(f"::warning::{y}: contratos indisponíveis ({type(e).__name__}); última base preservada");return False
def historical_years(y):
    # Scan the three previous years with a smaller daily batch; previously
    # backfill refreshed the contracts but never collected their commitments.
    return range(y-1,max(2023,y-4),-1)
def self_test():
    row=dict(EMPRESA="1",ENTIDADE="PREFEITURA MUNICIPAL DE MENDONCA",CODIGO="0001/26",ANO="2026",INSMF="10.558.895/0001-38",VALCON="100,50",ADITADO="-1,25",EMPENHADO="",LIQUIDADO="40",FORNECEDOR="EMPRESA 12345678901")
    a,n=contracts([row,{**row,"INSMF":"12345678901"}],2026);assert n==1 and a[0]["amounts"][:4]==[10050,-125,None,None] and "12345678901" not in a[0]["name"]
    assert candidates([dict(EMPRESA="1",CODIGO="1",TPEM="OR",CPFFORMATADO=row["INSMF"],DATAE="01/01/2026",PAGO="9")],a,2026)[0]==(900,"10558895000138","1","OR")
    d=dict(ANO="2026",EMPRESA="1",NEMPG="1",TPEM="OR",INSMF=row["INSMF"],DATAE="01/01/2026",CONTRATONUMDETALHADO="0001/26",EMPENHADO="100")
    assert detail([d],2026,"1","OR","10558895000138")["code"]=="0001/26"
    for fn in (lambda:contracts([row,row],2026),lambda:detail([d],2026,"2","OR","10558895000138"),lambda:money("abc")):
        try:fn()
        except ValueError:pass
        else:raise AssertionError("entrada inválida aceita")
    assert list(historical_years(2027))==[2026,2025,2024]
    assert list(historical_years(2025))==[2024]
    print("ciclo: autoteste OK")
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--self-test",action="store_true");a.add_argument("--backfill",action="store_true");args=a.parse_args()
    if args.self_test:self_test()
    else:
        y=dt.datetime.now(ZoneInfo("America/Sao_Paulo")).year;ok=update(y)
        if args.backfill:
            for year in historical_years(y):ok=update(year,8) and ok
        if not ok:raise SystemExit(1)
