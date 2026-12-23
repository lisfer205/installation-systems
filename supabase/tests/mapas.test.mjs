// Mapas de concorrência: datas, ligação com as demandas do Bora Instal, decisões e importação. Dados inventados.
import { criarBanco } from './base.mjs'

const db = await criarBanco(process.argv[2])
const id = n => `00000000-0000-0000-0000-0000000000${n}`
const G = id('0a'), L = id('0b'), V = id('0c'), B = id('0d')      // Gil = gestor; Lia = líder de mapas; Vera = visualizadora; Beto = só Bora Instal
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
}
const j = v => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`
const mapa = (o, nome) => `(select m.id from mapas.mapas m join mapas.tipos t on t.id = m.tipo_id where m.obra_id = ${o} and t.nome = '${nome}')`
const ver = (o, nome, c) => `select ${c} from mapas.lista where obra_id = ${o} and mapa = '${nome}'`
const demanda = mais => `select bora.criar_demanda(${j({ titulo: 'M', categoria: 'Mapa', obra: '1', responsavel: B, prioridade: 'Alta', data_inicio_prevista: '2026-12-10', ...mais })})`
const salvar = (n, x) => `select bora.salvar_demanda(${n}, ${j(x)}, (select versao from versoes where id = ${n}))`

await db.exec(`
  insert into auth.users (id, email) select x::uuid, x || '@x' from unnest(array['${G}','${L}','${V}','${B}']) x;
  insert into central.pessoas (id, nome, login, senha_provisoria) values ('${G}','Gil','gil',false), ('${L}','Lia','lia',false), ('${V}','Vera','vera',false), ('${B}','Beto','beto',false);
  insert into central.acessos select x.id::uuid, x.s, f.id from (values ('${G}','mapas','Gestor'), ('${G}','bora','Gestor'), ('${L}','mapas','Líder de mapas'), ('${V}','mapas','Visualizador'), ('${B}','bora','Equipe')) x(id, s, perfil)
    join central.perfis f on f.sistema_id = x.s and f.nome = x.perfil;
  insert into central.obras (nome) values ('Obra 1'), ('Obra 2');
  create view versoes as select id, versao from bora.demandas; grant select on versoes to authenticated;
