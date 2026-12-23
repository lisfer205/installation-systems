import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Check, Undo2 } from 'lucide-react'
import { BotaoAcao } from '../../comum/efeitos'
import { Janela } from '../../comum/ui'
import { useAuth } from '../../comum/auth'
import { useSistema } from '../../comum/sistema'
import { Selo, corAgora, corSelo, br, urgencia, useMapas } from '../lib'

export default function Detalhe({ id, aoFechar }) {
  const { mapas, hoje, gravar, historico } = useMapas()
  const { pode } = useSistema()
  const { acessos } = useAuth()
  const m = mapas.find(x => x.id === id)
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(m?.data_manual ?? '')
  const [erro, setErro] = useState('')
  const [linhas, setLinhas] = useState([])
  useEffect(() => { historico(id).then(({ data }) => setLinhas(data ?? [])) }, [id, m, historico])
  if (!m) return null
  const [, texto] = urgencia(m, hoje)
  const agora = corAgora(m, hoje)
  const fazer = async (f, args) => { const { erro } = await gravar(f, args); setErro(erro ?? ''); if (!erro) setMotivo(''); return !erro }
  const decidir = d => fazer('decidir', { p_mapas: [id], p_decisao: d, p_motivo: motivo })
  return (
    <Janela titulo={m.mapa} aoFechar={aoFechar} largura={720}>
      <p className="resumo-m"><b>{m.obra}</b> <Selo cor={corSelo(m, hoje)}>{m.situacao}</Selo> {texto && <span className={`urg ${agora}`}>{texto}</span>}</p>
      {erro && <p className="erro">{erro}</p>}
      <div className="datas-m">
        <div className={agora === 'amarelo' ? agora : ''}><small>Início recomendado</small><b>{br(m.inicio) || '—'}</b></div>
        <div className={agora === 'vermelho' ? agora : ''}><small>Prazo</small><b>{br(m.prazo) || '—'}</b></div>
        <div><small>Serviço na obra</small><b>{br(m.servico) || '—'}</b></div>
      </div>
      <p className="sutil pequeno">Antecipação de {m.antecipacao} dias e elaboração de {m.elaboracao} dias. {m.tarefa ? `Atividade no cronograma: ${m.tarefa}.` : 'Sem atividade ligada no cronograma.'} {m.cronograma && `Leitura: ${m.cronograma}.`} {m.observacao}</p>
      {m.decisao && <p className="pequeno">{m.decidido_por} marcou como {{ nao_se_aplica: '“não se aplica”', concluido: '“já concluído”', aplica: '“precisa ser feito”' }[m.decisao]}{m.motivo && `: ${m.motivo}`}.</p>}

      <h4>Demandas no Bora Instal</h4>
      {!m.demandas.length ? <p className="sutil">Nenhuma.{acessos.some(a => a.sistema_id === 'bora') && pode('decidir') && m.situacao === 'Pendente' && <> <Link className="botao-m" to="/bora/iniciar">Criar em Mapas a iniciar</Link></>}</p> : m.demandas.map(d => (
        <div key={d.id} className="demanda-m">
          <b>#{d.id} {d.titulo}</b>
          <small>{[d.status, d.responsavel, d.tipo, d.inicio && `iniciada em ${br(d.inicio)}`, d.prazo && `prazo ${br(d.prazo)}`, d.aprovacao && `aprovação ${br(d.aprovacao)}`, d.conclusao && `concluída em ${br(d.conclusao)}`,
            [d.plataforma, d.frequenza && `#${d.frequenza}`].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</small>
        </div>
      ))}

      {pode('decidir') && (
        <>
          <h4>Decisão</h4>
          <label>Motivo (opcional)<input value={motivo} maxLength={500} onChange={e => setMotivo(e.target.value)} /></label>
          <div className="linha-form decisoes-m">
            {m.decisao !== 'nao_se_aplica' && <BotaoAcao className="secundario" aoClicar={() => decidir('nao_se_aplica')}><Ban size={16} /> Não se aplica</BotaoAcao>}
            {m.decisao !== 'concluido' && <BotaoAcao className="secundario" aoClicar={() => decidir('concluido')}><Check size={16} /> Já concluído</BotaoAcao>}
            {m.decisao ? <BotaoAcao key="desfazer" className="secundario" aoClicar={() => decidir('')}><Undo2 size={16} /> Desfazer</BotaoAcao>
              : m.situacao === 'Não se aplica' && <BotaoAcao key="aplica" className="secundario" aoClicar={() => decidir('aplica')}>Precisa ser feito</BotaoAcao>}
          </div>
        </>
      )}
      {pode('editar') && (
        <>
          <h4>Corrigir a data do serviço</h4>
          <p className="sutil pequeno">Use quando o cronograma ligou o mapa à atividade errada. Vazio = data do cronograma ({br(m.data_servico) || 'nenhuma'}).</p>
          <div className="linha-form">
            <input type="date" aria-label="Data do serviço" value={data} onChange={e => setData(e.target.value)} />
            <BotaoAcao className="secundario" disabled={data === (m.data_manual ?? '')} aoClicar={() => fazer('corrigir_data', { p_mapa: id, p_data: data || null })}>Salvar data</BotaoAcao>
          </div>
        </>
      )}
      {linhas.length > 0 && (
        <details><summary>Histórico ({linhas.length})</summary>
          {linhas.map((h, i) => <p key={i} className="pequeno">{new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {h.quem} · {h.campo}: {h.antes || '—'} → {h.depois || '—'}</p>)}
        </details>
      )}
    </Janela>
  )
}
