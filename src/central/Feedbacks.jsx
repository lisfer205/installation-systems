import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase, msgErro } from '../comum/supabase'
import { useAuth } from '../comum/auth'
import { dataHora } from '../comum/util'
import { BotaoIcone, Janela } from '../comum/ui'
import EnviarFeedback, { EscolhaTipo, TIPOS_FEEDBACK } from '../comum/EnviarFeedback'
import { BotaoAcao, BotaoSegurar, Carregando, Ima } from '../comum/efeitos'
import './visual-adm.css'

const SITUACOES = { novo: 'Novo', em_analise: 'Em análise', feito: 'Feito', nao_vai_ser_feito: 'Não vai ser feito' }
const FILTROS = { abertos: ['novo', 'em_analise'], resolvidos: ['feito', 'nao_vai_ser_feito'], todos: Object.keys(SITUACOES) }

// Todos enviam e acompanham os próprios. O gestor vê e responde os de todos (o banco filtra).
export default function Feedbacks() {
  const { gestor } = useAuth()
  const [filtro, setFiltro] = useState('abertos')
  const [lista, setLista] = useState(null)
  const [enviar, setEnviar] = useState(false)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('feedbacks').select('*, pessoas!feedbacks_pessoa_id_fkey(nome), sistemas(nome)').order('criado_em', { ascending: false }).limit(500)
    error ? setErro(msgErro(error)) : setLista(data)
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const visiveis = lista?.filter(f => FILTROS[filtro].includes(f.status)) ?? []
  return (
    <div className="tela-adm">
      <div className="titulo-linha">
        <h2>Feedbacks</h2>
        <Ima><button className="com-icone" onClick={() => setEnviar(true)}><Plus size={17} /> Enviar feedback</button></Ima>
      </div>
      <p className="sutil pequeno">{gestor ? 'Problemas e ideias de todos, em todos os sistemas. Quem enviou vê a sua resposta.' : 'Conte um problema ou uma ideia e acompanhe a resposta aqui.'}</p>
      {erro && <p className="erro">{erro}</p>}
      {!lista ? !erro && <Carregando altura={130} /> : (
        <>
          <div className="chips filtros">
            {[['abertos', 'Abertos'], ['resolvidos', 'Resolvidos'], ['todos', 'Todos']].map(([k, nome]) => (
              <button type="button" key={k} aria-pressed={filtro === k} className={`chip ${filtro === k ? 'ligado' : ''}`} onClick={() => setFiltro(k)}>{nome} ({lista.filter(f => FILTROS[k].includes(f.status)).length})</button>
            ))}
          </div>
          {visiveis.map(f => <Item key={f.id} f={f} responde={gestor} aoMudar={carregar} />)}
          {!visiveis.length && <div className="cartao vazio"><p className="sutil">{filtro === 'abertos' ? 'Nenhum feedback aberto.' : 'Nada por aqui.'}</p></div>}
        </>
      )}
      {enviar && <EnviarFeedback aoFechar={() => setEnviar(false)} aoEnviar={carregar} />}
    </div>
  )
}

