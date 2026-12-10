"""Generate municipal aggregates only, from official TSE 2024 candidate accounts."""
import csv
import hashlib
import io
import json
import os
import re
import sys
import tempfile
import unicodedata
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "updates" / "eleitoral-2024.json"
URL = "https://cdn.tse.jus.br/estatistica/sead/odsele/prestacao_contas/prestacao_de_contas_eleitorais_candidatos_2024.zip"
DATASET = "https://dadosabertos.tse.jus.br/dataset/prestacao-de-contas-eleitorais-2024"
MEMBER = "despesas_contratadas_candidatos_2024_SP.csv"
FIELDS = {"SG_UF","NM_UE","DS_ORIGEM_DESPESA","VR_DESPESA_CONTRATADA"}

def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.strip().upper()) if not unicodedata.combining(c))

def cents(s):
    if not re.fullmatch(r"-?\d+(?:[,.]\d{1,2})?", s.strip()):
        raise ValueError("Invalid monetary value in selected municipality")
    s = s.strip()
    whole, _, fraction = s.lstrip("-").replace(",", ".").partition(".")
    n = int(whole)*100 + int(fraction.ljust(2,"0"))
    return -n if s.startswith("-") else n

def aggregate(stream, cities):
    reader = csv.DictReader(stream, delimiter=";", strict=True)
    if not reader.fieldnames:
        raise ValueError("Empty TSE CSV")
    reader.fieldnames = [x.lstrip("\ufeff").strip().upper() for x in reader.fieldnames]
    header = reader.fieldnames
    year_fields = [x for x in ("AA_ELEICAO","ANO_ELEICAO") if x in header]
    missing = FIELDS.difference(header)
    if missing or len(year_fields)!=1 or len(header)!=len(set(header)):
        raise ValueError(f"Unexpected TSE schema: missing={sorted(missing)}, year={year_fields}, header={header!r}")
    year_field = year_fields[0]
    print("TSE validated column names:", header, flush=True)
    lookup = {norm(c["nome"]): c["id"] for c in cities}
    if len(lookup) != len(cities):
        raise ValueError("Ambiguous city configuration")
    result = {c["id"]: {"count": 0, "cents": 0, "categories": {}} for c in cities}
    for row in reader:
        if None in row or any(v is None for v in row.values()):
            raise ValueError("Malformed CSV record")
        city = lookup.get(norm(row["NM_UE"]))
        if row["SG_UF"].strip() != "SP" or city is None:
            continue
        if row[year_field].strip() != "2024":
            raise ValueError("Unexpected election year")
        v = cents(row["VR_DESPESA_CONTRATADA"])
        label = row["DS_ORIGEM_DESPESA"].strip() or "Sem classificação"
        if len(label) > 200:
            raise ValueError("Unexpected expense category")
        r = result[city]
        g = r["categories"].setdefault(label, {"count": 0, "cents": 0})
        g["count"] += 1
        g["cents"] += v
        r["count"] += 1
        r["cents"] += v
    if not all(r["count"] for r in result.values()):
        raise ValueError("At least one configured municipality has no records; previous snapshot preserved")
    for r in result.values():
        r["categories"] = [{"label": k, **v} for k,v in sorted(r["categories"].items())]
        if sum(x["count"] for x in r["categories"]) != r["count"] or sum(x["cents"] for x in r["categories"]) != r["cents"]:
            raise ValueError("Aggregate inconsistency")
    return result

def self_test():
    fixture = 'SG_UF;NM_UE;AA_ELEICAO;DS_ORIGEM_DESPESA;VR_DESPESA_CONTRATADA\nSP;MENDONÇA;2024;"Material; gráfico";10,25\nSP;MENDONCA;2024;"Material; gráfico";-0,25\nSP;OUTRO;2024;Outro;999,99\n'
    city = [{"id":"mendonca","nome":"Mendonça"}]
    r = aggregate(io.StringIO(fixture), city)["mendonca"]
    assert aggregate(io.StringIO(fixture.replace("AA_ELEICAO","ANO_ELEICAO")),city)["mendonca"] == r
    assert r["count"] == 2 and r["cents"] == 1000 and len(r["categories"]) == 1
    for bad in [fixture.replace("10,25","invalid"), fixture.replace("2024","2020"), "wrong;header\n", fixture.replace("MENDONÇA","OUTRO").replace("MENDONCA","OUTRO")]:
        try:
            aggregate(io.StringIO(bad), city)
        except ValueError:
            continue
        raise AssertionError("Invalid input not rejected")
    print("TSE aggregate self-test passed")

def main():
    self_test()
    if "--self-test" in sys.argv:
        return
    if OUT.exists() and "--force" not in sys.argv:
        try:
            existing = json.loads(OUT.read_text(encoding="utf-8"))
            age = datetime.now(timezone.utc) - datetime.fromisoformat(existing["extracted_at"])
            configured=json.loads((ROOT/"municipios.js").read_text(encoding="utf-8").strip().removeprefix("window.TCESP_CITIES=").removesuffix(";"))
            if age.days < 30 and existing["schema"] == 1 and set(existing.get("cities",{})) == {c["id"] for c in configured}:
                print("TSE snapshot is less than 30 days old")
                return
        except (ValueError, KeyError, TypeError):
            pass
    raw = (ROOT/"municipios.js").read_text(encoding="utf-8")
    match = re.search(r"window\.TCESP_CITIES\s*=\s*(\[.*?\]);", raw, re.S)
    if not match:
        raise ValueError("City configuration missing")
    cities = json.loads(match.group(1))
    if not cities:
        raise ValueError("No configured cities")
    with tempfile.TemporaryDirectory() as temp:
        archive = Path(temp)/"tse.zip"
        digest = hashlib.sha256()
        size = 0
        req = urllib.request.Request(URL, headers={"User-Agent":"Transparencia-SP/1.2.3 public-data reader"})
        with urllib.request.urlopen(req, timeout=90) as source, archive.open("wb") as target:
            if not source.geturl().startswith("https://cdn.tse.jus.br/"):
                raise ValueError("Unexpected download origin")
            while block := source.read(1024*1024):
                size += len(block)
                if size > 3_000_000_000:
                    raise ValueError("Archive exceeds safety limit")
                digest.update(block)
                target.write(block)
        with zipfile.ZipFile(archive) as z:
            members = [x for x in z.infolist() if Path(x.filename).name.lower() == MEMBER.lower()]
            if len(members) != 1 or members[0].file_size > 2_000_000_000:
                raise ValueError("Unexpected state CSV")
            member = members[0]
            with z.open(member) as stream:
                aggregates = aggregate(io.TextIOWrapper(stream, encoding="latin-1", newline=""), cities)
        payload = {"schema":1,"year":2024,"dataset":DATASET,"source":URL,"archive_sha256":digest.hexdigest(),"member":MEMBER,"extracted_at":datetime.now(timezone.utc).isoformat(),"cities":aggregates}
        OUT.parent.mkdir(parents=True, exist_ok=True)
        tmp = OUT.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
        os.replace(tmp, OUT)
        print("TSE aggregate snapshot generated for", len(aggregates), "municipalities")

if __name__ == "__main__":
    main()
