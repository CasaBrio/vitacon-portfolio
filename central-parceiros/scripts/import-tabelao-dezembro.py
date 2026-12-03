#!/usr/bin/env python3
"""Tabelão de Dezembro/2026 (estoque com desconto) + Tabelão VN Millennium, por cima das tabelas normais do CVCRM.

Uso (a partir de central-parceiros/), depois de scripts/import-dezembro.py:
    python3 scripts/import-tabelao-dezembro.py <Tabelão Geral Estoque.pdf> <Tabela VN Millennium.pdf> [<Tabelão HIS-HMP.pdf>]

- Empreendimentos do Tabelão: "a partir de" = menor valor com desconto; desconto = valor da linha sobre a
  TABELA 03/12 (se a coluna DESCONTO do PDF divergir, aparece no relatório); metragem e unidades do Tabelão.
- VN Millennium: só unidades "Disponível"; valor de campanha = TOTAL - FLUXO; desconto sobre o VALOR TOTAL.
- Tabelão HIS/HMP (opcional): unidades enquadradas somam ao empreendimento (menor valor, faixa de desconto, unidades)
  e geram o bloco HIS/HMP do card (nível de prioridade, bônus de comissão, fluxo).
- Empreendimentos fora do Tabelão continuam com o valor cheio das tabelas normais de dezembro (sem selo).
- Copia os dois PDFs para dist/materiais/ e preenche os campos de campanha do oportunidades.json.
"""
import json, re, subprocess, sys, shutil
from pathlib import Path

R = Path(__file__).resolve().parent.parent
TAB, MIL = Path(sys.argv[1]), Path(sys.argv[2])
HISP = Path(sys.argv[3]) if len(sys.argv) > 3 else None
OUT = R / 'dist/vitrine/oportunidades.json'
num = lambda s: float(s.replace('.', '').replace(',', '.'))
N = r'([\d.]+,\d+)'
text = lambda p: subprocess.run(['pdftotext', '-layout', str(p), '-'], capture_output=True, text=True).stdout

RE = re.compile(r'^\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ ]+?)\s{2,}(U - \d+|[A-Z]{1,2}-?\d+)\s+(NR|RESIDENCIAL|R2V)\s+dez/26\s+'
                + r'\s+'.join([N] * 5) + r'\s+(\d+%|preço promocional)\s+(Sim|Não)\s+(Sim|Não)')
rows, avisos = [], []
for line in text(TAB).splitlines():
    m = RE.match(line)
    if not m: continue
    proj, un, tipo, area, tab, pm2, dpm2, preco, d, decor, renda = m.groups()
    area, tab, preco = num(area), num(tab), num(preco)
    promo = 'promo' in d
    real = 1 - preco / tab
    if not promo and abs(real - int(d[:-1]) / 100) > 0.006:
        avisos.append(f'{proj} {un}: PDF {d}, valor aplica {real:.1%}')
    assert abs(num(dpm2) * area - preco) < max(5, preco * 0.002) or promo, line
    rows.append({'proj': proj.strip(), 'unit': un.replace(' ', ''), 'tipo': tipo, 'area': area, 'tab': tab, 'preco': preco,
                 'desc': round(real, 4), 'promo': promo, 'decor': decor == 'Sim', 'renda': renda == 'Sim'})
assert len(rows) == text(TAB).count('dez/26'), (len(rows), 'linhas não lidas')

RM = re.compile(r'^\s*TORRE \w+\s+([A-Z]-\d+)\s+' + N + r'\s+(Disponível|Reservada|Vendida)\s+R\$\s*' + N + r'\s+R\$\s*' + N + r'\s+R\$\s*' + N
                + r'\s+[\d.]+\s+R\$\s*' + N + r'\s+[\d.]+\s+R\$\s*' + N)
