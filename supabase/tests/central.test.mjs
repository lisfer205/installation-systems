// Regras da Central: quem vê e quem muda pessoas, acessos, obras e feedbacks
import { criarBanco } from './base.mjs'
const db = await criarBanco(process.argv[2])
const id = n => `00000000-0000-0000-0000-00000000000${n}`
const G = id('a'), G2 = id('b'), P = id('c'), N = id('d'), X = id('e')   // gestor, outro gestor, pessoa, nova, conta solta
let ok = 0, falhas = 0
async function como(uid, q) {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}
async function t(nome, uid, q, { erro, igual, vazio } = {}) {
  let r
  try { r = await como(uid, q) } catch (e) {
    if (erro && new RegExp(erro, 'i').test(e.message)) { ok++; return console.log(`✓ ${nome} — barrado: ${e.message}`) }
    falhas++; return console.log(`✗ ${nome}: ${e.message}`)
  }
  if (erro) { falhas++; return console.log(`✗ ${nome}: esperava erro /${erro}/, passou`, r) }
  if (vazio && r.length) { falhas++; return console.log(`✗ ${nome}: não devia mudar nada, mudou`, r) }
  const v = r[0] && Object.values(r[0])[0]
  if (igual !== undefined && JSON.stringify(v) !== JSON.stringify(igual)) { falhas++; return console.log(`✗ ${nome}: esperava ${JSON.stringify(igual)}, veio ${JSON.stringify(v)}`) }
  ok++; console.log(`✓ ${nome}`)
}
await db.exec(`insert into auth.users (id, email, encrypted_password) select x::uuid, l || '@atarefando.app', extensions.crypt('provisoria1', extensions.gen_salt('bf'))
    from (values ('${G}','gil'), ('${G2}','gabi'), ('${P}','pedro'), ('${N}','nina'), ('${X}','xis')) v(x, l);
  insert into auth.identities (user_id, provider, identity_data) select id, 'email', jsonb_build_object('email', email) from auth.users;
  insert into central.pessoas (id, nome, login, gestor, senha_provisoria) values ('${G}','Gil','gil',true,false), ('${G2}','Gabi','gabi',true,false), ('${P}','Pedro','pedro',false,false);`)
const perfil = async (s, n) => (await db.query(`select id from central.perfis where sistema_id = '${s}' and nome = '${n}'`)).rows[0].id
const ORC = await perfil('orcai', 'Orçamentista'), LID = await perfil('bora', 'Líder'), EQU = await perfil('bora', 'Equipe')

// --- quem vê o quê
await t('conta sem cadastro não vê pessoas', X, `select count(*)::int from central.pessoas`, { igual: 0 })
await t('  … nem sistemas, nem obras', X, `select (select count(*) from central.sistemas)::int + (select count(*) from central.obras)::int`, { igual: 0 })
await t('visitante sem login não alcança a Central', null, `select has_schema_privilege('anon', 'central', 'usage') or has_table_privilege('anon', 'central.pessoas', 'select')`, { igual: false })
await t('pessoa vê os 3 sistemas', P, `select count(*)::int from central.sistemas`, { igual: 3 })

