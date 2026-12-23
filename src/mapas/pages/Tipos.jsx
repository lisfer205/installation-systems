import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Ima } from '../../comum/efeitos'
import { BotaoIcone, Chave, Janela, SelecaoMultipla } from '../../comum/ui'
import { useMapas } from '../lib'

export default function Tipos() {
  const { tipos } = useMapas()
  const [edita, setEdita] = useState(null)
  return (
    <>
      <div className="titulo-linha">
        <h2>Tipos de mapa</h2>
        <Ima><button type="button" className="com-icone" onClick={() => setEdita({ nome: '', antecipacao: 70, elaboracao: 30, disciplinas: [], ativo: true })}><Plus size={16} /> Novo tipo</button></Ima>
      </div>
      <p className="sutil">Valem para todas as obras. Mudar os dias refaz as datas na hora. A média real vem dos mapas de criação já concluídos no Bora Instal.</p>
      <div className="tabela-rolavel">
        <table className="fichas-m">
          <thead><tr><th>Mapa</th><th className="num">Antecipação</th><th className="num">Elaboração</th><th className="num">Média real</th><th>Disciplinas no Bora Instal</th><th /></tr></thead>
          <tbody>{tipos.map(t => (
            <tr key={t.id} className={t.ativo ? '' : 'inativa'}>
              <td className="titulo-m"><b>{t.nome}</b></td><td className="num" data-rotulo="Antecipação">{t.antecipacao} dias</td><td className="num" data-rotulo="Elaboração">{t.elaboracao} dias</td>
              <td className="num" data-rotulo="Média real">{t.concluidos ? <>{t.media_real} dias <small>({t.concluidos} mapa{t.concluidos > 1 ? 's' : ''})</small></> : '—'}</td>
              <td className="larga" data-rotulo="Disciplinas no Bora Instal">{t.disciplinas.join(', ') || <span className="texto-falta">nenhuma: não liga sozinho</span>}</td>
              <td className="editar-m"><BotaoIcone icone={Pencil} titulo={`Editar ${t.nome}`} aoClicar={() => setEdita(t)} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {edita && <Editar t={edita} aoFechar={() => setEdita(null)} />}
    </>
  )
}

function Editar({ t, aoFechar }) {
  const { tipos, disciplinas, gravar } = useMapas()
  const [v, setV] = useState(t)
  const [erro, setErro] = useState('')
  const mudar = (k, x) => setV(a => ({ ...a, [k]: x }))
  const deOutro = new Set(tipos.filter(x => x.id !== t.id).flatMap(x => x.disciplinas))
  const opcoes = [...new Set([...(disciplinas ?? []), ...t.disciplinas])].filter(d => !deOutro.has(d)).map(d => ({ id: d, nome: d }))
  async function salvar(e) {
    e.preventDefault()
    const { erro } = await gravar('salvar_tipo', { p: v })
    erro ? setErro(erro) : aoFechar()
  }
  return (
    <Janela titulo={t.id ? 'Editar tipo de mapa' : 'Novo tipo de mapa'} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label>Nome<input required value={v.nome} onChange={e => mudar('nome', e.target.value)} /></label>
        <label>Antecipação: dias entre o prazo do mapa e o serviço na obra<input required type="number" min="0" max="730" value={v.antecipacao} onChange={e => mudar('antecipacao', e.target.value)} /></label>
        <label>Elaboração: tempo médio para fazer o mapa, em dias corridos<input required type="number" min="0" max="365" value={v.elaboracao} onChange={e => mudar('elaboracao', e.target.value)} /></label>
        <p className="sutil pequeno rotulo-m">Disciplinas do Bora Instal que são este mapa</p>
        <SelecaoMultipla opcoes={opcoes} selecionados={v.disciplinas} aoAlternar={(d, liga) => mudar('disciplinas', liga ? [...v.disciplinas, d] : v.disciplinas.filter(x => x !== d))} />
        {t.id && <p><Chave ligado={v.ativo} aoMudar={x => mudar('ativo', x)} rotulo="Em uso" rotuloDesligado="Fora de uso" /></p>}
        {!t.id && <p className="sutil pequeno">Entra em todas as obras, sem data até você corrigir à mão ou o arquivo do cronograma trazer este mapa.</p>}
        {erro && <p className="erro">{erro}</p>}
        <button>Salvar</button>
      </form>
    </Janela>
  )
}
