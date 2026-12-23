import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import Topo from './Topo'
import { VERSAO } from './Configuracoes'
import { useTransicao } from './transicao'

// O esqueleto de todo sistema: barra de cima, menu à esquerda e a tela (children).
// secoes: [[nome ou '', [{ caminho, nome, icone, n }]]]; n = contador. config = opções do sistema em Configurações. rodape = [{ nome, icone, aoClicar, girando }].
// No computador o menu recolhe e ficam só os ícones; no celular abre por cima da tela. Com uma tela só, não há menu.
export default function Estrutura({ sistema, marca, secoes, config, rodape = [], className = '', children }) {
  const chave = `menu-${sistema}`
  const [recolhido, setRecolhido] = useState(() => (localStorage.getItem(chave) ?? (innerWidth < 1200 ? 'recolhido' : '')) === 'recolhido')
  const corpo = useTransicao()
  const [gaveta, setGaveta] = useState(false)      // aberto no celular
  useEffect(() => {
    if (!gaveta) return
    const tecla = e => e.key === 'Escape' && setGaveta(false)
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [gaveta])
  function alternar() {
    localStorage.setItem(chave, recolhido ? 'aberto' : 'recolhido')
    setRecolhido(!recolhido)
  }
  const temMenu = secoes.flatMap(([, itens]) => itens).length > 1
  const Seta = recolhido ? ChevronsRight : ChevronsLeft
  return (
    <>
      <Topo sistema={sistema} marca={marca} aoMenu={temMenu ? () => setGaveta(!gaveta) : null}>{config}</Topo>
      <div ref={corpo} className={`estrutura ${className}`}>
        {temMenu && (
          <>
            {gaveta && <div className="fundo-menu" onClick={() => setGaveta(false)} />}
            <aside className={`menu${recolhido ? ' recolhido' : ''}${gaveta ? ' aberto' : ''}`}>
              <nav aria-label="Telas">
                {secoes.map(([nome, itens]) => (
                  <div key={nome}>
                    {nome && <h6>{nome}</h6>}
                    {itens.map(({ caminho, nome, icone: I, n }) => (
                      <NavLink key={caminho} to={caminho} title={recolhido ? nome : undefined} className={({ isActive }) => `${isActive ? 'active' : ''}${n > 0 ? ' com-numero' : ''}`} onClick={() => setGaveta(false)}>
                        <I size={18} /><span>{nome}{n > 0 && ` (${n})`}</span>
                      </NavLink>
                    ))}
                  </div>
                ))}
              </nav>
              <div className="menu-fim">
                {rodape.map(({ nome, icone: I, aoClicar, girando }) => (
                  <button key={nome} type="button" onClick={aoClicar} disabled={girando} title={recolhido ? nome : undefined}><I size={18} className={girando ? 'girando' : ''} /><span>{nome}</span></button>
                ))}
                <button type="button" className="recolher" onClick={alternar} title={recolhido ? 'Abrir o menu' : undefined}><Seta size={18} /><span>Recolher menu</span></button>
                <small>v{VERSAO.split(' ')[0]}</small>
              </div>
            </aside>
          </>
        )}
        {children}
      </div>
    </>
  )
}
