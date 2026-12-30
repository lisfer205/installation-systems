// Regras do Orçaí, na área própria dele (schema "orcai"), com pessoas e obras da Central. Dados inventados: nenhum preço ou obra real aqui.
import { criarBanco } from './base.mjs'

const db = await criarBanco(process.argv[2])
await db.exec('set search_path = orcai')
const G = '00000000-0000-0000-0000-00000000000a'   // gestor
const A = '00000000-0000-0000-0000-00000000000b'   // orçamentista da obra 1
const B = '00000000-0000-0000-0000-00000000000c'   // orçamentista da obra 2
const V = '00000000-0000-0000-0000-00000000000d'   // visualizador da obra 1
const X = '00000000-0000-0000-0000-00000000000e'   // conta criada, mas não liberada

let ok = 0, falhas = 0
async function como(uid, q) {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}
async function t(nome, uid, q, { erro, check, igual } = {}) {
  let r
  try { r = await como(uid, q) } catch (e) {
    if (erro && new RegExp(erro, 'i').test(e.message)) { ok++; return console.log(`✓ ${nome} — barrado: ${e.message}`) }
    falhas++; return console.log(`✗ ${nome}: ${e.message}`)
  }
  if (erro) { falhas++; return console.log(`✗ ${nome}: esperava erro /${erro}/, passou`, r) }
  if (igual !== undefined) {
    const v = r[0] && Object.values(r[0])[0]
    if (JSON.stringify(v) !== JSON.stringify(igual)) { falhas++; return console.log(`✗ ${nome}: esperava ${JSON.stringify(igual)}, veio ${JSON.stringify(v)}`) }
  }
  if (check && !check(r)) { falhas++; return console.log(`✗ ${nome}: resultado inesperado`, JSON.stringify(r)) }
  ok++; console.log(`✓ ${nome}`)
  return r
}

// --- Contas digitadas
for (const [texto, valor] of [['8*2+3', 19], ['=8*2+3', 19], ['12,5*4', 50], ['1.234,56', 1234.56], [',5', 0.5], ['35.5', 35.5],
  ['10/4', 2.5], ['1/2', 0.5], ['(2+3)*4', 20], ['3x4', 12], ['', null], ['-2+5', 3], ['2*-3', -6],
  ['10*2', 20], ['(10/2)+(5^2)', 30], ['5²', 25], ['2³+1', 9], ['2*3^2', 18], ['9^0,5', 3], ['(1+1)^10', 1024], ['(10 / 2) + (5 ^ 2)', 30]]) {
  await t(`conta "${texto}"`, null, `select calcular('${texto}')::float`, { igual: valor })
}
for (const [texto, erro] of [['1.234', 'ambíguo'], ['1/0', 'zero'], ['2+', 'inválida'], ['abc', 'inválida'], ['1;drop table itens', 'inválida'],
  ['1--1', 'inválida'], ['1/*2', 'inválida'], ['1,2,3', 'inválido'], ['select 1', 'inválida'], ['()', 'inválida'],
  ['9^999', 'simples'], ['2^(3)', 'simples'], ['2^', 'simples'], ['^2', 'inválida'], ['99^99', 'grande'], ['((9^99)^99)^99', 'inválida|grande'], ['2^1.234', 'simples']]) {
  await t(`conta "${texto}" é recusada`, null, `select calcular('${texto}')`, { erro })
}

// --- Dados de base
await db.exec(`
  insert into auth.users (id, email) values ('${G}','g@x'), ('${A}','a@x'), ('${B}','b@x'), ('${V}','v@x'), ('${X}','x@x');
  insert into central.pessoas (id, nome, login, gestor, senha_provisoria) values
    ('${G}','Gestor','gestor',true,false), ('${A}','Ana','ana',false,false), ('${B}','Beto','beto',false,false), ('${V}','Vera','vera',false,false);
  insert into central.acessos select x.id::uuid, 'orcai', f.id from (values ('${G}','Gestor'), ('${A}','Orçamentista'), ('${B}','Orçamentista'), ('${V}','Visualizador')) x(id, perfil)
    join central.perfis f on f.sistema_id = 'orcai' and f.nome = x.perfil;
  insert into central.obras (nome, cidade) values ('Obra 1', 'Goiânia'), ('Obra 2', null), ('Obra 3', null);
  insert into incc values ('2026-01-01', 1000), ('2026-06-01', 1100);
  insert into disciplinas (numero, sigla, nome) values (1,'ELE','ELÉTRICA'), (5,'HDS','HIDROSSANITÁRIO');
  insert into apropriacoes_padrao (disciplina_id, numero, nome, codigo_sienge, indicador, grupo) values
    (1,'1.1','PAREDES','01.001','Apartamento','Elétrica'), (1,'1.2','LAJES',null,'Pavimento','Elétrica'), (2,'5.1','PRUMADA','01.002','Verba','Hidro');
  insert into funcoes_padrao (nome, ordem, salario, encargos) values ('Eletricista',1,5000,1.8), ('Ajudante',2,3000,2);
  insert into tarefas_padrao (apropriacao_padrao_id, nome, unidade, obs) values (1,'Caixas na alvenaria','PAVIMENTO','1 oficial faz 1 pavimento por dia'), (3,'Prumada','VERBA',null);
`)
await t('gestor cadastra insumo', G, `insert into insumos (codigo, nome, unidade, preco, mes_preco, perda) values
  ('a1','Caixa  de luz 4x2','un ',2,'2026-01-01',0.04), ('a2','Eletroduto 3/4','M',1.5,'2026-06-01',0.04), ('a3','Sem preço','UN',null,null,0)`)
