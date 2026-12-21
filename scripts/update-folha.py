"""Official monthly payroll snapshots, scoped to verified Executive entity.
Only public remuneration fields are projected. No raw source bodies are persisted.
"""
import argparse, datetime as dt, hashlib, json, re, urllib.request, urllib.error, urllib.parse
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from pathlib import Path
from zoneinfo import ZoneInfo

OUT=Path(__file__).resolve().parents[1]/"updates"/"folha"
SOURCES={"mendonca":("https://transparencia.mendonca.sp.gov.br/transparencia","1"),"jose-bonifacio":("https://transparencia.josebonifacio.sp.gov.br","2"),"sales":("https://transparencia.sales.sp.gov.br/transparencia","1")}
MONTHS=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"]
def now(): return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
def stamp(y,m):return f"{y:04}-{m:02}"
def source(city,y,m):
    base,entity=SOURCES[city]
    return base+"/VersaoJson/Pessoal/?"+urllib.parse.urlencode(dict(ConectarExercicio=y,Listagem="Servidores",Empresa=entity,Ano=y,MesFinalPeriodo=f"{m:02}"))
def label(value,maxlen=180):
    s=" ".join(str(value or "").split())
    # No CPF, CNPJ, bank/registry numbers or arbitrary long numeral sequences.
    s=re.sub(r"(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}|\d{8,})(?!\d)","[identificação omitida]",s)
    if len(s)>maxlen:raise ValueError("rótulo excessivo")
    return s
def money(v):
    if v is None or v=="":return None
    if isinstance(v,bool):raise ValueError("valor inválido")
    if isinstance(v,str):
        s=v.strip()
        if not re.fullmatch(r"-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,20})?",s):raise ValueError("formato monetário")
        s=s.replace(".","").replace(",",".")
    else:s=str(v)
    d=Decimal(s); rounded=d.quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    if abs(d-rounded)>Decimal("0.000001") or abs(rounded)>Decimal("90000000000"):raise ValueError("dígitos monetários inesperados")
    return int(rounded*100)
def hours(v):
    s=str(v or "").strip()
    if not s:return None
    if not re.fullmatch(r"\d{1,3}(?:[,.]\d{1,2})?",s):return None
    n=Decimal(s.replace(",","."));return float(n) if 0<=n<=168 else None
def parse(payload,city,y,m):
    if not isinstance(payload,list) or not payload or len(payload)>50000:raise ValueError("lista vazia/inválida; não representa zero")
    rows=[]
    for x in payload:
        required={"REFERENCIA_NOME","NOME","PROVENTOS","DESCONTOS","LIQUIDO"}
        if not isinstance(x,dict) or not required.issubset(x):raise ValueError("estrutura inesperada")
        if label(x["REFERENCIA_NOME"])!=f"Folha Mensal - {MONTHS[m-1]}":raise ValueError("referência não confirma folha mensal solicitada")
        name=label(x["NOME"])
        if not name:raise ValueError("nome ausente")
        # DIVISAO in Mendonça contains bank labels, never persist it.
        rows.append([name,money(x["PROVENTOS"]),money(x["DESCONTOS"]),money(x["LIQUIDO"]),label(x.get("CARGO")),label((x.get("UNIDADE") or x.get("SUBDIVISAO")) if city=="sales" else x.get("SUBDIVISAO")),hours(x.get("HORASEMANAL"))])
    return rows
def stats(rows):
    return dict(count=len(rows),names=len(set(" ".join(r[0].split()).upper() for r in rows)),gross=sum(r[1] for r in rows if r[1] is not None),discount=sum(r[2] for r in rows if r[2] is not None),net=sum(r[3] for r in rows if r[3] is not None),missing=[sum(r[i] is None for r in rows) for i in (1,2,3)],positive=sum(r[1] is not None and r[1]>0 for r in rows),mismatch=sum(all(r[i] is not None for i in (1,2,3)) and r[1]-r[2]!=r[3] for r in rows))
