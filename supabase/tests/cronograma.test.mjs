// Cronograma do orçamento: demandas do Bora, cronograma e apropriações do Orçaí andando juntos. Dados inventados.
import { criarBanco } from './base.mjs'

const db = await criarBanco(process.argv[2])
const id = n => `00000000-0000-0000-0000-0000000000${n}`
const G = id('0a'), D = id('0b'), C = id('0c'), N = id('0d'), E = id('0e'), V = id('0f'), M = id('10')
// Gil = gestor nos dois; Davi = líder no Bora (grupo Carol e Nilo) e gestor no Orçaí; Carol e Nilo = equipe e orçamentistas da obra 1;
// Edu = líder só no Bora (grupo Mário); Mário = equipe só no Bora; Vera = visualizadora só no Orçaí

let ok = 0, falhas = 0
async function como(uid, q) {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}
async function t(nome, uid, q, { erro, igual } = {}) {
  let r
  try { r = await como(uid, q) } catch (e) {
    if (erro && new RegExp(erro, 'i').test(e.message)) { ok++; return console.log(`✓ ${nome} — barrado: ${e.message.split('\n')[0]}`) }
    falhas++; return console.log(`✗ ${nome}: ${e.message}`)
  }
  if (erro) { falhas++; return console.log(`✗ ${nome}: esperava erro /${erro}/, passou`, r) }
  if (igual !== undefined) {
    const v = r[0] && Object.values(r[0])[0]
    if (JSON.stringify(v) !== JSON.stringify(igual)) { falhas++; return console.log(`✗ ${nome}: esperava ${JSON.stringify(igual)}, veio ${JSON.stringify(v)}`) }
  }
  ok++; console.log(`✓ ${nome}`)
  return r
}
const j = v => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`
const versao = async (n, tabela = 'demandas') => (await db.query(`select versao from bora.${tabela} where id = ${n}`)).rows[0].versao
const salvar = async (n, alteracoes) => `select bora.salvar_demanda(${n}, ${j(alteracoes)}, ${await versao(n)})`
const apr = (n, s) => `update orcai.apropriacoes set situacao = '${s}' where id = ${n} returning situacao`
const situacoes = `select string_agg(situacao, ',' order by id) from orcai.apropriacoes where revisao_id = 1`
const status = n => `select status from bora.demandas where id = ${n}`
const linha = (n, campo) => `select l -> '${campo}' from jsonb_array_elements(bora.abrir_cronograma(1) -> 'linhas') l where l ->> 'id' = '${n}'`
const datas = (n, i = '2026-12-10', f = '2026-12-20') => ({ id: n, inicio_previsto: i, fim_previsto: f })
const nova = (resp, aprs, mais = {}) => ({ titulo: 'Levantar', obra: '1', categoria: 'Orçamento', responsavel: resp, prioridade: 'Alta', apropriacoes: aprs, ...mais })
const criar = async (uid, resp, aprs, mais) => (await como(uid, `select bora.criar_ligadas(${j([nova(resp, aprs.map(a => typeof a === 'number' ? datas(a) : a), mais)])}) x`))[0].x[0]
const mudar = (ids, s) => `select bora.mudar_situacao(array[${ids}], '${s}')`
const linhas = l => `select bora.salvar_linhas_cronograma(${j(l)})`
const conta = (tabela, onde = 'true') => `select count(*)::int from ${tabela} where ${onde}`
async function zerar() {
  await db.exec(`reset role; set request.jwt.claim.sub = ''; delete from bora.demandas; delete from bora.cronograma; delete from bora.sugestoes; delete from orcai.entregas;
    alter table orcai.apropriacoes disable trigger user; update orcai.apropriacoes set situacao = 'a_fazer', responsavel_id = null; alter table orcai.apropriacoes enable trigger user`)
}
// problemas na apropriação 3: um item sem preço, um sem quantidade, um sem multiplicador e uma tarefa sem quantidade
const estragar = () => db.exec(`insert into orcai.subapropriacoes (id, apropriacao_id, nome, mult_texto) values (900, 3, 'RUIM', '1'), (901, 3, 'SEM MULT', null);
  insert into orcai.itens (id, subapropriacao_id, insumo_id, qtd_texto) values (900, 900, 2, '1'), (901, 900, 1, null), (902, 901, 1, '1');
  insert into orcai.tarefas (id, apropriacao_id, nome, unidade, forma) values (900, 3, 'Sem qtd', 'M', 'equipe')`)
const consertar = () => db.exec(`delete from orcai.subapropriacoes where id in (900, 901); delete from orcai.tarefas where id = 900`)

await db.exec(`
  insert into auth.users (id, email) select x::uuid, x || '@x' from unnest(array['${G}','${D}','${C}','${N}','${E}','${V}','${M}']) x;
  insert into central.pessoas (id, nome, login, gestor, senha_provisoria) values ('${G}','Gil','gil',true,false), ('${D}','Davi','davi',false,false), ('${C}','Carol','carol',false,false),
    ('${N}','Nilo','nilo',false,false), ('${E}','Edu','edu',false,false), ('${V}','Vera','vera',false,false), ('${M}','Mário','mario',false,false);
  insert into central.acessos select x.id::uuid, x.s, f.id from (values ('${G}','bora','Gestor'), ('${D}','bora','Líder'), ('${C}','bora','Equipe'), ('${N}','bora','Equipe'), ('${E}','bora','Líder'), ('${M}','bora','Equipe'),
    ('${G}','orcai','Gestor'), ('${D}','orcai','Gestor'), ('${C}','orcai','Orçamentista'), ('${N}','orcai','Orçamentista'), ('${V}','orcai','Visualizador')) x(id, s, p)
    join central.perfis f on f.sistema_id = x.s and f.nome = x.p;
  insert into central.obras (nome) values ('Obra 1'), ('Obra 2'), ('Obra 3');
  insert into bora.grupos (nome) values ('Orçamento'), ('Contratos'); insert into bora.grupo_pessoas values ('${C}', 1), ('${N}', 1), ('${M}', 2); insert into bora.grupo_lideres values (1, '${D}'), (2, '${E}');
  insert into orcai.incc values ('2026-01-01', 1000);
  insert into orcai.disciplinas (numero, sigla, nome) values (1, 'ELE', 'ELÉTRICA'), (8, 'LOU', 'LOUÇAS');
  insert into orcai.insumos (codigo, nome, unidade, preco, mes_preco, perda) values ('a1', 'Caixa', 'UN', 2, '2026-01-01', 0), ('a2', 'Sem preço', 'UN', null, null, 0);
  insert into orcai.apropriacoes_padrao (disciplina_id, numero, nome, dias_levantamento) values (1, '1.1', 'PAREDES', 3), (1, '1.2', 'LAJES', null), (1, '1.10', 'ENFIAÇÃO', null), (2, '8.1', 'LOUÇAS', null);