await t('unidade e nome são limpos na entrada', G, `select codigo || '|' || nome || '|' || unidade from insumos where id = 1`, { igual: 'A1|Caixa de luz 4x2|UN' })
await t('nome repetido (com outro acento/caixa) é recusado', G, `insert into insumos (codigo, nome, unidade) values ('a9','CAIXA DE LUZ 4X2','UN')`, { erro: 'insumo_nome_unico' })
await t('preço sem mês do INCC é recusado', G, `insert into insumos (codigo, nome, unidade, preco) values ('a8','Z','UN',1)`, { erro: 'preco_precisa_de_mes' })
await t('orçamentista NÃO mexe na base', A, `update insumos set preco = 99 returning id`, { check: r => r.length === 0 })

// --- Obra
await t('orçamentista NÃO inclui obra', A, `select criar_obra(1, '2026-06-01')`, { erro: 'permissão' })
await t('gestor inclui a obra 1', G, `select criar_obra(1, '2026-06-01')`, { igual: 1 })
await t('gestor inclui a obra 2', G, `select criar_obra(2, '2026-06-01')`, { igual: 2 })
await t('a mesma obra duas vezes é recusada', G, `select criar_obra(1, '2026-06-01')`, { erro: 'já está' })
await t('obra fora da lista comum é recusada', G, `select criar_obra(99, '2026-06-01')`, { erro: 'lista comum' })
await t('obra da lista comum sem orçamento não aparece', G, `select string_agg(nome, ',' order by nome) from obras`, { igual: 'Obra 1,Obra 2' })
await t('obra nasce com as apropriações padrão ligadas ao indicador', G,
  `select a.numero, p.nome from apropriacoes a left join parametros p on p.id = a.indicador_id where a.revisao_id = 1 order by a.id`,
  { check: r => r.length === 3 && r[0].nome === 'APARTAMENTO' && r[1].nome === 'PAVIMENTO' && r[2].nome === 'VERBA' })
await db.exec(`insert into central.acesso_obras values ('${A}','orcai',1), ('${V}','orcai',1), ('${B}','orcai',2)`)

// --- Quem vê o quê
await t('orçamentista vê só a obra dele', A, `select string_agg(nome, ',') from obras`, { igual: 'Obra 1' })
await t('quem pode ser responsável: só quem tem acesso ao Orçaí', A, `select string_agg(nome, ',' order by nome) from pessoas_do_sistema()`, { igual: 'Ana,Beto,Gestor,Vera' })
await t('  … conta não liberada não lê os nomes', X, `select count(*)::int from pessoas_do_sistema()`, { igual: 0 })
await t('orçamentista NÃO arquiva a obra', A, `update obras_do_sistema set ativa = false where id = 1 returning id`, { check: r => r.length === 0 })
await t('gestor arquiva só no Orçaí', G, `update obras_do_sistema set ativa = false where id = 2 returning id`, { igual: 2 })
await t('  … na Central ela segue ativa', G, `select o.ativa::text || c.ativa from obras o join central.obras c using (id) where id = 2`, { igual: 'falsetrue' })
await t('  … volta', G, `update obras_do_sistema set ativa = true where id = 2 returning id`, { igual: 2 })
await t('conta não liberada não vê nada', X, `select (select count(*) from obras) + (select count(*) from insumos) + (select count(*) from itens)`, { igual: 0 })

// --- Dados da obra
await t('orçamentista cadastra tipo de apto', A, `insert into tipos_apto (revisao_id, nome, qtde, area, banheiros) values (1,'Canto',88,36.5,1), (1,'Centro',179,35,2)`)
await t('aptos somados sozinhos', A, `select valor::float from parametros where revisao_id = 1 and chave = 'aptos'`, { igual: 267 })
await t('banheiros somados sozinhos', A, `select valor::float from parametros where revisao_id = 1 and chave = 'banheiros'`, { igual: 446 })
await t('tipo de apto vira multiplicador', A, `select valor::float from parametros where revisao_id = 1 and nome = 'APTOS · CANTO'`, { igual: 88 })
await t('parâmetro digitado aceita conta', A, `update parametros set valor_texto = '2336,68*3' where revisao_id = 1 and nome = 'ÁREA TOTAL DE GARAGEM' returning valor::float`, { igual: 7010.04 })
await t('parâmetro somado ignora digitação', A, `update parametros set valor_texto = '5' where revisao_id = 1 and chave = 'aptos' returning valor::float`, { igual: 267 })
await t('somado pode virar digitado', A, `update parametros set automatico = false, valor_texto = '300' where revisao_id = 1 and chave = 'kits_pex' returning valor::float`, { igual: 300 })
await t('visualizador NÃO muda os dados', V, `update parametros set valor_texto = '1' where revisao_id = 1 returning id`, { check: r => r.length === 0 })
await t('orçamentista de outra obra NÃO cadastra torre', B, `insert into torres (revisao_id, nome) values (1,'T')`, { erro: 'row-level' })
await t('aptos da torre ≠ tipos vira pendência', A, `insert into torres (revisao_id, nome, aptos, pavimentos) values (1,'Torre 1',270,26)`)
await t('  … e aparece na lista', A, `select onde from pendencias where revisao_id = 1 and problema = 'aptos_diferentes'`, { igual: 'Torres: 270 aptos · Tipos de apto: 267 aptos' })

