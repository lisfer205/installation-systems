import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase, msgErro } from './supabase'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(undefined)   // undefined = carregando
  const [pessoa, setPessoa] = useState(null)        // linha de central.pessoas
  const [acessos, setAcessos] = useState([])        // [{ sistema_id, perfis: { nome, tudo } }]
  const [erro, setErro] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = sessao?.user?.id
  const recarregar = useCallback(async () => {
    setErro('')
    if (!uid) { setPessoa(null); setAcessos([]); return }
    const [p, a] = await Promise.all([
      supabase.from('pessoas').select('*').eq('id', uid).maybeSingle(),
      supabase.from('acessos').select('sistema_id, perfis!acessos_perfil_id_sistema_id_fkey(nome, tudo)').eq('pessoa_id', uid),
    ])
    const falha = p.error ?? a.error
    if (falha) return setErro(msgErro(falha))      // sem isto, uma queda de internet pareceria "acesso não liberado"
    setAcessos(a.data)
    setPessoa(p.data ?? { semCadastro: true })
  }, [uid])
  useEffect(() => { recarregar() }, [recarregar])

  return (
    <AuthCtx.Provider value={{ sessao, pessoa, acessos, erro, gestor: Boolean(pessoa?.gestor), sair: () => supabase.auth.signOut(), recarregar }}>
      {children}
    </AuthCtx.Provider>
  )
}

export const useAuth = () => useContext(AuthCtx)
