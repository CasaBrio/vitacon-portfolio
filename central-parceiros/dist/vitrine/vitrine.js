'use strict';
// Vitrine de oportunidades.
// Lista oficial do mês: /vitrine/oportunidades.json (gerado a partir dos tabelões do mês).
// Campos de campanha (opcionais): campanha, materiais, descontoMin, unidades, hisHmp, precoPromocional, decorado.
// Apresentação e book de cada empreendimento: catalogo-projetos.js e materiais-publicos.js da Central.
(() => {
  const WA = '5511998885850';
  const APRESENTACAO = slug => `/empreendimentos/${slug}/`;
  const S = {pronto: 'Pronto', obras: 'Em obras', lanc: 'Lançamento'};
  const KEEP = new Set(['ON', 'VN', 'H']);
  const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const nice = name => String(name).split(/\s+/).map((w, i) => {
    if (KEEP.has(w)) return w;
    const l = w.toLocaleLowerCase('pt-BR');
    if (i > 0 && SMALL.has(l)) return l;
    return l.charAt(0).toLocaleUpperCase('pt-BR') + l.slice(1);
  }).join(' ');
  const m2 = n => Number(n).toLocaleString('pt-BR', {maximumFractionDigits: 2});
  const brl = v => v >= 1e6
    ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' mi'
    : 'R$ ' + Math.round(v / 1000).toLocaleString('pt-BR') + ' mil';
  const pct = v => Math.round(v * 100) + '%';
  const slugOf = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Taxas de comissão do programa de parcerias (mesmas da tabela da página).
  const COMISSAO = {estoque: {pf: 0.03, pj: 0.045}, lanc: {pf: 0.03, pj: 0.04}};
  const reais = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  const comissao = e => { const t = COMISSAO[e.st === 'lanc' ? 'lanc' : 'estoque']; return {pf: e.preco * t.pf, pj: e.preco * t.pj, t}; };
  const wa = text => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
  const waVisita = n => wa(`Olá Luigi, sou corretor(a) parceiro(a) e quero agendar uma visita ao ${n} com o meu cliente.\nMeu nome: \nData e horário de preferência: \nPerfil do cliente (morar ou investir): `);
  let campanha = '', art = 'na';
  const naCampanha = () => `${art} ${campanha}`;
  const waTabela = n => wa(`Olá Luigi, sou parceiro e tenho cliente com perfil para o ${n}${campanha ? ' ' + naCampanha() : ''}. Pode me enviar as unidades disponíveis e as condições?`);
  const offTxt = e => e.desconto ? (e.dmin && e.dmin !== e.desconto ? `${pct(e.dmin)} a ${pct(e.desconto)} off` : `${pct(e.desconto)} off`) : (e.promo ? 'Preço promocional' : '');

  const catalog = Array.isArray(window.CATALOGO_PROJETOS) ? window.CATALOGO_PROJETOS : [];
  const books = window.MATERIAL_PUBLICO || {};
  const fotosVtc = window.FOTOS_VITACON || {};
  // Foto do site da Vitacon primeiro; se não abrir, tenta a do Supabase (data-alt) e depois some.
  window.vtFotoErro = img => { const alt = img.dataset.alt; if (alt) { img.removeAttribute('data-alt'); img.src = alt; } else img.remove(); };
  const byName = new Map(catalog.map(p => [p.name, p]));

  let D = [];
  let st = 'all';
  let perfil = '';
  // Entradas por perfil de cliente: regra de seleção e argumento de venda de cada uma.
  const PERFIS = [
    {id: 'investidor', nome: 'Cliente investidor', sub: 'Studios com perfil para locação',
      ok: e => (/\bNR\b/.test(e.categorias) || e.decorado) && /studio/i.test(e.tipologias) && e.preco <= 520000,
      arg: 'Unidades compactas em bairros com alta procura por locação. A Housi Decor entrega o apartamento decorado e pronto para alugar, e a Housi Gestão cuida de tudo: precificação dinâmica, limpeza, manutenção, vistorias e atendimento 24 horas. Só na capital paulista o déficit habitacional é de 369 mil moradias (Plano Municipal de Habitação).'},
    {id: 'primeiro', nome: 'Primeiro imóvel', sub: 'HIS e HMP, menores tickets',
      ok: e => /HIS|HMP/.test(e.categorias),
      arg: 'Unidades HIS e HMP com valores de entrada. Em 2026, a renda familiar máxima é de R$ 4.863 para HIS-1, R$ 9.726 para HIS-2 e R$ 16.210 para HMP (Prefeitura de São Paulo). Confirme o enquadramento do cliente antes de enviar a proposta.'},
    {id: 'morar', nome: 'Morar já', sub: 'Prontos para mudar',
      ok: e => e.st === 'pronto',
      arg: 'Prontos para mudar, sem esperar a obra. Endereços nos Jardins, Paraíso, Brooklin, Moema, Itaim e Vila Mariana, perto de trabalho, serviços e transporte. Ótimo para o cliente que quer visitar o apartamento de verdade antes de decidir.'},
    {id: 'alto', nome: 'Alto padrão', sub: 'Plantas amplas e endereços nobres',
      ok: e => (e.max || 0) >= 100 || e.preco >= 650000,
      arg: 'Plantas amplas, duplex e coberturas em endereços como Itaim, Jardins, Paraíso e Perdizes. Para o cliente que busca espaço, acabamento e um endereço reconhecido.'}
  ];
  let defaultPara = 'SELEÇÃO PARA PARCEIROS';

  function build(data) {
    D = (data.itens || []).map((it, i) => {
      const c = byName.get(it.catalogo) || {};
      const slug = c.slug || '';
      return {
        id: 'e' + i,
        nome: it.nome,
        bairro: it.bairro,
        endereco: it.endereco,
        st: S[it.status] ? it.status : 'obras',
        categorias: it.categorias,
        tipologias: it.tipologias,
        min: it.metragemMin, max: it.metragemMax,
        preco: it.aPartirDe,
        desconto: it.descontoMax || 0,
        camp: !!it.tabelao || !!it.descontoMax || !!it.precoPromocional,
        avista: it.aVista || 0,
        dmin: it.descontoMin || 0,
        promo: !!it.precoPromocional,
        decorado: !!it.decorado,
        unidades: it.unidades || 0,
        his: it.hisHmp || null,
        ultimas: !!it.ultimasUnidades,
        mapa: it.mapa, pasta: it.pasta, tabela: it.tabela, tabelaFonte: it.tabelaFonte || '', foto: it.foto || fotosVtc[slug] || '',
        slug,
        explorar: slug && c.presentationAvailable !== false ? APRESENTACAO(slug) : '',
        book: slug ? books[slug] || '' : ''
      };
    });
  }

  function header(data) {
    const n = D.length, mes = data.mes || '';
    campanha = data.campanha || ''; art = data.campanhaArtigo || 'na';
    const C = campanha ? D.filter(e => e.camp) : D;
    const cheapest = [...C].sort((a, b) => a.preco - b.preco)[0];
    const maxDisc = Math.max(0, ...D.map(e => e.desconto));
    const count = k => D.filter(e => e.st === k).length;
    const units = C.reduce((s, e) => s + (e.unidades || 0), 0);
    const maxBonus = Math.max(0, ...D.map(e => e.his ? e.his.bonusComissao : 0));
    $('h1-n').textContent = n;
    if (campanha) {
      $('h1').innerHTML = `${n} prédios. <em>Até ${pct(maxDisc)} off</em> ${esc(naCampanha())}.`;
      $('bn-strip').hidden = false;
      $('bn-strip-name').textContent = campanha.toUpperCase();
      $('bn-strip-mes').textContent = `Vitacon · ${mes.toLowerCase()}`;
    }
    $('lede').textContent = campanha && cheapest
      ? `${units ? units + ' unidades' : n + ' empreendimentos'} com desconto ${naCampanha()}, em ${C.length} empreendimentos, a partir de ${brl(cheapest.preco)} no ${cheapest.nome}${cheapest.nome.toLowerCase().includes(cheapest.bairro.toLowerCase()) ? '' : ` (${cheapest.bairro})`}. Cada andar da torre é um empreendimento: toque para ver.`
      : cheapest
      ? `${n} empreendimentos selecionados, a partir de ${brl(cheapest.preco)} no ${cheapest.nome}${cheapest.nome.toLowerCase().includes(cheapest.bairro.toLowerCase()) ? '' : ` (${cheapest.bairro})`}. Cada andar da torre é um empreendimento: toque para ver.`
      : 'Cada andar da torre é um empreendimento. Toque para ver.';
    if (!campanha && data.notaValores) $('vit-sub').textContent = `Valores “a partir de” das tabelas de ${mes.toLowerCase()}, sem desconto. Filtre pelo perfil do seu cliente, baixe a tabela do empreendimento ou peça as unidades no WhatsApp.`;
    $('vit-month').textContent = campanha ? `${campanha} · ${mes.toLowerCase()}` : mes ? `Valores de ${mes.toLowerCase()}` : 'Valores do mês';
    if (campanha) $('vit-sub').textContent = `Maiores descontos primeiro. Nos ${C.length} empreendimentos com selo, o “a partir de” já tem o desconto ${naCampanha()}; os demais mostram o valor cheio da tabela de ${mes.toLowerCase().split('/')[0]}. Filtre pelo perfil do seu cliente e peça as unidades no WhatsApp.`;
    defaultPara = campanha ? `${/^tabel/i.test(campanha) ? '' : 'TABELÃO '}${campanha.toUpperCase()} · SELEÇÃO PARA PARCEIROS` : mes ? `CATÁLOGO ${mes.toUpperCase()} · SELEÇÃO PARA PARCEIROS` : 'SELEÇÃO PARA PARCEIROS';
    const fontes = (data.fontes || []).join(' e ');
    $('note').textContent = `${data.aviso || 'Estoque, valores e condições sujeitos a confirmação.'} ${fontes ? `Valores dos tabelões: ${fontes}; preços “a partir de” já com o desconto da campanha e metragens das unidades do tabelão. ${D.some(e => e.his) ? 'Unidades HIS/HMP exigem enquadramento do comprador; “+X% de comissão” é o texto da coluna Comissão do tabelão. ' : ''}${data.notaValores ? 'Empreendimentos sem selo: ' + data.notaValores : ''}` : (data.notaValores || `Valores das tabelas de ${mes.toLowerCase()}.`)} Material de uso exclusivo de corretores e imobiliárias parceiras.`;
    const stats = campanha ? [
      [units || n, units ? 'unidades com desconto' : 'empreendimentos'],
      ['até ' + pct(maxDisc), 'de desconto'],
      ...(maxBonus ? [['+' + pct(maxBonus), 'de comissão em HIS/HMP']] : []),
      [C.length, 'empreendimentos com desconto'],
      ...(maxBonus ? [] : [[count('pronto'), 'prontos para morar']])
    ] : [
      [n, 'empreendimentos'],
      [count('pronto'), 'prontos para morar'],
      [count('obras'), 'em obras'],
      maxDisc ? ['até ' + pct(maxDisc), 'de desconto'] : [new Set(D.map(e => e.bairro)).size, 'bairros de São Paulo']
    ];
    $('stats').innerHTML = stats.map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
    ['pronto', 'obras', 'lanc'].forEach(k => { $('st-' + k).hidden = !count(k); const l = $('lg-' + k); if (l) l.hidden = !count(k); });
    document.querySelectorAll('[data-pdf]').forEach(a => {
      if (data.pdf) { a.href = data.pdf; a.hidden = false; } else a.hidden = true;
    });
    const label = $('pdf-label');
    if (label && mes) label.textContent = `Catálogo ${mes} em PDF`;
    campaignBox(data);
  }

  // Bloco da campanha do mês com os materiais de divulgação (some se o JSON não tiver "materiais").
  function campaignBox(data) {
    const m = data.materiais, box = $('bn-sec');
    if (!box) return;
    const T0 = Array.isArray(data.tabelas) ? data.tabelas : [];
    if (!campanha || (!m && !T0.length)) { box.hidden = true; return; }
    const mm = m || {};
    if (!m) { const p = box.querySelector('.bn p'); if (p) p.textContent = 'Baixe os tabelões com todas as unidades, valores de tabela, valores com desconto e o percentual de cada unidade. Ideal para enviar à sua base.'; }
    $('bn-title').textContent = `${campanha} Vitacon`;
    const L = [
      ['apresentacao', 'Apresentação', 'Deck da campanha'],
      ['estoque', 'Materiais Estoque', 'Prontos e em obras'],
      ['lancamento', 'Materiais Lançamento', 'Novidades da carteira'],
      ['private', 'Materiais Private', 'Vitacon Private']
    ].filter(([k]) => mm[k]);
    const T = Array.isArray(data.tabelas) ? data.tabelas : [];
    $('bn-links').innerHTML = T.map(t => `<a class="dl" href="${esc(t.arquivo)}" download><b>↓ ${esc(t.titulo)}</b><span>${esc(t.sub || '')}</span></a>`).join('') + L.map(([k, t, s]) => `<a href="${esc(mm[k])}" target="_blank" rel="noopener"><b>${esc(t)} ↗</b><span>${esc(s)}</span></a>`).join('') +
      (mm.todos ? `<a class="all" href="${esc(mm.todos)}" target="_blank" rel="noopener"><b>Abrir todos os links ↗</b><span>${esc(mm.todos.replace(/^https?:\/\//, ''))}</span></a>` : '');
    const tb = $('tab-btns');
    if (tb) tb.innerHTML = T.map((t, i) => `<a class="btn ${i ? 'btn-ghost' : 'btn-primary'}" href="${esc(t.arquivo)}" download>↓ ${esc(t.titulo)}</a>`).join('');
    const top = $('bn-cta');
    if (top && mm.todos) { top.href = mm.todos; top.hidden = false; top.textContent = `Materiais ${campanha} ↗`; }
    else if (top && T.length) { top.href = T[0].arquivo; top.setAttribute('download', ''); top.removeAttribute('target'); top.hidden = false; top.textContent = `↓ Baixar ${campanha}`; }
    box.hidden = false;
  }

  function picks() {
    if (!D.length) { $('picks').closest('section').hidden = true; return; }
    const by = (f, desc) => [...D].sort((a, b) => desc ? f(b) - f(a) : f(a) - f(b))[0];
    const top = campanha ? [...D].filter(e => e.desconto).sort((a, b) => b.desconto - a.desconto || a.preco - b.preco) : [];
    const items = campanha ? [
      ...top.slice(0, 3).map((e, i) => [i ? 'Desconto em destaque' : 'Maior desconto', e, e => `até ${pct(e.desconto)} off · ${e.bairro} · a partir de ${brl(e.preco)}`]),
      D.some(e => e.his) ? ['Bônus HIS/HMP', by(e => e.his ? -e.his.bonusComissao * 1e8 + e.preco : 1e15), e => `+${pct(e.his.bonusComissao)} de comissão · ${e.bairro} · a partir de ${brl(e.preco)}`]
        : ['Menor ticket', by(e => e.preco), e => `${e.desconto ? pct(e.desconto) + ' off · ' : ''}${e.bairro} · a partir de ${brl(e.preco)}`]
    ] : [
      ['Menor ticket', by(e => e.preco), e => `${S[e.st]} · ${e.bairro} · a partir de ${brl(e.preco)}`],
      ['Maior desconto', by(e => e.desconto, true), e => e.desconto ? `até ${pct(e.desconto)} off · ${e.bairro} · a partir de ${brl(e.preco)}` : ''],
      ['Bônus HIS/HMP', by(e => e.his ? -e.his.bonusComissao * 1e8 - e.preco : 1e15), e => e.his ? `+${pct(e.his.bonusComissao)} de comissão · ${e.bairro} · a partir de ${brl(e.preco)}` : ''],
      ['Últimas unidades', D.find(e => e.ultimas), e => `${S[e.st]} · ${e.bairro} · a partir de ${brl(e.preco)}`],
      ['Maior metragem', by(e => e.max || 0, true), e => `até ${m2(e.max)} m² · ${e.bairro} · a partir de ${brl(e.preco)}`]
    ];
    const seen = new Set();
    $('picks').innerHTML = items.filter(([, e, f]) => e && f(e) && !seen.has(e.id) && seen.add(e.id)).slice(0, 4).map(([t, e, f]) =>
      `<button type="button" class="pick" data-id="${e.id}"><div class="eyebrow">${esc(t)}</div><strong>${esc(e.nome)}</strong><span>${esc(f(e))}</span></button>`).join('');
    $('picks').querySelectorAll('.pick').forEach(b => b.addEventListener('click', () => focusCard(D.find(e => e.id === b.dataset.id))));
  }

  function launches() {
    const L = catalog.filter(p => p.featuredLaunch);
    if (!L.length) { $('lanc-sec').hidden = true; return; }
    $('launches').innerHTML = L.map(p => {
      const n = nice(p.name), slug = p.slug;
      const inList = D.find(e => byName.get(p.name) && e.nome.toLowerCase() === n.toLowerCase());
      const from = inList ? ` · a partir de ${brl(inList.preco)}` : '';
      const btns = [
        p.launchUrl && `<a class="btn btn-primary" href="${esc(p.launchUrl)}" target="_blank" rel="noopener">Materiais ↗</a>`,
        slug && p.presentationAvailable !== false && `<a class="btn btn-ghost" href="${esc(APRESENTACAO(slug))}">Explorar projeto</a>`,
        slug && books[slug] && `<a class="btn btn-ghost" href="${esc(books[slug])}" target="_blank" rel="noopener">Book ↗</a>`,
        `<a class="btn btn-ghost" href="${esc(wa(`Olá Luigi, sou parceiro e gostaria de solicitar as tabelas e os espelhos de vendas atualizados do ${n}.`))}" target="_blank" rel="noopener">Pedir tabela e espelho</a>`
      ].filter(Boolean).join('');
      const sup = (D.find(e => e.nome.toLowerCase() === n.toLowerCase()) || {}).foto || `https://elkvnyjzybigivshivox.supabase.co/storage/v1/object/public/vitrine/fachadas/${slug}.jpg`;
      const foto = fotosVtc[slug] || sup;
      return `<article class="launch has-ph" id="launch-${esc(slug)}"><div class="launch-ph"><img src="${esc(foto)}"${foto !== sup ? ` data-alt="${esc(sup)}"` : ''} alt="Perspectiva ilustrativa do ${esc(n)}" loading="lazy" onerror="if(this.dataset.alt)vtFotoErro(this);else this.parentNode.remove()"></div><div class="launch-body"><div class="eyebrow">Lançamento · ${esc(p.publicDistrict || '')}</div><h3>${esc(n)}</h3>
        <p>${esc([p.area, p.address].filter(Boolean).join(' · '))}${esc(from)}</p><div class="row">${btns}</div></div></article>`;
    }).join('');
  }


  /* Tabelas do mês para download (campo "tabelasMes") e catálogo de lojas (campo "lojas"). Some se o JSON não trouxer. */
  function tabelasMes(data) {
    const sec = $('tabelas-sec'), T = Array.isArray(data.tabelasMes) ? data.tabelasMes : [];
    if (!sec) return;
    const lj = data.lojas;
    if (!T.length && !lj) { sec.hidden = true; return; }
    const mes = (data.mes || '').toLowerCase();
    $('tab-month').textContent = `Tabelas de ${mes}`;
    const n = T.reduce((s, g) => s + g.tabelas.length, 0);
    $('tab-sub').textContent = `${n} tabelas de ${mes} de ${T.length} empreendimentos, como saem do CVCRM: fluxo geral, fluxo padrão e as tabelas especiais, de decorado, à vista, adimplência e HIS/HMP. Confirme disponibilidade e condições antes da proposta.`;
    $('lojas-box').innerHTML = lj ? `<div><div class="eyebrow">Lojas · ${esc(mes)}</div><h2 id="h-lojas">${esc(lj.titulo)}</h2><p>${esc(lj.resumo || '')}</p>
      ${(lj.destaques || []).length ? `<div class="lojas-facts">${lj.destaques.map(d => `<span>${d.replace(/^(\d+)/, '<b>$1</b>')}</span>`).join('')}</div>` : ''}</div>
      <div class="lojas-btns"><a class="btn btn-primary" href="${esc(lj.arquivo)}" download>↓ Baixar catálogo de lojas (PDF)</a><a class="btn btn-ghost" href="${esc(lj.arquivo)}" target="_blank" rel="noopener">Abrir para ver ↗</a>${T.length ? '<a class="btn btn-ghost" href="#tabelas-sec">Tabelas de ' + esc(mes.split('/')[0]) + ' ↓</a>' : ''}</div>` : '';
    $('lojas-sec').hidden = !lj;
    $('lojas-cta').hidden = !lj;
    $('tab-list').innerHTML = T.map(g => `<details class="tab-g${g.destaque ? ' hl' : ''}" id="tab-${esc(g.slug)}"${g.destaque ? ' open' : ''}><summary><b>${esc(g.empreendimento)}</b><span>${g.tabelas.length} ${g.tabelas.length > 1 ? 'tabelas' : 'tabela'}</span></summary>
      <ul>${g.tabelas.map(t => `<li><a href="${esc(t.arquivo)}" target="_blank" rel="noopener">${esc(t.titulo)} ↗</a><small>${t.unidades} ${t.unidades === 1 ? 'unidade disponível' : 'unidades disponíveis'}</small></li>`).join('')}</ul></details>`).join('');
    const q = $('tab-q');
    if (q) q.addEventListener('input', () => {
      const v = q.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      $('tab-list').querySelectorAll('.tab-g').forEach(d => { d.hidden = !!v && !d.querySelector('b').textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(v); });
    });
  }

  /* Portfólio completo: empreendimentos do catálogo que não estão na campanha do mês nem nos lançamentos em destaque.
     Sem preço (valores sob consulta); a lista vem de catalogo-projetos.js e se atualiza sozinha quando o tabelão muda. */
  const FASE = {'Prontos': 'pronto', 'Em Obras': 'obras', 'Em Lançamento': 'lanc', 'Breve Lançamento': 'lanc', 'Futuro Lançamento': 'futuro'};
  const FASE_TXT = {pronto: 'Pronto', obras: 'Em obras', lanc: 'Lançamento', futuro: 'Futuro lançamento'};
  const FASE_SEG = {all: 'Todos', pronto: 'Prontos', obras: 'Em obras', lanc: 'Lançamento', futuro: 'Futuros'};
  const FOTO = slug => `https://elkvnyjzybigivshivox.supabase.co/storage/v1/object/public/vitrine/fachadas/${slug}.jpg`;
  let portfFase = 'all', P = [];
  function portfolio(data) {
    const sec = $('portfolio');
    if (!sec) return;
    const inCamp = new Set((data.itens || []).map(it => it.catalogo));
    const ordem = ['pronto', 'obras', 'lanc', 'futuro'];
    P = catalog.filter(p => p.slug && !inCamp.has(p.name) && !p.featuredLaunch)
      .map(p => ({...p, fase: FASE[p.phase] || 'futuro', nome: nice(p.name.replace(/\s+—\s+/, ' · '))}))
      .sort((a, b) => ordem.indexOf(a.fase) - ordem.indexOf(b.fase) || a.nome.localeCompare(b.nome, 'pt'));
    if (!P.length) { sec.hidden = true; return; }
    if (campanha) $('portf-sub').textContent = `Além dos ${D.length} empreendimentos da vitrine, estes também fazem parte do portfólio Vitacon. Valores e unidades sob consulta: peça a tabela atualizada direto ao Luigi.`;
    const n = k => P.filter(p => p.fase === k).length;
    $('portf-seg').innerHTML = Object.entries(FASE_SEG).filter(([k]) => k === 'all' || n(k))
      .map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${k === portfFase}">${esc(t)}${k === 'all' ? '' : ` (${n(k)})`}</button>`).join('');
    $('portf-seg').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      portfFase = b.dataset.f;
      $('portf-seg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      renderPortf();
    });
    renderPortf();
  }
  function renderPortf() {
    const r = P.filter(p => portfFase === 'all' || p.fase === portfFase);
    $('portf-count').textContent = `${r.length} de ${P.length} empreendimentos`;
    const sigla = n => n.replace(/^(Vitacon|ON|VN|Vita|H)\s+/i, '').split(/\s+/).filter(w => !SMALL.has(w.toLowerCase()) && !/^\d/.test(w) && w !== '·').slice(0, 2).map(w => w[0]).join('').toUpperCase();
    $('portf').innerHTML = r.map(p => {
      const futuro = p.fase === 'futuro';
      const msg = futuro
        ? `Olá Luigi, sou parceiro e tenho cliente interessado no ${p.nome}. Pode me avisar sobre o lançamento e as condições?`
        : `Olá Luigi, sou parceiro e tenho cliente com perfil para o ${p.nome}. Pode me enviar as unidades disponíveis, a tabela e o espelho atualizados?`;
      const area = p.area && !/consulte/i.test(p.area) ? p.area : '';
      return `<article class="portf-card" data-s="${p.fase}" id="portf-${esc(p.slug)}">
        <div class="portf-ph"><i aria-hidden="true">${esc(sigla(p.nome))}</i><img src="${esc(fotosVtc[p.slug] || FOTO(p.slug))}"${fotosVtc[p.slug] ? ` data-alt="${esc(FOTO(p.slug))}"` : ''} alt="Perspectiva ilustrativa do ${esc(p.nome)}" loading="lazy" onerror="vtFotoErro(this)"><span class="pill ${p.fase}">${FASE_TXT[p.fase]}</span></div>
        <div class="portf-body"><h3>${esc(p.nome)}</h3><div class="bairro">${esc(p.publicDistrict || '')}</div>
          <div class="meta">${area ? esc(area) + ' · ' : ''}valores sob consulta</div>
          <div class="portf-links">
            <a class="wa" href="${esc(wa(msg))}" target="_blank" rel="noopener">${futuro ? 'Quero ser avisado' : 'Pedir tabela'}</a>
            ${p.presentationAvailable !== false ? `<a href="${esc(APRESENTACAO(p.slug))}">Explorar</a>` : ''}
            ${books[p.slug] ? `<a href="${esc(books[p.slug])}" target="_blank" rel="noopener">Book ↗</a>` : ''}
          </div></div></article>`;
    }).join('');
  }

  /* Torre 3D: um andar por empreendimento, o mais barato na base.
     A rotação é feita em JavaScript (funciona no iPhone e no Android) e dá para girar arrastando o dedo. */
  const tower = $('tower'), tag = $('tag'), stage = $('stage');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let angle = -32, holdUntil = 0, hovering = false, drag = null, last = 0;
  const SPEED = reduce ? 4 : 14; // graus por segundo
  const paint = () => { tower.style.transform = `rotateX(-18deg) rotateY(${angle}deg)`; };
  function tick(t) {
    const dt = last ? Math.min(64, t - last) / 1000 : 0; last = t;
    if (!drag && !hovering && performance.now() > holdUntil) { angle += SPEED * dt; paint(); }
    requestAnimationFrame(tick);
  }
  if (fine) {
    stage.addEventListener('mouseenter', () => { hovering = true; });
    stage.addEventListener('mouseleave', () => { hovering = false; });
  }
  // No celular: ao tocar ou deslizar o dedo sobre a torre, mostra o andar que está sob o dedo.
  const floorAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.floor');
  const touchShow = ev => {
    if (ev.pointerType === 'mouse') return;
    const f = floorAt(ev.clientX, ev.clientY);
    if (f && f._show) { f._show(true); holdUntil = performance.now() + 5000; }
  };
  stage.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.tag')) return;
    drag = {x: ev.clientX, a: angle, moved: false};
    touchShow(ev);
  });
  addEventListener('pointermove', ev => {
    if (!drag) return;
    const dx = ev.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    angle = drag.a + dx * 0.5; paint();
    touchShow(ev);
  });
  const endDrag = () => { if (drag?.moved) holdUntil = performance.now() + 1500; drag = null; };
  addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);

  // Lançamentos em destaque ficam no topo da torre (sem preço; o toque leva ao card do lançamento).
  const towerLaunches = () => catalog.filter(p => p.featuredLaunch && p.slug && !D.some(e => e.nome.toLowerCase() === nice(p.name).toLowerCase()))
    .map(p => ({id: 'L-' + p.slug, nome: nice(p.name), bairro: p.publicDistrict || '', st: 'lanc', launch: true, area: p.area || '', slug: p.slug}));
  function focusLaunch(e) {
    const c = $('launch-' + e.slug);
    if (!c) return;
    c.scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'center'});
    c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1800);
  }
  function buildTower() {
    const floors = [...[...D].sort((a, b) => a.preco - b.preco), ...towerLaunches()];
    const lg = $('lg-lanc'); if (lg && floors.some(e => e.st === 'lanc')) lg.hidden = false;
    tower.style.setProperty('--n', floors.length);
    tower.style.height = `calc(var(--h) * ${floors.length})`;
    tower.innerHTML = '';
    floors.forEach((e, i) => {
      const f = document.createElement('div');
      f.className = 'floor'; f.dataset.s = e.st; f.dataset.id = e.id; f.tabIndex = 0;
      f.setAttribute('role', 'button');
      f.setAttribute('aria-label', e.launch ? `${e.nome}, ${e.bairro}, lançamento` : `${e.nome}, ${e.bairro}, a partir de ${brl(e.preco)}`);
      f.style.bottom = `calc(var(--h) * ${i})`;
      f.style.animationDelay = (0.15 + i * 0.05) + 's';
      f.innerHTML = '<div class="face f-front"></div><div class="face f-back"></div><div class="face f-left"></div><div class="face f-right"></div>' + (i === floors.length - 1 ? '<div class="roof"></div>' : '');
      const show = (withLink) => {
        tag.innerHTML = (e.launch
          ? `<b>${esc(e.nome)}</b><small>${esc(e.bairro)} · <span class="t-long">Lançamento · </span>${esc(e.area)}</small>`
          : `<b>${esc(e.nome)}</b><small>${esc(e.bairro)}<span class="t-st"> · ${S[e.st]}</span> · <span class="t-long">a partir de</span><span class="t-short">desde</span> ${brl(e.preco)}</small>`) +
          (withLink ? `<button type="button" class="tag-go">Ver detalhes ↓</button>` : '');
        tag.classList.toggle('has-go', !!withLink);
        const b = tag.querySelector('.tag-go');
        if (b) b.addEventListener('click', () => (e.launch ? focusLaunch : focusCard)(e));
        tower.querySelectorAll('.floor').forEach(x => x.classList.toggle('on', x === f));
      };
      f._show = show;
      // Computador: clicar leva ao card. Celular: o toque mostra o nome e o botão "Ver detalhes".
      const go = () => { if (drag?.moved) return; holdUntil = performance.now() + 5000; if (fine) { show(); (e.launch ? focusLaunch : focusCard)(e); } else show(true); };
      if (fine) f.addEventListener('mouseenter', show);
      f.addEventListener('focus', show); f.addEventListener('click', go);
      f.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
      tower.append(f);
    });
    paint();
    requestAnimationFrame(tick);
  }

  /* Vitrine */
  const grid = $('grid'), count = $('count'), fB = $('f-bairro'), fT = $('f-ticket'), fS = $('f-sort');
  const sortDefault = () => campanha && D.some(e => e.desconto) ? 'desconto' : 'preco';
  function list() {
    const pf = PERFIS.find(p => p.id === perfil);
    const r = D.filter(e => (!pf || pf.ok(e)) && (st === 'all' || e.st === st) && (!fB.value || e.bairro === fB.value) && (!fT.value || e.preco <= +fT.value));
    const s = fS.value;
    return r.sort(
      s === 'bairro' ? (a, b) => a.bairro.localeCompare(b.bairro, 'pt') || a.preco - b.preco
      : s === 'metragem' ? (a, b) => (b.max || 0) - (a.max || 0)
      : s === 'desconto' ? (a, b) => b.desconto - a.desconto || (b.promo - a.promo) || a.preco - b.preco
      : (a, b) => a.preco - b.preco);
  }
  function render() {
    const r = list(), ids = new Set(r.map(e => e.id));
    const lancOk = (st === 'all' || st === 'lanc') && !perfil && !fB.value && !fT.value;
    tower.querySelectorAll('.floor').forEach(f => f.classList.toggle('dim', f.dataset.id.startsWith('L-') ? !lancOk : !ids.has(f.dataset.id)));
    count.textContent = `${r.length} de ${D.length} empreendimentos`;
    grid.innerHTML = r.length ? r.map(e => `
      <article class="card" id="card-${e.id}" data-slug="${esc(e.slug || '')}">
        ${e.foto ? `<div class="ph"><img src="${esc(e.foto)}" alt="Perspectiva ilustrativa do ${esc(e.nome)}" loading="lazy" onerror="this.parentNode.remove()"><span>Imagem ilustrativa</span></div>` : ''}
        <div class="card-top"><div><h3>${esc(e.nome)}</h3><div class="bairro">${esc(e.bairro)}</div></div>
        <div class="pills"><span class="pill ${e.st}">${S[e.st]}</span>${e.ultimas ? '<span class="pill last">Últimas unidades</span>' : ''}${campanha && offTxt(e) ? `<span class="off">${esc(offTxt(e))}</span>` : ''}</div></div>
        ${e.endereco ? `<a class="addr" href="${esc(e.mapa)}" target="_blank" rel="noopener">${esc(e.endereco)} ↗</a>` : ''}
        <div class="nums">
          <div><small>Metragem</small><b>${e.min === e.max ? m2(e.min) : m2(e.min) + '–' + m2(e.max)} m²</b></div>
          <div class="price"><small>A partir de</small><b>${brl(e.preco)}</b></div>
        </div>
        <div class="meta">${[esc(e.tipologias), e.desconto ? `<b>até ${pct(e.desconto)} de desconto</b>` : '', e.unidades ? `${e.unidades} ${e.unidades > 1 ? 'unidades disponíveis' : 'unidade disponível'}` : ''].filter(Boolean).join(' · ')}</div>
        <div class="meta cat">${esc(e.categorias)}</div>
        ${e.his ? `<div class="his"><b>HIS/HMP · Nível ${e.his.nivel} · +${pct(e.his.bonusComissao)} de comissão</b><small>${e.his.unidades} ${e.his.unidades > 1 ? 'unidades' : 'unidade'}${e.his.aPartirDe ? ' a partir de ' + brl(e.his.aPartirDe) : ''} · fluxo ${esc(e.his.fluxo)} · exige enquadramento</small></div>` : ''}
        ${e.avista ? `<div class="promo">À vista a partir de <b>${brl(e.avista)}</b></div>` : ''}
        ${e.promo ? `<div class="promo">Preço promocional${campanha ? ' ' + esc(naCampanha()) : ''}${e.decorado ? ' · unidades decoradas e com renda' : ''}</div>` : ''}
        ${(c => `<div class="card-comm" title="Estimativa sobre o valor a partir de, sem bonificações de campanha">
          <span class="comm-label">Sua comissão a partir de</span>
          <span><small>PF ${pct(c.t.pf).replace('%', '')}%</small> <b>${reais(c.pf)}</b></span>
          <span><small>PJ ${(c.t.pj * 100).toLocaleString('pt-BR')}%</small> <b>${reais(c.pj)}</b></span>
        </div>`)(comissao(e))}
        <div class="links">
          <a class="card-links-visit" href="${esc(waVisita(e.nome))}" target="_blank" rel="noopener">Agendar visita ↗</a>
          ${e.tabela ? `<a href="${esc(e.tabela)}" target="_blank" rel="noopener" title="${esc(e.tabelaFonte)}">Tabela de ${esc((window.__MES__ || 'do mês').toLowerCase())} ↗</a>` : ''}
          ${e.explorar ? `<a href="${esc(e.explorar)}">Explorar projeto</a>` : ''}
          ${e.book ? `<a href="${esc(e.book)}" target="_blank" rel="noopener">Book ↗</a>` : ''}
          ${e.pasta ? `<a href="${esc(e.pasta)}" target="_blank" rel="noopener">Materiais ↗</a>` : ''}
        </div>
        <div class="actions">
          <a class="btn btn-primary" href="${esc(waTabela(e.nome))}" target="_blank" rel="noopener">Falar com o Luigi</a>
          <a class="send-client" href="/parceiro/?add=${encodeURIComponent(slugOf(e.nome))}" title="Monte uma página com este empreendimento para o seu cliente">Enviar ao cliente ↗</a>
        </div>
      </article>`).join('') : '<div class="empty">Nenhum empreendimento com esses filtros. Tente outro bairro ou ticket.</div>';
  }
  function renderPerfis() {
    $('perfis').innerHTML = PERFIS.filter(p => D.some(p.ok)).map(p => `<button type="button" class="perfil" data-p="${p.id}" aria-pressed="${perfil === p.id}"><b>${esc(p.nome)}</b><span>${esc(p.sub)}</span><small>${D.filter(p.ok).length} empreendimentos</small></button>`).join('');
    const pf = PERFIS.find(p => p.id === perfil), box = $('perfil-arg');
    box.hidden = !pf;
    if (pf) box.innerHTML = `<div><div class="eyebrow">Argumento para o ${esc(pf.nome.toLowerCase())}</div><p>${esc(pf.arg)}</p></div><button type="button" id="perfil-clear">Ver todos</button>`;
  }
  function setPerfil(v) { perfil = v; renderPerfis(); }
  function setStatus(v) {
    st = v;
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.st === v)));
  }
  function focusCard(e) {
    if (!e) return;
    let c = $('card-' + e.id);
    if (!c) { setStatus('all'); setPerfil(''); fB.value = ''; fT.value = ''; render(); c = $('card-' + e.id); }
    c.scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'center'});
    c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1800);
  }

  /* Vindo do mapa (/vitrine/#emp-<slug>): leva ao card da campanha, ao lançamento ou ao card do portfólio. */
  function goToEmp(slug) {
    const e = D.find(x => x.slug === slug);
    if (e) return focusCard(e);
    if ($('launch-' + slug)) return focusLaunch({slug});
    let c = $('portf-' + slug);
    if (!c && $('portf-seg')) { portfFase = 'all'; $('portf-seg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.f === 'all'))); renderPortf(); c = $('portf-' + slug); }
    if (!c) return;
    c.scrollIntoView({behavior: 'auto', block: 'center'});
    c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1800);
  }

  /* Link personalizado: /vitrine/#para-nome-da-imobiliaria */
  function applyHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (/^emp-[a-z0-9-]+$/i.test(h) && D.length) {
      // A página ainda muda de altura (fotos, notícias) logo depois de abrir; reposiciona até assentar.
      const slug = h.slice(4), alvo = () => document.getElementById('portf-' + slug) || document.getElementById('launch-' + slug) || document.querySelector(`.card[data-slug="${slug}"]`);
      setTimeout(() => goToEmp(slug), 150);
      [700, 1400, 2400].forEach(t => setTimeout(() => { const c = alvo(); if (c) { const r = c.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight) c.scrollIntoView({behavior: 'auto', block: 'center'}); } }, t));
    }
    const el = $('para');
    if (/^para-[a-z0-9-]+$/i.test(h)) {
      el.textContent = `PREPARADO PARA ${h.slice(5).split('-').filter(Boolean).join(' ').toUpperCase()}`;
      el.dataset.para = '1';
    } else if (!el.dataset.para) el.textContent = defaultPara;
  }

  $('copy-mail').addEventListener('click', ev => {
    const t = 'luigi@vitacon.com.br', b = ev.currentTarget;
    Promise.resolve(navigator.clipboard?.writeText(t)).then(() => { b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar e-mail'; }, 1500); })
      .catch(() => { const r = document.createRange(); r.selectNodeContents($('mail')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  });

  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) { const a = $('mbar-area'); if (a) a.hidden = false; }

  fetch('/vitrine/oportunidades.json', {cache: 'no-store'}).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(data => {
    build(data);
    window.__MES__ = (data.mes || '').split('/')[0];
    tabelasMes(data);
    header(data); picks(); launches(); portfolio(data); buildTower();
    [...new Set(D.map(e => e.bairro).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')).forEach(b => fB.add(new Option(b, b)));
    document.querySelector('.seg').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { setStatus(b.dataset.st); render(); } });
    [fB, fT, fS].forEach(s => s.addEventListener('change', render));
    renderPerfis();
    $('perfis').addEventListener('click', ev => { const b = ev.target.closest('.perfil'); if (!b) return; setPerfil(perfil === b.dataset.p ? '' : b.dataset.p); render(); });
    $('perfil-arg').addEventListener('click', ev => { if (ev.target.id === 'perfil-clear') { setPerfil(''); render(); } });
    fS.value = sortDefault();
    render(); applyHash();
    addEventListener('hashchange', applyHash);
  }).catch(() => {
    grid.innerHTML = '<div class="empty">Não foi possível carregar as oportunidades agora. Recarregue a página em instantes ou fale com o Luigi pelo WhatsApp.</div>';
    applyHash();
  });
})();