`)
const arquivo = {
  tipos: [{ nome: 'Kit', antecipacao: 70, disciplinas: ['Kit PEX'] }, { nome: 'Quadros', antecipacao: 90, disciplinas: ['Quadros'] }, { nome: 'Gerador', antecipacao: 90, disciplinas: [] }],
  obras: [{ obra_id: 1, nome: 'OBRA UM', arquivo: 'a.mpp', mapas: [{ mapa: 'KIT', data_servico: '2027-04-02', tarefa: 'Pex', situacao: 'exato' }, { mapa: 'QUADROS', data_servico: '2027-05-21', situacao: 'sinônimo' }, { mapa: 'GERADOR', data_servico: '', situacao: 'Não se aplica' }] }],
}

// --- quem pode
await t('demanda criada antes dos mapas', G, demanda({ mapa_disciplina: 'Quadros' }), { igual: 1 })
await t('líder não importa', L, `select mapas.importar(${j(arquivo)})`, { erro: 'permissão' })
await t('gestor importa', G, `select mapas.importar(${j(arquivo)})`, { igual: { mapas: 3, obras: 1, mudaram: 0 } })
await t('quem só tem Bora não abre', B, `select mapas.abrir()`, { erro: 'permissão' })
await t('  … e não recebe pendentes', B, `select mapas.pendentes()`, { igual: null })
await t('visualizador abre', V, `select jsonb_array_length(mapas.abrir() -> 'mapas')`, { igual: 3 })
await t('  … mas não decide', V, `select mapas.decidir(array[1], 'concluido')`, { erro: 'permissão' })
await t('  … nem recebe pendentes', V, `select mapas.pendentes()`, { igual: null })
for (const x of ['tipos', 'obras', 'mapas', 'ligacoes', 'historico', 'lista']) await t(`ninguém lê ${x} direto`, G, `select * from mapas.${x}`, { erro: 'permission denied' })
await t('funções internas fechadas', G, `select mapas.completar()`, { erro: 'permission denied' })
await t('visitante não chama nada', null, `select count(*)::int from pg_proc where pronamespace = 'mapas'::regnamespace and has_function_privilege('anon', oid, 'execute')`, { igual: 0 })
await t('toda tabela tem RLS', null, `select count(*)::int from pg_class where relnamespace = 'mapas'::regnamespace and relkind = 'r' and not relrowsecurity`, { igual: 0 })
await t('toda função com poder de dono tem o caminho preso', null, `select count(*)::int from pg_proc where pronamespace = 'mapas'::regnamespace and prosecdef and proconfig is null`, { igual: 0 })
await t('nenhuma função muda uma tabela inteira sem where', null, String.raw`select count(*)::int from pg_proc p, regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '(?:^|[\s(;])((?:update\s+[\w.]+(?:\s+\w+)?\s+set|delete\s+from)\s[^;]*)', 'gi') m where p.pronamespace = 'mapas'::regnamespace and m[1] !~* '\mwhere\M'`, { igual: 0 })

// --- datas
await t('prazo = serviço - antecipação', null, ver(1, 'KIT', 'prazo::text'), { igual: '2027-01-22' })
await t('início = prazo - elaboração', null, ver(1, 'KIT', 'inicio::text'), { igual: '2026-12-23' })
await t('cronograma sem a atividade = não se aplica', null, ver(1, 'GERADOR', 'situacao'), { igual: 'Não se aplica' })
await t('líder diz que se aplica', L, `select mapas.decidir(array[${3}], 'aplica')`, { igual: 1 })
await t('  … e vira pendente', null, ver(1, 'GERADOR', 'situacao'), { igual: 'Pendente' })

// --- ligação
await t('demanda antiga foi ligada na importação', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Demanda criada' })
await t('pendentes: só os sem demanda', L, `select string_agg(x ->> 'mapa', ',' order by x ->> 'mapa') from jsonb_array_elements(mapas.pendentes()) x`, { igual: 'GERADOR,KIT' })
await t('criar a demanda no Bora', G, demanda({ mapa_disciplina: 'Kit PEX' }), { igual: 2 })
await t('  … atualiza o mapa sozinho', null, ver(1, 'KIT', `situacao || (demandas #>> '{0,id}')`), { igual: 'Demanda criada2' })
await t('  … iniciar muda a situação', G, salvar(2, { status: 'Em Andamento' }))
await t('  … em andamento', null, ver(1, 'KIT', 'situacao'), { igual: 'Em andamento' })
await t('cancelar devolve para pendente', G, salvar(2, { status: 'Cancelada' }))
await t('  … pendente', null, ver(1, 'KIT', 'situacao'), { igual: 'Pendente' })
await t('trocar a disciplina troca o mapa', G, salvar(1, { mapa_disciplina: 'Kit PEX' }))
await t('  … o antigo fica pendente', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Pendente' })
await t('  … o novo tem a demanda', null, ver(1, 'KIT', 'situacao'), { igual: 'Demanda criada' })
await t('demanda sem disciplina', G, demanda({}), { igual: 3 })
await t('  … aparece sem mapa', L, `select mapas.abrir() #>> '{sem_mapa,0,id}'`, { igual: '3' })
await t('  … líder liga à mão', L, `select mapas.ligar(3, 2)`)
await t('  … e vale', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Demanda criada' })
await t('  … sobrevive a nova importação', G, `select mapas.importar(${j({ ...arquivo, obras: [{ ...arquivo.obras[0], mapas: [{ mapa: 'Kit', data_servico: '2027-05-02', situacao: 'exato' }] }] })})`, { igual: { mapas: 1, obras: 1, mudaram: 1 } })
await t('  … ligada ainda', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Demanda criada' })
await t('data nova do cronograma muda o prazo', null, ver(1, 'KIT', 'prazo::text'), { igual: '2027-02-21' })
await t('  … e fica no histórico', V, `select mapas.historico_do_mapa(${1}) #>> '{0,depois}'`, { igual: '02/05/2027' })
await t('não liga com mapa de outra obra', G, `select mapas.salvar_obra(2, true)`)
await t('  … barrado', L, `select mapas.ligar(3, (select max(x::int) from jsonb_path_query(mapas.abrir(), '$.mapas[*] ? (@.obra_id == 2).id') x))`, { erro: 'mesma obra' })
await t('excluir a demanda não trava', G, `select bora.excluir_demanda(3, (select versao from versoes where id = 3))`)
await t('  … e o mapa volta a pendente', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Pendente' })

// --- decisões, correções e configuração
await t('vários de uma vez', L, `select mapas.decidir(array[2, 3], 'nao_se_aplica', 'obra pequena')`, { igual: 2 })
await t('  … saem dos pendentes', L, `select count(*)::int from jsonb_array_elements(mapas.pendentes()) x where x ->> 'obra_id' = '1'`, { igual: 0 })
await t('desfazer', L, `select mapas.decidir(array[2], '')`, { igual: 1 })
await t('concluído sem demanda', L, `select mapas.decidir(array[2], 'concluido')`, { igual: 1 })
await t('  … concluído', null, ver(1, 'QUADROS', 'situacao'), { igual: 'Concluído' })
await t('data corrigida à mão vale', L, `select mapas.corrigir_data(1, '2027-06-01')`)
await t('  … no lugar da do cronograma', null, ver(1, 'KIT', 'servico::text'), { igual: '2027-06-01' })
await t('líder não configura', L, `select mapas.salvar_tipo('{}')`, { erro: 'permissão' })
await t('gestor muda os dias', G, `select mapas.salvar_tipo(${j({ id: 1, nome: 'Kit', antecipacao: 60, elaboracao: 20, disciplinas: ['Kit PEX'] })})`, { igual: 1 })
await t('  … e as datas acompanham', null, ver(1, 'KIT', 'inicio::text'), { igual: '2027-03-13' })
await t('disciplina em dois mapas não', G, `select mapas.salvar_tipo(${j({ nome: 'Outro', antecipacao: 60, elaboracao: 20, disciplinas: ['quadros'] })})`, { erro: 'outro mapa' })
await t('tipo novo aparece em todas as obras', G, `select mapas.salvar_tipo(${j({ nome: 'Exaustão', antecipacao: 60, elaboracao: 20, disciplinas: [] })})`)
await t('  … nas duas', null, `select count(*)::int from mapas.lista where mapa = 'EXAUSTÃO'`, { igual: 2 })
await t('obra fora de execução some', G, `select mapas.salvar_obra(2, false)`)
await t('  … da tela', V, `select count(*)::int from jsonb_array_elements(mapas.abrir() -> 'mapas') x where x ->> 'obra_id' = '2'`, { igual: 0 })

console.log(`\nMapas: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