// --- Levantamento e cálculo
const canto = (await como(G, `select id from parametros where revisao_id = 1 and nome = 'APTOS · CANTO'`))[0].id
const canto2 = (await como(G, `select id from parametros where revisao_id = 2 and chave = 'aptos'`))[0].id
await t('cria subapropriação com multiplicador ligado ao tipo', A, `insert into subapropriacoes (apropriacao_id, nome, mult_param_id) values (1,'Aptos de canto',${canto}) returning revisao_id`, { igual: 1 })
await t('multiplicador de outra obra é recusado', A, `insert into subapropriacoes (apropriacao_id, nome, mult_param_id) values (1,'Z',${canto2})`, { erro: 'outra obra' })
await t('sub vazia é pendência', A, `select count(*)::int from pendencias where problema = 'sub_vazia'`, { igual: 1 })
await t('lança itens', A, `insert into itens (subapropriacao_id, insumo_id, qtd_texto) values (1,1,'8*2+1'), (1,2,'35,5')`)
// 17 × 88 × 1,04 = 1555,84 → 1556; preço 2 × 1100/1000 = 2,2
await t('UN arredonda para cima e o preço é corrigido pelo INCC', A, `select qtd_total::float q, preco_unit::float p, total::float v from itens_calc where id = 1`, { check: r => r[0].q === 1556 && r[0].p === 2.2 && Math.abs(r[0].v - 3423.2) < 1e-9 })
await t('metro não arredonda', A, `select qtd_total::float from itens_calc where id = 2`, { igual: 3248.96 })
await t('mudou a quantidade de aptos, recalcula', A, `update tipos_apto set qtde = 90 where nome = 'Canto' returning qtde`, { igual: 90 })
await t('  … item', A, `select qtd_total::float from itens_calc where id = 1`, { igual: 1592 })   // 1591,2 → 1592
await t('multiplicador próprio vence o da sub', A, `update itens set mult_texto = '1' where id = 2`)
await t('  … item', A, `select qtd_total::float from itens_calc where id = 2`, { igual: 36.92 })
await t('divisão exata não arredonda para cima à toa', A, `insert into itens (subapropriacao_id, insumo_id, qtd_texto, mult_texto) values (1,3,'2/3','3')`)
await t('  … (2/3)×3 = 2', A, `select qtd_total::float from itens_calc where id = 3`, { igual: 2 })
await t('sem preço vira pendência, não R$ 0 calado', A, `select problemas::text from itens_calc where id = 3`, { igual: '{sem_preco}' })
await t('sem quantidade vira pendência', A, `insert into itens (subapropriacao_id, insumo_id) values (1,1)`)
await t('  … item', A, `select problemas::text from itens_calc where id = 4`, { igual: '{sem_quantidade}' })
await t('item digitado solto é recusado', A, `insert into itens (subapropriacao_id, descricao, qtd_texto) values (1,'CAIXA QUALQUER','1')`, { erro: 'Escolha o insumo' })
await t('verba é aceita', A, `insert into itens (subapropriacao_id, tipo, classe, descricao, unidade, preco, qtd_texto, mult_texto) values (1,'verba','servico','Laudo','vb',8000,'1','1')`)
await t('verba não é corrigida pelo INCC', A, `select total::float from itens_calc where nome = 'Laudo'`, { igual: 8000 })
await t('perda diferente sem motivo é recusada', A, `update itens set perda = 0.2 where id = 1`, { erro: 'motivo' })
await t('perda diferente com motivo passa', A, `update itens set perda = 0.1, perda_motivo = 'Trecho com muitas curvas' where id = 1 returning perda::float`, { igual: 0.1 })
await t('perda igual à da base volta a seguir a base', A, `update itens set perda = 0.04, perda_motivo = null where id = 1 returning perda`, { igual: null })
await t('conta errada não é salva', A, `update itens set qtd_texto = '8**2' where id = 1`, { erro: 'inválida' })
await t('preço só desta obra', A, `insert into precos_obra values (1,1,5,'2026-06-01','Cotação da obra')`)
await t('  … vale no item', A, `select preco_unit::float from itens_calc where id = 1`, { igual: 5 })
await t('arredondamento normal (planilhas antigas)', null, `update revisoes set arredondamento = 'normal' where id = 1`)
await t('  … 1591,2 → 1591', A, `select qtd_total::float from itens_calc where id = 1`, { igual: 1591 })
await t('total da apropriação = soma dos itens', A, `select (a.total = (select sum(total) from itens_calc where apropriacao_id = 1)) and a.servico = 8000 from apropriacoes_calc a where a.id = 1`, { igual: true })
await t('total da obra = soma das apropriações', A, `select r.total = (select sum(total) from apropriacoes_calc where revisao_id = 1) from revisoes_calc r where r.id = 1`, { igual: true })
await t('apropriação com item e sem código do Sienge é pendência', null, `insert into subapropriacoes (apropriacao_id, nome, mult_texto) values (2,'Hall','1')`)
await t('  … lança', A, `insert into itens (subapropriacao_id, insumo_id, qtd_texto) select id,1,'1' from subapropriacoes where nome = 'HALL'`)
await t('  … aparece', A, `select count(*)::int from pendencias where problema = 'sem_sienge' and apropriacao_id = 2`, { igual: 1 })
await t('parâmetro em uso não pode ser apagado', A, `delete from tipos_apto where nome = 'Canto'`, { erro: 'foreign key' })

// --- Observação
await t('observação no item', A, `update itens set obs = 'Conferir no projeto R03' where id = 1`)
await t('  … aparece no levantamento', A, `select obs from itens_calc where id = 1`, { igual: 'Conferir no projeto R03' })
await t('visualizador NÃO escreve observação', V, `update itens set obs = 'x' where id = 1 returning id`, { check: r => r.length === 0 })

