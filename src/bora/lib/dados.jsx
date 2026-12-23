import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase as site, msgErro } from '../../comum/supabase'
import { useSistema } from '../../comum/sistema'
import { useAuth } from '../../comum/auth'
import { enriquecer } from './regras'

export const area = site?.schema('bora')
const areaMapas = site?.schema('mapas')
const Ctx = createContext(null)
export const useBora = () => useContext(Ctx)

// Carrega tudo de uma vez (bora.abrir) e recarrega depois de cada gravação. As telas só mostram e chamam as funções do banco.
export function DadosProvider({ children }) {
  const { usuario, pode } = useSistema()
  const { acessos } = useAuth()
  const temMapas = acessos.some(a => a.sistema_id === 'mapas')
  const [bruto, setBruto] = useState(null)
  const [pendentes, setPendentes] = useState(null)      // mapas sem demanda; nulo = não cuida dos mapas
  const [erro, setErro] = useState('')
  const [avisos, setAvisos] = useState([])
  const [gravando, setGravando] = useState(false)
  const lidoEm = useRef(0)
  const numero = useRef(0)

  const fecharAviso = useCallback(id => setAvisos(a => a.filter(x => x.id !== id)), [])
  const avisar = useCallback((tipo, texto) => {
    const id = ++numero.current
    setAvisos(a => [...a, { id, tipo, texto }])
    if (tipo === 'ok') setTimeout(() => fecharAviso(id), 5000)
  }, [fecharAviso])

  const recarregar = useCallback(async () => {
    const [{ data, error }, mapas] = await Promise.all([area.rpc('abrir'), temMapas ? areaMapas.rpc('pendentes') : {}])
    if (error) return setErro(msgErro(error))
    lidoEm.current = Date.now()
    setErro('')
    if (!mapas.error) setPendentes(mapas.data ?? null)
    setBruto(data)
  }, [temMapas])
  useEffect(() => { recarregar() }, [recarregar])
  // voltou para a aba depois de um tempo: busca o que os outros mudaram
  useEffect(() => {
    const voltou = () => document.visibilityState === 'visible' && Date.now() - lidoEm.current > 60000 && recarregar()
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [recarregar])

  // Chama uma função do banco. Devolve { data } ou { erro, conflito }; nos dois primeiros casos já recarregou os dados.
  const gravarEm = useCallback(async (onde, funcao, args, sucesso) => {
    setGravando(true)
    try {
      const { data, error } = await onde.rpc(funcao, args)
      if (error) {
        const conflito = error.hint === 'conflito'
        if (conflito) await recarregar()
        return { erro: msgErro(error), conflito }
      }
      await recarregar()
      if (sucesso) avisar('ok', sucesso)
      return { data }
    } finally {
      setGravando(false)
    }
  }, [avisar, recarregar])
  const gravar = useCallback((...a) => gravarEm(area, ...a), [gravarEm])
  const gravarMapa = useCallback((...a) => gravarEm(areaMapas, ...a), [gravarEm])

  const dados = useMemo(() => {
    if (!bruto) return null
    const u = { id: usuario.id, nome: usuario.nome, pode, equipe: bruto.equipe, podeAlgum: (...p) => p.some(pode) }
    const demandas = bruto.demandas.map(d => enriquecer(d, bruto.hoje, bruto.config))
    const pessoa = Object.fromEntries(bruto.pessoas.map(p => [p.id, p]))
    const obra = { ...Object.fromEntries(bruto.obras.map(o => [o.id, o.nome])), geral: 'Geral' }
    const camposDa = categoria => bruto.campos.filter(c => c.ativo && c.categoria === categoria)
    return {
      ...bruto, u, demandas, camposDa,
      porId: Object.fromEntries(demandas.map(d => [d.id, d])),
      nomeDe: id => pessoa[id]?.nome ?? '',
      obraDe: id => obra[id] ?? '',
      grupoDe: id => pessoa[id]?.grupo ?? null,
      carga: id => pessoa[id]?.abertas ?? 0,
      limite: bruto.config.limite_por_pessoa,
      responsaveis: bruto.pessoas.filter(p => p.responsavel),
      opcoesObra: [...bruto.obras.filter(o => o.ativa), { id: 'geral', nome: 'Geral' }],
      categoriaMapas: bruto.campos.find(c => c.id === 'mapa_tipo')?.categoria ?? 'Mapa',     // acompanha se a categoria for renomeada
      campoDe: id => bruto.campos.find(c => c.id === id),
      etapasPadrao: categoria => camposDa(categoria).find(c => c.tipo === 'checklist')?.opcoes ?? [],
      meusGrupos: bruto.grupos.filter(g => g.lidero).map(g => g.nome).join(', ') || '—',
    }
  }, [bruto, usuario, pode])

  const historico = useCallback(id => area.rpc('historico_da_demanda', { p_id: id }), [])
  return <Ctx.Provider value={{ ...dados, pendentes, gravarMapa, pronto: Boolean(dados), erro, avisos, avisar, fecharAviso, gravar, gravando, recarregar, historico }}>{children}</Ctx.Provider>
}
