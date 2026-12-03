#!/usr/bin/env python3
"""Vitrine de dezembro/2026: tabelas normais (sem desconto) exportadas do CVCRM.

Uso (a partir de central-parceiros/):
    python3 scripts/import-dezembro.py <pasta com os PDFs do CVCRM>

- Usa só as tabelas com "DEZEMBRO" no nome. Tabelas sem unidades (só cabeçalho) ficam de fora.
- Para o "a partir de" de cada empreendimento vale a tabela geral (fluxo geral / fluxo padrão / tabela do mês);
  tabelas especiais, decorado, à vista, adimplência, entrada facilitada, enquadrada/HIS, campanha e loja
  ficam só para download. Se o empreendimento não tiver tabela geral com unidades, vale a tabela especial de dezembro.
- Valor = coluna VALOR TOTAL (o maior valor da linha da unidade). Entram só unidades "Disponível" de
  apartamento/NR (lojas ficam fora do "a partir de"). Valores simbólicos (abaixo de R$ 50 mil) são ignorados.
- Gera dist/vitrine/oportunidades.json e copia os PDFs para dist/materiais/tabelas-dezembro-2026/.
"""
import json, re, subprocess, sys, hashlib, shutil, unicodedata
from pathlib import Path

R = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1])
DEST = R / 'dist/materiais/tabelas-dezembro-2026'
OUT = R / 'dist/vitrine/oportunidades.json'
MES = 'Dezembro/2026'

MONEY = re.compile(r'R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})')
AREA = re.compile(r'(\d{1,3}(?:,\d{1,3})?)\s*m²')
UNIT = re.compile(r'(?<![\w$])([A-Za-z]{1,4}\s?-?\s?\d{1,5}[A-Z]?)(?![\d,.\w])')
STATUS = re.compile(r'Dispon[ií]vel|Vendida|Reservada|Bloqueada|Em negocia\w+|Indispon\w+|Permuta|Proposta|Locada')
BADU = {'R2V', 'NR1', 'NR2', 'AO', 'HIS', 'HMP', 'R2', 'NR'}
val = lambda s: float(s.replace('.', '').replace(',', '.'))

# Empreendimento (nome no catálogo do site) -> prefixo dos arquivos do CVCRM
PROJ = {
    'HOUSI PAULISTA': 'HOUSI_PAULISTA', 'H BELA CINTRA': 'H_BELA_CINTRA', 'ON ALVORADA 183': 'ON_ALVORADA_183',
    'ON BROOKLIN': 'ON_BROOKLIN', 'ON CARDOSO DE MELO': 'ON_CARDOSO_DE_MELO', 'ON DOMINGOS DE MORAIS': 'ON_DOMINGOS_DE_MORAIS',
    'ON FLÓRIDA': 'ON_FLoRIDA', 'ON IMARÉS': 'ON_IMAReS', 'ON JARDINS': 'ON_JARDINS', 'ON JURUPIS': 'ON_JURUPIS',
    'ON LORENA': 'ON_LORENA', 'ON MARACATINS': 'ON_MARACATINS', 'ON PAULISTA': 'ON_PAULISTA', 'ON VILA OLÍMPIA': 'ON_VILA_OLIMPIA',
    'VITACON ALAMEDA FRANCA': 'VITACON_ALAMEDA_FRANCA', 'ALAMEDA JAÚ': 'VITACON_ALAMEDA_JAu', 'VITACON BOA VISTA': 'VITACON_BOA_VISTA',
    'VITACON BRIGADEIRO': 'VITACON_BRIGADEIRO', 'VITACON CARDOSO DE ALMEIDA': 'VITACON_CARDOSO_DE_ALMEIDA',
    'VITACON DOMINGOS DE MORAIS': 'VITACON_DOMINGOS_DE_MORAIS', 'VITACON JARDINS': 'VITACON_JARDINS', 'VITACON JOÃO MOURA': 'VITACON_JOaO_MOURA',
    'VITACON JOÃO RAMALHO': 'VITACON_JOaO_RAMALHO', 'VITACON LORENA': 'VITACON_LORENA', 'VITACON MOURATO COELHO': 'VITACON_MOURATO_COELHO',
    'VITACON PERDIZES': 'VITACON_PERDIZES', 'VITACON PINHEIROS': 'VITACON_PINHEIROS', 'VITACON VENÂNCIO AIRES 38': 'VITACON_VENaNCIO_AIRES',
    'VITACON VILA OLIMPIA': 'VITACON_VILA_OLIMPIA', 'VN FREI CANECA': 'VN_FREI_CANECA', 'VN MELO ALVES': 'VN_MELO_ALVES',
    'VN MILLENNIUM FARIA LIMA': 'VN_MILLENNIUM', 'VN UENO': 'VN_UENO', 'HOUSI PERDIZES': 'HOUSI_PERDIZES', 'VN APIACÁS': 'VN_APIACaS'}