def canonical(x):return (json.dumps(x,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
def write(path,raw):
    path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix(".tmp");tmp.write_bytes(raw);tmp.replace(path)
def manifest(city):
    path=OUT/city/"manifest.json"
    if path.exists():
        x=json.loads(path.read_text())
        if x.get("schema")!=1 or x.get("city")!=city or x.get("entity")!=SOURCES[city][1]:raise ValueError("manifesto inválido")
        return x
    return {"schema":1,"city":city,"entity":SOURCES[city][1],"months":{},"failures":{}}
def save(city,y,m,rows,sha,checked,method):
    key=stamp(y,m);a=manifest(city);pack={"schema":1,"city":city,"entity":SOURCES[city][1],"key":key,"source":source(city,y,m),"sourceSha256":sha,"checkedAt":checked,"captureMethod":method,"reference":f"Folha Mensal - {MONTHS[m-1]}","rows":rows}
    raw=canonical(pack);digest=hashlib.sha256(raw).hexdigest();file=key+".json"
    a["months"][key]={"file":file,"sha256":digest,"source":pack["source"],"sourceSha256":sha,"checkedAt":checked,"captureMethod":method,"reference":pack["reference"],**stats(rows)}
    a["failures"].pop(key,None);write(OUT/city/file,raw);write(OUT/city/"manifest.json",canonical(a))
    print(f"{city} {key}: {len(rows)} linhas; campos projetados OK")
def capture(path):
    x=json.loads(path.read_text());city,y,m=x["city"],x["year"],x["month"]
    if x["source"]!=source(city,y,m) or not re.fullmatch("[a-f0-9]{64}",x["sourceSha256"]) or x["captureMethod"]!="browser-rendered-json":raise ValueError("captura sem proveniência")
    dt.datetime.fromisoformat(x["checkedAt"].replace("Z","+00:00"))
    save(city,y,m,parse(x["payload"],city,y,m),x["sourceSha256"],x["checkedAt"],x["captureMethod"])
def update(city,keys):
    failed=False
    for y,m in keys:
        key=stamp(y,m);a=manifest(city);url=source(city,y,m)
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Transparencia-SP/1.0 (public open data)"}),timeout=18) as res:
                if urllib.parse.urlparse(res.geturl()).hostname!=urllib.parse.urlparse(url).hostname:raise ValueError("redirecionamento")
                raw=res.read(20_000_001)
            if len(raw)>20_000_000:raise ValueError("resposta excessiva")
            rows=parse(json.loads(raw.decode("utf-8-sig")),city,y,m)
            save(city,y,m,rows,hashlib.sha256(raw).hexdigest(),now(),"api-http")
        except Exception as exc:
            reason=f"HTTP {exc.code}" if isinstance(exc,urllib.error.HTTPError) else type(exc).__name__
            a["failures"][key]={"checkedAt":now(),"reason":reason};write(OUT/city/"manifest.json",canonical(a))
            print(f"::warning::{city} {key}: {reason}; última base preservada");failed=True
            if isinstance(exc,urllib.error.HTTPError) and exc.code in (403,429,503):break
    return failed
def verify():
    for city in SOURCES:
        a=manifest(city)
        for key,z in a["months"].items():
            if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])",key) or z["file"]!=key+".json":raise ValueError("chave")
            y,m=map(int,key.split("-"));raw=(OUT/city/z["file"]).read_bytes();p=json.loads(raw)
            assert hashlib.sha256(raw).hexdigest()==z["sha256"] and p["source"]==source(city,y,m) and p["city"]==city and p["entity"]==a["entity"] and p["key"]==key
            assert all(len(r)==7 and isinstance(r[0],str) and all(r[i] is None or type(r[i]) is int for i in (1,2,3)) for r in p["rows"])
            assert all(z[k]==v for k,v in stats(p["rows"]).items())
            assert all(p[k]==z[k] for k in ("source","sourceSha256","checkedAt","captureMethod","reference"))
    print("Folha: integridade dos manifestos e competências OK")
def selftest():
    x={"REFERENCIA_NOME":"Folha Mensal - Janeiro","NOME":"PESSOA TESTE","DIVISAO":"BANCO 12345678","ID":"SECRET","PROVENTOS":"1.234,56","DESCONTOS":"","LIQUIDO":"1234,5600000000001","CARGO":"CARGO TESTE","HORASEMANAL":"40"}
    r=parse([x],"mendonca",2026,1)[0];assert r==["PESSOA TESTE",123456,None,123456,"CARGO TESTE","",40.0]
    assert money("-0,00999999999999091")==-1 and money("0")==0 and money("") is None
    assert stats([r])["missing"]==[0,1,0]
    assert parse([{**x,"UNIDADE":"UNIDADE SALES","SUBDIVISAO":"SUBDIVISAO"}],"sales",2026,1)[0][5]=="UNIDADE SALES"
    for bad in [[],[{**x,"REFERENCIA_NOME":"Folha Mensal - Fevereiro"}],[{**x,"LIQUIDO":"1,005"}]]:
        try:parse(bad,"mendonca",2026,1)
        except (ValueError,InvalidOperation):pass
        else:raise AssertionError("aceitou resposta não validada")
    print("Folha: escopo, valores em centavos, ausência, precisão e minimização OK")
def plan(city,backfill):
    today=dt.datetime.now(ZoneInfo("America/Sao_Paulo")).date();last=today.replace(day=1)-dt.timedelta(days=1)
    a=manifest(city);available=a["months"]
    latest=(last.year,last.month)
    current=[(last.year,m) for m in range(last.month-1,0,-1)]
    # Interleave years; prioritize the same reference month for comparison.
    # Failed missing months move behind unattempted ones, not ahead of all other gaps.
    order=[last.month]+[m for m in range(12,0,-1) if m!=last.month]
    historical=[(y,m) for m in order for y in (last.year-1,last.year-2)]
    def prioritize(candidates):
        missing=[k for k in candidates if stamp(*k) not in available]
        return sorted(missing,key=lambda k:a.get("failures",{}).get(stamp(*k),{}).get("checkedAt",""))
    # Both publication and daily runs advance historical coverage, with a bounded batch.
    fresh=prioritize(current)[:(3 if backfill else 5)]
    old=prioritize(historical)[:(4 if backfill else 4)]
    return [latest]+fresh+old
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--self-test",action="store_true");ap.add_argument("--verify",action="store_true");ap.add_argument("--browser-dir",type=Path);ap.add_argument("--backfill",action="store_true")
    a=ap.parse_args()
    if a.self_test:selftest()
    elif a.verify:verify()
    elif a.browser_dir:
        for f in sorted(a.browser_dir.glob("*.json")):capture(f)
        verify()
    else:
        result=[update(c,plan(c,a.backfill)) for c in SOURCES];verify();raise SystemExit(int(any(result)))