// --- Copiar
await t('copia sub na mesma obra', A, `select copiar_sub(1, 3, 'Cópia') > 0`, { igual: true })
await t('  … com o mesmo total', A, `select (select sum(total) from itens_calc where subapropriacao_id = 1) = (select sum(total) from itens_calc where subapropriacao_id = (select id from subapropriacoes where nome = 'CÓPIA'))`, { igual: true })
await t('copia para outra obra: multiplicador que não existe lá vira pendência', G, `select copiar_sub(1, 4) > 0`, { igual: true })
await t('  … sem multiplicador', G, `select count(*)::int from itens_calc where revisao_id = 2 and 'sem_multiplicador' = any (problemas)`, { igual: 2 })
await t('quem não edita o destino NÃO copia', B, `select copiar_sub(1, 4)`, { erro: 'não encontrada' })

// --- Mover
await t('move a sub inteira para outra apropriação da obra', A, `update subapropriacoes set apropriacao_id = 2, ordem = 9 where nome = 'CÓPIA' returning apropriacao_id`, { igual: 2 })
await t('  … os itens vão junto, com o mesmo total', A, `select (select sum(total) from itens_calc where apropriacao_id = 2 and subapropriacao_id = s.id) = (select sum(total) from itens_calc where subapropriacao_id = 1)
  and not exists (select 1 from itens_calc where apropriacao_id = 3) from subapropriacoes s where nome = 'CÓPIA'`, { igual: true })
await t('  … e o total da obra continua a soma das apropriações', A, `select r.total = (select sum(total) from apropriacoes_calc where revisao_id = 1) from revisoes_calc r where r.id = 1`, { igual: true })
await t('  … o histórico guarda de onde saiu', G, `select (antes->>'apropriacao_id') || '>' || (depois->>'apropriacao_id') from historico where tabela = 'subapropriacoes' order by id desc limit 1`, { igual: '3>2' })
await t('desfazer devolve para o lugar de antes', A, `update subapropriacoes set apropriacao_id = 3, ordem = 1 where nome = 'CÓPIA' returning apropriacao_id`, { igual: 3 })
await t('sub NÃO vai para outra obra', G, `update subapropriacoes set apropriacao_id = 4 where nome = 'CÓPIA'`, { erro: 'mesma obra' })
await t('visualizador NÃO move', V, `update subapropriacoes set apropriacao_id = 2 where nome = 'CÓPIA' returning id`, { check: r => r.length === 0 })
await t('destino de outro responsável', G, `update apropriacoes set responsavel_id = '${V}' where id = 2 returning id`, { igual: 2 })
await t('  … NÃO recebe a sub', A, `update subapropriacoes set apropriacao_id = 2 where nome = 'CÓPIA'`, { erro: 'row-level' })
await t('  … nem deixa sair', A, `update subapropriacoes set apropriacao_id = 3 where nome = 'HALL' returning id`, { check: r => r.length === 0 })
await t('  … volta a ficar sem responsável', G, `update apropriacoes set responsavel_id = null where id = 2 returning id`, { igual: 2 })

