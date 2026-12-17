import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, EllipsisVertical, KeyRound, LayoutGrid, LogOut, MessageSquareWarning, RefreshCw, ShieldUser } from 'lucide-react'
import { useAuth } from '../../comum/auth'
import { useSistema } from '../../comum/sistema'
import { BotaoIcone, Janela } from '../../comum/ui'
import Configuracoes, { VERSAO } from '../../comum/Configuracoes'
import EnviarFeedback from '../../comum/EnviarFeedback'
import FormSenha from '../../comum/FormSenha'
import { useBora } from '../lib/dados'

const CHAVE = 'bora-barra'
const tela = matchMedia('(max-width: 800px)')
const estreita = () => tela.matches
const comoAbre = () => !estreita() && localStorage.getItem(CHAVE) !== 'recolhida'

// O quadrado vermelho com o B
const Icone = ({ tamanho }) => (
  <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} aria-hidden="true">
    <rect width="64" height="64" rx="15" fill="#C12033" />
    <path d="M15 29.7H32.6A9.4 9.4 0 0 1 32.6 48.5H15V14.5H30.5A7.6 7.6 0 0 1 30.5 29.7H15M40.5 22l8-8M44.8 26.3l8-8M49.1 30.6l8-8" fill="none" stroke="#fff" strokeWidth="4.6" />
  </svg>
)

// Barra do lado esquerdo. secoes: [[nome, [{ caminho, nome, icone, n }]]]. Recolhe no «; no celular abre por cima da tela.
export default function Barra({ secoes }) {
  const { pessoa, gestor, sair } = useAuth()
  const { perfil } = useSistema()
  const { recarregar, avisar } = useBora()
  const [aberta, setAberta] = useState(comoAbre)
  const [janela, setJanela] = useState(null)         // 'senha' | 'feedback' | 'config'
  const [lendo, setLendo] = useState(false)
  const fechar = () => setJanela(null)
  useEffect(() => {      // a janela mudou de tamanho (ou o celular girou)
    const mudou = () => setAberta(comoAbre())
    tela.addEventListener('change', mudou)
    return () => tela.removeEventListener('change', mudou)
  }, [])

  function mudar(abrir) {
    setAberta(abrir)
    if (!estreita()) localStorage.setItem(CHAVE, abrir ? 'aberta' : 'recolhida')
  }
  async function reler() {
    setLendo(true); await recarregar(); setLendo(false)
  }
  const item = ({ caminho, nome, icone: I, n }) => (
    <NavLink key={caminho} to={caminho} onClick={() => estreita() && setAberta(false)}><I size={16} /> <span>{nome}{n > 0 && ` (${n})`}</span></NavLink>
  )
  const botao = (I, nome, aoClicar, resto) => <button type="button" className="secundario com-icone" onClick={aoClicar} {...resto}><I size={16} className={resto?.disabled ? 'girando' : ''} /> {nome}</button>
  return (
    <>
      <header className="faixa">
        {!aberta && <><Link to="/bora" aria-label="Bora Instal"><Icone tamanho={32} /></Link><BotaoIcone icone={ChevronsRight} titulo="Abrir o menu" aoClicar={() => mudar(true)} tamanho={20} /></>}
        <BotaoIcone className="mais" icone={EllipsisVertical} titulo="Tema e versão" aoClicar={() => setJanela('config')} tamanho={20} />
      </header>
      {aberta && (
        <>
          <div className="fundo-barra" onClick={() => setAberta(false)} />
          <aside className="barra-lateral">
            <div className="logo"><Link to="/bora"><Icone tamanho={26} /> Bora Instal</Link><BotaoIcone icone={ChevronsLeft} titulo="Recolher o menu" aoClicar={() => mudar(false)} tamanho={20} /></div>
            <nav aria-label="Telas">
              {secoes.map(([nome, itens]) => <div key={nome}><h6>{nome}</h6>{itens.map(item)}</div>)}
            </nav>
            <hr />
            <p className="pessoa-barra"><b>{pessoa.nome}</b><small>{perfil ?? (gestor && 'Gestor')}</small></p>
            <div className="botoes-barra">
              <Link className="botao-barra com-icone" to="/"><LayoutGrid size={16} /> Outros sistemas</Link>
              {botao(KeyRound, 'Trocar minha senha', () => setJanela('senha'))}
              {botao(MessageSquareWarning, 'Enviar feedback', () => setJanela('feedback'))}
              {botao(RefreshCw, 'Recarregar dados', reler, { disabled: lendo })}
              {botao(LogOut, 'Sair', sair)}
            </div>
            <small className="sutil">v{VERSAO.split(' ')[0]}</small>
          </aside>
        </>
      )}
      {janela === 'senha' && <Janela titulo="Trocar minha senha" aoFechar={fechar}><FormSenha aoCancelar={fechar} aoSalvar={() => { fechar(); avisar('ok', 'Senha trocada.') }} /></Janela>}
      {janela === 'feedback' && <EnviarFeedback sistema="bora" aoFechar={fechar} />}
      {janela === 'config' && <Configuracoes aoFechar={fechar} />}
    </>
  )
}

// ficam no site principal, mas continuam no menu como hoje
export const DO_SITE = [
  { caminho: '/feedbacks', nome: 'Feedbacks', icone: MessageSquareWarning },
  { caminho: '/permissoes', nome: 'Permissões', icone: ShieldUser },
]
