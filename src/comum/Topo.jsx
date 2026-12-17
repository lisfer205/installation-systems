import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Bug, LayoutGrid, Settings } from 'lucide-react'
import { useAuth } from './auth'
import { BotaoIcone } from './ui'
import Configuracoes from './Configuracoes'
import EnviarFeedback from './EnviarFeedback'

// Sempre no canto de cima, à esquerda, antes do nome do sistema
export const VoltarSistemas = () => <Link className="voltar-sistemas" to="/" title="Voltar aos sistemas" aria-label="Voltar aos sistemas"><LayoutGrid size={20} /></Link>

// Barra de cima. telas: [{ caminho, nome }]. sistema: id do sistema aberto (vazio = site principal).
// children = opções do sistema dentro de Configurações.
export default function Topo({ marca, telas, sistema, children }) {
  const { pessoa } = useAuth()
  const [janela, setJanela] = useState(null)   // 'config' | 'feedback'
  const nav = useRef(null)
  const { pathname } = useLocation()
  // no celular o menu rola de lado: deixa à vista a tela aberta
  useEffect(() => {
    const a = nav.current.querySelector('.active')
    if (a) nav.current.scrollLeft = a.offsetLeft - nav.current.offsetLeft - (nav.current.clientWidth - a.offsetWidth) / 2
  }, [pathname])
  return (
    <>
      <header className="topo">
        {sistema && <VoltarSistemas />}
        <Link className="marca" to={sistema ? `/${sistema}` : '/'}>{marca}</Link>
        <nav ref={nav}>{telas.map(t => <NavLink key={t.caminho} to={t.caminho} end={t.caminho === '/'}>{t.nome}</NavLink>)}</nav>
        <span className="quem">
          <span className="quem-nome">{pessoa.nome.split(' ')[0]}</span>
          <BotaoIcone icone={Bug} titulo="Relatar um problema ou mandar uma ideia" aoClicar={() => setJanela('feedback')} tamanho={20} />
          <BotaoIcone icone={Settings} titulo="Configurações" aoClicar={() => setJanela('config')} tamanho={20} />
        </span>
      </header>
      {janela === 'config' && <Configuracoes aoFechar={() => setJanela(null)}>{children}</Configuracoes>}
      {janela === 'feedback' && <EnviarFeedback sistema={sistema} aoFechar={() => setJanela(null)} />}
    </>
  )
}