function Item({ f, responde, aoMudar }) {
  const { gestor } = useAuth()
  const [editando, setEditando] = useState(null)   // { tipo, texto }
  const [excluindo, setExcluindo] = useState(false)
  const [status, setStatus] = useState(f.status)
  const [resposta, setResposta] = useState(f.resposta ?? '')
  const [imagem, setImagem] = useState(null)
  const [erro, setErro] = useState('')
  const { nome, icone: Icone } = TIPOS_FEEDBACK[f.tipo]

  useEffect(() => {
    if (f.anexo) supabase.storage.from('central-feedback').createSignedUrl(f.anexo, 3600).then(({ data }) => setImagem(data?.signedUrl ?? null))
  }, [f.anexo])

  async function gravar(campos) {
    const { error } = await supabase.from('feedbacks').update(campos).eq('id', f.id)
    if (error) { setErro(msgErro(error)); return false }
    setErro(''); await aoMudar(); return true
  }
  async function salvarTexto() {
    if (!editando.texto.trim()) { setErro('O texto não pode ficar vazio.'); return false }
    if (!await gravar({ tipo: editando.tipo, texto: editando.texto.trim() })) return false
    setEditando(null)
  }
  async function excluir() {
    setExcluindo(false)
    if (f.anexo) {
      const { error } = await supabase.storage.from('central-feedback').remove([f.anexo])
      if (error) return setErro(`Não consegui apagar a imagem: ${msgErro(error)}`)
    }
    const { error } = await supabase.from('feedbacks').delete().eq('id', f.id)
    error ? setErro(msgErro(error)) : aoMudar()
  }
  return (
    <div className="cartao feedback">
      <div className="lanc-topo">
        <b className={`com-icone fb-tipo ${f.tipo}`}><Icone size={17} /> {nome}</b>
        <span className="sutil pequeno">{f.sistemas?.nome ?? 'Site principal'} · {f.pessoas?.nome} · {dataHora(f.criado_em)}</span>
        <span className={`status fb-${f.status}`}>{SITUACOES[f.status]}</span>
        {gestor && !editando && (
          <>
            <BotaoIcone icone={Pencil} titulo="Editar feedback" aoClicar={() => setEditando({ tipo: f.tipo, texto: f.texto })} tamanho={16} />
            <BotaoIcone icone={Trash2} titulo="Excluir feedback" perigo aoClicar={() => setExcluindo(true)} tamanho={16} />
          </>
        )}
      </div>
      {editando ? (
        <div className="painel">
          <EscolhaTipo tipo={editando.tipo} aoMudar={tipo => setEditando({ ...editando, tipo })} />
          <textarea className="espaco" rows={4} maxLength={4000} value={editando.texto} aria-label="Texto do feedback" onChange={e => setEditando({ ...editando, texto: e.target.value })} />
          <div className="acoes">
            <BotaoAcao className="mini" aoClicar={salvarTexto}>Salvar</BotaoAcao>
            <button type="button" className="mini secundario" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </div>
      ) : <p className="texto-feedback">{f.texto}</p>}
      {imagem && <a href={imagem} target="_blank" rel="noreferrer"><img className="anexo-feedback" src={imagem} alt="Imagem anexada" /></a>}
      {!responde && f.resposta && <p className="resposta"><b>Resposta:</b> {f.resposta}</p>}
      {responde && (
        <>
          <p className="pequeno sutil">Tela {f.tela} · {f.dispositivo} · versão {f.versao}</p>
          <div className="linha responder">
            <label>Situação
              <select value={status} onChange={e => setStatus(e.target.value)}>{Object.entries(SITUACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="larga">Resposta (quem enviou vê)<input value={resposta} onChange={e => setResposta(e.target.value)} placeholder="Ex.: corrigido na versão de hoje" /></label>
            <BotaoAcao disabled={status === f.status && resposta === (f.resposta ?? '')} aoClicar={() => gravar({ status, resposta: resposta.trim() || null })}>Salvar</BotaoAcao>
          </div>
        </>
      )}
      {erro && <p className="erro">{erro}</p>}
      {excluindo && (
        <Janela titulo={`Excluir este feedback de ${f.pessoas?.nome ?? 'alguém'}?`} aoFechar={() => setExcluindo(false)}>
          <p>{f.anexo && 'A imagem também é apagada. '}Não dá para desfazer.</p>
          <div className="acoes">
            <BotaoSegurar className="perigo-cheio" aoConfirmar={excluir}><Trash2 size={17} /> Segure para excluir</BotaoSegurar>
            <button type="button" className="secundario" onClick={() => setExcluindo(false)}>Cancelar</button>
          </div>
        </Janela>
      )}
    </div>
  )
}