VARIANT = re.compile(r'(?i:especial|decorad|adimpl|entrada_fac|enquadrad|campanha|loja|tabela_zero|tabelo_zero|_av_)|_A_VISTA')
TIPOS = [  # rótulo do download, pela ordem de prioridade
    (r'(?i)entrada_facilitada.*especial', 'Entrada facilitada · tabela especial'), (r'(?i)entrada_facilitada', 'Entrada facilitada'),
    (r'(?i)campanha_enquadrada', 'Campanha enquadrada HIS/HMP'), (r'(?i)50_50.*especial.*enquadrad', 'Tabela especial enquadrada 50/50'), (r'(?i)50_50.*enquadrad', 'Enquadrada HIS/HMP 50/50'), (r'(?i)especial.*enquadrad', 'Tabela especial enquadrada HIS/HMP'),
    (r'(?i)enquadrad', 'Enquadrada HIS/HMP'), (r'(?i)especial.*fluxo', 'Tabela especial · fluxo padrão'), (r'(?i)especial', 'Tabela especial'),
    (r'(?i)decorad', 'Decorado'), (r'_A_VISTA|(?i:_AV_)', 'À vista'), (r'(?i)adimpl.*303', 'Adimplência · NR 303'), (r'(?i)adimpl.*_NR_', 'Adimplência · NR'),
    (r'(?i)adimpl', 'Adimplência'), (r'(?i)loja', 'Lojas'), (r'(?i)_NR_FLUXO|FLUXO_GERAL_NR', 'Fluxo geral · NR'),
    (r'(?i)_R_FLUXO', 'Fluxo geral · residencial'), (r'(?i)R2V', 'Fluxo geral · R2V'), (r'(?i)fluxo_geral|f_geral', 'Fluxo geral'),
    (r'(?i)fluxo_padr|_padr', 'Fluxo padrão'), (r'.', 'Tabela de dezembro')]
FASE = {'Prontos': 'pronto', 'Em Obras': 'obras', 'Em Lançamento': 'lanc', 'Breve Lançamento': 'lanc'}

def slugify(s): return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()).strip('-')
def nice(n):
    keep = {'ON', 'VN', 'H', 'NR', 'HIS', 'HMP'}
    return ' '.join(w if w in keep else (w.lower() if w in ('DE', 'DA', 'DO', 'DOS', 'DAS') else w.capitalize()) for w in n.split())

def parse(pdf):
    t = subprocess.run(['pdftotext', '-layout', str(pdf), '-'], capture_output=True, text=True).stdout
    rows = []
    for l in t.splitlines():
        s = STATUS.search(l)
        us = [m for m in UNIT.finditer(l) if re.sub(r'[\s\d-]', '', m.group(1)).upper() not in BADU and not re.match(r'(?i)(ao|ate|r2v|nr)\b', m.group(1))]
        if not (s and us): continue
        money = [val(m) for m in MONEY.findall(l)]
        if not money or max(money) < 50000: continue
        a = AREA.search(l)
        rows.append({'unit': re.sub(r'\s', '', us[0].group(1)), 'area': float(a.group(1).replace(',', '.')) if a else None,
                     'status': s.group(0), 'total': max(money), 'nr': bool(re.search(r'N[ÃA]O RESIDENCIAL|\bNR\b', l)),
                     'loja': bool(re.search(r'(?i)loja|comercial|fachada', l)) or bool(re.match(r'(?i)l', us[0].group(1)))})
    return rows

catalog = json.loads((t := (R / 'dist/catalogo-projetos.js').read_text())[t.index('['):t.rindex(']') + 1])
cat = {p['name']: p for p in catalog}
old = json.loads(OUT.read_text())
oldby = {i['catalogo']: i for i in old['itens']}
oldby['ON VILA OLÍMPIA'] = oldby.get('ON VILA OLÍMPIA', {})
oldby['VITACON VENÂNCIO AIRES 38'] = oldby.get('VITACON VENÂNCIO AIRES 38', {})

