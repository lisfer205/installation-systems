import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, msgErro } from './supabase'
import { useAuth } from './auth'

const SistemaCtx = createContext(null)

// Carrega o que a pessoa pode no sistema aberto. A tela só esconde o que não pode; quem garante é o banco.
export function SistemaProvider({ id, children }) {
  const { pessoa } = useAuth()
  const [acesso, setAcesso] = useState(undefined)   // undefined = carregando; null = sem acesso
  const [erro, setErro] = useState('')
  const carregar = useCallback(async () => {
    setErro('')
    const { data, error } = await supabase.rpc('meu_acesso', { p_sistema: id })
    error ? setErro(msgErro(error)) : setAcesso(data)
  }, [id])
  useEffect(() => { carregar() }, [carregar])

  const valor = useMemo(() => {
    const permissoes = new Set(acesso?.permissoes)
    return { id, usuario: pessoa, perfil: acesso?.perfil, gestor: Boolean(acesso?.tudo), cargo: acesso?.cargo ?? 'membro', pode: chave => permissoes.has(chave) }
  }, [id, pessoa, acesso])

  if (erro || acesso === null) {
    return (
      <div className="centro">
        <div className="cartao">
          <h2>{erro ? 'Não consegui abrir' : 'Sem acesso'}</h2>
          <p>{erro || 'Você não tem acesso a este sistema. Peça a um gestor.'}</p>
          <div className="acoes">{erro && <button onClick={carregar}>Tentar de novo</button>}<Link to="/">Voltar aos sistemas</Link></div>
        </div>
      </div>
    )
  }
  if (!acesso) return <div className="centro">Carregando…</div>
  return <SistemaCtx.Provider value={valor}>{children}</SistemaCtx.Provider>
}

export const useSistema = () => useContext(SistemaCtx)
