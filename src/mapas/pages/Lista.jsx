import { useRef, useState } from 'react'
import { normalizar } from '../../comum/util'
import { useSistema } from '../../comum/sistema'
import { SITUACOES, Selo, br, corAgora, corSelo, urgencia, useMapas } from '../lib'
import Agora from './Agora'
import Detalhe from './Detalhe'
import SemMapa from './SemMapa'

const ORDENS = { 'Início recomendado': m => m.inicio, Prazo: m => m.prazo, Obra: m => m.obra, Mapa: m => m.mapa }

export default function Lista() {
  const { mapas, obras, hoje, sem_mapa: semMapa } = useMapas()
  const { pode } = useSistema()
  const [situacao, setSituacao] = useState('')
  const [obra, setObra] = useState('')
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState('Início recomendado')
  const [aberto, setAberto] = useState(null)
  const filtros = useRef(null)
  if (!mapas.length) return <><h2>Todos os mapas</h2><p className="cartao">Nenhum mapa ainda. {pode('configurar') ? 'Envie o arquivo do cronograma em Obras e cronograma.' : 'Um gestor precisa enviar o cronograma.'}</p></>

  // tocar numa obra do resumo mostra os pendentes dela; tocar de novo volta a mostrar tudo
  function verObra(id) {
    const tirar = obra === id && situacao === 'Pendente'
    setObra(tirar ? '' : id); setSituacao(tirar ? '' : 'Pendente'); setBusca('')
    if (!tirar && innerWidth <= 700) filtros.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const daObra = mapas.filter(m => (!obra || String(m.obra_id) === obra) && normalizar(`${m.mapa} ${m.obra}`).includes(normalizar(busca)))
  const chave = ORDENS[ordem]
  const lista = daObra.filter(m => !situacao || m.situacao === situacao).sort((a, b) => (chave(a) ?? '9999').localeCompare(chave(b) ?? '9999', 'pt-BR') || a.obra.localeCompare(b.obra, 'pt-BR'))
  return (
    <>
      <h2>Todos os mapas</h2>
      <Agora escolhida={situacao === 'Pendente' ? obra : ''} aoEscolher={verObra} />
      <p className="sutil pequeno">O prazo é a data do serviço no cronograma (linha de base) menos a antecipação. O início recomendado desconta ainda o tempo de elaboração.</p>
      <div className="chips-m" ref={filtros} role="group" aria-label="Situação">
        {['', ...SITUACOES].map(s => (
          <button type="button" key={s} className={s === situacao ? 'ligado' : ''} aria-pressed={s === situacao} onClick={() => setSituacao(s)}>{s || 'Todos'} ({s ? daObra.filter(m => m.situacao === s).length : daObra.length})</button>
        ))}
      </div>
      <div className="linha filtros-m">
        <label>Buscar<input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Mapa ou obra" /></label>
        <label>Obra<select value={obra} onChange={e => setObra(e.target.value)}><option value="">Todas</option>{obras.filter(o => o.ativa).map(o => <option key={o.obra_id} value={o.obra_id}>{o.nome}</option>)}</select></label>
        <label>Ordenar por<select value={ordem} onChange={e => setOrdem(e.target.value)}>{Object.keys(ORDENS).map(o => <option key={o}>{o}</option>)}</select></label>
      </div>
      {semMapa.length > 0 && <SemMapa />}
      <div className="tabela-rolavel">
        <table className="fichas-m">
          <thead><tr><th>Mapa</th><th>Obra</th><th>Início recomendado</th><th>Prazo</th><th>Serviço</th><th>Situação</th><th>Demanda</th></tr></thead>
          <tbody>
            {lista.map(m => {
              const [cor, texto] = urgencia(m, hoje)
              const d = m.demandas.at(-1)
              return (
                <tr key={m.id} className={corAgora(m, hoje)}>
                  <td className="titulo-m"><button type="button" className="link nome-m" onClick={() => setAberto(m.id)}>{m.mapa}</button></td>
                  <td className="larga">{m.obra}</td><td className="data" data-rotulo="Início">{br(m.inicio) || '—'}</td><td className="data" data-rotulo="Prazo">{br(m.prazo) || '—'}</td><td className="data" data-rotulo="Serviço">{br(m.servico) || '—'}</td>
                  <td className="larga"><Selo cor={corSelo(m, hoje)}>{m.situacao}</Selo>{texto && <small className={`urg ${cor}`}>{texto}</small>}</td>
                  <td className={d ? 'larga' : 'vazia'}>{d ? <>#{d.id} {d.responsavel}<small>{d.status}{d.prazo && ` · prazo ${br(d.prazo)}`}{m.demandas.length > 1 && ` · +${m.demandas.length - 1}`}</small></> : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!lista.length && <p className="cartao">Nenhum mapa com esses filtros.</p>}
      {aberto && <Detalhe key={aberto} id={aberto} aoFechar={() => setAberto(null)} />}
    </>
  )
}