// --- cadastro
await t('gestor cadastra com acesso a dois sistemas', G, `select central.criar_pessoa('${N}', ' Nina ', 'nina', false, '{"orcai": ${ORC}, "bora": ${EQU}}')`)
await t('  … nome sem espaço sobrando', G, `select nome from central.pessoas where id = '${N}'`, { igual: 'Nina' })
await t('  … com os dois acessos', G, `select string_agg(sistema_id, ',' order by sistema_id) from central.acessos where pessoa_id = '${N}'`, { igual: 'bora,orcai' })
await t('conta que não existe no login é recusada', G, `select central.criar_pessoa('${id('f')}', 'Zé', 'ze.f', false, '{}')`, { erro: 'não foi criada' })
await t('usuário diferente do da conta é recusado', G, `select central.criar_pessoa('${X}', 'Xis', 'outro', false, '{}')`, { erro: 'não foi criada' })
await t('perfil de outro sistema é recusado', G, `select central.criar_pessoa('${X}', 'Xis', 'xis', false, '{"bora": ${ORC}}')`, { erro: 'foreign key' })
await t('  … e nada ficou pela metade', G, `select count(*)::int from central.pessoas where id = '${X}'`, { igual: 0 })
await t('pessoa comum NÃO cadastra', P, `select central.criar_pessoa('${X}', 'Xis', 'xis', true, '{}')`, { erro: 'Só um gestor' })
await t('pessoa comum NÃO insere direto', P, `insert into central.pessoas (id, nome, login) values ('${X}', 'Xis', 'xis')`, { erro: 'permission denied' })
await t('pessoa comum NÃO vira gestor', P, `update central.pessoas set gestor = true where id = '${P}' returning id`, { vazio: true })
await t('pessoa comum NÃO se dá acesso', P, `select central.gravar_acessos('${P}', '{"orcai": ${ORC}}')`, { erro: 'Só um gestor' })
await t('  … nem direto na tabela', P, `insert into central.acessos values ('${P}', 'orcai', ${ORC})`, { erro: 'permission denied' })

// --- primeiro acesso
await t('com senha provisória só vê a si', N, `select count(*)::int from central.pessoas`, { igual: 1 })
await t('  … e nenhum sistema', N, `select count(*)::int from central.sistemas`, { igual: 0 })
await t('  … e não desliga a obrigação por conta própria', N, `update central.pessoas set senha_provisoria = false where id = '${N}'`, { erro: 'permission denied' })
await t('senha fraca é recusada', N, `select central.trocar_minha_senha('abcdef')`, { erro: 'uma letra e um número' })
await t('repetir a provisória é recusado', N, `select central.trocar_minha_senha('provisoria1')`, { erro: 'diferente' })
await t('cria a própria senha', N, `select central.trocar_minha_senha('minha2senha')`)
await t('  … e passa a ver os sistemas', N, `select count(*)::int from central.sistemas`, { igual: 3 })
await t('  … e a senha gravada é a nova', null, `select encrypted_password = extensions.crypt('minha2senha', encrypted_password) from auth.users where id = '${N}'`, { igual: true })
await t('vê os próprios acessos', N, `select count(*)::int from central.acessos`, { igual: 2 })
await t('  … e ninguém comum vê os dos outros', P, `select count(*)::int from central.acessos`, { igual: 0 })

// --- mudanças de acesso
await t('gestor troca um perfil, tira outro', G, `select central.gravar_acessos('${N}', '{"bora": ${LID}, "orcai": null}')`)
await t('  … ficou só Líder no Bora', G, `select string_agg(p.sistema_id || ':' || p.nome, ',') from central.acessos a join central.perfis p on p.id = a.perfil_id where a.pessoa_id = '${N}'`, { igual: 'bora:Líder' })
await t('gestor muda o usuário', G, `select central.alterar_acesso('${N}', 'nina.souza', null)`)
await t('  … muda também na conta de login', null, `select u.email || ' ' || (i.identity_data ->> 'email') from auth.users u join auth.identities i on i.user_id = u.id where u.id = '${N}'`, { igual: 'nina.souza@atarefando.app nina.souza@atarefando.app' })
await t('usuário repetido é recusado', G, `select central.alterar_acesso('${N}', 'pedro', null)`, { erro: 'Já existe' })
await t('usuário com acento é recusado', G, `select central.alterar_acesso('${N}', 'josé', null)`, { erro: 'sem acento' })
await t('gestor dá senha provisória', G, `select central.alterar_acesso('${N}', null, 'nova1234')`)
await t('  … e a pessoa precisa criar outra', N, `select count(*)::int from central.sistemas`, { igual: 0 })
await t('pessoa comum NÃO troca a senha de outra', P, `select central.alterar_acesso('${G}', null, 'invasao1')`, { erro: 'Só um gestor' })
await t('gestor não dá senha provisória a si mesmo', G, `select central.alterar_acesso('${G}', null, 'abc12345')`, { erro: 'Configurações' })
await t('gestor NÃO tira o próprio acesso', G, `update central.pessoas set ativo = false where id = '${G}'`, { erro: 'próprio acesso' })
await t('gestor bloqueia outra pessoa', G, `update central.pessoas set ativo = false where id = '${P}' returning ativo`, { igual: false })
await t('  … que não vê mais os sistemas', P, `select count(*)::int from central.sistemas`, { igual: 0 })
await t('  … e não troca a senha', P, `select central.trocar_minha_senha('volta1234')`, { erro: 'não liberado' })
await t('gestor desbloqueia', G, `update central.pessoas set ativo = true where id = '${P}' returning ativo`, { igual: true })
await t('gestor tira o papel de outro gestor', G, `update central.pessoas set gestor = false where id = '${G2}' returning gestor`, { igual: false })
await t('histórico guarda quem mudou', G, `select count(*) > 5 from central.historico where usuario = '${G}'`, { igual: true })
await t('pessoa comum NÃO vê o histórico', P, `select count(*)::int from central.historico`, { igual: 0 })

