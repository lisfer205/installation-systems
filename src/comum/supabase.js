import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configurado = Boolean(url && key)

// Um cliente para todos os sistemas (um login só). Sem dizer a área, vale a Central;
// cada sistema usa a sua com supabase.schema('orcai').
export const supabase = configurado
  ? createClient(url, key, { db: { schema: 'central' }, auth: { persistSession: true, autoRefreshToken: true } })
  : null

// O login é por nome de usuário + senha. Por baixo, o Supabase usa e-mail: geramos um e-mail interno.
// Precisa ser igual a central.email_do_login() no banco.
export const DOMINIO = 'atarefando.app'
export const emailDoLogin = login => `${login.trim().toLowerCase()}@${DOMINIO}`

// Cliente separado para o gestor criar contas sem perder a própria sessão
export function clienteSemSessao() {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'instal-cadastro' } })
}

// Mensagem de erro legível
export function msgErro(e) {
  if (!e) return ''
  const m = e.message || String(e)
  if (/Invalid login credentials/i.test(m)) return 'Usuário ou senha incorretos.'
  if (/already registered/i.test(m)) return 'Já existe uma conta com este usuário. Escolha outro.'
  if (/rate limit/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  if (/obra_nome_unico/i.test(m)) return 'Já existe uma obra com este nome.'
  if (/foreign key constraint/i.test(m)) return 'Não dá para excluir: está em uso.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o banco. Confira a internet e tente de novo.'
  if (/duplicate key/i.test(m)) return 'Já existe um registro igual.'
  if (/permission denied|row-level security/i.test(m)) return 'Você não tem permissão para isso.'
  return m
}

// mesma regra do banco (central.conferir_senha)
export const senhaFraca = s => (s.length < 6 || !/\p{L}/u.test(s) || !/\d/.test(s)) && 'A senha precisa ter pelo menos 6 caracteres, com uma letra e um número.'
