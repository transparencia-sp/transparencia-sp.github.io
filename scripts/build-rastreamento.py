"""Build a reproducible, privacy-minimized snapshot from the documented municipal JSON sources.
Browser captures are projected before publication; no bank accounts, CPF, invoices or raw files.
Use --capture-dir with the five finance-25-*.json source projections made in the browser.
"""
import argparse, json, hashlib, re, datetime as dt, decimal
from pathlib import Path
OUT=Path(__file__).resolve().parents[1]/"updates"/"obras"/"mendonca"
YEAR=2026
def clean(v,limit=1600):
    s=" ".join(str(v or "").split())
    # CPF in free text, not public procurement/emenda identifiers (12 digits).
    s=re.sub(r"(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d)","[identificação omitida]",s)
    return s[:limit]
def date(v):
    s=str(v or "").strip()
    return dt.datetime.strptime(s[:10],"%d/%m/%Y").date().isoformat() if s else ""
def cents(v):
    if v is None or str(v).strip()=="":return None
    s=str(v).strip()
    if not re.fullmatch(r"-?\d+(?:,\d{1,12})?",s):raise ValueError("valor inválido")
    n=decimal.Decimal(s.replace(",","."))*100
    q=round(n)
    if abs(n-q)>decimal.Decimal(".0001") or abs(q)>9_000_000_000_000:raise ValueError("valor inválido")
    return q
def cnpj(v):
    s=re.sub(r"\D","",str(v or ""))
    if not re.fullmatch(r"\d{14}",s) or len(set(s))==1:raise ValueError("CNPJ inválido")
    for length,weights in [(12,[5,4,3,2,9,8,7,6,5,4,3,2]),(13,[6,5,4,3,2,9,8,7,6,5,4,3,2])]:
        r=sum(int(a)*b for a,b in zip(s[:length],weights))%11
        if int(s[length])!=(0 if r<2 else 11-r):raise ValueError("CNPJ inválido")
    return s
def meta(o,capture="browser-rendered-json"):
    return dict(url=o["url"],checkedAt=o["checkedAt"],sourceSha256=o["sourceSha256"],capture=o.get("sourceCapture",capture))