// --- Mão de obra
await t('obra nasce com as funções da base', A, `select string_agg(nome || ' ' || salario, ', ' order by ordem) from funcoes where revisao_id = 1`, { igual: 'Eletricista 5000, Ajudante 3000' })
await t('tarefas padrão entram com a quantidade ligada ao parâmetro', A, `select incluir_tarefas_padrao(1)`, { igual: 2 })
await t('  … e não repetem', A, `select incluir_tarefas_padrao(1)`, { igual: 0 })
await t('  … 1 tarefa por pavimento (26)', A, `select qtd::float from tarefas_calc where nome = 'CAIXAS NA ALVENARIA'`, { igual: 26 })
await t('tarefa sem horas é pendência', A, `select count(*)::int from pendencias where problema = 'sem_horas' and tarefa_id is not null`, { igual: 2 })
await t('visualizador NÃO traz tarefas', V, `select incluir_tarefas_padrao(1)`, { igual: 0 })
const T = (await como(null, `select id from tarefas where revisao_id = 1 order by apropriacao_id`)).map(x => x.id)
const F = (await como(null, `select id from funcoes where revisao_id = 1 order by ordem`)).map(x => x.id)
const F2 = (await como(null, `select id from funcoes where revisao_id = 2 order by ordem`))[0].id
const horas = (...c) => `select gravar_horas('${JSON.stringify(c.map(([tarefa_id, funcao_id, mes, horas]) => ({ tarefa_id, funcao_id, mes, horas })))}')`
await t('período do histograma', A, `select definir_periodo(1, '2026-07-15', 3)`)
await t('  … começa no dia 1', A, `select mo_inicio::text || ' ' || mo_meses from revisoes_calc where id = 1`, { igual: '2026-07-01 3' })
await t('orçamentista de outra obra NÃO muda o período', B, `select definir_periodo(1, '2026-07-01', 5)`, { erro: 'não pode' })
await t('lança horas, com conta', A, horas([T[0], F[0], 1, '8,8*22'], [T[0], F[0], 2, '100'], [T[0], F[0], 3, '200'], [T[1], F[1], 1, '50'], [T[1], F[1], 3, '50']))
await t('outra obra NÃO lança horas', B, horas([T[0], F[0], 1, '1']), { erro: 'não pode' })
await t('visualizador NÃO lança horas', V, horas([T[0], F[0], 1, '1']), { erro: 'não pode' })
await t('função de outra obra é recusada', G, horas([T[0], F2, 1, '1']), { erro: 'outra obra' })
await t('mês fora do período é recusado', A, horas([T[0], F[0], 4, '1']), { erro: 'fora do período' })
await t('horas negativas são recusadas', A, horas([T[0], F[0], 1, '-5']), { erro: 'negativas' })
// 193,6 h = 1 pessoa exata; 200 h = 2. Ajudante: 1, 0, 1 → mantém 1 no mês do meio
await t('pessoas = horas ÷ 193,6 para cima, e queda de um mês mantém a equipe', A, `select string_agg(pessoas::text, ' ' order by funcao_id, mes) from equipe_calc where revisao_id = 1`, { igual: '1 1 2 1 1 1' })
// sem isso, com estatísticas velhas, o Postgres refaz o histograma para cada tarefa e passa do limite de 8 s
await t('o histograma é somado uma vez só por consulta', null, `select (length(d) - length(replace(d, 'AS MATERIALIZED', ''))) / 15 from pg_get_viewdef('tarefas_calc'::regclass) d`, { igual: 2 })
await t('custo da equipe: 4 × 9.000 + 3 × 6.000', A, `select custo_equipe::float from mao_obra_calc where revisao_id = 1`, { igual: 54000 })
await t('custo das horas e ociosidade', A, `select round(custo_horas, 2)::float h, round(ociosidade, 2)::float o from mao_obra_calc where revisao_id = 1`, { check: r => r[0].h === 26045.45 && r[0].o === 27954.55 })
await t('as tarefas somam a equipe inteira', A, `select round(sum(total), 6)::float from tarefas_calc where revisao_id = 1`, { igual: 54000 })
await t('  … na proporção do custo das horas', A, `select round(total, 2)::float t, round(preco_unit, 2)::float u from tarefas_calc where id = ${T[0]}`, { check: r => r[0].t === 47574.49 && r[0].u === 1829.79 })
await t('mão de obra entra na apropriação', A, `select round(mao_obra, 2)::float m, tarefas, (total = material + servico + mao_obra) ok from apropriacoes_calc where id = 1`, { check: r => r[0].m === 47574.49 && r[0].tarefas === 1 && r[0].ok })
await t('  … e no total da obra', A, `select round(r.total - (select sum(total) from apropriacoes_calc where revisao_id = 1), 6)::float from revisoes_calc r where r.id = 1`, { igual: 0 })
await t('ajuste da equipe abaixo do necessário é pendência', A, `insert into equipe_ajustes (funcao_id, mes, pessoas) values (${F[0]}, 3, 1) returning revisao_id`, { igual: 1 })
await t('  … e muda o custo', A, `select custo_equipe::float from mao_obra_calc where revisao_id = 1`, { igual: 45000 })
await t('  … e aparece', A, `select onde from pendencias where problema = 'equipe_menor'`, { igual: 'Eletricista · mês 3' })
await t('visualizador NÃO ajusta a equipe', V, `insert into equipe_ajustes (funcao_id, mes, pessoas) values (${F[0]}, 1, 5)`, { erro: 'row-level' })
await t('volta para a conta', A, `delete from equipe_ajustes returning pessoas`, { check: r => r.length === 1 })
await t('encargos mudam só nesta obra', A, `update funcoes set encargos = 2 where id = ${F[0]} returning revisao_id`, { igual: 1 })
await t('  … base igual', G, `select encargos::float from funcoes_padrao where nome = 'Eletricista'`, { igual: 1.8 })
await t('orçamentista NÃO muda a função da base', A, `update funcoes_padrao set salario = 1 returning id`, { check: r => r.length === 0 })
await t('função sem salário com horas é pendência', A, `update funcoes set salario = null where id = ${F[1]}`)
await t('  … aparece', A, `select count(*)::int from pendencias where problema = 'sem_salario'`, { igual: 1 })
await t('  … volta', A, `update funcoes set salario = 3000 where id = ${F[1]}`)
await t('função com horas não pode ser apagada', A, `delete from funcoes where id = ${F[0]}`, { erro: 'foreign key' })
await t('diminuir o período com horas lançadas é recusado', A, `select definir_periodo(1, '2026-07-01', 2)`, { erro: 'até o mês 3' })
await t('começar antes sem levar as horas: continuam no mesmo mês do calendário', A, `select definir_periodo(1, '2026-06-01', 4, false)`)
await t('  … passaram do mês 1 para o 2', A, `select string_agg(mes::text, ' ' order by mes) from tarefa_horas where tarefa_id = ${T[0]}`, { igual: '2 3 4' })
await t('começar depois das horas é recusado', A, `select definir_periodo(1, '2026-09-01', 4, false)`, { erro: 'antes do novo início' })
await t('mudar o início levando as horas junto', A, `select definir_periodo(1, '2027-01-01', 4)`)
await t('  … mesmos meses do histograma', A, `select string_agg(mes::text, ' ' order by mes) from tarefa_horas where tarefa_id = ${T[0]}`, { igual: '2 3 4' })
await t('apagar a célula', A, horas([T[0], F[0], 4, '']))
await t('  … sumiu', A, `select count(*)::int from tarefa_horas where tarefa_id = ${T[0]}`, { igual: 2 })
await t('gestor cadastra serviço na base', G, `insert into servicos (nome, unidade, preco, mes_preco) values ('Escavação  manual','m³ escavado',100,'2026-01-01') returning nome || '|' || unidade`, { igual: 'Escavação manual|M³ ESCAVADO' })
await t('tarefa por preço de serviço', A, `insert into tarefas (apropriacao_id, nome, forma, servico_id, qtd_texto) values (2,'Escavar','servico',1,'10*2') returning unidade`, { igual: 'M³ ESCAVADO' })
await t('  … preço corrigido pelo INCC: 20 × 110', A, `select total::float from tarefas_calc where nome = 'ESCAVAR'`, { igual: 2200 })
await t('  … não entra no rateio da equipe', A, `select round((select sum(total) from tarefas_calc where revisao_id = 1) - custo_equipe, 6)::float from mao_obra_calc where revisao_id = 1`, { igual: 2200 })
await t('preço diferente da base pede motivo', A, `update tarefas set preco = 120 where nome = 'ESCAVAR'`, { erro: 'motivo' })
await t('  … com motivo vale', A, `update tarefas set preco = 120, preco_motivo = 'Cotação' where nome = 'ESCAVAR'`)
await t('  … 20 × 120', A, `select total::float from tarefas_calc where nome = 'ESCAVAR'`, { igual: 2400 })
await t('trocar de equipe para serviço guarda as horas e tira do histograma', A, `update tarefas set forma = 'servico' where id = ${T[1]} returning forma`, { igual: 'servico' })
await t('  … equipe só da outra tarefa', A, `select count(*)::int from equipe_calc where funcao_id = ${F[1]} and revisao_id = 1 and pessoas > 0`, { igual: 0 })
await t('  … sem preço é pendência', A, `select problemas::text from tarefas_calc where id = ${T[1]}`, { igual: '{sem_preco}' })
await t('  … volta para equipe com as horas', A, `update tarefas set forma = 'equipe' where id = ${T[1]}`)
await t('  … 100 h', A, `select horas::float from tarefas_calc where id = ${T[1]}`, { igual: 100 })
await t('quantidade de parâmetro de outra obra é recusada', A, `update tarefas set qtd_param_id = ${canto2}, qtd_texto = null where id = ${T[0]}`, { erro: 'outra obra' })
await t('orçamentista de outra obra NÃO vê a mão de obra', B, `select (select count(*) from tarefas where revisao_id = 1) + (select count(*) from tarefa_horas where revisao_id = 1) + (select count(*) from funcoes where revisao_id = 1) + (select count(*) from equipe_calc where revisao_id = 1)`, { igual: 0 })
await t('conta não liberada NÃO vê salários', X, `select (select count(*) from funcoes) + (select count(*) from funcoes_padrao) + (select count(*) from servicos)`, { igual: 0 })
await t('horas por dia da obra', A, `update revisoes set horas_dia = 8 where id = 1 returning horas_dia::float`, { igual: 8 })
await t('  … duração só pela tela do período', A, `update revisoes set mo_meses = 1 where id = 1`, { erro: 'permission denied' })
await t('histórico do histograma diz a tarefa e a função', G, `select count(*) > 0 from historico where tabela = 'tarefa_horas' and registro_id = '1:${T[0]}:${F[0]}:4'`, { igual: true })

