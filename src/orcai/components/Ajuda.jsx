import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpenText, Pencil } from 'lucide-react'
import { supabase, msgErro } from '../lib/supabase'
import { useSistema } from '../../comum/sistema'
import { BotaoIcone, Janela } from '../../comum/ui'
import { BotaoAcao, Carregando } from '../../comum/efeitos'

// Botão do "manual" de cada apropriação: o que entra, em que locais, o que vai em outra.
// O texto é da lista padrão (vale para todas as obras). Todos leem; só o gestor edita.
export function BotaoAjuda({ apr, usuarios }) {
  const [aberta, setAberta] = useState(false)
  return (
    <>
      <BotaoIcone icone={BookOpenText} titulo="O que entra nesta apropriação" aoClicar={() => setAberta(true)} tamanho={17} className="botao-ajuda" />
      {/* fora do título, para o texto não herdar o negrito dele */}
      {aberta && createPortal(<div className="orcai"><JanelaAjuda apr={apr} usuarios={usuarios} aoFechar={() => setAberta(false)} /></div>, document.body)}
    </>
  )
}

function JanelaAjuda({ apr, usuarios, aoFechar }) {
  const { gestor } = useSistema()
  const [dado, setDado] = useState(null)        // { ajuda, ajuda_em, ajuda_por }
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!apr.padrao_id) return setDado({})
    supabase.from('apropriacoes_padrao').select('ajuda,ajuda_em,ajuda_por').eq('id', apr.padrao_id).single()
      .then(({ data, error }) => { if (error) setErro(msgErro(error)); setDado(data ?? {}) })
  }, [apr.padrao_id])

  const mudou = editando && texto.trim() !== (dado?.ajuda ?? '').trim()
  const fechar = useCallback(() => {
    if (mudou && !confirm('Sair sem salvar o texto?')) return
    aoFechar()
  }, [mudou, aoFechar])

  async function salvar() {
    setSalvando(true); setErro('')
    const { error } = await supabase.rpc('salvar_ajuda', { p_padrao: apr.padrao_id, p_texto: texto })
    if (error) { setSalvando(false); setErro(msgErro(error)); return false }
    // recarrega para mostrar o texto, quem e quando, como o banco gravou
    const r = await supabase.from('apropriacoes_padrao').select('ajuda,ajuda_em,ajuda_por').eq('id', apr.padrao_id).single()
    setSalvando(false)
    setDado(r.error ? { ajuda: texto.trim() || null } : r.data)
    setEditando(false)
  }

  const quem = dado?.ajuda_por && usuarios.find(u => u.id === dado.ajuda_por)?.nome
  return (
    <Janela titulo={`${apr.numero} ${apr.nome}`} aoFechar={fechar} largura={680}>
      <div className="ajuda-apr">
        {!dado ? <Carregando altura={42} />
          : !apr.padrao_id ? <p className="sutil">Esta apropriação foi criada só nesta obra e não está na lista padrão, por isso não tem explicação.</p>
          : editando ? (
            <>
              <p className="sutil pequeno">Uma linha terminando em <b>:</b> vira título. Linha começando com <b>-</b> vira item da lista. Vale para todas as obras.</p>
              <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={18} autoFocus aria-label="Texto da ajuda" />
              {erro && <p className="erro">{erro}</p>}
              <div className="acoes">
                <BotaoAcao aoClicar={salvar} disabled={!mudou}>Salvar</BotaoAcao>
                <button type="button" className="secundario" onClick={() => { setEditando(false); setErro('') }} disabled={salvando}>Cancelar</button>
              </div>
            </>
          ) : (
            <>
              {dado.ajuda ? <TextoAjuda texto={dado.ajuda} /> : <p className="sutil">Ainda não há explicação para esta apropriação.{gestor && ' Toque em Editar para escrever.'}</p>}
              {erro && <p className="erro">{erro}</p>}
              <div className="ajuda-rodape">
                <span className="sutil pequeno">{dado.ajuda_em ? `Atualizado em ${new Date(dado.ajuda_em).toLocaleDateString('pt-BR')}${quem ? ` por ${quem}` : ''}` : ''}</span>
                {gestor && <button type="button" className="secundario com-icone" onClick={() => { setTexto(dado.ajuda ?? ''); setEditando(true) }}><Pencil size={15} /> Editar</button>}
              </div>
            </>
          )}
      </div>
    </Janela>
  )
}

// Texto simples: "Título:" numa linha vira título; "- item" vira lista.
function TextoAjuda({ texto }) {
  const blocos = []
  for (const linha of texto.split('\n')) {
    const l = linha.trim()
    if (!l) continue
    if (/^[-•]\s*/.test(l)) {
      const item = l.replace(/^[-•]\s*/, '')
      const ultimo = blocos.at(-1)
      if (ultimo?.tipo === 'lista') ultimo.itens.push(item)
      else blocos.push({ tipo: 'lista', itens: [item] })
    } else if (l.endsWith(':') && l.length <= 70) blocos.push({ tipo: 'titulo', texto: l.slice(0, -1) })
    else blocos.push({ tipo: 'p', texto: l })
  }
  return blocos.map((b, i) => b.tipo === 'titulo' ? <h4 key={i}>{b.texto}</h4>
    : b.tipo === 'lista' ? <ul key={i}>{b.itens.map((x, j) => <li key={j}>{x}</li>)}</ul>
    : <p key={i}>{b.texto}</p>)
}
