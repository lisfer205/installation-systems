import { useEffect, useState } from 'react'
import { Building2 } from 'lucide-react'
import { supabase } from '../lib/supabase'

export const CHAVE_OBRA = 'atarefando-obra'

// Opção do Atarefando dentro de Configurações
export default function ObraPadrao() {
  const [obras, setObras] = useState([])
  const [obra, setObra] = useState(() => localStorage.getItem(CHAVE_OBRA) || '')
  useEffect(() => {
    supabase.from('obras').select('id,nome').eq('ativa', true).order('nome').then(({ data }) => setObras(data ?? []))
  }, [])
  function mudar(v) {
    setObra(v)
    v ? localStorage.setItem(CHAVE_OBRA, v) : localStorage.removeItem(CHAVE_OBRA)
  }
  return (
    <section className="cfg">
      <h4><span className="com-icone"><Building2 size={16} aria-hidden="true" /> Obra que abre no Lançar</span></h4>
      <select value={obra} onChange={e => mudar(e.target.value)} aria-label="Obra que abre no Lançar">
        <option value="">A última usada</option>
        {obras.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
    </section>
  )
}
