import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase as site, msgErro } from '../comum/supabase'

const area = site?.schema('precos')

// Chama uma função do banco. sinal (AbortSignal) é opcional: cancela a chamada.
export async function chamar(funcao, args = {}, sinal) {
  const pedido = area.rpc(funcao, args)
  const { data, error } = await (sinal ? pedido.abortSignal(sinal) : pedido)
  if (error) throw new Error(msgErro(error))
  return data
}

const Ctx = createContext(null)
export const usePrecos = () => useContext(Ctx)

export function PrecosProvider({ children }) {
  const [{ base, erro, vez }, setEstado] = useState({ base: null, erro: '', vez: 0 })
  const recarregar = useCallback(async () => {
    try {
      const nova = await chamar('abrir')
      setEstado(e => ({ base: nova, erro: '', vez: e.vez + 1 }))      // vez: as consultas abertas também leem de novo
    } catch (e) { setEstado(antes => ({ ...antes, erro: e.message })) }
  }, [])
  useEffect(() => { recarregar() }, [recarregar])
  const valor = useMemo(() => ({ base, erro, vez, pronto: Boolean(base), recarregar }), [base, erro, vez, recarregar])
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

/* ---------- Endereço (query string): filtros, ordem e página ---------- */
const DATA = /^\d{4}-\d{2}-\d{2}$/
const ids = v => (v ?? '').split(',').filter(x => /^\d+$/.test(x)).map(Number)
const valor = v => (v !== null && v !== '' && Number(v) >= 0 ? Number(v) : undefined)
const LER = {
  insumo: p => p.get('insumo')?.trim(),
  fornecedor: p => p.get('fornecedor')?.trim(),
  obra: p => p.get('obra')?.trim(),
  obras: p => ids(p.get('obras')),
  fornecedores: p => ids(p.get('fornecedores')),
  unidades: p => p.getAll('unidades'),
  pedido: p => p.get('pedido')?.trim(),
  inicio: p => (DATA.test(p.get('inicio')) ? p.get('inicio') : ''),
  fim: p => (DATA.test(p.get('fim')) ? p.get('fim') : ''),
  preco_min: p => valor(p.get('preco_min')),
  preco_max: p => valor(p.get('preco_max')),
  autorizado: p => ({ sim: true, nao: false })[p.get('autorizado')],
}
const vazio = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)

// [params, mudar]: mudar lê o endereço na hora, então duas mudanças seguidas não se perdem
export function useEndereco() {
  const [params, setParams] = useSearchParams()
  const irPara = useRef(setParams)
  useEffect(() => { irPara.current = setParams })
  const mudar = useCallback(fazer => {
    const p = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
    fazer(p)
    irPara.current(p, { replace: true })
  }, [])
  return [params, mudar]
}

// filtros = p_filtros pronto para o banco, só com o que está preenchido. mudar({ obras: [1] }) troca só o que vier; vazio tira.
export function useFiltros() {
  const [params, mudarEndereco] = useEndereco()
  const chave = params.toString()
  const filtros = useMemo(() => {
    const p = new URLSearchParams(chave)
    return Object.fromEntries(Object.entries(LER).map(([k, ler]) => [k, ler(p)]).filter(([, v]) => !vazio(v)))
  }, [chave])
  const mudar = useCallback(novos => mudarEndereco(p => {
    for (const [k, v] of Object.entries(novos)) {
      p.delete(k)
      if (vazio(v)) continue
      if (k === 'unidades') v.forEach(u => p.append(k, u))
      else p.set(k, k === 'autorizado' ? (v ? 'sim' : 'nao') : String(v))
    }
    p.delete('pag')
  }), [mudarEndereco])
  const limpar = useCallback(() => mudar(Object.fromEntries(Object.keys(LER).map(k => [k, null]))), [mudar])
  return [filtros, mudar, limpar]
}

/* ---------- Consulta ---------- */
// Mudança isolada consulta na hora; mudanças seguidas esperam 300 ms. args = null não consulta.
export function useConsulta(funcao, args) {
  const vez = useContext(Ctx)?.vez ?? 0
  const [tentativa, setTentativa] = useState(0)
  const [estado, setEstado] = useState({ chave: '', dados: null, erro: '' })
  const mudouEm = useRef(0)
  const texto = args ? JSON.stringify(args) : null
  const chave = texto && `${funcao} ${texto} ${vez} ${tentativa}`
  useEffect(() => {
    if (!chave) return
    const corte = new AbortController()
    const espera = Date.now() - mudouEm.current < 600 ? 300 : 0
    mudouEm.current = Date.now()
    const relogio = setTimeout(async () => {
      try {
        const dados = await chamar(funcao, JSON.parse(texto), corte.signal)
        if (!corte.signal.aborted) setEstado({ chave, dados, erro: '' })
      } catch (e) {
        if (!corte.signal.aborted) setEstado(antes => ({ chave, dados: antes.dados, erro: e.message }))
      }
    }, espera)
    return () => { clearTimeout(relogio); corte.abort() }
  }, [chave, funcao, texto])
  const repetir = useCallback(() => setTentativa(n => n + 1), [])
  const carregando = Boolean(chave) && estado.chave !== chave
  return { dados: estado.dados, erro: carregando ? '' : estado.erro, carregando, repetir }
}

/* ---------- Formatos ---------- */
const reais = casas => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })
const DUAS = reais(2), QUATRO = reais(4), NUMERO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 })
export const preco = n => (n === null || n === undefined ? '—' : (n !== 0 && Math.abs(n) < 0.1 ? QUATRO : DUAS).format(n))
export const numero = n => (n === null || n === undefined ? '—' : NUMERO.format(n))
// só texto, sem Date: não há fuso para errar o dia
export const data = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—')

export const enderecoInsumo = (id, unidade) => `/precos/insumo/${id}?${new URLSearchParams({ un: unidade ?? '' })}`
