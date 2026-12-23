import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Plus } from 'lucide-react'
import { supabase, central, msgErro } from '../lib/supabase'
import { useSistema } from '../../comum/sistema'
import LinkObras from '../../comum/LinkObras'
import { Carregando } from '../../comum/efeitos'
import '../visual-gestao.css'

// As obras que usam o Atarefando. O cadastro (nome, cidade) é o da lista comum, no site principal.
export default function Obras() {
  const { pode } = useSistema()
  const inclui = pode('cad_obras')
  const [obras, setObras] = useState(null)
  const [lista, setLista] = useState([])      // obras ativas da lista comum
  const [nova, setNova] = useState('')
  const [erro, setErro] = useState('')

  const carregar = () =>
    supabase.from('obras').select('*').order('nome').then(({ data, error }) => {
      if (error) setErro(msgErro(error))
      setObras(data ?? [])
    })
  useEffect(() => { carregar() }, [])
  useEffect(() => {
    if (inclui) central.from('obras').select('id,nome').eq('ativa', true).order('nome').then(({ data }) => setLista(data ?? []))
  }, [inclui])

  async function incluir(e) {
    e.preventDefault()
    setErro('')
    const { error } = await supabase.from('obras_do_sistema').insert({ id: +nova })
    if (error) return setErro(msgErro(error))
    setNova('')
    carregar()
  }

  if (!obras) return <Carregando />
  const faltam = lista.filter(o => !obras.some(x => x.id === o.id))
  return (
    <div className="gestao">
      <h2>Obras</h2>
      {erro && <p className="erro">{erro}</p>}
      {obras.length === 0 && <p className="sutil">{inclui ? 'Nenhuma obra no Atarefando.' : 'Você ainda não está vinculado a nenhuma obra. Fale com o gestor.'}</p>}
      <div className="grade-cartoes cascata">
        {obras.map(o => (
          <Link key={o.id} to={`/atarefando/obras/${o.id}`} className={`cartao obra com-seta elevar ${o.ativa ? '' : 'inativa'}`}>
            <strong>{o.nome}</strong>
            <span className="sutil">{o.cidade || ''}{o.ativa ? '' : ' · encerrada'}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </div>

      {inclui && (
        <form className="cartao linha-form" onSubmit={incluir}>
          <h3>Incluir obra no Atarefando</h3>
          <select value={nova} onChange={e => setNova(e.target.value)} aria-label="Obra" required>
            <option value="">{faltam.length ? 'Escolha a obra…' : 'Todas as obras já estão aqui'}</option>
            {faltam.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
          <button className="com-icone" disabled={!nova}><Plus size={16} /> Incluir</button>
          <span className="sutil pequeno">Não está na lista? Um gestor cadastra em <LinkObras />.</span>
        </form>
      )}
    </div>
  )
}
