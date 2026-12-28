// Base de preços: permissões, filtros, busca, estatísticas e carga por período. Dados inventados.
import { criarBanco } from './base.mjs'

const db = await criarBanco(process.argv[2])
const id = n => `00000000-0000-0000-0000-0000000000${n}`
const G = id('0a'), C = id('0b'), V = id('0c'), B = id('0d'), H = id('0e')      // Gil e Hugo = gestores; Caio = consulta; Vera = visualizadora; Beto = só Bora Instal
let ok = 0, falhas = 0
async function t(nome, uid, q, { erro, igual } = {}) {
  let r
  try {
    await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`)
    r = (await db.query(q)).rows
  } catch (e) {
    if (erro && new RegExp(erro, 'i').test(e.message)) { ok++; return console.log(`✓ ${nome}: barrado`) }
    falhas++; return console.log(`✗ ${nome}: ${e.message}`)
  } finally { await db.exec('reset role') }
  const v = r[0] && Object.values(r[0])[0]
  if (erro || (igual !== undefined && JSON.stringify(v) !== JSON.stringify(igual))) { falhas++; return console.log(`✗ ${nome}: esperava ${erro ?? JSON.stringify(igual)}, veio ${JSON.stringify(v)}`) }
  ok++; console.log(`✓ ${nome}`)
  return v
}
const j = v => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`
const item = (insumo, unidade, preco, quantidade, data, pedido, obra, fornecedor, autorizado = true) =>
  [insumo, unidade, preco, preco, quantidade, data, pedido, obra, fornecedor, 'Compradora Um', '30 dias', autorizado]
const lote = (carga, n, itens) => `select precos.enviar_lote(${carga}, ${n}, ${j(itens)}) -> 'recebidos'`
const iniciar = (inicio, fim, nome = 'a.json') => `select (precos.iniciar_carga('${inicio}', '${fim}', '${nome}') ->> 'id')::int`
const concluir = (carga, total) => `select precos.concluir_carga(${carga}, ${total})`
async function carregar(nome, inicio, fim, itens, antes) {
  const c = await t(`${nome}: iniciar`, G, iniciar(inicio, fim, nome))
  await t(`${nome}: enviar`, G, lote(c, 0, itens), { igual: itens.length })
  await t(`${nome}: concluir`, G, concluir(c, itens.length), { igual: { fim, antes, itens: itens.length, inicio } })
}
// a coluna "pedido" das linhas, na ordem em que vieram
const pedidos = (f, ...mais) => `select coalesce(string_agg(x ->> 'pedido', ' ' order by n), '') from jsonb_array_elements(precos.buscar(${[j(f), ...mais].join(', ')}) -> 'linhas') with ordinality l(x, n)`
const total = f => `select precos.buscar(${j(f)}) -> 'total'`
const insumoDe = nome => `(select id from ids where nome = '${nome}')`

await db.exec(`
  insert into auth.users (id, email) select x::uuid, x || '@x' from unnest(array['${G}','${C}','${V}','${B}','${H}']) x;
  insert into central.pessoas (id, nome, login, senha_provisoria) values ('${G}','Gil','gil',false), ('${C}','Caio','caio',false), ('${V}','Vera','vera',false), ('${B}','Beto','beto',false), ('${H}','Hugo','hugo',false);
  insert into central.acessos select x.id::uuid, x.s, f.id from (values ('${G}','precos','Gestor'), ('${H}','precos','Gestor'), ('${C}','precos','Consulta'), ('${V}','precos','Visualizador'), ('${B}','bora','Equipe')) x(id, s, perfil)
    join central.perfis f on f.sistema_id = x.s and f.nome = x.perfil;
  insert into central.obras (nome) values ('Obra da Central');
  create view ids as select id, nome from precos.insumos union all select id, nome from precos.obras union all select id, nome from precos.fornecedores;
  grant select on ids to authenticated;
`)

// --- base vazia
await t('base vazia abre', V, `select precos.abrir() - 'hoje'`, { igual: { fim: null, itens: 0, obras: [], inicio: null, insumos: 0, pedidos: 0, unidades: [], fornecedores: [], atualizado_em: null } })
await t('  … busca', V, `select precos.buscar('{"insumo": "nada", "fornecedor": "nada", "obra": "nada"}')`, { igual: { total: 0, linhas: [] } })
await t('  … resumo', V, `select precos.resumo('{}')`, { igual: { itens: 0, obras: 0, insumos: 0, pedidos: 0, fornecedores: 0 } })
await t('  … materiais', V, `select precos.insumos('{}')`, { igual: { total: 0, linhas: [] } })
await t('  … e não tem cargas', G, `select precos.cargas()`, { igual: [] })

// --- quem pode
await t('quem só tem Bora não abre', B, `select precos.abrir()`, { erro: 'permissão' })
for (const f of [`buscar('{}')`, `resumo('{}')`, `insumos('{}')`, `insumo(1, 'un')`]) await t(`  … nem usa ${f}`, B, `select precos.${f}`, { erro: 'permissão' })
for (const f of [`iniciar_carga('2024-01-01', '2024-12-31', 'x')`, `enviar_lote(1, 0, '[]')`, `concluir_carga(1, 0)`, `cancelar_carga(1)`, `cargas()`]) await t(`consulta não usa ${f}`, C, `select precos.${f}`, { erro: 'permissão' })
await t('visualizador vê 200 por vez', V, `select precos.buscar('{}', 'data', true, 200)`)
await t('  … mais que isso é exportar', V, `select precos.buscar('{}', 'data', true, 201)`, { erro: 'permissão' })
await t('  … também nos materiais', V, `select precos.insumos('{}', 'compras', true, 201)`, { erro: 'permissão' })
await t('consulta exporta', C, `select precos.buscar('{}', 'data', true, 5000)`)
await t('  … até 5000 por vez', C, `select precos.buscar('{}', 'data', true, 5001)`, { erro: '1 a 5000' })
await t('página negativa não', C, `select precos.buscar('{}', 'data', true, 50, -1)`, { erro: 'página' })
for (const x of ['insumos', 'obras', 'fornecedores', 'compradores', 'condicoes', 'unidades', 'itens', 'cargas', 'espera']) await t(`ninguém lê ${x} direto`, G, `select * from precos.${x}`, { erro: 'permission denied' })
await t('funções internas fechadas', G, `select precos.ler_filtros('{}')`, { erro: 'permission denied' })
await t('só as 10 funções do contrato', null, `select count(*)::int from pg_proc where pronamespace = 'precos'::regnamespace and has_function_privilege('authenticated', oid, 'execute')`, { igual: 10 })
await t('visitante não chama nada', null, `select count(*)::int from pg_proc where pronamespace = 'precos'::regnamespace and has_function_privilege('anon', oid, 'execute')`, { igual: 0 })
await t('toda tabela tem RLS', null, `select count(*)::int from pg_class where relnamespace = 'precos'::regnamespace and relkind = 'r' and not relrowsecurity`, { igual: 0 })
await t('toda função com poder de dono tem o caminho preso', null, `select count(*)::int from pg_proc where pronamespace = 'precos'::regnamespace and prosecdef and not coalesce(array_to_string(proconfig, ' ') like '%search_path=precos%', false)`, { igual: 0 })
await t('nenhuma função muda uma tabela inteira sem where', null, String.raw`select count(*)::int from pg_proc p, regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '(?:^|[\s(;])((?:update\s+[\w.]+(?:\s+\w+)?\s+set|delete\s+from)\s[^;]*)', 'gi') m where p.pronamespace = 'precos'::regnamespace and m[1] !~* '\mwhere\M'`, { igual: 0 })

// --- carga
const A = [
  item('1 - Areia / Grossa', 'm3', 100, 10, '2024-01-10', '900/24', 'Obra Água', 'Loja São João'),
  item('1 - Areia / Grossa', 'm3', 120, 30, '2024-02-15', '1000/24', 'Obra Água', 'Loja São João'),
  item('1 - Areia / Grossa', 'm3', 0, 5, '2024-03-01', '1100/24', 'Obra Beta', 'Mix 100% Ltda'),
  item('1 - Areia / Grossa', 'm3', 200, 0, '2024-02-20', '1200/24', 'Obra Beta', 'Mix 100% Ltda', false),
  item('1 - Areia / Grossa', 'kg', 0.05, 1000, '2024-02-20', '1200/24', 'Obra Beta', 'Mix 100% Ltda', false),
]
const D = [
  item('2 - Cabo_Flexível 2,5 mm²', 'm', 3.5, 100, '2025-01-05', '100/25', 'Obra Água', 'Fios \\ Cia'),
  item('2 - Cabo_Flexível 2,5 mm²', 'm', null, null, '2025-01-05', '100/25', 'Obra Água', 'Fios \\ Cia'),
  item('3 - Tubo', 'un', 9, 1, '2025-06-30', '200/25', '', ''),
]
await t('fim antes do início', G, iniciar('2024-12-31', '2024-01-01'), { erro: 'depois da data final' })
const c1 = await t('iniciar', G, iniciar('2024-01-01', '2024-12-31', '2024.json'))
await t('concluir sem nada', G, concluir(c1, 0), { erro: 'Nenhum item' })
await t('primeiro lote', G, lote(c1, 0, A.slice(0, 3)), { igual: 3 })
await t('segundo lote', G, lote(c1, 1, [A[0]]), { igual: 1 })
await t('  … reenviado substitui', G, lote(c1, 1, A.slice(3)), { igual: 2 })
await t('outra pessoa não mexe na carga', H, lote(c1, 2, A), { erro: 'não encontrada' })
await t('total errado', G, concluir(c1, 6), { erro: 'Chegaram 5 itens, mas o arquivo tem 6' })
await t('  … e a base continua vazia', V, total({}), { igual: 0 })
const ruim = (nome, i, v, erro) => t(`barra ${nome}`, G, lote(c1, 5, [A[0], A[0].map((x, k) => k === i ? v : x)]), { erro })
await ruim('data fora do período', 5, '2023-12-31', 'item 2: .*fora do período')
await ruim('data que não existe', 5, '2024-02-30', 'não é válida')
await ruim('data vazia', 5, null, 'não é válida')
await ruim('insumo vazio', 0, ' ', 'sem o insumo')
await ruim('preço negativo', 2, -1, 'negativa')
await ruim('quantidade em texto', 4, '10', 'não é número')
await ruim('autorizado em texto', 11, 'sim', 'sim ou não')
await ruim('texto em formato inválido', 7, { a: 1 }, 'formato inválido')
await ruim('nome com mais de 1200 letras', 0, 'x'.repeat(1201), 'item 2: .*1200 letras')
await t('barra item incompleto', G, lote(c1, 5, [['x']]), { erro: '12 campos' })
await t('barra item que não é lista', G, lote(c1, 5, [{ insumo: 'x' }]), { erro: '12 campos' })
await t('barra lote que não é lista', G, `select precos.enviar_lote(${c1}, 5, '{}')`, { erro: 'lista de itens' })
await t('barra lote vazio', G, lote(c1, 5, []), { erro: '1 a 2000' })
await t('barra lote grande demais', G, lote(c1, 5, Array(2001).fill(A[0])), { erro: '1 a 2000' })
await t('concluir', G, concluir(c1, 5), { igual: { fim: '2024-12-31', antes: 0, itens: 5, inicio: '2024-01-01' } })
await t('concluir de novo não', G, concluir(c1, 5), { erro: 'já foi concluída' })
await t('cancelar a concluída não', G, `select precos.cancelar_carga(${c1})`, { erro: 'já foi concluída' })
await t('a espera ficou limpa', null, `select count(*)::int from precos.espera`, { igual: 0 })
await carregar('2025.json', '2025-01-01', '2025-12-31', D, 0)
await t('cargas, a mais recente primeiro', G, `select string_agg(x ->> 'arquivo' || ' ' || (x ->> 'itens') || ' ' || (x ->> 'quem'), ', ' order by n) from jsonb_array_elements(precos.cargas()) with ordinality l(x, n)`, { igual: '2025.json 3 Gil, 2024.json 5 Gil' })
await t('abrir', V, `select precos.abrir() - array['hoje', 'atualizado_em', 'obras', 'fornecedores']`, { igual: { fim: '2025-06-30', itens: 8, inicio: '2024-01-10', insumos: 3, pedidos: 6, unidades: ['kg', 'm', 'm3', 'un'] } })
await t('  … obras do Sienge, sem as da Central', V, `select string_agg(x ->> 'nome', ', ' order by n) from jsonb_array_elements(precos.abrir() -> 'obras') with ordinality l(x, n)`, { igual: 'Obra Água, Obra Beta' })
await t('  … e quando atualizou', V, `select precos.abrir() ->> 'atualizado_em' is not null`, { igual: true })

// --- busca e filtros
const [areia, agua, beta, mix] = (await db.query(`select ${['1 - Areia / Grossa', 'Obra Água', 'Obra Beta', 'Mix 100% Ltda'].map(insumoDe).join(', ')}`, [], { rowMode: 'array' })).rows[0]
await t('linha completa', V, `select (precos.buscar('{"insumo": "tubo"}') #> '{linhas,0}') - array['id', 'insumo_id']`,
  { igual: { data: '2025-06-30', obra: '', preco: 9, insumo: '3 - Tubo', pedido: '200/25', unidade: 'un', condicao: '30 dias', comprador: 'Compradora Um', autorizado: true, fornecedor: '', quantidade: 1, preco_liquido: 9 } })
for (const [nome, f, igual] of [
  ['sem filtro', {}, 8], ['filtros vazios não filtram', { insumo: ' ', fornecedor: '', obra: null, obras: [], fornecedores: null, unidades: [], pedido: '', inicio: '', fim: null, preco_min: null, preco_max: '', autorizado: null }, 8],
  ['sem acento e em minúsculas', { obra: 'agua' }, 4], ['com acento', { obra: 'ÁGUA' }, 4],
  ['acento minúsculo no cadastro, busca sem', { insumo: 'sao flexivel' }, 0], ['  … cada um acha o seu', { insumo: 'flexivel' }, 2], ['  … e com acento em maiúsculas', { insumo: 'FLEXÍVEL' }, 2], ['quatro campos com pedaços', { insumo: 'gros', obra: 'bet', fornecedor: 'mix', pedido: '1100' }, 1], ['todos os termos precisam aparecer', { insumo: 'areia cabo' }, 0],
  ['% é texto comum', { fornecedor: '%' }, 3], ['_ é texto comum', { insumo: '_' }, 2], ['\\ é texto comum', { fornecedor: '\\' }, 2], ['aspas não quebram', { obra: `') or true --` }, 0],
  ['cada campo só procura no seu nome', { insumo: 'loja' }, 0], ['  … fornecedor não acha material', { fornecedor: 'areia' }, 0], ['  … nem obra', { fornecedor: 'beta' }, 0], ['  … obra não acha fornecedor', { obra: 'mix' }, 0], ['  … material não acha pedido', { insumo: '1200/24' }, 0],
  ['fornecedor, em qualquer ordem e pedaço', { fornecedor: 'joao loj' }, 2], ['material e fornecedor se somam', { insumo: 'areia', fornecedor: 'mix' }, 3], ['três campos', { insumo: 'areia', fornecedor: 'mix', obra: 'beta', unidades: ['kg'] }, 1], ['quatro campos', { insumo: 'grossa', fornecedor: 'mix', obra: 'beta', pedido: '1100' }, 1],
  ['campos que não combinam', { insumo: 'areia', fornecedor: 'fios' }, 0], ['nome digitado e lista se somam', { fornecedor: 'loja', obras: [beta] }, 0], ['  … no mesmo campo também', { obra: 'obra', obras: [beta] }, 3],
  ['obra', { obras: [agua] }, 4], ['duas obras', { obras: [agua, beta] }, 7], ['número em texto, como vem do endereço', { obras: [String(beta)] }, 3],
  ['fornecedor', { fornecedores: [mix] }, 3], ['unidade', { unidades: ['kg', 'un'] }, 2], ['unidade que não existe', { unidades: ['xx'] }, 0],
  ['parte do pedido', { pedido: '00/25' }, 3], ['desde', { inicio: '2024-02-20' }, 6], ['até', { fim: '2024-02-15' }, 2], ['período, com as pontas', { inicio: '2024-02-15', fim: '2024-02-20' }, 3],
  ['preço mínimo', { preco_min: 100 }, 3], ['preço máximo não traz os sem preço', { preco_max: 3.5 }, 3], ['faixa de preço', { preco_min: '3.5', preco_max: 100 }, 3],
  ['material', { insumo_id: areia }, 5], ['não autorizados', { autorizado: false }, 2], ['tudo junto', { insumo: 'areia', obras: [beta], unidades: ['m3'], autorizado: true, inicio: '2024-01-01' }, 1],
]) {
  await t(`filtro: ${nome}`, V, total(f), { igual })
  await t('  … o resumo conta igual', V, `select precos.resumo(${j(f)}) -> 'itens'`, { igual })
}
await t('resumo', V, `select precos.resumo('{}')`, { igual: { itens: 8, obras: 2, insumos: 3, pedidos: 6, fornecedores: 3 } })
for (const [nome, f, erro] of [
  ['data', { inicio: '31/12/2024' }, 'data "31/12/2024" não é válida'], ['data que não existe', { fim: '2024-02-30' }, 'não é válida'], ['datas trocadas', { inicio: '2025-01-01', fim: '2024-01-01' }, 'depois da data final'],
  ['preço', { preco_min: 'dez' }, 'preço "dez"'], ['preços trocados', { preco_min: 10, preco_max: 5 }, 'maior que o preço máximo'], ['obra', { obras: ['x'] }, 'inválido no filtro de obra'],
  ['lista', { fornecedores: 3 }, 'precisa ser uma lista'], ['autorizado', { autorizado: 'talvez' }, 'sim ou não'], ['material', { insumo_id: '1; drop' }, 'material'], ['texto', { insumo: ['a'] }, 'formato inválido'],
  ['nome do filtro', { cor: 'azul' }, 'desconhecido'], ['texto enorme', { obra: 'x'.repeat(201) }, '200 letras'], ['palavras demais', { fornecedor: 'a b c d e f g h i j k l m n o p' }, '15 palavras'], ['texto, que não existe mais', { texto: 'a' }, 'desconhecido'], ['filtros', [], 'formato inválido'],
]) await t(`filtro inválido: ${nome}`, V, total(f), { erro })

// --- ordem e páginas
await t('ordem padrão: mais recente primeiro', V, pedidos({}), { igual: '200/25 100/25 100/25 1100/24 1200/24 1200/24 1000/24 900/24' })
await t('pedido em ordem de número', V, pedidos({ inicio: '2024-01-01', fim: '2024-12-31' }, `'pedido'`, 'false'), { igual: '900/24 1000/24 1100/24 1200/24 1200/24' })
await t('sem preço fica no fim, subindo', V, `select precos.buscar('{}', 'preco', false) #> '{linhas,7,preco}'`, { igual: null })
await t('  … e descendo', V, `select precos.buscar('{}', 'preco', true) #> '{linhas,7,preco}'`, { igual: null })
await t('  … com o maior no começo', V, `select precos.buscar('{}', 'preco', true) #> '{linhas,0,preco}'`, { igual: 200 })
await t('sem obra fica no fim', V, `select precos.buscar('{}', 'obra', true) #>> '{linhas,7,pedido}'`, { igual: '200/25' })
for (const o of ['insumo', 'unidade', 'preco', 'preco_liquido', 'quantidade', 'data', 'pedido', 'obra', 'fornecedor', 'comprador', 'condicao', 'autorizado']) {
  await t(`páginas por ${o}: nada repete nem falta`, V, `with p as (select x -> 'id' as id, g * 3 + n as n from generate_series(0, 2) g, jsonb_array_elements(precos.buscar('{}', '${o}', true, 3, g * 3) -> 'linhas') with ordinality l(x, n)),
    i as (select x -> 'id' as id, n from jsonb_array_elements(precos.buscar('{}', '${o}', true, 50) -> 'linhas') with ordinality l(x, n)) select (select jsonb_agg(id order by n) from p) = (select jsonb_agg(id order by n) from i)`, { igual: true })
}
await t('ordem desconhecida', V, `select precos.buscar('{}', 'data; drop table x')`, { erro: 'ordenar por' })
await t('  … nos materiais', V, `select precos.insumos('{}', 'data')`, { erro: 'ordenar por' })

// --- materiais: 100, 120, 200 em m3 (o preço zero não conta); média ponderada = (100x10 + 120x30) / 40
await t('uma linha por material e unidade', V, `select precos.insumos('{}') -> 'total'`, { igual: 4 })
await t('estatísticas da linha', V, `select (precos.insumos('{}') #> '{linhas,0}') - 'insumo_id'`,
  { igual: { media: 140, insumo: '1 - Areia / Grossa', maximo: 200, minimo: 100, compras: 4, mediana: 120, unidade: 'm3', ultima_data: '2024-02-20', ultimo_preco: 200, ultimo_fornecedor: 'Mix 100% Ltda' } })
await t('  … acompanham os filtros', V, `select (precos.insumos(${j({ insumo: 'areia', obra: 'agua' })}) #> '{linhas,0}') - array['insumo_id', 'insumo', 'unidade']`,
  { igual: { media: 110, maximo: 120, minimo: 100, compras: 2, mediana: 110, ultima_data: '2024-02-15', ultimo_preco: 120, ultimo_fornecedor: 'Loja São João' } })
await t('material só com preço zero', V, `select (precos.insumos(${j({ pedido: '1100/24' })}) #> '{linhas,0}') - array['insumo_id', 'insumo', 'unidade']`,
  { igual: { media: null, maximo: null, minimo: null, compras: 1, mediana: null, ultima_data: '2024-03-01', ultimo_preco: null, ultimo_fornecedor: 'Mix 100% Ltda' } })
for (const [o, igual] of [['insumo', 'un m m3 kg'], ['unidade', 'un m3 m kg'], ['minimo', 'm3 un m kg'], ['mediana', 'm3 un m kg'], ['media', 'm3 un m kg'], ['maximo', 'm3 un m kg'], ['ultimo_preco', 'm3 un m kg'], ['ultima_data', 'un m m3 kg'], ['ultimo_fornecedor', 'm3 kg m un'], ['compras', 'm3 m kg un']]) {
  // no empate de insumo e fornecedor vale a ordem de cadastro da unidade, que não importa aqui: compara só o conjunto
  const mesmo = ['insumo', 'ultimo_fornecedor', 'ultima_data', 'compras'].includes(o)
  await t(`materiais por ${o}`, V, `select string_agg(x ->> 'unidade', ' ' order by ${mesmo ? `x ->> 'unidade'` : 'n'}) from jsonb_array_elements(precos.insumos('{}', '${o}') -> 'linhas') with ordinality l(x, n)`, { igual: mesmo ? 'kg m m3 un' : igual })
}
await t('materiais por nome', V, `select string_agg(left(x ->> 'insumo', 1), '' order by n) from jsonb_array_elements(precos.insumos('{}', 'insumo', false) -> 'linhas') with ordinality l(x, n)`, { igual: '1123' })
await t('segunda página', V, `select precos.insumos('{}', 'minimo', true, 2, 2) #>> '{linhas,0,unidade}'`, { igual: 'm' })

const ficha = `precos.insumo(${areia}, 'm3')`
await t('ficha do material', V, `select ${ficha} - array['meses', 'fornecedores', 'obras', 'insumo_id']`,
  { igual: { media: 140, insumo: '1 - Areia / Grossa', maximo: 200, minimo: 100, compras: 4, mediana: 120, unidade: 'm3', unidades: ['kg'], quantidade: 45, ultima_data: '2024-02-20', ultimo_preco: 200, media_ponderada: 115, ultimo_fornecedor: 'Mix 100% Ltda' } })
await t('  … por mês, sem o mês que só tem preço zero', V, `select ${ficha} -> 'meses'`,
  { igual: [{ mes: '2024-01', maximo: 100, minimo: 100, compras: 1, mediana: 100 }, { mes: '2024-02', maximo: 200, minimo: 120, compras: 2, mediana: 160 }] })
await t('  … por fornecedor', V, `select ${ficha} #> '{fornecedores,1}'`, { igual: { id: mix, nome: 'Mix 100% Ltda', minimo: 200, compras: 2, mediana: 200, ultima_data: '2024-02-20', ultimo_preco: 200 } })
await t('  … por obra', V, `select ${ficha} #> '{obras,1}'`, { igual: { id: agua, nome: 'Obra Água', compras: 2, mediana: 110, ultima_data: '2024-02-15', ultimo_preco: 120 } })
await t('  … com fornecedor digitado', V, `select precos.insumo(${areia}, 'm3', ${j({ fornecedor: 'mix', insumo: 'areia' })}) -> 'compras'`, { igual: 2 })
await t('  … com filtro', V, `select precos.insumo(${areia}, 'm3', ${j({ obras: [agua] })}) -> 'compras'`, { igual: 2 })
await t('  … sem nenhuma compra no filtro', V, `select precos.insumo(${areia}, 'm3', '{"inicio": "2025-01-01"}') - array['insumo_id', 'insumo', 'unidade', 'unidades']`,
  { igual: { media: null, meses: [], obras: [], maximo: null, minimo: null, compras: 0, mediana: null, quantidade: 0, ultima_data: null, fornecedores: [], ultimo_preco: null, media_ponderada: null, ultimo_fornecedor: '' } })
await t('material que não existe', V, `select precos.insumo(999999, 'm')`, { erro: 'não encontrado' })

// --- preço simbólico: até R$ 0,01 aparece nas compras, mas não entra em nenhuma estatística
const COMPRIDO = Array.from({ length: 1200 }, (_, i) => 'ÁÉÍÓÚáéíóúçãõâêô'[(i * i * 7 + (i >> 3) * 5 + (i * 2654435761 >>> 28)) % 16]).join('')      // o pior caso do índice: 2 bytes por letra e pouca repetição
const S = [
  item('9 - Bucha', 'un', 2, 10, '2023-01-10', '10/23', 'Obra Beta', 'Loja Boa'),
  item('9 - Bucha', 'un', 0.0101, 10, '2023-02-10', '11/23', 'Obra Beta', 'Loja Boa'),
  item('9 - Bucha', 'un', 0.01, 1000, '2023-03-10', '12/23', 'Obra Beta', 'Loja Brinde'),
  item('9 - Bucha', 'un', 0.0001, 1000, '2023-04-10', '13/23', 'Obra Beta', 'Loja Brinde'),
  item(COMPRIDO, 'un', 5, 1, '2023-05-10', '14/23', 'O'.repeat(1200), 'F'.repeat(1200)),
]
await carregar('2023', '2023-01-01', '2023-12-31', S, 0)
await t('nome de 1200 letras cabe inteiro', V, `select jsonb_build_array(length(x ->> 'insumo'), length(x ->> 'obra'), length(x ->> 'fornecedor')) from jsonb_array_elements(precos.buscar('{"pedido": "14/23"}') -> 'linhas') x`, { igual: [1200, 1200, 1200] })
await t('simbólico: a ficha conta a compra, mas não o preço', V, `select precos.insumo(${insumoDe('9 - Bucha')}, 'un') - array['insumo_id', 'insumo', 'unidade', 'unidades', 'meses', 'fornecedores', 'obras']`,
  { igual: { media: 1.0051, maximo: 2, minimo: 0.0101, compras: 4, mediana: 1.0051, quantidade: 2020, ultima_data: '2023-02-10', ultimo_preco: 0.0101, media_ponderada: 1.0051, ultimo_fornecedor: 'Loja Boa' } })
await t('  … o mês e o fornecedor só com simbólico ficam sem preço', V, `select jsonb_build_array(jsonb_path_query_array(d, '$.meses[*].mes'), d #> '{fornecedores,1,ultimo_preco}', d #> '{fornecedores,1,mediana}') from (select precos.insumo(${insumoDe('9 - Bucha')}, 'un') d) x`, { igual: [['2023-01', '2023-02'], null, null] })
for (const o of ['compras', 'minimo', 'mediana', 'media', 'maximo', 'ultimo_preco', 'ultima_data', 'ultimo_fornecedor']) await t(`  … e a linha de Materiais por ${o} concorda`, V, `select (precos.insumos('{"insumo": "bucha"}', '${o}') #> '{linhas,0}') - array['insumo_id', 'insumo', 'unidade']`,
  { igual: { media: 1.0051, maximo: 2, minimo: 0.0101, compras: 4, mediana: 1.0051, ultima_data: '2023-02-10', ultimo_preco: 0.0101, ultimo_fornecedor: 'Loja Boa' } })
await t('  … a ordem também: só simbólico fica no fim', V, `select string_agg(coalesce(x ->> 'ultimo_preco', '-'), ' ' order by n) from jsonb_array_elements(precos.insumos('{"inicio": "2023-03-01", "fim": "2023-12-31"}', 'ultimo_preco', true) -> 'linhas') with ordinality l(x, n)`, { igual: '5 -' })
await t('  … e o item continua na busca com o preço que tem', V, `select string_agg(x ->> 'preco', ' ' order by n) from jsonb_array_elements(precos.buscar('{"insumo": "bucha"}') -> 'linhas') with ordinality l(x, n)`, { igual: '0.0001 0.01 0.0101 2' })
await carregar('2023 de novo', '2023-01-01', '2023-12-31', S.slice(0, 1), 5)
await db.exec(`delete from precos.itens where data < '2024-01-01'`)      // os testes seguintes contam a base inteira

// --- aspas e travessão invisíveis do Sienge
await carregar('2022', '2022-01-01', '2022-12-31', [item('8 - Ducha 2\u0094 \u0096 ino\u00adx', 'un', 5, 1, '2022-01-10', '1/22', 'Obra \u0093Um\u0094', 'Loja Boa')], 0)
await t('  … viram os comuns', V, `select jsonb_build_array(x ->> 'insumo', x ->> 'obra') from jsonb_array_elements(precos.buscar('{"insumo": "2\\" inox"}') -> 'linhas') x`, { igual: ['8 - Ducha 2" - inox', 'Obra "Um"'] })
await db.exec(`delete from precos.itens where data < '2024-01-01'`)

// --- trocar um período
await carregar('2024 novo', '2024-01-01', '2024-12-31', [item('1 - Areia / Grossa', 'm3', 130, 1, '2024-05-05', '1300/24', 'Obra Beta', 'Loja Nova')], 5)
await t('  … o outro ano ficou', V, pedidos({}), { igual: '200/25 100/25 100/25 1300/24' })
await t('  … o material manteve o número', V, `select precos.buscar('{"insumo": "areia"}') #> '{linhas,0,insumo_id}'`, { igual: areia })
await t('  … quem ficou sem item saiu dos filtros', V, `select jsonb_path_query_array(precos.abrir(), '$.fornecedores[*].nome') || (precos.abrir() -> 'unidades')`, { igual: ['Fios \\ Cia', 'Loja Nova', 'm', 'm3', 'un'] })
const c2 = await t('carga abandonada', G, iniciar('2025-01-01', '2025-12-31'))
await t('  … com um lote', G, lote(c2, 0, D), { igual: 3 })
await t('  … outra pessoa começa a sua', H, iniciar('2025-01-01', '2025-12-31'))
const c3 = await t('  … e a nova da mesma pessoa', G, iniciar('2025-01-01', '2025-12-31'))
await t('  … descarta só a dela', null, `select string_agg(quem, ', ' order by quem) from precos.cargas where concluida_em is null`, { igual: 'Gil, Hugo' })
await t('  … a antiga não vale mais', G, lote(c2, 1, D), { erro: 'não encontrada' })
await t('  … e os lotes dela saíram', null, `select count(*)::int from precos.espera`, { igual: 0 })
await t('cancelar', G, `select precos.cancelar_carga(${c3})`)
await t('  … não vale mais', G, lote(c3, 0, D), { erro: 'não encontrada' })
await t('  … e nada mudou', V, total({}), { igual: 4 })

console.log(`\nPreços: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
