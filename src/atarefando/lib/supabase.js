import { supabase as site, msgErro as msgComum } from '../../comum/supabase'

// O mesmo login do site, lendo a área do Atarefando no banco
const area = site?.schema('atarefando')
export const supabase = { from: tabela => area.from(tabela), rpc: (...a) => area.rpc(...a), storage: site?.storage }

// obras da lista comum, para incluir no Atarefando
export const central = site

export function msgErro(e) {
  const m = e?.message || String(e ?? '')
  if (/sem_sobreposicao|conflicting key value/i.test(m)) return 'Este colaborador já tem tarefa aberta ou outra tarefa nesse horário.'
  return msgComum(e)
}
