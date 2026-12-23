import { useState } from 'react'
import { Search, Trash2 } from 'lucide-react'
import { Janela } from '../../comum/ui'
import { BotaoSegurar } from '../../comum/efeitos'
import '../visual-lev.css'

// Campo de busca com a lupa dentro
export function CampoBusca({ className = '', ...campo }) {
  return <span className={`com-lupa ${className}`}><Search size={16} aria-hidden="true" /><input {...campo} /></span>
}

// Exclusão sem volta: diz o que vai sair e pede para segurar o botão.
// excluir() devolve a mensagem de erro, ou nada se deu certo.
export function ConfirmarExclusao({ titulo, children, excluir, aoFechar }) {
  const [erro, setErro] = useState('')
  const [excluindo, setExcluindo] = useState(false)
  async function confirmar() {
    setErro(''); setExcluindo(true)
    const falha = await excluir()
    if (!falha) return aoFechar()
    setExcluindo(false); setErro(falha)
  }
  return (
    <Janela titulo={titulo} aoFechar={aoFechar}>
      <p>{children}</p>
      <p className="sutil pequeno">Não dá para desfazer.</p>
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        <BotaoSegurar aoConfirmar={confirmar} disabled={excluindo} autoFocus><Trash2 size={16} /> {excluindo ? 'Excluindo…' : 'Segure para excluir'}</BotaoSegurar>
        <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
      </div>
    </Janela>
  )
}
