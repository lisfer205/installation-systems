import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Lightbulb, Pencil, Trash2, X } from 'lucide-react'
import { BotaoSegurar } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { brHora, podeSugerirEdicao } from '../lib/regras'
import { CampoEscolha, CardDemanda, Confirmar, Etiqueta, Modos } from '../components/Comuns'
import { COR_SUGESTAO, FormProposta, camposDaProposta, useTextos } from '../components/Proposta'
import { rotuloDemanda } from './Nova'
import '../visual-criar.css'

export default function Sugerir() {
  const { u, sugestoes, responsaveis, gravar, avisar } = useBora()
  const [parametros] = useSearchParams()
  const vindoDe = parametros.get('demanda') ?? ''         // botão "Pedir mudança" de Minhas demandas
  const podeEditar = u.podeAlgum('sugerir_edicao_proprias', 'sugerir_edicao_outras')
  const minhas = sugestoes.filter(s => s.autor === u.id).sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em))
  const modos = [
    ...(u.pode('sugerir_criacao') ? [['nova', 'Nova demanda']] : []),
    ...(podeEditar ? [['alterar', 'Alterar uma demanda']] : []),
    ['minhas', minhas.length ? `Minhas sugestões (${minhas.length})` : 'Minhas sugestões'],
  ]
  const [modo, setModo] = useState(vindoDe && podeEditar ? 'alterar' : modos[0][0])
  const [editando, setEditando] = useState(null)
  const [rodada, setRodada] = useState(0)        // muda a cada envio, para limpar os formulários
  const devolvidas = minhas.filter(s => s.situacao === 'Reprovada').length

  // devolve a mensagem de erro, se houver; em sucesso limpa os formulários
  async function enviar(funcao, args, sucesso) {
    const r = await gravar(funcao, args, sucesso)
    if (r.conflito) { avisar('erro', r.erro); setEditando(null); return }
    if (r.erro) return r.erro
    setEditando(null)
    setRodada(n => n + 1)
  }
  const emEdicao = editando && minhas.find(s => s.id === editando)
  return (
    <>
      <h2>Sugerir demanda</h2>
      <p className="sutil">Sugira uma demanda nova ou uma alteração. O gestor aprova, ajusta ou reprova.</p>
      {emEdicao ? <EditarSugestao key={emEdicao.versao} s={emEdicao} enviar={enviar} aoSair={() => setEditando(null)} /> : (
        <>
          <Modos rotulo="O que você quer fazer?" valor={modo} aoMudar={setModo} opcoes={modos} />
          {devolvidas > 0 && modo !== 'minhas' && <p className="aviso">{devolvidas} sugestão(ões) sua(s) foi(ram) reprovada(s). Veja o motivo em “Minhas sugestões”.</p>}
          {modo === 'nova' && <div className="troca"><FormProposta key={rodada} tipo="criacao" pessoas={responsaveis} botao="Enviar sugestão" aoEnviar={p => enviar('sugerir_criacao', { p }, 'Sugestão enviada para o gestor.')} /></div>}
          {modo === 'alterar' && <div className="troca"><Alterar key={rodada} inicial={rodada ? '' : vindoDe} enviar={enviar} /></div>}
          {modo === 'minhas' && (minhas.length ? <div className="cascata">{minhas.map(s => <MinhaSugestao key={s.id} s={s} aoEditar={() => setEditando(s.id)} />)}</div> : <p className="nada"><Lightbulb size={26} /> Você ainda não fez nenhuma sugestão.</p>)}
        </>
      )}
    </>
  )
}

