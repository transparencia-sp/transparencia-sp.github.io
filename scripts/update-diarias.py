"""Fiorilli municipal open data: scoped annual snapshots, no personal identifiers or raw narratives."""
import argparse
import datetime as dt
import hashlib
import json
import re
import unicodedata
import urllib.request
import urllib.error
import urllib.parse
from decimal import Decimal, InvalidOperation
from pathlib import Path

SOURCES = {
    "mendonca": ("https://transparencia.mendonca.sp.gov.br/transparencia", "1"),
    "jose-bonifacio": ("https://transparencia.josebonifacio.sp.gov.br", "2"),
}
OUT = Path(__file__).resolve().parents[1] / "updates" / "diarias"
PLACES = ["São José do Rio Preto", "Rio Preto", "São Paulo", "Brasília", "Araçatuba", "José Bonifácio",
          "Bauru", "Campinas", "Ribeirão Preto", "Barretos", "Catanduva", "Votuporanga", "Marília",
          "Presidente Prudente", "Olímpia", "Botucatu", "Santos", "Jales", "Fernandópolis", "Birigui",
          "Novo Horizonte", "Urupês", "Sales", "Adolfo", "Potirendaba", "Mendonça"]
TOPICS = {
    "Capacitação / evento": r"\b(CURSO|CAPACITACAO|TREINAMENTO|OFICINA|SEMINARIO|CONGRESSO|CONFERENCIA|SIMPÓSIO|WORKSHOP|FORUM)\b",
    "Reunião / compromisso institucional": r"\b(REUNIAO|AUDIENCIA|GABINETE|ENCONTRO|AGENDA|COMPROMISSO)\b",
    "Serviço / atividade administrativa": r"\b(SERVICO|ATIVIDADE|ADMINISTRATIV[AO]|DOCUMENTOS?|VISTORIA|FISCALIZACAO)\b",
    "Esporte / cultura": r"\b(ESPORTE|ESPORTIVO|CAMPEONATO|TORNEIO|CULTURA|CULTURAL)\b",
    "Deslocamento / estadia": r"\b(VIAGEM|VIAGENS|ESTADIA|DESLOCAMENTO|HOSPEDAGEM|PASSAGEM|TRANSPORTE)\b",
}
def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s).upper()) if unicodedata.category(c) != "Mn")

def clean(s, limit=250):
    return " ".join(str(s or "").split())[:limit]

def label(s, limit=250):
    # Avoid inadvertently persisting explicit document numbers in label fields.
    return re.sub(r"(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11}|\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}|\d{14})(?!\d)", "[identificação omitida]", clean(s, limit))

def money(v):
    if isinstance(v, bool) or v is None:
        raise ValueError("valor ausente")
    s = str(v).strip()
    if isinstance(v, str):
        if not re.fullmatch(r"-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?", s):
            raise ValueError("formato monetário inesperado")
        s = s.replace(".", "").replace(",", ".")
    x = Decimal(s) * 100
    if not x.is_finite() or x != x.to_integral_value() or abs(x) > 9_000_000_000_000:
        raise ValueError("valor fora do padrão")
    return int(x)

def digits(s):
    s = clean(s, 30)
    if s and not re.fullmatch(r"\d+", s):
        raise ValueError("referência inválida")
    return s

def date(s, year):
    d = dt.datetime.strptime(str(s).split()[0], "%d/%m/%Y").date()
    if d.year != year:
        raise ValueError("data fora do exercício")
    return d.isoformat()

def source_url(city, year):
    base, entity = SOURCES[city]
    query = dict(ConectarExercicio=year,Listagem="Diarias",DiaInicioPeriodo="01",MesInicialPeriodo="01",
                 DiaFinalPeriodo="31",MesFinalPeriodo="12",Ano=year,Empresa=entity,MostraDadosConsolidado="False")
    return base+"/VersaoJson/Despesas/?"+urllib.parse.urlencode(query)

def parse(payload, city, year):
    if not isinstance(payload, list) or len(payload)>50000:
        raise ValueError("resposta não é uma lista válida")
    base, entity = SOURCES[city]
    rows = []
    for x in payload:
        required={"EMPRESA","NEMPG","DATA","VALOR","VALORANULADO","FAVORECIDO","NOME_ELEMENTO","ORGAO","DESCRICAO"}
        if not isinstance(x,dict) or not required.issubset(x):
            raise ValueError("estrutura inesperada")
        if str(x["EMPRESA"]) != entity or not clean(x["ORGAO"]).startswith("02"):
            raise ValueError("entidade não corresponde ao Executivo validado")
        history = str(x["DESCRICAO"] or "")
        h = norm(history)
        # Only controlled, non-personal topic/location tags are published. A mention
        # is NOT a verified destination or actual travel date. Sensitive contexts
        # are not mined for location or date.
        sensitive = bool(re.search(r"\b(PACIENTES?|PRONTUARIO|DIAGNOSTICO|HEMODIALISE|TRATAMENTO|CONSULTA MEDICA|INTERNACAO|MENOR|ABRIGO|ACOLHIMENTO|CRIANCA|CONSELHO TUTELAR)\b",h))
        places = []
        if not sensitive:
            for p in PLACES:
                if re.search(r"\b"+re.escape(norm(p))+r"\b",h):
                    if p=="Rio Preto" and "São José do Rio Preto" in places: continue
                    places.append(p)
        tags = [name for name,pattern in TOPICS.items() if re.search(pattern,h)] if not sensitive else []
        rows.append({"emp":digits(x["NEMPG"]),"liq":digits(x.get("NUMEROLIQUIDACAO")),
                     "order":digits(x.get("ORDEMPAGAMENTO")),"date":date(x["DATA"],year),
                     "gross":money(x["VALOR"]),"cancelled":money(x["VALORANULADO"]),
                     "name":label(x["FAVORECIDO"]),"role":label(x.get("CARGO")),
                     "org":label(x["ORGAO"]),"unit":label(x.get("UNIDADE")),
                     "element":label(x["NOME_ELEMENTO"]),"category":label(x.get("CATEC")),
                     "quantity":label(x.get("QUANT"),40),"history":bool(history.strip()),
                     "topics":tags,"places":places})
        if not rows[-1]["emp"]: raise ValueError("empenho ausente")
    return rows

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