// --- Foto da obra
const FOTO = 'data:image/jpeg;base64,AAAA'
await t('quem cadastra obras põe a foto', G, `insert into obras_fotos (obra_id, imagem) values (1, '${FOTO}') returning obra_id`, { igual: 1 })
await t('  … e troca', G, `insert into obras_fotos (obra_id, imagem) values (1, '${FOTO}BBBB') on conflict (obra_id) do update set obra_id = excluded.obra_id, imagem = excluded.imagem returning obra_id`, { igual: 1 })
await t('quem vê a obra vê a foto', V, `select count(*)::int from obras_fotos`, { igual: 1 })
await t('quem não vê a obra NÃO vê a foto', B, `select count(*)::int from obras_fotos where obra_id = 1`, { igual: 0 })
await t('conta não liberada NÃO vê a foto', X, `select count(*)::int from obras_fotos`, { igual: 0 })
await t('visualizador NÃO põe foto', V, `insert into obras_fotos (obra_id, imagem) values (1, '${FOTO}')`, { erro: 'row-level' })
await t('  … nem tira', V, `delete from obras_fotos where obra_id = 1 returning obra_id`, { check: r => r.length === 0 })
await t('só imagem é aceita', G, `update obras_fotos set imagem = 'data:text/html;base64,AAAA' where obra_id = 1`, { erro: 'check' })

// --- Responsável, estrutura e revisão fechada
await t('orçamentista NÃO muda a estrutura', A, `update apropriacoes set nome = 'X' where id = 1`, { erro: 'situação' })
await t('o que impede "pronta" é o mesmo que aparece em Pendências', null, `with v as (select apropriacao_id, case when tarefa_id is null then 'item' else 'tarefa' end tipo, problema, count(*)::int n from pendencias
  where problema in ('sem_preco', 'sem_quantidade', 'sem_multiplicador') group by 1, 2, 3), b as (select * from problemas_que_barram(array(select id from apropriacoes)))
  select (select count(*) from v) > 1 and not exists (select * from v except select * from b) and not exists (select * from b except select * from v) x`, { igual: true })
await t('item sem preço ou sem quantidade impede "pronta"', A, `update apropriacoes set situacao = 'pronta' where id = 1`, { erro: 'Não dá para concluir: 1.1 PAREDES tem 1 item sem preço e 1 sem quantidade. Corrija no Orçaí' })
await t('  … e fica como estava', A, `select situacao from apropriacoes where id = 1`, { igual: 'a_fazer' })
await db.exec(`delete from itens where id in (select item_id from pendencias where apropriacao_id = 1 and problema in ('sem_preco', 'sem_quantidade', 'sem_multiplicador'))`)
await t('orçamentista marca a apropriação como pronta', A, `update apropriacoes set situacao = 'pronta' where id = 1 returning situacao`, { igual: 'pronta' })
await t('gestor passa a apropriação para outra pessoa', G, `update apropriacoes set responsavel_id = '${V}' where id = 1 returning numero`, { igual: '1.1' })
await t('  … e quem não é responsável não edita mais', A, `update itens set qtd_texto = '1' where id = 1 returning id`, { check: r => r.length === 0 })
await t('visualizador NÃO lança item', V, `insert into itens (subapropriacao_id, insumo_id, qtd_texto) select id,1,'1' from subapropriacoes where nome = 'HALL'`, { erro: 'row-level' })
await t('fecha a revisão (etapa 3)', null, `update revisoes set situacao = 'fechada' where id = 1`)
await t('revisão fechada não muda nem para o gestor', G, `update itens set qtd_texto = '999' where revisao_id = 1 returning id`, { check: r => r.length === 0 })
await t('  … nem as horas', G, horas([T[0], F[0], 1, '9']), { erro: 'não pode' })
await t('  … nem o período', G, `select definir_periodo(1, '2026-01-01', 9)`, { erro: 'não pode' })
await t('  … nem os dados da obra', G, `update parametros set valor_texto = '9' where revisao_id = 1 returning id`, { check: r => r.length === 0 })
await t('ninguém reabre revisão pelo site', G, `update revisoes set situacao = 'edicao' where id = 1`, { erro: 'permission denied' })
await t('histórico guarda o autor', G, `select count(*) > 0 from historico where tabela = 'itens' and usuario = '${A}'`, { igual: true })
await t('orçamentista NÃO lê o histórico', A, `select count(*)::int from historico`, { igual: 0 })