function Alterar({ inicial, enviar }) {
  const { u, demandas, porId, nomeDe, responsaveis } = useBora()
  const elegiveis = demandas.filter(e => podeSugerirEdicao(u, e)).sort((a, b) => (b.responsavel === u.id) - (a.responsavel === u.id) || b.id - a.id)
  const [id, setId] = useState(elegiveis.some(e => String(e.id) === inicial) ? inicial : '')
  if (!elegiveis.length) return <p className="nada">Não há demandas abertas em que você possa sugerir alterações.</p>
  const e = porId[id]
  return (
    <>
      <div className="cartao"><CampoEscolha rotulo="Demanda" valor={id} aoMudar={setId} vazio="Escolha a demanda" opcoes={elegiveis.map(x => ({ id: String(x.id), nome: rotuloDemanda(x, nomeDe) }))} /></div>
      {e && <CardDemanda e={e} />}
      {e?.pendente && <p className="aviso">Esta demanda já tem uma sugestão pendente (#{e.pendente.id}, de {e.pendente.autor}). Espere o gestor decidir antes de sugerir outra.</p>}
      {e && !e.pendente && (
        <FormProposta key={`${e.id}-${e.versao}`} tipo="edicao" demanda={e} pessoas={responsaveis} botao="Enviar sugestão"
          aoEnviar={(p, p_motivo) => enviar('sugerir_edicao', { p_demanda: e.id, p, p_motivo }, `Sugestão de alteração da #${e.id} enviada para o gestor.`)} />
      )}
    </>
  )
}

function EditarSugestao({ s, enviar, aoSair }) {
  const { porId, responsaveis } = useBora()
  const demanda = porId[s.demanda_id]
  const reprovada = s.situacao === 'Reprovada'
  return (
    <>
      <h3>Editar a sugestão #{s.id}</h3>
      {reprovada && <p className="aviso">Reprovada por {s.decidido_por}: {s.comentario}</p>}
      {s.tipo === 'edicao' && !demanda ? <p className="erro">A demanda desta sugestão foi excluída ou não está mais com você. Você pode excluir a sugestão.</p> : (
        <>
          {s.tipo === 'edicao' && <p><b>#{demanda.id} · {demanda.titulo}</b></p>}
          <FormProposta tipo={s.tipo} inicial={s.valores} demanda={s.tipo === 'edicao' ? demanda : undefined} motivoInicial={s.motivo} pessoas={responsaveis} botao={reprovada ? 'Salvar e reenviar' : 'Salvar alterações'}
            aoEnviar={(p, p_motivo) => enviar('editar_sugestao', { p_id: s.id, p, p_motivo, p_versao: s.versao }, `Sugestão #${s.id} salva.`)} />
        </>
      )}
      <button type="button" className="link com-icone sair-edicao" onClick={aoSair}><X size={15} /> Cancelar edição</button>
    </>
  )
}

function MinhaSugestao({ s, aoEditar }) {
  const { porId, gravar, gravando, avisar } = useBora()
  const { rotulo, texto } = useTextos()
  const reprovada = s.situacao === 'Reprovada'
  const demanda = porId[s.demanda_id]
  // enquanto está pendente, compara com a demanda de agora; depois, com a de quando foi sugerida
  const antes = k => (s.situacao === 'Pendente' && demanda ? demanda[k] : s.valores_antes[k])
  const linhas = valores => camposDaProposta(valores).map(k => (
    <div key={k} className="quebra"><b>{rotulo(k)}:</b> {s.tipo === 'edicao' && k !== 'cancelar' ? <>{texto(k, antes(k))} → <mark>{texto(k, valores[k])}</mark></> : texto(k, valores[k], valores)}</div>
  ))
  async function excluir() {
    const r = await gravar('excluir_sugestao', { p_id: s.id, p_versao: s.versao }, `Sugestão #${s.id} excluída.`)
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <section className={`cartao sugestao cor-${COR_SUGESTAO[s.situacao] ?? 'cinza'}`}>
      <h4>#{s.id} · {s.tipo === 'criacao' ? `Nova demanda: ${s.valores.titulo}` : `Alteração na #${s.demanda_id}: ${s.titulo_demanda ?? '(excluída)'}`} <Etiqueta texto={s.situacao} cor={COR_SUGESTAO[s.situacao]} /></h4>
      <p className="sutil pequeno">Enviada em {brHora(s.criada_em)}</p>
      <div className="dados-sugestao">{linhas(s.valores)}</div>
      {s.motivo && <p className="quebra"><b>Motivo:</b> {s.motivo}</p>}
      {reprovada && <p className="erro quebra">Reprovada por {s.decidido_por}: {s.comentario}</p>}
      {s.situacao.startsWith('Aprovada') && <p className="ok quebra">{s.situacao} por {s.decidido_por} em {brHora(s.decidido_em).slice(0, 10)}{s.comentario && `: ${s.comentario}`}</p>}
      {s.situacao === 'Aprovada com ajustes' && s.valores_aplicados && <><b>Como ficou:</b><div className="dados-sugestao">{camposDaProposta(s.valores_aplicados).map(k => <div key={k} className="quebra"><b>{rotulo(k)}:</b> {texto(k, s.valores_aplicados[k], s.valores_aplicados)}</div>)}</div></>}
      {(reprovada || s.situacao === 'Pendente') && (
        <div className="acoes espaco quebra-linha decisao">
          <button type="button" className="secundario mini com-icone" onClick={aoEditar}><Pencil size={15} /> {reprovada ? 'Corrigir e reenviar' : 'Editar'}</button>
          <Confirmar rotulo="Excluir" icone={Trash2} className="perigo mini">
            <p>Excluir a sugestão <b>#{s.id}</b>?</p>
            <BotaoSegurar className="perigo-cheio mini" disabled={gravando} aoConfirmar={excluir}><Trash2 size={15} /> Segure para excluir</BotaoSegurar>
          </Confirmar>
        </div>
      )}
    </section>
  )
}
