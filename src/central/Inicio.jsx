import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, ChevronRight, ExternalLink, ShieldCheck, Users } from 'lucide-react'
import { supabase, msgErro } from '../comum/supabase'
import { useAuth } from '../comum/auth'
import IconeSistema from '../comum/IconeSistema'
import './visual-inicio.css'

const ADMINISTRACAO = [
  { caminho: '/pessoas', nome: 'Pessoas', descricao: 'Quem entra e em quais sistemas', icone: Users },
  { caminho: '/permissoes', nome: 'Permissões', descricao: 'O que cada perfil pode fazer', icone: ShieldCheck },
  { caminho: '/obras', nome: 'Obras', descricao: 'Lista comum a todos os sistemas', icone: Building2 },
]

export default function Inicio() {
  const { pessoa, acessos, gestor } = useAuth()
  const [sistemas, setSistemas] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    supabase.from('sistemas').select('*').eq('ativo', true).order('ordem').then(({ data, error }) => (error ? setErro(msgErro(error)) : setSistemas(data)))
  }, [])
  const meus = sistemas?.filter(s => acessos.some(a => a.sistema_id === s.id)) ?? []
  return (
    <div className="inicio">
      <h2>Olá, {pessoa.nome.split(' ')[0]}</h2>
      {erro && <p className="erro">{erro}</p>}
      {!sistemas ? !erro && (
        <div className="grade-sistemas" role="status" aria-label="Carregando…">{[1, 2, 3].map(n => <div key={n} className="esqueleto" />)}</div>
      ) : (
        <div className="grade-sistemas cascata">
          {meus.map(s => <Sistema key={s.id} s={s} perfil={acessos.find(a => a.sistema_id === s.id).perfis?.nome} />)}
          {!meus.length && (
            <div className="cartao vazio">
              <p>Você ainda não tem acesso a nenhum sistema.</p>
              <p className="sutil">{gestor ? <>Escolha os seus em <Link to="/pessoas">Pessoas</Link>.</> : 'Peça a um gestor.'}</p>
            </div>
          )}
        </div>
      )}
      {gestor && (
        <>
          <h3>Administração</h3>
          <div className="grade-sistemas">
            {ADMINISTRACAO.map(({ caminho, nome, descricao, icone: I }) => (
              <Link key={caminho} className="cartao sistema adm elevar" to={caminho}><span className="adm-icone"><I size={22} strokeWidth={1.8} /></span><span className="sis-texto"><b>{nome}</b><span className="sutil">{descricao}</span></span><ChevronRight className="adm-seta" size={20} aria-hidden="true" /></Link>
            ))}
          </div>
          <Espaco />
        </>
      )}
    </div>
  )
}

function Sistema({ s, perfil }) {
  const Seta = s.integrado ? ArrowRight : ExternalLink
  const corpo = (
    <>
      <span className="sis-icone"><IconeSistema id={s.id} tamanho={60} /></span>
      <span className="sis-texto">
        <b>{s.nome}</b>
        <span className="sutil">{s.descricao}</span>
        <small className="sutil">{perfil && <span className="sis-perfil">{perfil}</span>}{!s.integrado && s.endereco && 'abre o site atual'}</small>
      </span>
      {(s.integrado || s.endereco) && <span className="sis-abrir" aria-hidden="true"><Seta size={s.integrado ? 20 : 17} /></span>}
    </>
  )
  if (s.integrado) return <Link className="cartao sistema elevar" to={`/${s.id}`}>{corpo}</Link>
  if (s.endereco) return <a className="cartao sistema elevar" href={s.endereco} target="_blank" rel="noreferrer">{corpo}</a>
  return <div className="cartao sistema parado" title="Ainda não está disponível">{corpo}</div>
}

// Espaço do plano gratuito, só para gestores. Avisa a partir de 70%.
function Espaco() {
  const [e, setE] = useState(null)
  useEffect(() => { supabase.rpc('espaco').single().then(({ data }) => setE(data)) }, [])
  if (!e) return null
  const pct = e.usado / e.limite * 100
  const mb = v => Math.round(v / 1048576)
  return (
    <div className="espaco-banco">
      <span className="pequeno sutil">Espaço do banco: {mb(e.usado)} de {mb(e.limite)} MB ({Math.round(pct)}%)</span>
      <div className={`barra ${pct >= 70 ? 'alerta' : ''}`} role="meter" aria-label="Espaço usado no banco" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <span style={{ width: `${Math.min(100, Math.max(1, pct))}%` }} />
      </div>
      {pct >= 70 && <p className="erro">O banco passou de 70% do espaço gratuito. É hora de limpar ou contratar o plano pago.</p>}
    </div>
  )
}
