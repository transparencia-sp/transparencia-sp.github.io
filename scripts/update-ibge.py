"""Publish verified, dated IBGE series. Failed sources retain their previous snapshot."""
import json, datetime, re, unicodedata, urllib.request, urllib.parse, pathlib, os, sys
ROOT=pathlib.Path(__file__).resolve().parent.parent
DEST=ROOT/"updates"/"ibge.json"
def stamp():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def norm(s):return "".join(c for c in unicodedata.normalize("NFD",s) if not unicodedata.combining(c)).casefold().strip()
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Transparencia-SP/1.7 (public data snapshot)"}),timeout=20) as r:
        return json.load(r)
def series(table,var,location,period="all"):
    q=urllib.parse.urlencode({"localidades":location})
    d=get(f"https://servicodados.ibge.gov.br/api/v3/agregados/{table}/periodos/{period}/variaveis/{var}?{q}")
    raw=next(x for x in d if str(x["id"])==str(var))["resultados"][0]["series"][0]["serie"]
    out={}
    for k,v in raw.items():
        if not re.fullmatch(r"\d{4,6}",str(k)):continue
        try:n=float(str(v).replace(",","."))
        except (ValueError,TypeError):continue
        if 0<n<float("inf"):out[str(k)]=n
    if not out:raise ValueError("série vazia")
    return out
def main():
    d={"schema":1,"cities":{}}
    if DEST.exists():
        try:
            old=json.loads(DEST.read_text())
            if old.get("schema")==1:d=old
        except (ValueError,OSError):pass
    raw=(ROOT/"municipios.js").read_text().strip()
    wanted=json.loads(raw.removeprefix("window.TCESP_CITIES=").removesuffix(";"))
    failures=[]
    try:
        s=series(1737,2266,"N1[1]")
        if not all(re.fullmatch(r"\d{6}",k) for k in s):raise ValueError("competência IPCA inválida")
        d["ipca"]={"extractedAt":stamp(),"series":s,"source":"IBGE SIDRA 1737, variável 2266"}
    except Exception as e:failures.append("IPCA: "+str(e))
    try:locations={norm(x["nome"]):str(x["id"]) for x in get("https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios")}
    except Exception as e:locations={};failures.append("Municípios: "+str(e))
    for c in wanted:
        code=locations.get(norm(c["nome"]))
        if not code or not re.fullmatch(r"\d{7}",code):continue
        old=d["cities"].get(c["id"],{})
        entry={**old,"code":code}
        if old.get("code") not in (None,code):entry={"code":code}
        data=dict(entry.get("population",{}));partial=False;success=False
        try:
            v=series(6579,9324,f"N6[{code}]")
            data.update({k:x for k,x in v.items() if re.fullmatch(r"\d{4}",k) and x.is_integer() and not (k=="2022" and entry.get("census"))})
            success=True
        except Exception as e:partial=True;failures.append(c["id"]+" estimativas: "+str(e))
        try:
            v=series(4714,93,f"N6[{code}]","2022")
            if not v["2022"].is_integer():raise ValueError("população inválida")
            data["2022"]=v["2022"];entry["census"]=True;success=True
        except Exception as e:partial=True;failures.append(c["id"]+" Censo: "+str(e))
        if success:entry.update(population=data,extractedAt=stamp(),partial=partial)
        d["cities"][c["id"]]=entry
    if d["cities"] or d.get("ipca"):
        d["schema"]=1
        DEST.parent.mkdir(exist_ok=True)
        tmp=DEST.with_suffix(".tmp");tmp.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n");os.replace(tmp,DEST)
    for x in failures:print("::warning::"+x[:300])
    if failures:sys.exit(1)
if __name__=="__main__":main()
