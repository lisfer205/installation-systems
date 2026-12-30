// Cronograma do orçamento: textos, contas de prazo e o que cada linha mostra. Quem garante as regras é o banco.
import { diasEntre } from './regras'
import { normalizar } from '../../comum/util'

export const CATEGORIA_ORCAMENTO = 'Orçamento'
export const SITUACAO = { a_fazer: 'A fazer', fazendo: 'Fazendo', pronta: 'Pronta', aprovada: 'Aprovada', nao_se_aplica: 'Não se aplica' }
export const feita = l => l.situacao === 'pronta' || l.situacao === 'aprovada'
export const aplica = l => l.situacao !== 'nao_se_aplica'
export const aberta = l => aplica(l) && !feita(l)
export const ligavel = l => aberta(l) && l.muda_situacao       // só liga a demandas quem pode editar a apropriação no Orçaí
export const atrasada = (l, hoje) => aberta(l) && Boolean(l.fim_previsto) && l.fim_previsto < hoje
export const semData = l => aberta(l) && !(l.inicio_previsto && l.fim_previsto)
export const demandaAberta = d => !['Concluída', 'Cancelada'].includes(d.status)
export const semDemanda = l => aberta(l) && !l.demandas.some(d => d.status !== 'Cancelada')
export const pessoasDe = l => [...new Set([...(l.responsaveis?.length ? l.responsaveis : [l.responsavel]), l.apoio].filter(Boolean))]

export const AVISOS = {
  demanda_aberta: 'Já está feita, mas a demanda continua aberta.',
  nao_se_aplica_com_demanda: 'Não se aplica, mas tem demanda aberta.',
  demanda_concluida: 'A demanda foi concluída, mas esta voltou a ficar por fazer.',
  prazo_depois_da_demanda: 'O término passa do prazo da demanda.',
}

// "Aprovada" só o gestor do Orçaí põe e tira, e só a partir de "Pronta"
export function situacoesPara(l, gestor) {
  if (l.situacao === 'aprovada' && !gestor) return ['aprovada']
  return Object.keys(SITUACAO).filter(s => s !== 'aprovada' || l.situacao === 'aprovada' || (gestor && l.situacao === 'pronta'))
}

// ---------------------------------------------------------------- dias úteis (segunda a sexta; feriados não entram)
const DIA = 864e5
const emTexto = t => new Date(t).toISOString().slice(0, 10)
const util = t => { const s = new Date(t).getUTCDay(); return s === 0 ? t + DIA : s === 6 ? t + 2 * DIA : t }
const valida = d => /^20\d{2}-\d{2}-\d{2}$/.test(d ?? '')
export const diaUtil = d => (valida(d) ? emTexto(util(Date.parse(d))) : '')
export const proximoUtil = d => (valida(d) ? emTexto(util(Date.parse(d) + DIA)) : '')
// o início já conta como o primeiro dia
export function terminoSugerido(inicio, dias) {
  if (!valida(inicio) || !dias) return ''
  let t = util(Date.parse(inicio))
  for (let n = 1; n < dias; n++) t = util(t + DIA)
  return emTexto(t)
}
// mudou o início: o término acompanha se estava vazio ou se era o sugerido
export const terminoAoMudar = (l, antes, inicio) => {
  const sugerido = terminoSugerido(inicio, l.dias_sugeridos)
  return sugerido && (!antes.fim_previsto || antes.fim_previsto === terminoSugerido(antes.inicio_previsto, l.dias_sugeridos)) ? sugerido : antes.fim_previsto
}
// seguidas = cada uma começa quando a anterior termina
export function preencherDatas(linhas, inicio, seguidas) {
  let i = diaUtil(inicio)
  return linhas.map(l => {
    const f = terminoSugerido(i, l.dias_sugeridos)
    const x = { id: l.id, inicio_previsto: i, fim_previsto: f }
    if (seguidas && f) i = proximoUtil(f)
    return x
  })
}

export const menorInicio = lista => lista.map(x => x.inicio_previsto).filter(Boolean).sort()[0] ?? ''
export const maiorTermino = lista => lista.map(x => x.fim_previsto).filter(Boolean).sort().at(-1) ?? ''
export function problemaDatas(lista, numeroDe) {
  const faltam = lista.filter(x => !x.inicio_previsto || !x.fim_previsto)
  if (faltam.length) return `Informe início e término: ${faltam.slice(0, 5).map(x => numeroDe(x.id)).join(', ')}${faltam.length > 5 ? ` e mais ${faltam.length - 5}` : ''}.`
  const trocadas = lista.filter(x => x.fim_previsto < x.inicio_previsto)
  return trocadas.length ? `O término é antes do início: ${trocadas.slice(0, 5).map(x => numeroDe(x.id)).join(', ')}.` : ''
}

export const diasDeAtraso = (l, hoje) => diasEntre(l.fim_previsto, hoje)
export function porDisciplina(linhas) {
  const grupos = new Map()
  for (const l of linhas) {
    if (!grupos.has(l.disciplina)) grupos.set(l.disciplina, { nome: l.disciplina, numero: l.disciplina_numero, linhas: [] })
    grupos.get(l.disciplina).linhas.push(l)
  }
  return [...grupos.values()].sort((a, b) => a.numero - b.numero)
}
export const combina = (l, busca) => normalizar(`${l.numero} ${l.nome} ${l.disciplina}`).includes(normalizar(busca))

export function tituloSugerido(linhas, obra) {
  const nomes = porDisciplina(linhas).map(g => g.nome)
  const oque = linhas.length === 1 ? linhas[0].nome : nomes.length <= 3 ? nomes.join(', ') : `${linhas.length} apropriações`
  return `Levantamento de ${oque} – ${obra}`.toUpperCase().slice(0, 150)
}
