import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bug, LayoutGrid, Menu as IconeMenu, Settings } from 'lucide-react'
import { useAuth } from './auth'
import { BotaoIcone } from './ui'
import Configuracoes from './Configuracoes'
import EnviarFeedback from './EnviarFeedback'
import IconeSistema from './IconeSistema'

// Barra de cima, igual em tudo: quadradinhos (voltar à central), ícone e nome do sistema; à direita, quem está usando, feedback e configurações.
// As telas ficam no menu da esquerda (Estrutura), nunca aqui. sistema vazio = site principal.
// children = opções do sistema dentro de Configurações. aoMenu: abre o menu no celular.
export default function Topo({ marca, sistema, aoMenu, children }) {
  const { pessoa } = useAuth()
  const [janela, setJanela] = useState(null)   // 'config' | 'feedback'
  const { pathname } = useLocation()
  return (
    <>
      <header className="topo">
        {(sistema || pathname !== '/') && <Link className="voltar-sistemas" to="/" title="Voltar aos sistemas" aria-label="Voltar aos sistemas"><LayoutGrid size={20} /></Link>}
        <Link className="marca" to={sistema ? `/${sistema}` : '/'}>{sistema && <IconeSistema id={sistema} tamanho={32} />}<span>{marca}</span></Link>
        <span className="quem">
          <span className="quem-nome">{pessoa.nome.split(' ')[0]}</span>
          <BotaoIcone icone={Bug} titulo="Relatar um problema ou mandar uma ideia" aoClicar={() => setJanela('feedback')} tamanho={20} />
          <BotaoIcone icone={Settings} titulo="Configurações" aoClicar={() => setJanela('config')} tamanho={20} />
          {aoMenu && <BotaoIcone className="abrir-menu" icone={IconeMenu} titulo="Telas" aoClicar={aoMenu} tamanho={22} />}
        </span>
      </header>
      {janela === 'config' && <Configuracoes aoFechar={() => setJanela(null)}>{children}</Configuracoes>}
      {janela === 'feedback' && <EnviarFeedback sistema={sistema} aoFechar={() => setJanela(null)} />}
    </>
  )
}