// --- Apropriações principais (grupo macro do resumo)
await t('apropriação padrão nasce como não principal', G, `select count(*)::int from apropriacoes_padrao where principal`, { igual: 0 })
await t('quem cuida da lista padrão marca como principal', G, `update apropriacoes_padrao set principal = true where id = 1 returning principal`, { igual: true })
await t('orçamentista NÃO marca principal', A, `update apropriacoes_padrao set principal = true where id = 2 returning id`, { check: r => r.length === 0 })
await t('  … e todos leem a marcação', V, `select count(*)::int from apropriacoes_padrao where principal`, { igual: 1 })

// --- Ajuda de cada apropriação padrão
await t('gestor escreve a ajuda da apropriação', G, `select salvar_ajuda(1, '  O que entra:\n- caixas  ') is not null`, { igual: true })
await t('  … guarda o texto sem espaços sobrando, quem e quando', G, `select ajuda || '|' || (ajuda_por = '${G}') || '|' || (ajuda_em is not null) from apropriacoes_padrao where id = 1`, { igual: 'O que entra:\n- caixas|true|true' })
await t('  … orçamentista lê a ajuda', A, `select ajuda from apropriacoes_padrao where id = 1`, { igual: 'O que entra:\n- caixas' })
await t('  … visualizador lê a ajuda', V, `select count(*)::int from apropriacoes_padrao where ajuda is not null`, { igual: 1 })
await t('orçamentista NÃO muda a ajuda', A, `select salvar_ajuda(1, 'outra')`, { erro: 'Só um gestor' })
await t('conta não liberada NÃO muda a ajuda', X, `select salvar_ajuda(1, 'outra')`, { erro: 'Só um gestor' })
await t('ajuda NÃO muda direto pela tabela, nem pelo gestor', G, `update apropriacoes_padrao set ajuda = 'outra' where id = 1`, { erro: 'botão de ajuda' })
await t('  … mas o resto da lista padrão continua editável', G, `update apropriacoes_padrao set grupo = 'Elétrica' where id = 1 returning numero`, { igual: '1.1' })
await t('apagar o texto deixa a apropriação sem ajuda', G, `select salvar_ajuda(2, '   ') is not null`, { igual: true })
await t('  … vazio vira nada', G, `select ajuda is null from apropriacoes_padrao where id = 2`, { igual: true })
await t('apropriação padrão que não existe', G, `select salvar_ajuda(9999, 'x')`, { erro: 'não encontrada' })
await t('visitante sem login NÃO chama salvar_ajuda', null, `select has_function_privilege('anon', 'orcai.salvar_ajuda(int, text)', 'execute')`, { igual: false })