pdfs = sorted(p for p in SRC.glob('*.pdf') if 'DEZEMBRO' in p.name.upper())
seen, itens, downloads = set(), [], []
if DEST.exists(): shutil.rmtree(DEST)
DEST.mkdir(parents=True)
for nome, pre in PROJ.items():
    files = []
    for p in pdfs:
        if not p.name.startswith(pre + '_'): continue
        rows = parse(p)
        if not rows: continue  # tabela vazia (só cabeçalho)
        # cópias "(1)": o PDF muda só a data de geração, então a comparação é pelo conteúdo das linhas
        h = hashlib.md5((re.sub(r' \(\d\)$', '', p.stem) + json.dumps(rows, sort_keys=True)).encode()).hexdigest()
        if h in seen: continue
        seen.add(h)
        tipo = next(lbl for rx, lbl in TIPOS if re.search(rx, p.stem))
        files.append({'pdf': p, 'tipo': tipo, 'rows': rows, 'geral': not VARIANT.search(p.stem.replace(' (1)', ''))})
    if not files: print('sem tabela com unidades:', nome); continue
    c = cat.get(nome if nome != 'ON VILA OLÍMPIA' else 'ON VILA OLÍMPIA') or {}
    slug = c.get('slug') or slugify(nome)
    used = set()
    for f in files:
        fn = f"{slug}-{slugify(f['tipo'])}.pdf"
        n = 2
        while fn in used: fn = f"{slug}-{slugify(f['tipo'])}-{n}.pdf"; n += 1
        used.add(fn); shutil.copy(f['pdf'], DEST / fn); f['url'] = f'/materiais/tabelas-dezembro-2026/{fn}'
    base = [f for f in files if f['geral']] or [f for f in files if 'especial' in f['tipo'].lower() and 'HIS' not in f['tipo']]
    best = {}
    for f in base:
        for r in f['rows']:
            if r['status'].startswith('Dispon') and not r['loja'] and (r['unit'] not in best or r['total'] < best[r['unit']]['total']):
                best[r['unit']] = r
    downloads.append({'empreendimento': {'ALAMEDA JAÚ': 'Vitacon Alameda Jaú', 'VITACON VILA OLIMPIA': 'Vitacon Vila Olímpia'}.get(nome) or oldby.get(nome, {}).get('nome') or nice(nome), 'slug': slug,
                      'tabelas': [{'titulo': f['tipo'], 'arquivo': f['url'], 'unidades': sum(r['status'].startswith('Dispon') for r in f['rows'])} for f in files]})
    if not best:
        print('só lojas / sem apartamento disponível:', nome); continue
    rs = list(best.values())
    o = oldby.get(nome, {})
    areas = [r['area'] for r in rs if r['area']]
    cats = (['NR'] if any(r['nr'] for r in rs) else []) + (['Residencial'] if any(not r['nr'] for r in rs) else [])
    itens.append({
        'nome': o.get('nome') or nice(nome), 'catalogo': nome, 'bairro': o.get('bairro') or c.get('publicDistrict', ''),
        'endereco': o.get('endereco', ''), 'status': o.get('status') or FASE.get(c.get('phase'), 'obras'),
        'categorias': ' / '.join(cats), 'tipologias': o.get('tipologias', ''),
        'metragemMin': min(areas) if areas else None, 'metragemMax': max(areas) if areas else None,
        'aPartirDe': round(min(r['total'] for r in rs)), 'descontoMax': 0, 'unidades': len(rs),
        'ultimasUnidades': len(rs) <= 3, 'mapa': o.get('mapa', ''), 'pasta': o.get('pasta', ''),
        'tabela': base[0]['url'], 'tabelaFonte': base[0]['tipo'], 'foto': o.get('foto', '')})
    print(f"{nome:28} {len(rs):3} un. a partir de {min(r['total'] for r in rs):>13,.2f}  {itens[-1]['metragemMin']}-{itens[-1]['metragemMax']} m²  [{base[0]['tipo']}]")

shutil.copy(SRC.parent / 'catalogo-lojas.pdf', R / 'dist/materiais/catalogo-lojas-dezembro-2026.pdf') if (SRC.parent / 'catalogo-lojas.pdf').exists() else None
new = {'mes': MES, 'geradoEm': '2026-12-03', 'pdf': '',
       'aviso': old.get('aviso', 'Estoque sujeito à disponibilidade. Valores e condições sujeitos a alteração sem aviso prévio.'),
       'fotoCredito': old.get('fotoCredito', ''),
       'notaValores': 'Valores “a partir de” das tabelas normais de dezembro/2026 (sem desconto), exportadas do CVCRM em 03/12/2026: menor valor total entre as unidades disponíveis da tabela geral de cada empreendimento. Lojas ficam fora do “a partir de”.',
       'tabelasMes': downloads,
       'lojas': {'titulo': 'Lojas para apresentar · dezembro 2026', 'arquivo': '/materiais/catalogo-lojas-dezembro-2026.pdf',
                 'resumo': 'Fichas com área, valor total, ato e financiamento, condições de pagamento e plantas. Para comparar, escolher e enviar ao cliente. Para locação, considere 1% do preço de venda.',
                 'destaques': ['32 lojas no comparativo', '22 empreendimentos', 'R$ 1,18 mi a R$ 19,8 mi', '8 lojas com planta']},
       'itens': itens}
OUT.write_text(json.dumps(new, ensure_ascii=False, indent=1))
print(len(itens), 'empreendimentos na vitrine ·', sum(len(d['tabelas']) for d in downloads), 'tabelas para download')
