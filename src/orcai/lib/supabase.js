import { supabase as site, msgErro as msgComum } from '../../comum/supabase'

// O mesmo login do site, lendo a área do Orçaí no banco
const area = site?.schema('orcai')
export const supabase = { from: tabela => area.from(tabela), rpc: (...a) => area.rpc(...a) }

// obras da lista comum, para incluir no Orçaí
export const central = site

export function msgErro(e) {
  const m = e?.message || String(e ?? '')
  if (/insumo_nome_unico/i.test(m)) return 'Já existe um insumo com este nome.'
  if (/insumos_codigo_key/i.test(m)) return 'Já existe um insumo com este código.'
  if (/parametro_nome_unico/i.test(m)) return 'Já existe um parâmetro com este nome nesta obra.'
  if (/funcao_unica|funcao_padrao_unica/i.test(m)) return 'Já existe uma função com este nome.'
  if (/servico_nome_unico/i.test(m)) return 'Já existe um serviço com este nome.'
  if (/encargos_check/i.test(m)) return 'Os encargos (PIV) ficam entre 1 e 5. Exemplo: 1,80.'
  if (/preco_precisa_de_mes/i.test(m)) return 'Informe o mês do INCC em que o preço foi cotado.'
  if (/foreign key constraint/i.test(m)) return 'Não dá para excluir: está em uso em alguma obra.'
  return msgComum(e)
}