// --- obras
await t('gestor cria obra', G, `insert into central.obras (nome, cidade) values ('  Obra   Um ', '') returning nome || '|' || coalesce(cidade, 'vazia')`, { igual: 'Obra Um|vazia' })
await t('mesmo nome com outra escrita é recusado', G, `insert into central.obras (nome) values ('OBRÁ UM')`, { erro: 'obra_nome_unico' })
await t('"Geral" não é obra', G, `insert into central.obras (nome) values ('Geral')`, { erro: 'não é uma obra' })
await t('pessoa comum vê obras', P, `select count(*)::int from central.obras`, { igual: 1 })
await t('pessoa comum NÃO cria obra', P, `insert into central.obras (nome) values ('Minha')`, { erro: 'row-level' })
await t('pessoa comum NÃO exclui obra', P, `delete from central.obras returning id`, { vazio: true })

// --- feedbacks
await t('pessoa envia feedback do Orçaí, sem se passar por outra', P, `insert into central.feedbacks (tipo, texto, sistema_id, status, pessoa_id) values ('ideia', 'Uma ideia', 'orcai', 'feito', '${G}') returning status || ' ' || (pessoa_id = '${P}')`, { igual: 'novo true' })
await t('outra pessoa NÃO vê', G2, `select count(*)::int from central.feedbacks`, { igual: 0 })
await t('gestor responde sem mudar quem mandou', G, `update central.feedbacks set resposta = 'Boa', status = 'feito', pessoa_id = '${G}' returning respondido_por = '${G}' and pessoa_id = '${P}'`, { igual: true })
await t('quem mandou vê a resposta', P, `select resposta from central.feedbacks`, { igual: 'Boa' })
await t('  … mas NÃO muda', P, `update central.feedbacks set resposta = 'x' returning id`, { vazio: true })

// --- espaço e proteção geral
await t('gestor vê o espaço usado', G, `select usado > 0 and limite = 524288000 from central.espaco()`, { igual: true })
await t('pessoa comum NÃO vê', P, `select usado from central.espaco()`, { erro: 'Só um gestor' })
await t('toda tabela da Central tem trava de linha', null, `select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'central' and c.relkind = 'r' and not c.relrowsecurity`, { igual: 0 })
await t('nenhuma função da Central roda sem login', null, `select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'central' and has_function_privilege('anon', p.oid, 'execute')`, { igual: 0 })
await t('toda função da Central fixa o search_path', null, `select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'central' and not coalesce(p.proconfig::text ~ 'search_path', false)`, { igual: 0 })

console.log(`\nCentral: ${ok} ok, ${falhas} falha(s)`)
process.exit(falhas ? 1 : 0)