def update(city, years):
    path=OUT/(city+".json")
    base,entity=SOURCES[city]
    portal=base+("/?AcessoIndividual=lnkDiarias" if city=="mendonca" else "/Default.aspx?AcessoIndividual=lnkDiarias")
    data={"schema":1,"city":city,"entity":entity,"portal":portal,"years":{},"failures":{}}
    if path.exists():
        old=json.loads(path.read_text())
        if old.get("schema")==1 and old.get("city")==city and old.get("entity")==entity:
            data["years"]=old["years"];data["failures"]=old.get("failures",{})
    failed=False
    for year in years:
        key=str(year);url=source_url(city,year)
        try:
            req=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Transparencia-SP/1.0 (public open data)"})
            with urllib.request.urlopen(req,timeout=30) as res:
                if urllib.parse.urlparse(res.geturl()).hostname != urllib.parse.urlparse(base).hostname:
                    raise ValueError("redirecionamento fora da fonte")
                raw=res.read(25_000_001)
            if len(raw)>25_000_000: raise ValueError("resposta excessiva")
            rows=parse(json.loads(raw.decode("utf-8-sig")),city,year)
            if not rows and data["years"].get(key,{}).get("rows"):
                raise ValueError("retorno vazio inesperado; preservado anterior")
            data["years"][key]={"checkedAt":now(),"captureMethod":"api-http","source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),
                                "count":len(rows),"gross":sum(r["gross"] for r in rows),
                                "cancelled":sum(r["cancelled"] for r in rows),"rows":rows}
            data["failures"].pop(key,None)
            print(f"{city} {year}: {len(rows)} registros; valor bruto {data['years'][key]['gross']} centavos")
        except Exception as exc:
            # Do not print response bodies or values / identifiers.
            reason=f"HTTP {exc.code}" if isinstance(exc,urllib.error.HTTPError) else type(exc).__name__
            data["failures"][key]={"checkedAt":now(),"reason":reason}
            print(f"::warning::{city} {year}: {reason}; fonte anterior preservada")
            failed=True
    OUT.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
    tmp.replace(path)
    return failed

def test():
    r={"EMPRESA":"1","NEMPG":"6554","DATA":"15/12/2026 00:00:00","VALOR":"330,95","VALORANULADO":"0",
       "FAVORECIDO":"PESSOA TESTE","NOME_ELEMENTO":"DIÁRIAS - CIVIL","ORGAO":"0206 - SAÚDE",
       "DESCRICAO":"OFICINA EM ARAÇATUBA; CPF 123.456.789-00","CPFFORMATADO":"123.456.789-00",
       "NUMEROLIQUIDACAO":"1","ORDEMPAGAMENTO":"13184"}
    a=parse([r], "mendonca",2026)[0]
    assert a["gross"]==33095 and a["places"]==["Araçatuba"] and a["history"]
    assert "123" not in json.dumps(a) and "DESCRICAO" not in a
    assert parse([{**r,"DESCRICAO":"PACIENTE EM ARAÇATUBA"}],"mendonca",2026)[0]["places"]==[]
    assert money("1.234,56")==123456 and money("-10,00")==-1000
    for invalid in [{**r,"EMPRESA":"2"},{**r,"ORGAO":"0101 - CÂMARA"},{**r,"DATA":"30/02/2026"},{**r,"VALOR":"abc"}]:
        try: parse([invalid],"mendonca",2026)
        except (ValueError,InvalidOperation): pass
        else: raise AssertionError("entrada inválida aceita")
    assert "Empresa=2" in source_url("jose-bonifacio",2026)
    print("Diárias: validação de escopo, centavos, privacidade e campos OK")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--self-test",action="store_true");p.add_argument("--year",type=int)
    args=p.parse_args()
    if args.self_test: test()
    else:
        y=dt.date.today().year
        years=[args.year] if args.year else [y,y-1,y-2]
        outcomes=[update(city,years) for city in SOURCES]
        raise SystemExit(int(any(outcomes)))