// --- Obra entregue: a base muda e ela não
{
  const tudo = `(select md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by c.id), '')) from itens_calc c where revisao_id = 1)
    || (select md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by c.id), '')) from tarefas_calc c where revisao_id = 1)
    || (select total::text || indice_incc::text from revisoes_calc where id = 1)`
  const mexer = `update insumos set preco = coalesce(preco, 3) * 2, mes_preco = coalesce(mes_preco, '2026-06-01'), perda = 0.5, nome = nome || ' novo', unidade = 'CX', ativo = false;
    update servicos set preco = coalesce(preco, 3) * 2, mes_preco = coalesce(mes_preco, '2026-06-01'), nome = nome || ' novo'; update incc set indice = indice * 1.3 where mes = '2026-01-01'`
  await db.exec(`insert into servicos (nome, unidade, preco, mes_preco) values ('Serviço da trava', 'UN', 10, '2026-01-01');
    insert into tarefas (apropriacao_id, nome, forma, qtd_texto, servico_id) select (select min(id) from apropriacoes where revisao_id = 1), 'Tarefa da trava', 'servico', '7', max(id) from servicos`)
  await db.exec(`insert into precos_obra (revisao_id, insumo_id, preco, mes_preco, motivo) values (1, (select max(id) from insumos), 9, '2026-06-01', 'trava') on conflict do nothing`)
  await db.exec(`update revisoes set situacao = 'edicao' where id = 1; insert into torres (revisao_id, nome) values (1, 'Torre da trava')`)
  const alvos = [['item', `update itens set obs = 'x' where revisao_id = 1 returning id`], ['excluir item', `delete from itens where revisao_id = 1 returning id`],
    ['subapropriação', `update subapropriacoes set nome = nome || ' x' where revisao_id = 1 returning id`], ['apropriação', `update apropriacoes set situacao = situacao where revisao_id = 1 returning id`],
    ['tarefa', `update tarefas set obs = 'x' where revisao_id = 1 returning id`], ['horas', `delete from tarefa_horas where revisao_id = 1 returning tarefa_id`],
    ['parâmetro', `update parametros set grupo = grupo where revisao_id = 1 returning id`], ['torre', `delete from torres where revisao_id = 1 returning id`],
    ['preço da obra', `delete from precos_obra where revisao_id = 1 returning insumo_id`], ['INCC da obra', `update revisoes set mes_incc = mes_incc where id = 1 returning id`]]
  const tentar = async (nome, uid, passa) => { for (const [alvo, q] of alvos) { await db.exec('begin'); await t(`${nome} ${alvo}`, uid, q, { check: r => (r.length > 0) === passa }); await db.exec('rollback') } }
  await tentar('antes da entrega: orçamentista edita', A, true)
  await t('a obra de teste usa insumo e serviço da base', null, `select exists (select 1 from itens where revisao_id = 1 and insumo_id is not null) and exists (select 1 from tarefas where revisao_id = 1 and forma = 'servico' and servico_id is not null and preco is null)`, { igual: true })
  const [{ v: antes }] = await como(null, `select ${tudo} v`)
  await t('orçamentista NÃO marca como entregue', A, `insert into entregas (revisao_id) values (1)`, { erro: 'row-level security' })
  await t('gestor marca como entregue', G, `insert into entregas (revisao_id) values (1)`)
  await t('  … e nenhum valor muda', null, `select ${tudo}`, { igual: antes })
  await t('  … aparece na obra', A, `select entregue_em is not null from revisoes_calc where id = 1`, { igual: true })
  // obra entregue: só o gestor edita
  await tentar('entregue: orçamentista NÃO mexe em', A, false)
  await tentar('entregue: gestor edita', G, true)
  await t('entregue: orçamentista NÃO inclui item', A, `insert into itens (subapropriacao_id, insumo_id, qtd_texto) select id, 1, '1' from subapropriacoes where revisao_id = 1 limit 1`, { erro: 'row-level security' })
  await t('entregue: orçamentista ainda vê', A, `select count(*) > 0 from itens_calc where revisao_id = 1`, { igual: true })
  await db.exec('begin; delete from entregas')
  await t('reaberta: orçamentista volta a editar', A, `update itens set obs = 'x' where revisao_id = 1 returning id`, { check: r => r.length > 0 })
  await db.exec('rollback')
  await t('ninguém mexe na cópia', G, `update entrega_insumos set preco = 1`, { erro: 'permission denied' })
  await db.exec('begin'); await db.exec(mexer)
  await t('base toda muda: a obra entregue fica igual', null, `select ${tudo}`, { igual: antes })
  await db.exec(`insert into itens (subapropriacao_id, insumo_id, qtd_texto) select s.id, i.id, '1' from (select id from subapropriacoes where revisao_id = 1 limit 1) s, (select max(id) id from insumos) i`)
  const [{ v: comNovo }] = await como(null, `select ${tudo} v`)
  await db.exec(`update insumos set preco = preco * 3`)
  await t('insumo incluído depois também fica travado', null, `select ${tudo}`, { igual: comNovo })
  await db.exec('rollback')
  await db.exec('begin'); await db.exec(mexer)
  await t('orçamentista NÃO reabre', A, `delete from entregas where revisao_id = 1 returning revisao_id`, { check: r => r.length === 0 })
  await t('gestor reabre', G, `delete from entregas where revisao_id = 1 returning revisao_id`, { igual: 1 })
  await t('  … e a obra volta a seguir a base', null, `select ${tudo} <> '${antes}'`, { igual: true })
  await t('  … sem sobrar cópia', null, `select ((select count(*) from entrega_insumos) + (select count(*) from entrega_servicos) + (select count(*) from entrega_incc))::int`, { igual: 0 })
  await db.exec('rollback')
}

await t('obra com orçamento NÃO é excluída da Central', G, `delete from central.obras where id = 1`, { erro: 'foreign key' })
await t('orçamentista NÃO exclui o orçamento', A, `delete from obras_do_sistema where id = 1 returning id`, { check: r => r.length === 0 })
await t('bloqueado na Central não vê mais nada', null, `update central.pessoas set ativo = false where id = '${B}'`)
await t('  … nada', B, `select (select count(*) from obras)::int + (select count(*) from insumos)::int`, { igual: 0 })
await t('gestor exclui o orçamento com tudo dentro', G, `delete from obras_do_sistema where id = 1 returning id`, { igual: 1 })
await t('  … sem deixar itens soltos', null, `select count(*)::int from itens where revisao_id = 1`, { igual: 0 })
await t('visitante sem login não lê nada', null, `select has_table_privilege('anon','orcai.itens','select') or has_table_privilege('anon','orcai.itens_calc','select') or has_table_privilege('anon','orcai.insumos','select') or has_table_privilege('anon','orcai.funcoes','select') or has_table_privilege('anon','orcai.tarefas_calc','select') or has_table_privilege('anon','orcai.revisoes_calc','select') or has_table_privilege('anon','orcai.funcoes_padrao','select')`, { igual: false })
await t('permissão de editar não roda na leitura (deixaria lento)', null, `select count(*)::int from pg_policies where schemaname = 'orcai' and cmd in ('ALL', 'SELECT') and qual like '%pode_editar%'`, { igual: 0 })
await t('toda tabela tem RLS', null, `select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'orcai' and c.relkind = 'r' and not c.relrowsecurity`, { igual: 0 })

await t('nada depende da área antiga (public)', null, `select (select count(*) from pg_proc where pronamespace = 'orcai'::regnamespace and (prosrc ~ 'public\\.' or coalesce(proconfig::text, '') ~ 'public'))::int
  + (select count(*) from pg_views where schemaname = 'orcai' and definition ~ 'public\\.')::int`, { igual: 0 })

console.log(`\nOrçaí: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