mil = []
for line in text(MIL).splitlines():
    m = RM.match(line)
    if not m: continue
    un, area, st, total, ato, fin, avista, fluxo = m.groups()
    total, fluxo, avista = num(total), num(fluxo), num(avista)
    assert abs(num(ato) + num(fin) - total) < 1, line
    if st != 'Disponível': continue
    rows.append({'proj': 'VN MILLENNIUM FARIA LIMA', 'unit': un, 'tipo': 'RESIDENCIAL', 'area': num(area), 'tab': total, 'preco': fluxo,
                 'avista': avista, 'desc': round(1 - fluxo / total, 4), 'promo': False, 'decor': False, 'renda': False})
    mil.append(un)
assert len(mil) == 10, mil

his_n = 0
if HISP:
    RH = re.compile(r'^\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ ]+?)\s{2,}([A-Z]{1,2}-?\d+)\s+(HIS|HMP)\s+DEZEMBRO ENQUADRADO\s+' + r'\s+'.join([N] * 5)
                    + r'\s+(\d+)%\s+NÍVEL (\d)\s+\+(\d+)%\s+(30/70 - \d+% DE ATO)')
    for line in text(HISP).splitlines():
        m = RH.match(line)
        if not m: continue
        proj, un, tipo, area, tab, pm2, dpm2, preco, d, niv, com, fluxo = m.groups()
        area, tab, preco = num(area), num(tab), num(preco)
        real = 1 - preco / tab
        if abs(real - int(d) / 100) > 0.006: avisos.append(f'{proj} {un}: PDF {d}%, valor aplica {real:.1%}')
        assert abs(num(dpm2) * area - preco) < max(5, preco * 0.002), line
        rows.append({'proj': proj.strip(), 'unit': un, 'tipo': tipo, 'area': area, 'tab': tab, 'preco': preco, 'desc': round(real, 4),
                     'promo': False, 'decor': False, 'renda': False, 'nivel': int(niv), 'bonus': int(com) / 100, 'fluxo': fluxo.replace(' DE ATO', ' de ato')})
        his_n += 1
    assert his_n == text(HISP).count('DEZEMBRO ENQUADRADO'), (his_n, 'linhas HIS/HMP não lidas')

# nomes do Tabelão -> catálogo do site
ALIAS = {'ON FLÓRIDA': 'ON FLÓRIDA', 'VITACON VENANCIO AIRES': 'VITACON VENÂNCIO AIRES 38'}
d = json.loads(OUT.read_text())
byCat = {i['catalogo']: i for i in d['itens']}
# empreendimentos do Tabelão que não vieram nas tabelas normais do CVCRM: dados do mês anterior (git) ou do catálogo
prev = json.loads(subprocess.run(['git', 'show', 'cdbdad4^:central-parceiros/dist/vitrine/oportunidades.json'], cwd=R, capture_output=True, text=True).stdout)
prevBy = {i['catalogo']: i for i in prev['itens']}
FOTO = 'https://elkvnyjzybigivshivox.supabase.co/storage/v1/object/public/vitrine/fachadas/{}.jpg'

projs = list(dict.fromkeys(r['proj'] for r in rows))
for p in projs:
    rs = [r for r in rows if r['proj'] == p]
    cat = ALIAS.get(p, p)
    it = byCat.get(cat)
    if not it:
        o = prevBy[cat]
        it = {k: o[k] for k in ('nome', 'catalogo', 'bairro', 'endereco', 'status', 'categorias', 'tipologias', 'mapa', 'pasta', 'foto') if k in o}
        it['tabela'] = ''
        d['itens'].append(it); byCat[cat] = it
        print('incluído a partir do mês anterior:', cat)
    disc = [r['desc'] for r in rs if not r['promo']]
    it.update({
        'metragemMin': min(r['area'] for r in rs), 'metragemMax': max(r['area'] for r in rs),
        'aPartirDe': round(min(r['preco'] for r in rs)),
        'descontoMax': round(max(disc), 2) if disc else 0, 'descontoMin': round(min(disc), 2) if disc else 0,
        'precoPromocional': any(r['promo'] for r in rs), 'decorado': any(r['decor'] for r in rs),
        'unidades': len(rs), 'tabelao': True,
        'categorias': ' / '.join(t for t in ('NR', 'Residencial', 'HIS', 'HMP', 'R2V') if any({'NR': 'NR', 'RESIDENCIAL': 'Residencial', 'R2V': 'R2V', 'HIS': 'HIS', 'HMP': 'HMP'}[r['tipo']] == t for r in rs)),
        'ultimasUnidades': len(rs) <= 3})
    hs = [r for r in rs if 'nivel' in r]
    if hs:
        it['hisHmp'] = {'unidades': len(hs), 'nivel': hs[0]['nivel'], 'bonusComissao': hs[0]['bonus'], 'fluxo': hs[0]['fluxo'],
                        'aPartirDe': round(min(r['preco'] for r in hs))}
    else:
        it.pop('hisHmp', None)
    if p == 'VN MILLENNIUM FARIA LIMA':
        it['aVista'] = round(min(r['avista'] for r in rs))
    print(f"{cat:30} {len(rs):3} un. a partir de {it['aPartirDe']:>10,}  desconto {it['descontoMin']:.0%}–{it['descontoMax']:.0%}{'  (preço promocional)' if it['precoPromocional'] else ''}")

