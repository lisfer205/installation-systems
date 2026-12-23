import { useState } from 'react'
import { CheckCheck } from 'lucide-react'
import { BotaoAcao, Ima } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { br, motivosFaxina } from '../lib/regras'
import { CampoData, Modos } from '../components/Comuns'
import { useFiltroGrupo } from '../components/Filtros'

const MODOS = [['Todas', () => true], ['Vencidas 30+ dias', e => e.motivos[0]?.startsWith('vencida há')], ['Sem prazo', e => e.motivos.includes('sem prazo')], ['Para revisão', e => Boolean(e.revisao)]]
const chave = e => e.prazo || '9999'

// Limpeza em lote: vencidas há mais de 30 dias, sem prazo ou marcadas para revisão
export default function Faxina() {
  const { u, demandas, nomeDe, hoje, gravar, gravando, avisar } = useBora()
  const [doGrupo, campoGrupo] = useFiltroGrupo()
  const [modo, setModo] = useState('Todas')
  const [marcadas, setMarcadas] = useState({})           // { id: versão ao marcar }: se mudar depois, não grava por cima
  // cada ação em lote também exige a permissão da própria ação
  const acoes = u.pode('faxina_lote') ? [
    u.pode('concluir') && u.pode('andamento_todas') && 'Concluir', u.pode('cancelar') && 'Cancelar', u.pode('prazo_todas') && 'Definir novo prazo', u.pode('faxina_revisar') && 'Marcar como revisada',
  ].filter(Boolean) : []
  const [acao, setAcao] = useState(acoes[0])
  const [conclusao, setConclusao] = useState(hoje)
  const [prazo, setPrazo] = useState('')

  const todas = demandas.filter(doGrupo).map(e => ({ ...e, motivos: motivosFaxina(e), nome: nomeDe(e.responsavel) })).filter(e => e.motivos.length)
    .sort((a, b) => chave(a).localeCompare(chave(b)) || a.nome.localeCompare(b.nome, 'pt-BR'))
  const lista = todas.filter(MODOS.find(([m]) => m === modo)[1])
  const escolhidas = lista.filter(e => e.id in marcadas)
  const marcar = (es, sim) => setMarcadas(m => (sim ? { ...m, ...Object.fromEntries(es.map(e => [e.id, e.versao])) } : Object.fromEntries(Object.entries(m).filter(([id]) => !es.some(e => e.id === +id)))))

  async function aplicar() {
    if (acao === 'Definir novo prazo' && !prazo) { avisar('erro', 'Escolha o novo prazo.'); return false }
    const alteracoes = {
      ...{ Concluir: { status: 'Concluída', data_conclusao: conclusao }, Cancelar: { status: 'Cancelada' }, 'Definir novo prazo': { prazo } }[acao],
      ...(u.pode('faxina_revisar') && { revisao: '' }),
    }
    const { erro, data } = await gravar('faxina', { p_itens: escolhidas.map(e => ({ id: e.id, versao: marcadas[e.id], alteracoes })) })
    if (erro) { avisar('erro', erro); return false }
    if (data.gravadas.length) avisar('ok', `${data.gravadas.length} demanda(s) atualizada(s).`)
    if (data.conflitos.length) avisar('erro', `Não gravadas porque mudaram enquanto a tela estava aberta: ${data.conflitos.map(i => `#${i}`).join(', ')}. Confira e aplique de novo.`)
    Object.entries(data.erros).forEach(([id, texto]) => avisar('erro', `#${id} não foi alterada: ${texto}`))
    setMarcadas({})
    return !data.conflitos.length && !Object.keys(data.erros).length
  }
  return (
    <>
      <h2>Faxina</h2>
      <p className="sutil">Demandas vencidas há mais de 30 dias, sem prazo ou marcadas para revisão.{acoes.length > 0 && ' Selecione e aplique uma ação em lote.'}</p>
      {campoGrupo && <div className="filtros">{campoGrupo}</div>}
      <Modos rotulo="Mostrar" valor={modo} aoMudar={m => { setModo(m); setMarcadas({}) }} opcoes={MODOS.map(([m, teste]) => [m, `${m} (${todas.filter(teste).length})`])} />
      {!lista.length ? <p className="ok">Nada para faxinar aqui.</p> : (
        <>
          {acoes.length > 0 && (
            <label className="check"><input type="checkbox" checked={escolhidas.length === lista.length} onChange={e => marcar(lista, e.target.checked)} /> Selecionar todas as {lista.length} listadas</label>
          )}
          <div className="tabela-rolavel">
            <table>
              <thead><tr>{acoes.length > 0 && <th aria-label="Selecionar">✔</th>}<th>#</th><th>Título</th><th>Responsável</th><th>Status</th><th>Prazo</th><th>Motivo</th><th>Observações</th></tr></thead>
              <tbody>
                {lista.map(e => (
                  <tr key={e.id} className={e.id in marcadas ? 'marcada' : ''}>
                    {acoes.length > 0 && <td className="centro-td"><label className="alvo"><input type="checkbox" aria-label={`Selecionar a #${e.id}`} checked={e.id in marcadas} onChange={x => marcar([e], x.target.checked)} /></label></td>}
                    <td>{e.id}</td><td className="titulo-faxina">{e.titulo}</td><td>{e.nome || '—'}</td><td className="prazo">{e.status}</td><td className="prazo">{br(e.prazo) || '—'}</td><td>{e.motivos.join('; ')}</td><td className="obs-faxina">{e.observacoes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {acoes.length > 0 && (
            <div className={`cartao acao-lote ${escolhidas.length ? 'pronta' : ''}`}>
              <h3>Ação para {escolhidas.length} selecionada(s)</h3>
              <Modos rotulo="Ação" valor={acao} aoMudar={setAcao} opcoes={acoes.map(a => [a, a])} />
              <div className="grade-campos c3">
                {acao === 'Concluir' && <CampoData rotulo="Data de conclusão" valor={conclusao} aoMudar={setConclusao} ajuda="Se souber a data real da entrega, use ela: o % no prazo fica mais justo." />}
                {acao === 'Definir novo prazo' && <CampoData rotulo="Novo prazo" valor={prazo} aoMudar={setPrazo} />}
              </div>
              {u.pode('faxina_revisar') && <p className="sutil pequeno">Qualquer ação também tira a marcação de revisão das selecionadas.</p>}
              <Ima><BotaoAcao className="com-icone" disabled={!escolhidas.length || gravando} aoClicar={aplicar}><CheckCheck size={16} /> Aplicar</BotaoAcao></Ima>
            </div>
          )}
        </>
      )}
    </>
  )
}
