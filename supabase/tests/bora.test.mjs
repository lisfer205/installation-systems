// Regras do Bora Instal, na área própria dele (schema "bora"), com pessoas e obras da Central. Dados inventados.
import { readFileSync } from 'node:fs'
import { criarBanco } from './base.mjs'

const db = await criarBanco(process.argv[2])
const id = n => `00000000-0000-0000-0000-0000000000${n}`
const G = id('0a'), L = id('0b'), A = id('0c'), B = id('0d'), V = id('0e'), N = id('0f'), X = id('10')
// Gil = gestor; Léo = líder de um grupo com Ana; Beto = equipe, sem grupo; Vera = visualizadora; Nina = ainda sem senha; X = sem acesso

let ok = 0, falhas = 0
async function como(uid, q) {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}
async function t(nome, uid, q, { erro, check, igual } = {}) {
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
  if (check && !check(r)) { falhas++; return console.log(`✗ ${nome}: resultado inesperado`, JSON.stringify(r)) }
  ok++; console.log(`✓ ${nome}`)
  return r
}
const j = v => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`
// versão atual da demanda ou da sugestão, lida por fora das permissões (como a tela faria ao abrir)
const versao = async (tabela, n) => (await db.query(`select versao from bora.${tabela} where id = ${n}`)).rows[0]?.versao ?? 0
const salvar = async (n, alteracoes, just = '', v) => `select bora.salvar_demanda(${n}, ${j(alteracoes)}, ${v ?? await versao('demandas', n)}, '${just}')`
const campo = (n, c) => `select bora.ficha(d) -> '${c}' from bora.demandas d where id = ${n}`
const nova = (mais = {}) => ({ titulo: 'Nova', responsavel: A, prioridade: 'Alta', data_inicio_prevista: '2026-12-10', ...mais })

await db.exec(`
  insert into auth.users (id, email) select x::uuid, x || '@x' from unnest(array['${G}','${L}','${A}','${B}','${V}','${N}','${X}']) x;
  insert into central.pessoas (id, nome, login, gestor, senha_provisoria) values ('${G}','Gil','gil',true,false), ('${L}','Léo','leo',false,false), ('${A}','Ana','ana',false,false),
    ('${B}','Beto','beto',false,false), ('${V}','Vera','vera',false,false), ('${N}','Nina','nina',false,true), ('${X}','Xis','xis',false,false);
  insert into central.acessos select x.id::uuid, 'bora', f.id from (values ('${G}','Gestor'), ('${L}','Líder'), ('${A}','Equipe'), ('${B}','Equipe'), ('${V}','Visualizador'), ('${N}','Equipe')) x(id, perfil)
    join central.perfis f on f.sistema_id = 'bora' and f.nome = x.perfil;
  insert into central.obras (nome) values ('Obra 1'), ('Obra 2');
  insert into bora.grupos (nome) values ('Orçamento'); insert into bora.grupo_pessoas values ('${A}', 1); insert into bora.grupo_lideres values (1, '${L}');
  insert into bora.campos_categoria (id, categoria, rotulo, tipo, opcoes, ordem, obrigatorio) values ('orc_etapas', 'Orçamento', 'Etapas padrão', 'checklist', array['Levantar', 'Cotar'], 1, 'Concluída');
  insert into bora.campos_categoria (id, categoria, rotulo, tipo, ordem, protegido) values ('orc_entrega', 'Orçamento', 'Entrega ao cliente', 'data', 2, true);
  create or replace function bora.agora() returns timestamptz language sql stable as $$ select timestamptz '2026-12-17 10:00-03' + coalesce(current_setting('bora.mais', true), '0')::int * interval '1 day' $$;