# itens fora do Tabelão: sem campos de campanha
for it in d['itens']:
    if not it.get('tabelao'):
        for k in ('descontoMin', 'precoPromocional', 'decorado', 'aVista', 'hisHmp'): it.pop(k, None)
        it['descontoMax'] = 0
        it['tabelao'] = False

shutil.copy(TAB, R / 'dist/materiais/tabelao-estoque-dezembro-2026.pdf')
shutil.copy(MIL, R / 'dist/materiais/tabelao-vn-millennium-dezembro-2026.pdf')
if HISP: shutil.copy(HISP, R / 'dist/materiais/tabelao-his-hmp-dezembro-2026.pdf')
n_tab = sum(1 for r in rows if 'nivel' not in r)
d.update({
    'campanha': 'Tabelão de Dezembro', 'campanhaArtigo': 'no',
    'fontes': ['Tabelão Geral de Estoque dez/26 (tabela 03/12/2026)', 'Tabelão VN Millennium dezembro/2026'] + (['Tabelão HIS/HMP dez/26 (tabela 03/12/2026)'] if HISP else []),
    'tabelas': [
        {'titulo': 'Tabelão de Estoque', 'sub': f'PDF · {n_tab - len(mil)} unidades · tabela 03/12', 'arquivo': '/materiais/tabelao-estoque-dezembro-2026.pdf'},
        {'titulo': 'Tabelão VN Millennium', 'sub': f'PDF · {len(mil)} unidades disponíveis', 'arquivo': '/materiais/tabelao-vn-millennium-dezembro-2026.pdf'}]
        + ([{'titulo': 'Tabelão HIS/HMP', 'sub': f'PDF · {his_n} unidades enquadradas · até +20% de comissão', 'arquivo': '/materiais/tabelao-his-hmp-dezembro-2026.pdf'}] if HISP else []),
})
d['tabelasMes'] = [g for g in d['tabelasMes'] if g.get('slug') != 'tabelao']
d['tabelasMes'].insert(0, {'empreendimento': 'Tabelão de Dezembro · estoque com desconto', 'slug': 'tabelao', 'destaque': True,
    'tabelas': [{'titulo': f'Tabelão de Estoque ({len({r["proj"] for r in rows if "nivel" not in r}) - 1} empreendimentos)', 'arquivo': '/materiais/tabelao-estoque-dezembro-2026.pdf', 'unidades': n_tab - len(mil)},
                {'titulo': 'Tabelão VN Millennium', 'arquivo': '/materiais/tabelao-vn-millennium-dezembro-2026.pdf', 'unidades': len(mil)}]
               + ([{'titulo': 'Tabelão HIS/HMP (enquadrados)', 'arquivo': '/materiais/tabelao-his-hmp-dezembro-2026.pdf', 'unidades': his_n}] if HISP else [])})
OUT.write_text(json.dumps(d, ensure_ascii=False, indent=1))
print(len(projs), 'empreendimentos com desconto ·', len(rows), 'unidades (', his_n, 'HIS/HMP) ·', len(d['itens']), 'na vitrine')
print('Divergências do % no PDF:', avisos or 'nenhuma')