def build(folder):
    read=lambda name:json.loads((folder/("finance-25-"+name+".json")).read_text())
    gen=read("general");details=read("details");orders=read("orders");rec=read("receipts");rd=read("receipt-details")
    if orders["failures"]:raise ValueError("ordens incompletas")
    events=[]
    for r in gen["general"]["rows"]:
        if r["EMPRESA"]!="1":raise ValueError("entidade divergente")
        events.append(dict(id=r["PKEMP"],related=r["PKEMPA"],number=r["CODIGO"],type=r["TPEM"],cnpj=cnpj(r["CPFFORMATADO"]),name=clean(r["NOMEFOR"],180),date=date(r["DATAE"]),nature=clean(r["NATUREZA"]),application=r["VINGRUPO_VINCODIGO"],applicationLabel=clean(r["VINCODIGONOME"]),fund=r["FONTE_STN"],fundLabel=clean(r["FONTE_STNDESC"]),complement=clean(r["COMPFR_STN"]),emendaComplement=clean(r["COMP_EP"]),project=clean(r["PROJETO_ATIVIDADE_NOME"]),budget=r["FICHA"],amounts=[cents(r[k]) for k in ["EMPENHADO","LIQUIDADO","PAGO"]]))
    ds=[]
    for item in details:
        r=item["row"]
        if r["EMPRESA"]!="1" or r["ANO"]!=str(YEAR):raise ValueError("entidade divergente")
        ds.append(dict(number=r["NEMPG"],type=r["TPEM"],id=r["PKEMP"],cnpj=cnpj(r["INSMF"]),date=date(r["DATAE"]),code=clean(r["CONTRATONUMDETALHADO"],40),reference=clean(r["NUMCONTRATO"],40),process=clean(r["PROCLIC"],60),history=clean(r["HISTORICO"]),fund=clean(r["FONTE_STN"]),application=clean(r["VINCULO"]),complement=clean(r["COMPFR_STN"]),emendaComplement=clean(r["COMP_EP"]),convenio=clean(r["NUMCONV"]),convenioYear=clean(r["ANOCONVENIO"]),unit=clean(r["ORGAO"]),nature=clean(r["NATUREZA"]),project=clean(r["PROJETOATIVIDADE"]),amount=cents(r["EMPENHADO"]),source=meta(item)))
    os=[]
    for item in orders["orders"]:
        os.append(dict(number=item["num"],type=item["typ"],source=meta(item),rows=[dict(id=r["PKEMP"],order=r["ORDPG"],sequence=r["ORDPGSEQ"],liquidation=r["NUMLIQ"],parcel=r["PARCELA"],date=date(r["DATA"]),amounts=[cents(r[k]) for k in ["VALOR","DESCONTO","VALPAGO"]]) for r in item["rows"]]))
    cad=[]
    for r in gen["cadastro"]["rows"]:
        if r["EMPRESA"]!="1":raise ValueError("entidade divergente")
        cad.append(dict(number=r["NUMERO_EMENDA"].strip(),year=int(r["ANO"]),author=clean(r["AUTOR"],180),sphere=clean(r["ESFERA_ORIGEM"]),summary=clean(r["RESUMO"]),object=clean(r["OBJETO"]),destination=clean(r["DESTINACAO_DESCR"]),transfer=clean(r["TIPO_TRANSFERENCIA"]),type=clean(r["TIPO_EMENDA"]),date=date(r["DATA"]),amounts=[cents(r[k]) for k in ["VALOR_TOTAL","RECEITA","RECEITAANT","EMPENHADO","EMPENHADOANT","LIQUIDADO","LIQUIDADOANT","PAGO","PAGOANT"]]))
    rr=[]
    for r in rec["rows"]:
        if r["EMPRESA"]!="1":raise ValueError("entidade divergente")
        rr.append(dict(code=r["CODIGO"],application=r["VINCODIGO"],fund=clean(r["FONTESTN"]),name=clean(r["NOME"]),amounts=[cents(r[k]) for k in ["ARRECADADO_PERIODO","ARRECADADO_TOTAL"]]))
    rds=[]
    for item in rd:
        rds.append(dict(source=meta(item),sourceCount=item["sourceCount"],rows=[dict(number=r["NLANC"],code=r["CODRE"],sourceFund=clean(r["FONTE_RECURSO"]),name=clean(r["NOME_RECEITA"]),history=clean(r["HISTORICO"]),date=date(r["DATA_RECEITA"]),amount=cents(r["VALOR"])) for r in item["rows"]]))
    # Source digest in the two parsed-JSON endpoints is over JSON.stringify output, not the HTTP bytes.
    stn=[dict(transfer=clean(r["TIPOTRANSF"]),amounts=[cents(r[k]) for k in ["RECTRANSF","RECAPLICACAOFINAN","EMPENHADO","LIQUIDADO","PAGO"]]) for r in gen["stn"]["rows"]]
    return dict(schema=1,city="mendonca",entity="1",year=YEAR,scope="natureza municipal OBRAS E INSTALAÇÕES; fornecedores com CNPJ empresarial; exercício 2026",checkedAt=max([gen["general"]["checkedAt"],rec["checkedAt"],*(x["source"]["checkedAt"] for x in ds+os+rds)]),sources=dict(general={**meta(gen["general"]),"sourceCount":gen["general"]["sourceCount"]},cadastro={**meta(gen["cadastro"],"browser-parsed-json"),"sourceCount":gen["cadastro"]["sourceCount"]},stn={**meta(gen["stn"],"browser-parsed-json"),"sourceCount":len(stn)},receipts={**meta(rec),"sourceCount":rec["sourceCount"],"applicationCodes":rec["applicationCodes"]}),events=events,details=ds,orders=os,cadastro=cad,stn=stn,receipts=rr,receiptDetails=rds)
def write(p):
    OUT.mkdir(parents=True,exist_ok=True)
    f=OUT/"rastreamento-2026.json"
    raw=(json.dumps(p,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    f.write_bytes(raw)
    counts=dict(events=len(p["events"]),details=len(p["details"]),orders=sum(len(x["rows"]) for x in p["orders"]),cadastro=len(p["cadastro"]),receipts=len(p["receipts"]),receiptDetails=sum(len(x["rows"]) for x in p["receiptDetails"]))
    (OUT/"rastreamento-manifest.json").write_text(json.dumps(dict(schema=1,city="mendonca",year=YEAR,file=f.name,sha256=hashlib.sha256(raw).hexdigest(),checkedAt=p["checkedAt"],counts=counts),ensure_ascii=False,indent=2)+"\n")
    print(counts)
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--capture-dir",type=Path,required=True);args=a.parse_args();write(build(args.capture_dir))