`)
await como(G, `select orcai.criar_obra(1, '2026-01-01')`); await como(G, `select orcai.criar_obra(2, '2026-01-01')`)      // apropriações 1 a 4 e 5 a 8
await db.exec(`insert into central.acesso_obras values ('${C}','orcai',1), ('${N}','orcai',1), ('${V}','orcai',1)`)
let d, a, b

console.log('--- Permissões dos perfis')
await t('todos os perfis veem', null, `select bool_and(tudo or 'tela_cronograma' = any (permissoes)) from central.perfis where sistema_id = 'bora'`, { igual: true })
await t('só líder e gestor editam', null, `select string_agg(nome, ',' order by nome) from central.perfis where sistema_id = 'bora' and (tudo or 'cronograma_editar' = any (permissoes))`, { igual: 'Gestor,Líder' })
await t('o resto do perfil Equipe continua', null, `select permissoes @> array['tela_minhas', 'tela_anotacoes', 'andamento_proprias', 'concluir', 'reabrir', 'sugerir_criacao', 'ser_responsavel'] from central.perfis where sistema_id = 'bora' and nome = 'Equipe'`, { igual: true })
for (const tabela of ['cronograma', 'cronograma_demandas']) await t(`ninguém lê ${tabela} direto`, G, `select * from bora.${tabela}`, { erro: 'permission denied' })
await t('função interna do Bora fechada', C, `select bora.numeros_ligados(1)`, { erro: 'permission denied' })
await t('função interna do Orçaí fechada', C, `select * from orcai.problemas_que_barram(array[1])`, { erro: 'permission denied' })
await t('sem Bora não abre', V, `select bora.abrir_cronograma(1)`, { erro: 'não tem acesso' })
await t('sem Orçaí abre', M, `select jsonb_array_length(bora.abrir_cronograma(1) -> 'linhas')`, { igual: 4 })
await t('  … mas não muda nada', M, `select bool_or((l ->> 'muda_situacao')::boolean) or (bora.abrir_cronograma(1) ->> 'edita')::boolean from jsonb_array_elements(bora.abrir_cronograma(1) -> 'linhas') l`, { igual: false })
await t('a tela não recebe nenhum valor em dinheiro', G, `select bora.abrir_cronograma(1)::text ~* 'pre[cç]o|total|material' x`, { igual: false })

console.log('--- Criar ligada')
d = await criar(D, C, [datas(1, '2026-12-12', '2026-12-15'), datas(2, '2026-12-10', '2026-12-20')])
await t('início = o menor e prazo = o maior', null, `select data_inicio_prevista || ' ' || prazo from bora.demandas where id = ${d}`, { igual: '2026-12-10 2026-12-20' })
await t('cada apropriação com as próprias datas', C, linha(1, 'fim_previsto'), { igual: '2026-12-15' })
await t('responsável entra se estava vazio', C, linha(1, 'responsavel'), { igual: C })
await t('  … sem travar a apropriação no Orçaí', null, conta('orcai.apropriacoes', 'responsavel_id is not null'), { igual: 0 })
await t('dias sugeridos vêm da lista padrão', C, linha(1, 'dias_sugeridos'), { igual: 3 })
await t('criar não muda a situação', null, situacoes, { igual: 'a_fazer,a_fazer,a_fazer,a_fazer' })
await t('apropriações da demanda', C, `select jsonb_path_query_array(bora.apropriacoes_da_demanda(${d}), '$[*].numero')`, { igual: ['1.1', '1.2'] })
await t('ordem 1.2 antes de 1.10', C, `select jsonb_path_query_array(bora.abrir_cronograma(1), '$.linhas[*].numero')`, { igual: ['1.1', '1.2', '1.10', '8.1'] })
for (const [nome, uid, item, erro] of [
  ['sem data é recusada', D, nova(C, [{ id: 1 }]), 'início e o término da apropriação 1.1'],
  ['início depois do término', D, nova(C, [datas(1, '2026-12-20', '2026-12-10')]), 'não pode ser depois do término'],
  ['repetida', D, nova(C, [datas(1), datas(1)]), 'repetida'],
  ['de outra obra', D, nova(C, [datas(5)]), 'outra obra'],
  ['demanda Geral não liga', D, nova(C, [datas(1)], { obra: 'geral' }), 'outra obra'],
  ['líder sem Orçaí não liga', E, nova(M, [datas(1, '2026-12-11')]), 'editá-la no Orçaí'],
  ['equipe não cria', C, nova(C, [datas(1)]), 'não pode criar demandas direto'],
]) await t(nome, uid, `select bora.criar_ligadas(${j([item])})`, { erro })
await t('lista com uma ruim: nada é criado', D, `select bora.criar_ligadas(${j([nova(C, [datas(3)]), nova(C, [datas(5)])])})`, { erro: 'Nada foi criado' })
await t('  … nem a ligação da boa', null, `select (select count(*) from bora.demandas)::int * 10 + (select count(*) from bora.cronograma_demandas)::int`, { igual: 12 })
await t('líder sem Orçaí cria sem ligar', E, `select bora.criar_ligadas(${j([nova(M, [], { data_inicio_prevista: '2026-12-10' })])})`)

console.log('--- Demanda → apropriação')
await zerar(); d = await criar(D, C, [1])
await t('começar a demanda', C, await salvar(d, { status: 'Em Andamento' }))
await t('  … uma apropriação só: fica Fazendo', null, situacoes, { igual: 'fazendo,a_fazer,a_fazer,a_fazer' })
await t('concluir com data passada', C, await salvar(d, { status: 'Concluída', data_conclusao: '2026-12-15' }))
await t('  … Pronta', null, situacoes, { igual: 'pronta,a_fazer,a_fazer,a_fazer' })
await t('  … conclusão real vem da demanda', C, linha(1, 'fim_real'), { igual: '2026-12-15' })
await t('  … o histórico do Orçaí guarda quem concluiu', null, `select usuario from orcai.historico where tabela = 'apropriacoes' order by id desc limit 1`, { igual: C })
await t('  … um passo só: a demanda não é gravada de novo', null, `select versao from bora.demandas where id = ${d}`, { igual: 3 })
await t('gestor corrige a data da conclusão', G, await salvar(d, { data_conclusao: '2026-12-14' })); await t('  … e a linha acompanha', C, linha(1, 'fim_real'), { igual: '2026-12-14' })
await t('reabrir a demanda', C, await salvar(d, { status: 'Em Andamento' })); await t('  … volta para Fazendo', null, situacoes, { igual: 'fazendo,a_fazer,a_fazer,a_fazer' })
await t('  … sem conclusão', C, linha(1, 'fim_real'), { igual: null })
await zerar(); d = await criar(D, C, [1, 2])
await t('demanda de várias começa', C, await salvar(d, { status: 'Em Andamento' })); await t('  … o banco não diz qual começou', null, situacoes, { igual: 'a_fazer,a_fazer,a_fazer,a_fazer' })
await t('concluir em lote', C, `select bora.salvar_varias(${j([{ id: d, versao: await versao(d), alteracoes: { status: 'Concluída' } }])}) ->> 'gravadas'`, { igual: `[${d}]` })
await t('  … as duas ficam prontas', null, situacoes, { igual: 'pronta,pronta,a_fazer,a_fazer' })
await t('reabrir a de várias', C, await salvar(d, { status: 'Em Andamento' })); await t('  … nenhuma volta sozinha', null, situacoes, { igual: 'pronta,pronta,a_fazer,a_fazer' })
await t('  … e a linha avisa', C, linha(1, 'aviso'), { igual: 'demanda_aberta' })

console.log('--- Apropriação → demanda')
await zerar(); d = await criar(D, C, [1]); let v0 = await versao(d)
await t('outra pessoa marca Pronta no Orçaí', N, apr(1, 'pronta'), { igual: 'pronta' }); await t('  … a demanda conclui', null, status(d), { igual: 'Concluída' })
await t('  … quem estava com ela aberta é avisado', C, `select bora.salvar_demanda(${d}, ${j({ observacoes: 'x' })}, ${v0})`, { erro: 'alterada por Nilo' })
await t('  … e o histórico diz de onde veio', null, `select depois from bora.historico where demanda_id = ${d} and campo = 'cronograma'`, { igual: 'Concluída pela apropriação 1.1 no Orçaí' })
await t('voltou para Fazendo', N, apr(1, 'fazendo')); await t('  … reabre a que o banco concluiu', null, status(d), { igual: 'Em Andamento' })
await t('pronta de novo', N, apr(1, 'pronta')); await t('voltou para A fazer', N, apr(1, 'a_fazer')); await t('  … a demanda reabre e a apropriação fica como a pessoa escolheu', null, `select (${status(d)}) || ' ' || (${situacoes})`, { igual: 'Em Andamento a_fazer,a_fazer,a_fazer,a_fazer' })
await t('concluída pela pessoa', C, await salvar(d, { status: 'Concluída' })); await t('voltou para Fazendo', N, apr(1, 'fazendo'))
await t('  … a concluída pela pessoa NÃO reabre', null, status(d), { igual: 'Concluída' }); await t('  … só avisa', C, linha(1, 'aviso'), { igual: 'demanda_concluida' })
await zerar(); d = await criar(D, C, [1, 2, 4])
await t('1ª de três', C, apr(1, 'pronta')); await t('  … demanda aberta', null, status(d), { igual: 'Não Iniciada' }); await t('  … sem aviso: ainda há o que levantar', C, linha(1, 'aviso'), { igual: null })
await t('2ª não se aplica', C, apr(2, 'nao_se_aplica')); await t('3ª fazendo', C, apr(4, 'fazendo')); await t('  … demanda em andamento', null, status(d), { igual: 'Em Andamento' })
await t('  … e as irmãs ficam', null, situacoes, { igual: 'pronta,nao_se_aplica,a_fazer,fazendo' })
await t('a última conclui a demanda', C, apr(4, 'pronta')); await t('  … ', null, status(d), { igual: 'Concluída' })
await t('uma volta', C, apr(4, 'fazendo')); await t('  … reabre sem mexer nas irmãs', null, situacoes, { igual: 'pronta,nao_se_aplica,a_fazer,fazendo' })
await zerar(); d = await criar(D, C, [1])
await t('só "não se aplica"', C, apr(1, 'nao_se_aplica')); await t('  … não conclui', null, status(d), { igual: 'Não Iniciada' }); await t('  … avisa', C, linha(1, 'aviso'), { igual: 'nao_se_aplica_com_demanda' })
await t('ligar a uma "não se aplica" é recusado', D, `select bora.criar_ligadas(${j([nova(C, [datas(1, '2026-12-11')])])})`, { erro: 'Não se aplica' })

console.log('--- Várias demandas, cancelar, excluir, mudar de obra')
await zerar(); a = await criar(D, C, [1]); b = await criar(D, N, [1])
await t('1ª de duas concluída', C, await salvar(a, { status: 'Concluída' })); await t('  … ainda não fica pronta', null, situacoes, { igual: 'a_fazer,a_fazer,a_fazer,a_fazer' })
await t('2ª concluída', N, await salvar(b, { status: 'Concluída' })); await t('  … agora fica', null, situacoes, { igual: 'pronta,a_fazer,a_fazer,a_fazer' })
await zerar(); a = await criar(D, C, [1]); b = await criar(D, N, [1])
await t('cancelar uma', G, await salvar(b, { status: 'Cancelada' })); await t('  … não muda a apropriação', null, situacoes, { igual: 'a_fazer,a_fazer,a_fazer,a_fazer' })
await t('a cancelada não segura a outra', C, await salvar(a, { status: 'Concluída' })); await t('  … pronta', null, situacoes, { igual: 'pronta,a_fazer,a_fazer,a_fazer' })
await t('desfazer o cancelamento', G, await salvar(b, { status: 'Não Iniciada' })); await t('  … não muda a pronta', null, situacoes, { igual: 'pronta,a_fazer,a_fazer,a_fazer' })
await t('excluir a demanda', G, `select bora.excluir_demanda(${a}, ${await versao(a)})`); await t('  … a ligação some e a situação fica', null, `select (${conta('bora.cronograma_demandas')}) || ' ' || (${situacoes})`, { igual: '1 pronta,a_fazer,a_fazer,a_fazer' })
d = await criar(D, C, [2]); await t('mudar a demanda de obra', G, await salvar(d, { obra: '2' })); await t('  … desliga', null, conta('bora.cronograma_demandas', `demanda_id = ${d}`), { igual: 0 })
await t('  … e fica no histórico', null, `select antes || '>' || depois from bora.historico where demanda_id = ${d} and campo = 'apropriações' and depois = ''`, { igual: '1.2>' })

console.log('--- Falta preço ou quantidade: avisa e impede')
await zerar(); await estragar()
const MSG = 'Não dá para concluir: 1.10 ENFIAÇÃO tem 1 item sem multiplicador, 1 sem preço, 1 sem quantidade e 1 tarefa sem quantidade. Corrija no Orçaí.'
await t('no Orçaí', C, apr(3, 'pronta'), { erro: MSG }); await t('  … nem para o gestor', G, apr(3, 'pronta'), { erro: 'Não dá para concluir' })
await t('no cronograma', C, mudar([1, 3], 'pronta'), { erro: MSG }); await t('  … e a outra da lista também não muda', null, situacoes, { igual: 'a_fazer,a_fazer,a_fazer,a_fazer' })
await t('as outras situações passam', C, mudar([1, 3], 'fazendo')); await t('  … ', null, situacoes, { igual: 'fazendo,a_fazer,fazendo,a_fazer' })
await t('a linha mostra quantos impedem', C, linha(3, 'barram'), { igual: 4 })
d = await criar(D, C, [1, 3])
await t('na demanda', C, await salvar(d, { status: 'Concluída' }), { erro: MSG })
await t('  … que não conclui, nem a apropriação boa', null, `select (${status(d)}) || ' ' || (${situacoes})`, { igual: 'Não Iniciada fazendo,a_fazer,fazendo,a_fazer' })
await t('em lote', C, `select (bora.salvar_varias(${j([{ id: d, versao: await versao(d), alteracoes: { status: 'Concluída' } }])}) -> 'erros') ->> '${d}'`, { igual: MSG })
await t('na faxina', G, `select (bora.faxina(${j([{ id: d, versao: await versao(d), alteracoes: { status: 'Concluída' } }])}) -> 'erros') ->> '${d}'`, { igual: MSG })
b = await criar(D, N, [3], { titulo: 'Outra parte' })
await t('com outra demanda aberta a apropriação não ficaria pronta: a de uma parte conclui', N, await salvar(b, { status: 'Concluída' }), { erro: undefined })
await t('  … e a apropriação segue aberta', null, situacoes, { igual: 'fazendo,a_fazer,fazendo,a_fazer' })
await consertar()
await t('corrigido, a demanda conclui', C, await salvar(d, { status: 'Concluída' })); await t('  … e tudo fica pronto', null, situacoes, { igual: 'pronta,a_fazer,pronta,a_fazer' })
await estragar(); await t('a que já estava pronta continua', C, `select l ->> 'situacao' from jsonb_array_elements(bora.abrir_cronograma(1) -> 'linhas') l where l ->> 'id' = '3'`, { igual: 'pronta' })
await db.exec(`alter table orcai.apropriacoes disable trigger user; update orcai.apropriacoes set situacao = 'a_fazer'; alter table orcai.apropriacoes enable trigger user;
  insert into orcai.subapropriacoes (id, apropriacao_id, nome, mult_texto) select 910 + x, x, 'R', '1' from unnest(array[1, 2, 4]) x; insert into orcai.itens (subapropriacao_id, insumo_id, qtd_texto) select 910 + x, 2, '1' from unnest(array[1, 2, 4]) x`)
await t('lista só as apropriações com problema', C, mudar([1, 2, 3, 4], 'pronta'), { erro: '1.1 PAREDES tem 1 item sem preço; 1.2 LAJES tem 1 item sem preço; 1.10 ENFIAÇÃO' })
d = await criar(D, C, [1, 2, 3])
await t('a demanda também lista todas', C, await salvar(d, { status: 'Concluída' }), { erro: '1.1 PAREDES tem 1 item sem preço; 1.2 LAJES tem 1 item sem preço; 1.10 ENFIAÇÃO' })
await db.exec(`delete from orcai.subapropriacoes where id > 910`); await consertar()

console.log('--- Aprovada')
await zerar(); d = await criar(D, C, [1, 2])
await t('só a partir de pronta', G, mudar([1], 'aprovada'), { erro: 'Só dá para aprovar uma apropriação pronta' })
await t('orçamentista conclui', C, mudar([1], 'pronta')); await t('  … mas não aprova pelo cronograma', C, mudar([1], 'aprovada'), { erro: 'Só o gestor do Orçaí' })
await t('  … nem pelo Orçaí', C, apr(1, 'aprovada'), { erro: 'Só o gestor do Orçaí' })
await db.exec(`update bora.cronograma set fim_real = '2026-12-01' where apropriacao_id = 1`); v0 = await versao(d)
await t('gestor aprova', D, mudar([1], 'aprovada')); await t('  … sem mexer na conclusão', C, linha(1, 'fim_real'), { igual: '2026-12-01' }); await t('  … nem na demanda', null, `select versao from bora.demandas where id = ${d}`, { igual: v0 })
await t('orçamentista não tira a aprovação', C, apr(1, 'fazendo')); await t('  … continua aprovada', null, `select situacao from orcai.apropriacoes where id = 1`, { igual: 'aprovada' }); await t('  … e a tela já sabe', C, linha(1, 'muda_situacao'), { igual: false }); await t('  … para o gestor, pode', D, linha(1, 'muda_situacao'), { igual: true })
await t('aprovada conta como feita: a outra conclui a demanda', C, apr(2, 'pronta')); await t('  … ', null, status(d), { igual: 'Concluída' })
await t('totais por obra', M, `select bora.obras_cronograma() -> 0`, { igual: { nome: 'Obra 1', total: 4, feitas: 2, obra_id: 1, entregue: false, aprovadas: 1 } })
await t('gestor tira a aprovação', D, apr(1, 'pronta')); await t('  … demanda segue concluída', null, status(d), { igual: 'Concluída' })
await db.exec(`insert into orcai.subapropriacoes (id, apropriacao_id, nome, mult_texto) values (920, 1, 'R', '1'); insert into orcai.itens (subapropriacao_id, insumo_id, qtd_texto) values (920, 2, '1')`)
await t('pronta com problema não é aprovada', D, apr(1, 'aprovada'), { erro: 'Não dá para aprovar: 1.1 PAREDES tem 1 item sem preço' }); await db.exec(`delete from orcai.subapropriacoes where id = 920`)
await t('nova já aprovada é recusada', G, `insert into orcai.apropriacoes (revisao_id, disciplina_id, numero, nome, situacao) values (1, 1, '1.99', 'X', 'aprovada')`, { erro: 'nascer aprovada' })
await t('  … nova comum entra', G, `insert into orcai.apropriacoes (id, revisao_id, disciplina_id, numero, nome) values (99, 1, 1, '1.99', 'X') returning situacao`, { igual: 'a_fazer' }); await db.exec(`delete from orcai.apropriacoes where id = 99`)
await t('incluir tarefas padrão continua funcionando com aprovada', G, `select orcai.incluir_tarefas_padrao(1)`, { igual: 0 })
await t('situação que não existe', C, mudar([1], 'xis'), { erro: 'Situação inválida' }); await t('visualizador do Orçaí não muda', V, apr(2, 'fazendo')); await t('  … ', null, `select situacao from orcai.apropriacoes where id = 2`, { igual: 'pronta' })

console.log('--- Quem tem Bora e não tem Orçaí')
console.log('--- Aprovada: só o gestor mexe nos itens')
{
  await zerar()
  await db.exec(`insert into orcai.subapropriacoes (id, apropriacao_id, nome, mult_texto) values (950, 1, 'APROVADA', '1'), (951, 2, 'ABERTA', '1');
    insert into orcai.itens (id, subapropriacao_id, insumo_id, qtd_texto) values (950, 950, 1, '1'), (951, 951, 1, '1');
    insert into orcai.tarefas (id, apropriacao_id, nome, unidade, forma, qtd_texto) values (950, 1, 'Tarefa', 'M', 'equipe', '1')`)
  const alvos = [['item', `update orcai.itens set qtd_texto = '2' where id = 950 returning id`], ['excluir item', `delete from orcai.itens where id = 950 returning id`],
    ['subapropriação', `update orcai.subapropriacoes set nome = 'X' where id = 950 returning id`], ['tarefa', `update orcai.tarefas set obs = 'x' where id = 950 returning id`]]
  const tentar = async (nome, uid, n) => { for (const [alvo, q] of alvos) { await db.exec('begin'); await t(`${nome} ${alvo}`, uid, `with x as (${q}) select count(*)::int from x`.replace(/^with x as \((update|delete)/, 'with x as ($1'), { igual: n }); await db.exec('rollback') } }
  await tentar('pronta: orçamentista edita', C, 1)
  await db.exec(`alter table orcai.apropriacoes disable trigger user; update orcai.apropriacoes set situacao = 'aprovada' where id = 1; alter table orcai.apropriacoes enable trigger user`)
  await tentar('aprovada: orçamentista NÃO muda', C, 0)
  await tentar('aprovada: gestor muda', D, 1)
  await t('aprovada: orçamentista NÃO inclui item', C, `insert into orcai.itens (subapropriacao_id, insumo_id, qtd_texto) values (950, 1, '1')`, { erro: 'row-level security' })
  await t('aprovada: NÃO recebe subapropriação de outra', C, `update orcai.subapropriacoes set apropriacao_id = 1 where id = 951`, { erro: 'row-level security' })
  await t('aprovada: orçamentista NÃO tira a aprovação', C, mudar([1], 'fazendo'), { erro: 'gestor|não pode mudar' })
  await t('as outras continuam livres', C, `update orcai.itens set qtd_texto = '3' where id = 951 returning id::int`, { igual: 951 })
  await t('incluir tarefas padrão com uma aprovada', C, `select orcai.incluir_tarefas_padrao(1)`, { igual: 0 })
  await db.exec(`delete from orcai.subapropriacoes where id in (950, 951); delete from orcai.tarefas where id = 950`); await zerar()
}
await zerar(); d = await criar(G, M, [1])
await t('conclui a demanda que ligaram para ele', M, await salvar(d, { status: 'Concluída' })); await t('  … e a apropriação fica pronta', null, situacoes, { igual: 'pronta,a_fazer,a_fazer,a_fazer' })
await t('não muda pelo cronograma', M, mudar([2], 'pronta'), { erro: 'não pode mudar a situação da apropriação 1.2' })
await t('líder sem Orçaí edita datas', E, linhas([{ id: 2, versao: 0, inicio_previsto: '2026-12-01', fim_previsto: '05/12/2026' }])); await t('  … gravadas', M, linha(2, 'fim_previsto'), { igual: '2026-12-05' })

console.log('--- Linhas')
await t('equipe não edita', C, linhas([{ id: 2, versao: 1, obs: 'x' }]), { erro: 'não pode editar o cronograma' })
await t('versão velha', D, linhas([{ id: 2, versao: 0, obs: 'x' }]), { erro: 'mudou depois que você abriu' })
await t('uma ruim: nenhuma é gravada', D, linhas([{ id: 2, versao: 1, obs: 'boa' }, { id: 4, versao: 0, inicio_previsto: '2026-12-09', fim_previsto: '2026-12-01' }]), { erro: '8.1: o início previsto' })
await t('  … ', D, linha(2, 'obs'), { igual: '' })
for (const [nome, campos, erro] of [['data inválida', { fim_previsto: '2026-13-40' }, 'data inválida'], ['campo desconhecido', { situacao: 'pronta' }, 'Campo desconhecido'], ['pessoa sem Bora', { responsavel: V }, 'não pode ser responsável'],
  ['conclusão sem estar pronta', { fim_real: '2026-12-10' }, 'só vale para apropriação pronta']]) await t(nome, D, linhas([{ id: 2, versao: 1, ...campos }]), { erro })
await t('muda só o que veio', D, linhas([{ id: 2, versao: 1, responsavel: N, apoio: C }])); await t('  … o resto fica', D, linha(2, 'inicio_previsto'), { igual: '2026-12-01' }); await t('  … apoio gravado', D, linha(2, 'apoio'), { igual: C })
await t('limpar um campo', D, linhas([{ id: 2, versao: 2, apoio: '' }])); await t('  … ', D, linha(2, 'apoio'), { igual: null })
await t('o responsável do cronograma não trava os outros no Orçaí', C, apr(2, 'fazendo'), { igual: 'fazendo' })

console.log('--- Ligar demanda que já existe')
await zerar(); d = (await como(D, `select bora.criar_demanda(${j(nova(D, undefined, { data_inicio_prevista: '2026-12-01', prazo: '2026-12-18' }))}) x`))[0].x
const ligar = async (l, v) => `select bora.ligar_demanda(${d}, ${j(l)}, ${v ?? await versao(d)})`
await t('o líder liga a demanda dele', D, await ligar([datas(1), datas(2)])); await t('  … prazo da demanda não muda', null, `select prazo::text from bora.demandas where id = ${d}`, { igual: '2026-12-18' }); await t('  … e a linha avisa', C, linha(1, 'aviso'), { igual: 'prazo_depois_da_demanda' })
await t('versão velha', D, await ligar([datas(1)], 1), { erro: 'foi alterada por' })
await t('a lista inteira vale: troca 1.1 por 1.10', D, await ligar([datas(2), datas(3)])); await t('  … ', null, `select bora.numeros_ligados(${d})`, { igual: '1.2, 1.10' })
await t('  … no histórico', null, `select antes || '>' || depois from bora.historico where demanda_id = ${d} and campo = 'apropriações' order by id desc limit 1`, { igual: '1.1, 1.2>1.2, 1.10' })
await t('equipe não liga', C, await ligar([]), { erro: 'não pode mudar as apropriações' }); await t('líder de outro grupo não liga', E, await ligar([]), { erro: 'não pode mudar as apropriações' })
await t('desligar todas', D, await ligar([])); await t('  … ', null, conta('bora.cronograma_demandas'), { igual: 0 }); await t('  … as datas do cronograma ficam', D, linha(3, 'fim_previsto'), { igual: '2026-12-20' })

console.log('--- Sugestões')
await zerar()
const sug = async () => (await db.query('select id, versao, valores, situacao, demanda_id from bora.sugestoes order by id desc limit 1')).rows[0]
await t('equipe sugere com apropriações, sem informar as datas da demanda', C, `select bora.sugerir_criacao(${j(nova(C, [datas(2, '2026-12-11', '2026-12-19'), datas(1)]))})`)
let s = await sug(); await t('  … guardadas em ordem', null, `select jsonb_path_query_array('${JSON.stringify(s.valores)}'::jsonb, '$.apropriacoes[*].id')`, { igual: [1, 2] })
await t('  … início e prazo calculados', null, `select '${s.valores.data_inicio_prevista} ${s.valores.prazo}'`, { igual: '2026-12-10 2026-12-20' }); await t('  … nada ligado ainda', null, conta('bora.cronograma'), { igual: 0 })
await t('sugestão com apropriação de outra obra', C, `select bora.sugerir_criacao(${j(nova(C, [datas(5)]))})`, { erro: 'outra obra' })
await t('autor edita sem mandar as apropriações', C, `select bora.editar_sugestao(${s.id}, ${j({ ...nova(C, undefined), titulo: 'Outro nome', data_inicio_prevista: '2026-12-10', prazo: '2026-12-20' })}, '', ${s.versao})`)
s = await sug(); await t('  … elas ficam', null, `select ${s.valores.apropriacoes?.length ?? 0}`, { igual: 2 })
await t('autor troca as apropriações', C, `select bora.editar_sugestao(${s.id}, ${j(nova(C, [datas(1), datas(2), datas(4)]))}, '', ${s.versao})`); s = await sug()
await t('líder aprova com ajuste, tirando uma', D, `select bora.aprovar_sugestao(${s.id}, ${s.versao}, ${j(nova(C, [datas(1), datas(4, '2026-12-22', '2026-12-28')], { data_inicio_prevista: '2026-12-10', prazo: '2026-12-28' }))}, 'ok')`)
s = await sug(); await t('  … cria a ligação', null, `select bora.numeros_ligados(${s.demanda_id}) || ' ' || '${s.situacao}'`, { igual: '1.1, 8.1 Aprovada com ajustes' }); await t('  … com as datas ajustadas', C, linha(4, 'fim_previsto'), { igual: '2026-12-28' })
await zerar(); await como(C, `select bora.sugerir_criacao(${j(nova(C, [datas(1)]))})`); s = await sug()
await t('aprovar como veio', G, `select bora.aprovar_sugestao(${s.id}, ${s.versao})`); s = await sug(); await t('  … liga', null, `select bora.numeros_ligados(${s.demanda_id}) || ' ' || '${s.situacao}'`, { igual: '1.1 Aprovada' })
await zerar(); await como(M, `select bora.sugerir_criacao(${j(nova(M, [datas(1)]))})`); s = await sug()
await t('quem aprova sem Orçaí não liga', E, `select bora.aprovar_sugestao(${s.id}, ${s.versao})`, { erro: 'editá-la no Orçaí' }); await t('  … e nada é criado', null, conta('bora.demandas'), { igual: 0 })
await t('  … aprova tirando as apropriações', E, `select bora.aprovar_sugestao(${s.id}, ${s.versao}, ${j(nova(M, [], { data_inicio_prevista: '2026-12-10' }))})`); await t('  … criada sem ligação', null, `select (${conta('bora.demandas')}) * 10 + (${conta('bora.cronograma_demandas')})`, { igual: 10 })

console.log('--- Obra entregue')
await zerar(); a = await criar(D, C, [1]); b = await criar(D, C, [2]); await como(G, `insert into orcai.entregas (revisao_id) values (1)`)
await t('quem não é gestor conclui a demanda', C, await salvar(a, { status: 'Concluída' })); await t('  … demanda sim, apropriação não', null, `select (${status(a)}) || ' ' || (${situacoes})`, { igual: 'Concluída a_fazer,a_fazer,a_fazer,a_fazer' })
await t('orçamentista não muda a situação', C, mudar([1], 'pronta'), { erro: 'não pode mudar' })
await t('líder sem Orçaí não muda datas', E, linhas([{ id: 1, versao: 1, obs: 'x' }]), { erro: 'só o gestor do Orçaí' }); await t('  … e a tela já sabe', E, `select bora.abrir_cronograma(1) -> 'edita'`, { igual: false })
await t('gestor do Orçaí muda datas', D, linhas([{ id: 1, versao: 1, obs: 'x' }])); await t('gestor do Orçaí muda a situação', G, mudar([2], 'pronta')); await t('  … e a demanda acompanha', null, status(b), { igual: 'Concluída' })

console.log('--- Campo obrigatório vazio na demanda; obra excluída; revisão nova')
await zerar(); await db.exec(`insert into bora.campos_categoria (id, categoria, rotulo, tipo, ordem, obrigatorio) values ('orc_link', 'Orçamento', 'Arquivo', 'texto', 1, 'Concluída')`); d = await criar(D, C, [1])
await t('o Orçaí não trava', N, apr(1, 'pronta'), { igual: 'pronta' }); await t('  … a demanda fica aberta', null, status(d), { igual: 'Não Iniciada' }); await t('  … e a linha avisa', C, linha(1, 'aviso'), { igual: 'demanda_aberta' })
await t('  … com o que falta', C, `select l -> 'demandas' -> 0 ->> 'falta' from jsonb_array_elements(bora.abrir_cronograma(1) -> 'linhas') l where l ->> 'id' = '1'`, { igual: 'Arquivo' })
await db.exec(`insert into orcai.revisoes (id, obra_id, numero, mes_incc) values (50, 2, 1, '2026-01-01'); insert into orcai.apropriacoes (revisao_id, disciplina_id, numero, nome) values (50, 1, '1.1', 'PAREDES')`)
await t('abre a última revisão', C, `select (bora.abrir_cronograma(2) ->> 'revisao') || ' ' || jsonb_array_length(bora.abrir_cronograma(2) -> 'linhas')`, { igual: '1 1' })
await t('obra sem orçamento', C, `select bora.abrir_cronograma(3)`, { erro: 'não tem orçamento' })
await t('excluir a obra do Orçaí', G, `delete from orcai.obras_do_sistema where id = 1 returning id`, { igual: 1 }); await t('  … não apaga a demanda, só a ligação', null, `select (${conta('bora.demandas')}) * 10 + (${conta('bora.cronograma_demandas')})`, { igual: 10 })

console.log('--- Segurança')
await t('toda tabela do Bora tem RLS', null, `select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'bora' and c.relkind = 'r' and not c.relrowsecurity`, { igual: 0 })
await t('toda função com poder de dono tem o caminho preso', null, `select count(*)::int from pg_proc where pronamespace in ('bora'::regnamespace, 'orcai'::regnamespace) and prosecdef and proconfig is null`, { igual: 0 })
await t('visitante não executa nada daqui', null, `select count(*)::int from pg_proc where proname in ('ligar_demanda', 'criar_ligadas', 'obras_cronograma', 'abrir_cronograma', 'apropriacoes_da_demanda', 'salvar_linhas_cronograma', 'mudar_situacao', 'aprovar_sugestao', 'problemas_que_barram') and has_function_privilege('anon', oid, 'execute')`, { igual: 0 })

console.log(`\nCronograma: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
