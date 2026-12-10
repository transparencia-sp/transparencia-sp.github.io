"""Publish CGU amendment execution by explicitly identified spending municipality."""
import csv, hashlib, io, json, os, re, sys, tempfile, unicodedata, urllib.request, zipfile
from datetime import datetime, timezone
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "updates" / "emendas.json"
URL = "https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/emendas-parlamentares/EmendasParlamentares.zip"
MEMBER = "EmendasParlamentares.csv"

def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.strip().lower()) if not unicodedata.combining(c))

def header_key(s):
    s = norm(s.lstrip("\ufeff")).replace("_"," ")
    return " ".join(x for x in re.findall(r"[a-z0-9]+",s) if x not in {"da","do","das","dos","de"})

def cents(s):
    s = s.strip()
    if not re.fullmatch(r"-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?", s):
        raise ValueError("Unexpected monetary format")
    whole, _, fraction = s.lstrip("-").replace(".", "").partition(",")
    n = int(whole)*100 + int(fraction.ljust(2,"0"))
    return -n if s.startswith("-") else n

FIELDS = ["codigo da emenda","ano da emenda","tipo da emenda","nome do autor da emenda","municipio","uf","nome acao","valor empenhado","valor liquidado","valor pago","valor restos a pagar pagos"]

def aggregate(stream, cities, quality=None):
    reader = csv.reader(stream, delimiter=";", strict=True)
    header = next(reader, [])
    h = [header_key(x) for x in header]
    aliases = {
        "codigo da emenda": ["codigo emenda"],
        "ano da emenda": ["ano emenda"],
        "tipo da emenda": ["tipo emenda"],
        "nome do autor da emenda": ["nome autor emenda","autor emenda","nome autor"],
        "municipio": ["municipio","municipio gasto","municipio destinacao","nome municipio","nome municipio gasto"],
        "uf": ["uf","uf gasto","uf destinacao","nome uf"],
        "nome acao": ["nome acao","nome acao orcamentaria","acao orcamentaria"],
        "valor empenhado": ["valor empenhado"],
        "valor liquidado": ["valor liquidado"],
        "valor pago": ["valor pago"],
        "valor restos a pagar pagos": ["valor restos a pagar pagos","valor restos a pagar pago","valor rp pagos"]
    }
    idx = []
    for field in FIELDS:
        candidates = [i for i,key in enumerate(h) if key in aliases[field]]
        if len(candidates)!=1:
            raise ValueError(f"Unexpected CGU schema: field={field!r}, matches={candidates}, header={header!r}")
        idx.append(candidates[0])
    if len(set(idx))!=len(idx):
        raise ValueError("Ambiguous CGU mapping")
    print("CGU validated column names:",header,flush=True)
    lookup = {norm(c["nome"]):c["id"] for c in cities}
    result = {c["id"]: {} for c in cities}
    matched = 0
    rejected = {c["id"]: {"count":0,"emp":0,"liq":0,"paid":0,"rp":0,"reasons":{}} for c in cities}
    for row in reader:
        if not row: continue
        if len(row) != len(h): raise ValueError("Malformed CSV")
        code,year,kind,author,mun,uf,action,emp,liq,paid,rp = [row[i].strip() for i in idx]
        city = lookup.get(norm(mun))
        if city is None or norm(uf) not in {"sp","sao paulo"}: continue
        if not re.fullmatch(r"\d{12}",code) or not re.fullmatch(r"20\d{2}",year) or code[:4] != year:
            reason = "codigo_fora_padrao" if not re.fullmatch(r"\d{12}",code) else ("ano_fora_padrao" if not re.fullmatch(r"20\d{2}",year) else "ano_divergente")
            q = rejected[city]
            q["count"] += 1
            q["reasons"][reason] = q["reasons"].get(reason,0)+1
            for k,v in zip(("emp","liq","paid","rp"),(emp,liq,paid,rp)):
                q[k] += cents(v)
            matched += 1
            continue
        key = (code,kind,author,action)
        g = result[city].setdefault(key, {"code":code,"year":int(year),"kind":kind,"author":author,"action":action,"emp":0,"liq":0,"paid":0,"rp":0,"count":0})
        for k,v in zip(("emp","liq","paid","rp"),(emp,liq,paid,rp)): g[k] += cents(v)
        g["count"] += 1
        matched += 1
    if not matched: raise ValueError("No matching municipality: preserve prior file")
    if quality is not None: quality.update(rejected)
    print("CGU excluded identifier counts by municipality:", {k:v["count"] for k,v in rejected.items()},flush=True)
    return {k:sorted(v.values(),key=lambda x:(-x["year"],x["author"],x["code"],x["action"])) for k,v in result.items()}

