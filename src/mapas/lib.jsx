import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase as site, msgErro } from '../comum/supabase'

const area = site?.schema('mapas')
const Ctx = createContext(null)
export const useMapas = () => useContext(Ctx)
export { msgErro }

export const br = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')
export const dias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400000)

// Urgência de um mapa pendente: [cor, texto, ordem]
export function urgencia(m, hoje) {
  if (m.situacao !== 'Pendente') return ['', '', 9]
  if (!m.servico) return ['cinza', 'sem data no cronograma', 5]
  if (m.prazo < hoje) {
    const n = dias(m.prazo, hoje)
    return ['vermelho', `prazo venceu há ${n} dia${n > 1 ? 's' : ''}`, 1]
  }
  if (m.inicio <= hoje) return ['amarelo', 'iniciar já', 2]
  const n = dias(hoje, m.inicio)
  return n <= 30 ? ['azul', `iniciar em ${n} dia${n > 1 ? 's' : ''}`, 3] : ['verde', `iniciar em ${n} dias`, 4]
}
export const COR_SITUACAO = { 'Demanda criada': 'azul', 'Em andamento': 'azul', Concluído: 'verde', 'Não se aplica': 'cinza' }
// Pendente só ganha cor quando pede ação: vermelho = prazo vencido, amarelo = iniciar já. As mesmas cores do quadro.
export const corAgora = (m, hoje) => { const [cor, , n] = urgencia(m, hoje); return n <= 2 ? cor : '' }
export const corSelo = (m, hoje) => COR_SITUACAO[m.situacao] ?? corAgora(m, hoje)
export const SITUACOES = ['Pendente', 'Demanda criada', 'Em andamento', 'Concluído', 'Não se aplica']

// Carrega tudo de uma vez (mapas.abrir) e recarrega depois de cada gravação ou ao voltar para a aba.
export function MapasProvider({ children }) {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const lidoEm = useRef(0)
  const recarregar = useCallback(async () => {
    const { data, error } = await area.rpc('abrir')
    if (error) return setErro(msgErro(error))
    lidoEm.current = Date.now()
    setErro(''); setD(data)
  }, [])
  useEffect(() => { recarregar() }, [recarregar])
  useEffect(() => {
    const voltou = () => document.visibilityState === 'visible' && Date.now() - lidoEm.current > 60000 && recarregar()
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [recarregar])
  // devolve { data } ou { erro }
  const gravar = useCallback(async (funcao, args) => {
    const { data, error } = await area.rpc(funcao, args)
    if (error) return { erro: msgErro(error) }
    await recarregar()
    return { data }
  }, [recarregar])
  const historico = useCallback(id => area.rpc('historico_do_mapa', { p_mapa: id }), [])
  return <Ctx.Provider value={{ ...d, pronto: Boolean(d), erro, recarregar, gravar, historico }}>{children}</Ctx.Provider>
}

export const Selo = ({ cor, children }) => <span className={`selo-m ${cor}`}>{children}</span>