`)

// --- Permissões
await t('catálogo com as permissões do programa atual', null, `select count(*)::int from central.permissoes where sistema_id = 'bora'`, { check: r => r[0].count >= 45 })
await t('gestor não recebe "sugerir" sozinho: já faz direto', null, `select count(*)::int from unnest(central.permissoes_de('${G}', 'bora')) p where p like 'sugerir%'`, { igual: 0 })
await t('  … mas recebe todas as outras', null, `select (select count(*) from central.permissoes where sistema_id = 'bora')::int - cardinality(central.permissoes_de('${G}', 'bora'))`, { igual: 3 })
await t('  … e pode ganhar por exceção', G, `insert into central.excecoes values ('${G}', 'bora', 'sugerir_criacao', 'dar') returning 1 as x`, { igual: 1 })
await t('  … que passa a valer', null, `select 'sugerir_criacao' = any (central.permissoes_de('${G}', 'bora')) x`, { igual: true })
await db.exec(`delete from central.excecoes`)
await t('nos outros sistemas o perfil completo continua com tudo', null, `select count(*)::int from central.permissoes where sistema_id <> 'bora' and gestor_escolhe`, { igual: 0 })
await t('quem não tem acesso não abre', X, `select bora.abrir()`, { erro: 'não tem acesso' })
await t('quem ainda não criou a senha não abre', N, `select bora.abrir()`, { erro: 'não tem acesso' })
await t('visitante não chega nem na área', null, `select has_schema_privilege('anon', 'bora', 'usage') x`, { igual: false })
for (const tabela of ['demandas', 'historico', 'sugestoes']) await t(`ninguém lê a tabela ${tabela} direto`, G, `select * from bora.${tabela}`, { erro: 'permission denied' })
await t('ninguém grava na tabela direto', G, `insert into bora.demandas (id, titulo) values (99, 'X')`, { erro: 'permission denied' })
await t('funções internas não podem ser chamadas pelo site', A, `select bora.inserir('{}', null)`, { erro: 'permission denied' })
await t('toda tabela tem RLS', null, `select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'bora' and c.relkind = 'r' and not c.relrowsecurity`, { igual: 0 })
await t('toda função que roda com poder de dono tem o caminho preso', null, `select count(*)::int from pg_proc where pronamespace = 'bora'::regnamespace and prosecdef and proconfig is null`, { igual: 0 })

// --- Criar
await t('gestor cria', G, `select bora.criar_demanda(${j(nova({ titulo: '  mapa  de spda ', obra: '1', categoria: 'Mapa', prazo: '20/12/2026' }))})`, { igual: 1 })
await t('  … título em maiúsculas e um espaço só', null, campo(1, 'titulo'), { igual: 'MAPA DE SPDA' })
await t('  … prazo original guardado', null, campo(1, 'prazo_original'), { igual: '2026-12-20' })
await t('  … nasce Não Iniciada e já atualizada', null, `select status || ' ' || (ultima_atualizacao is not null) x from bora.demandas where id = 1`, { igual: 'Não Iniciada true' })
await t('sem obra = Geral', G, `select bora.criar_demanda(${j(nova({ titulo: 'Planilha', responsavel: B }))})`, { igual: 2 })
await t('  … gravada sem obra', null, campo(2, 'obra'), { igual: 'geral' })
await t('com etapas padrão da categoria', G, `select bora.criar_demanda(${j(nova({ titulo: 'Orçamento', categoria: 'Orçamento' }))})`, { igual: 3 })
await t('  … já copiadas', null, campo(3, 'etapas'), { igual: [{ etapa: 'Levantar', feito: false }, { etapa: 'Cotar', feito: false }] })
for (const [nome, mais, erro] of [['título', { titulo: ' ' }, 'Informe o título'], ['responsável', { responsavel: '' }, 'precisa de um responsável'], ['prioridade', { prioridade: '' }, 'Escolha a prioridade'],
  ['início previsto', { data_inicio_prevista: '' }, 'início previsto'], ['início depois do prazo', { prazo: '2026-12-01' }, 'não pode ser depois do prazo \\(01/12/2026\\)'], ['data impossível', { prazo: '2026-02-31' }, 'Data inválida em Prazo'],
  ['responsável que só vê', { responsavel: V }, 'Vera não pode ser responsável'], ['obra que não existe', { obra: '99' }, 'Obra não encontrada'], ['categoria que não existe', { categoria: 'Nada' }, 'Categoria não encontrada'],
  ['opção fora da lista', { categoria: 'Mapa', mapa_tipo: 'Outro' }, 'não está na lista']]) {
  await t(`criar sem/com ${nome} é recusado`, G, `select bora.criar_demanda(${j(nova(mais))})`, { erro })
}
await t('pode dar demanda a quem ainda não criou a senha', G, `select bora.criar_demanda(${j(nova({ titulo: 'Da Nina', responsavel: N }))})`, { igual: 4 })
await t('equipe NÃO cria direto', A, `select bora.criar_demanda(${j(nova())})`, { erro: 'Use Sugerir demanda' })
await t('líder cria para o grupo', L, `select bora.criar_demanda(${j(nova({ titulo: 'Do grupo' }))})`, { igual: 5 })
await t('líder NÃO cria para fora do grupo', L, `select bora.criar_demanda(${j(nova({ responsavel: B }))})`, { erro: 'Beto não está nele' })
await t('lote: uma linha errada barra todas', G, `select bora.criar_varias(${j([nova({ titulo: 'a' }), nova({ titulo: 'b', responsavel: '' })])})`, { erro: 'Nada foi criado[\\s\\S]*Linha 2 \\(B\\): Toda demanda' })
await t('  … e nada ficou', null, `select count(*)::int from bora.demandas`, { igual: 5 })
await t('lote certo', G, `select bora.criar_varias(${j([nova({ titulo: 'a', responsavel: B }), nova({ titulo: 'b', responsavel: B })])})`, { igual: [6, 7] })
await t('lote vazio', G, `select bora.criar_varias('[]')`, { erro: 'pelo menos uma linha' })
await t('lote acima de 40', G, `select bora.criar_varias(${j(Array(41).fill(nova()))})`, { erro: 'máximo 40' })

// --- O que cada um vê
const ids = `select array(select (d ->> 'id')::int from jsonb_array_elements(bora.abrir() -> 'demandas') d order by 1) x`
await t('gestor vê todas', G, ids, { igual: [1, 2, 3, 4, 5, 6, 7] })
await t('equipe vê as dela e os mapas', A, ids, { igual: [1, 3, 5] })
await t('  … quem não é responsável vê só os mapas dos outros', B, ids, { igual: [1, 2, 6, 7] })
await t('visualizador vê todas', V, ids, { igual: [1, 2, 3, 4, 5, 6, 7] })
await t('equipe não recebe a carga dos outros', A, `select count(p ->> 'abertas')::int from jsonb_array_elements(bora.abrir() -> 'pessoas') p`, { igual: 0 })
await t('histórico só com permissão', A, `select bora.historico_da_demanda(1)`, { erro: 'não pode ver o histórico' })

// --- Andamento
await t('equipe atualiza a própria', A, await salvar(1, { status: 'Em Andamento', observacoes: ' andando ' }))
await t('  … início real automático', null, campo(1, 'data_inicio'), { igual: '2026-12-17' })
await t('  … com histórico de cada campo', G, `select jsonb_agg(h ->> 'campo' order by h ->> 'campo') from jsonb_array_elements(bora.historico_da_demanda(1)) h where h ->> 'quem' = 'Ana'`, { igual: ['data_inicio', 'observacoes', 'status'] })
await t('equipe NÃO mexe na dos outros', B, await salvar(1, { observacoes: 'x' }), { erro: 'só pode atualizar as suas próprias demandas' })
await t('visualizador NÃO mexe', V, await salvar(1, { observacoes: 'x' }), { erro: 'só pode atualizar' })
await t('equipe NÃO muda o prazo', A, await salvar(1, { prazo: '2027-01-10' }), { erro: 'não pode mudar o prazo direto' })
await t('equipe NÃO muda o título', A, await salvar(1, { titulo: 'Outro' }), { erro: 'não pode alterar: Título' })
await t('campo inventado é recusado', G, await salvar(1, { versao: 9 }), { erro: 'Campo desconhecido' })
await t('tela velha não grava por cima', A, await salvar(1, { observacoes: 'y' }, '', 1), { erro: 'foi alterada por Ana em 17/12 às 10:00 depois que você abriu a tela' })
await t('bloqueada pede quem está sendo aguardado', A, await salvar(1, { status: 'Bloqueada' }), { erro: 'informe quem' })
await t('concluir cobra os campos do mapa', A, await salvar(1, { status: 'Concluída' }), { erro: 'Para concluir, preencha: Tipo do mapa, Plataforma, Disciplina' })
await t('Frequenza cobra também o ID', A, await salvar(1, { status: 'Concluída', mapa_tipo: 'Criação', mapa_plataforma: 'Frequenza', mapa_disciplina: 'Gás' }), { erro: 'preencha: ID do mapa' })
await t('conclui com tudo preenchido', A, await salvar(1, { status: 'Concluída', mapa_tipo: 'Criação', mapa_plataforma: 'Frequenza', mapa_disciplina: 'Gás', mapa_id_frequenza: '45; 46,45' }))
await t('  … vários IDs, sem repetir', null, campo(1, 'mapa_id_frequenza'), { igual: '45, 46' })
await t('  … conclusão hoje', null, campo(1, 'data_conclusao'), { igual: '2026-12-17' })
await t('campo obrigatório não pode ser esvaziado depois', A, await salvar(1, { mapa_tipo: '' }), { erro: 'Tipo do mapa: obrigatório em demanda Concluída' })
await t('reabrir limpa a conclusão', A, await salvar(1, { status: 'Em Andamento' }))
await t('  … vazia', null, campo(1, 'data_conclusao'), { igual: '' })
await t('trocar a plataforma apaga o ID escondido', A, await salvar(1, { mapa_plataforma: 'SIENGE' }))
await t('  … apagado', null, `select campos ? 'mapa_id_frequenza' x from bora.demandas where id = 1`, { igual: false })
await t('fornecedor recebido sem pedido é recusado', A, await salvar(1, { mapa_fornecedores: [{ fornecedor: 'F', recebido: '2026-12-01' }] }), { erro: 'não de solicitado' })
await t('fornecedor certo entra', A, await salvar(1, { mapa_fornecedores: [{ fornecedor: ' F ', solicitado: '01/12/2026' }, {}] }))
await t('  … limpo', null, campo(1, 'mapa_fornecedores'), { igual: [{ obs: '', contato: '', recebido: '', fornecedor: 'F', solicitado: '2026-12-01' }] })
await t('salvar sem mudar nada = check-in', A, await salvar(1, { observacoes: 'andando' }))
await t('  … registrado', null, `select campo || ':' || depois from bora.historico where demanda_id = 1 order by id desc limit 1`, { igual: 'check-in:Sem mudança' })
await t('equipe marca etapa feita', A, await salvar(3, { etapas: [{ etapa: 'Levantar', feito: true }, { etapa: 'Cotar', feito: false }] }))
await t('  … mas não cria etapa', A, await salvar(3, { etapas: [{ etapa: 'Outra', feito: true }] }), { erro: 'não criar, apagar ou renomear' })
await t('  … e não conclui com etapa por fazer', A, await salvar(3, { status: 'Concluída' }), { erro: 'todas feitas' })
await t('campo protegido só por sugestão', A, await salvar(3, { orc_entrega: '2026-12-30' }), { erro: 'Entrega ao cliente direto' })
await t('equipe NÃO cancela', A, await salvar(3, { status: 'Cancelada' }), { erro: 'não pode cancelar' })

// --- Prazo
await t('líder muda o prazo do grupo, com justificativa', L, await salvar(5, { prazo: '2026-12-20' }), { erro: 'escreva uma justificativa' })
await t('  … agora com ela', L, await salvar(5, { prazo: '2026-12-20' }, 'cliente pediu'))
await t('primeiro prazo não conta como reprogramação', null, campo(5, 'qtd_reprogramacoes'), { igual: 0 })
await t('gestor muda de novo, sem justificar', G, await salvar(5, { prazo: '2026-12-28' }))
await t('  … conta 1 e guarda o original', null, `select qtd_reprogramacoes || ' ' || prazo_original x from bora.demandas where id = 5`, { igual: '1 2026-12-20' })
await t('líder passa para alguém do grupo', L, await salvar(5, { responsavel: B }), { erro: 'alguém do seu grupo \\(Beto' })

// --- Atualização rápida
const [v2, v6, v7] = [await versao('demandas', 2), await versao('demandas', 6), await versao('demandas', 7)]
await t('várias de uma vez: grava as certas e explica as outras', B, `select bora.salvar_varias(${j([{ id: 2, versao: v2, alteracoes: { status: 'Em Andamento' } }, { id: 6, versao: v6 - 1, alteracoes: null },
  { id: 7, versao: v7, alteracoes: { status: 'Bloqueada' } }])})`, { igual: { erros: { 7: 'Para marcar como Bloqueada, informe quem está sendo aguardado.' }, gravadas: [2], conflitos: [6] } })

// --- Excluir
await t('equipe NÃO exclui', A, `select bora.excluir_demanda(7, ${v7})`, { erro: 'não pode excluir' })
await t('gestor exclui', G, `select bora.excluir_demanda(7, ${v7})`)
await t('  … o histórico fica', G, `select jsonb_array_length(bora.historico_da_demanda(7)) x`, { igual: 2 })
await t('  … e o número não é reaproveitado', G, `select bora.criar_demanda(${j(nova({ titulo: 'Depois', responsavel: B }))})`, { igual: 8 })

// --- Sugestões
await t('gestor não usa a tela de sugerir', G, `select bora.sugerir_criacao(${j({ titulo: 'x', data_inicio_prevista: '2026-12-20' })})`, { erro: 'não pode sugerir' })
await t('equipe sugere uma demanda', A, `select bora.sugerir_criacao(${j({ titulo: 'ideia', data_inicio_prevista: '2026-12-20', cancelar: true })})`, { igual: 1 })
await t('equipe sugere mudança de prazo', A, `select bora.sugerir_edicao(3, ${j({ prazo: '2026-12-29', titulo: 'ORÇAMENTO', orc_entrega: '2026-12-30' })}, 'atrasou')`, { igual: 2 })
await t('  … só o que mudou, com o valor de antes', null, `select jsonb_build_array(valores, valores_antes) from bora.sugestoes where id = 2`, { igual: [{ prazo: '2026-12-29', orc_entrega: '2026-12-30' }, { prazo: '', orc_entrega: '' }] })
await t('sem motivo não vai', A, `select bora.sugerir_edicao(1, ${j({ prazo: '2026-12-30' })}, ' ')`, { erro: 'Escreva o motivo' })
await t('uma pendente por demanda', A, `select bora.sugerir_edicao(3, ${j({ prazo: '2026-12-30' })}, 'x')`, { erro: 'já tem uma sugestão pendente \\(#2, de Ana\\)' })
await t('equipe NÃO sugere na dos outros', B, `select bora.sugerir_edicao(1, ${j({ prazo: '2026-12-30' })}, 'x')`, { erro: 'não pode sugerir alterações nesta' })
await t('quem sugeriu não decide', A, `select bora.aprovar_sugestao(2, 1)`, { erro: 'não pode decidir' })
await t('nem outra pessoa exclui', B, `select bora.excluir_sugestao(1, 1)`, { erro: 'Só quem fez' })
await t('cada um vê só as suas', B, `select jsonb_array_length(bora.abrir() -> 'sugestoes') x`, { igual: 0 })
await t('o líder vê as do grupo', L, `select jsonb_array_length(bora.abrir() -> 'sugestoes') x`, { igual: 2 })
await t('reprovar pede motivo', L, `select bora.reprovar_sugestao(1, 1, '')`, { erro: 'escreva o motivo' })
await t('líder reprova', L, `select bora.reprovar_sugestao(1, 1, 'falta detalhe')`)
await t('autor corrige e reenvia', A, `select bora.editar_sugestao(1, ${j({ titulo: 'ideia melhor', data_inicio_prevista: '2026-12-20', prioridade: 'Baixa', responsavel: B })}, '', 2)`)
await t('  … volta a ficar pendente', null, `select situacao || '|' || comentario from bora.sugestoes where id = 1`, { igual: 'Pendente|' })
await t('líder NÃO aprova para fora do grupo', L, `select bora.aprovar_sugestao(1, 3)`, { erro: 'só aprova demandas novas para pessoas do seu grupo' })
await t('gestor aprova', G, `select bora.aprovar_sugestao(1, 3)`)
await t('  … virou demanda, criada em nome de quem sugeriu', null, `select criado_por || '|' || titulo from bora.demandas where id = 9`, { igual: 'Ana|IDEIA MELHOR' })
await t('aprovada não muda mais', A, `select bora.excluir_sugestao(1, 4)`, { erro: 'já foi aprovada' })
await t('a demanda muda enquanto a sugestão espera', G, await salvar(3, { prazo: '2026-12-27' }))
await t('  … e quem aprova é avisado', L, `select bora.aprovar_sugestao(2, 1)`, { erro: 'mudou depois da sugestão \\(Prazo\\)' })
await t('  … confirmando, aplica com ajuste', L, `select bora.aprovar_sugestao(2, 1, ${j({ prazo: '2026-12-31', orc_entrega: '2026-12-30' })}, 'ok', true)`)
await t('  … valores aplicados', null, `select (select prazo || ' ' || (campos ->> 'orc_entrega') from bora.demandas where id = 3) || ' ' || situacao from bora.sugestoes where id = 2`, { igual: '2026-12-31 2026-12-30 Aprovada com ajustes' })
await t('  … com a origem no histórico', null, `select count(*)::int from bora.historico where demanda_id = 3 and campo = 'sugestão aprovada' and depois = 'sugestão #2 de Ana'`, { igual: 1 })
await t('pedido de cancelamento', A, `select bora.sugerir_edicao(1, ${j({ cancelar: true })}, 'não precisa mais')`, { igual: 3 })
await t('  … líder não decide cancelamento', L, `select bora.aprovar_sugestao(3, 1)`, { erro: 'só quem pode cancelar' })
await t('  … gestor decide', G, `select bora.aprovar_sugestao(3, 1)`)
await t('  … cancelada', null, campo(1, 'status'), { igual: 'Cancelada' })

// --- Tirar o acesso vale na hora
await db.exec(`delete from central.acessos where pessoa_id = '${B}'`)
await t('sem acesso, não grava mais', B, await salvar(2, { status: 'Em Revisão' }), { erro: 'não tem acesso' })
await t('  … e não recebe demanda nova', G, `select bora.criar_demanda(${j(nova({ responsavel: B }))})`, { erro: 'Beto não pode ser responsável' })
await t('  … mas as antigas continuam com o nome', G, `select count(*)::int from jsonb_array_elements(bora.abrir() -> 'pessoas') p where p ->> 'nome' = 'Beto'`, { igual: 1 })

// --- A cópia da planilha não passa por cima do que já existe
await db.exec(`create schema copia_bora; create table copia_bora.dados (d jsonb); create table copia_bora.pessoas (nome text, id uuid); create table copia_bora.obras (nome text, id int); insert into copia_bora.dados values ('{}')`)
try { await db.exec(readFileSync(new URL('../copias/bora.sql', import.meta.url), 'utf8')); falhas++; console.log('✗ cópia sobre dados existentes passou') } catch (e) {
  await db.exec('rollback')
  if (/já tem demandas/.test(e.message)) { ok++; console.log('✓ cópia para se já houver demandas') } else { falhas++; console.log('✗ cópia:', e.message) }
}

console.log(`\nBora Instal: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