def test():
    h = ";".join(FIELDS)
    s = h+'\n202612340001;2026;Individual;Autor Teste;Mendonça;São Paulo;Saúde;1.000,00;900,00;800,00;100,00\n202612340001;2026;Individual;Autor Teste;MENDONCA;SP;Saúde;0,00;0,00;-10,00;0,00\n202612340001;2026;Individual;Autor Teste;Mendonça;MG;Saúde;999,00;0,00;0,00;0,00\n'
    r = aggregate(io.StringIO(s),[{"id":"mendonca","nome":"Mendonça"}])["mendonca"]
    alternate = s.replace("codigo da emenda","Código Emenda").replace("municipio;uf","Município do Gasto;UF do Gasto").replace("nome do autor da emenda","Nome Autor Emenda")
    assert aggregate(io.StringIO(alternate),[{"id":"mendonca","nome":"Mendonça"}])["mendonca"] == r
    assert len(r)==1 and r[0]["paid"]==79000 and r[0]["rp"]==10000 and r[0]["count"]==2
    for x in ["1.2,3","", "1,999"]:
        try: cents(x)
        except ValueError: continue
        raise AssertionError("Invalid amount")
    quality = {}
    bad = s + 'INVALIDO;2026;Individual;Autor Teste;Mendonça;SP;Saúde;100,00;90,00;80,00;10,00\n'
    assert aggregate(io.StringIO(bad),[{"id":"mendonca","nome":"Mendonça"}],quality)["mendonca"] == r
    assert quality["mendonca"]["count"] == 1 and quality["mendonca"]["paid"] == 8000
    assert quality["mendonca"]["reasons"] == {"codigo_fora_padrao":1}
    print("CGU aggregation self-test passed")

def main():
    test()
    if "--self-test" in sys.argv: return
    if OUT.exists() and "--force" not in sys.argv:
        try:
            p=json.loads(OUT.read_text(encoding="utf-8"))
            configured=json.loads((ROOT/"municipios.js").read_text(encoding="utf-8").strip().removeprefix("window.TCESP_CITIES=").removesuffix(";"))
            if p["schema"]==1 and isinstance(p.get("excluded_identifiers"),dict) and set(p.get("cities",{}))=={c["id"] for c in configured} and (datetime.now(timezone.utc)-datetime.fromisoformat(p["extracted_at"])).days<7: return
        except (ValueError,KeyError,TypeError): pass
    raw=(ROOT/"municipios.js").read_text(encoding="utf-8")
    match=re.search(r"window\.TCESP_CITIES\s*=\s*(\[.*?\]);",raw,re.S)
    if not match: raise ValueError("City config missing")
    cities=json.loads(match.group(1))
    with tempfile.TemporaryDirectory() as temp:
        archive=Path(temp)/"cgu.zip"; sha=hashlib.sha256(); size=0
        request=urllib.request.Request(URL,headers={"User-Agent":"Mozilla/5.0 Transparencia-SP"})
        with urllib.request.urlopen(request,timeout=90) as source, archive.open("wb") as target:
            if not source.geturl().startswith("https://dadosabertos-download.cgu.gov.br/"): raise ValueError("Unexpected source")
            while block:=source.read(1024*1024):
                size+=len(block)
                if size>500_000_000: raise ValueError("Archive too large")
                sha.update(block); target.write(block)
        with zipfile.ZipFile(archive) as z:
            members=[x for x in z.infolist() if Path(x.filename).name.lower()==MEMBER.lower()]
            if len(members)!=1 or members[0].file_size>500_000_000: raise ValueError("Unexpected CSV member")
            with z.open(members[0]) as stream: data=stream.read()
        try: text=data.decode("utf-8-sig")
        except UnicodeDecodeError: text=data.decode("latin-1")
        quality={}
        result=aggregate(io.StringIO(text,newline=""),cities,quality)
    payload={"schema":1,"source":URL,"member":MEMBER,"archive_sha256":sha.hexdigest(),"extracted_at":datetime.now(timezone.utc).isoformat(),"cities":result,"excluded_identifiers":quality}
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix(".tmp");tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8");os.replace(tmp,OUT)
    print("CGU snapshot generated for",len(result),"municipalities")

if __name__=="__main__": main()
