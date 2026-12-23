import { useState } from 'react'
import { Check, ClipboardList, Lock, PackageCheck, Pencil, Plus, Send, Trash2, X } from 'lucide-react'
import { BotaoIcone } from '../../comum/ui'
import { useBora } from '../lib/dados'
import { AVISO_TRAVADO, ICONE_FAROL, ajudaCampo, avisoBloqueio, br, estados, faltando, resumoFornecedores, rotuloObrigatorio, separar, sinalFornecedor, textoCampo } from '../lib/regras'
import { Campo, CampoData, CampoEscolha, CampoTexto, Progresso } from './Comuns'

const Cadeado = ({ texto }) => <small className="cadeado"><Lock size={12} /> {texto}</small>

// Os campos da categoria. As condições (bloquear ou esconder) valem na hora; o valor de um campo que some fica guardado
// enquanto a pessoa edita, e o banco apaga ao salvar. travados = só mudam por sugestão. As etapas ficam em <Etapas>.
export function EditorCampos({ campos, valores, mudar, travados = new Set(), colunas = 2 }) {
  const est = estados(campos, valores)
  const visiveis = campos.filter(c => c.tipo !== 'checklist' && est[c.id] !== 'esconder')
  const props = c => {
    const travado = travados.has(c.id)
    const bloqueado = travado || est[c.id] === 'bloquear'
    return {
      rotulo: c.rotulo, ajuda: ajudaCampo(c), valor: valores[c.id], aoMudar: v => mudar(c.id, v), disabled: bloqueado,
      nota: bloqueado && <Cadeado texto={travado ? AVISO_TRAVADO : avisoBloqueio(c, campos, valores)} />,
    }
  }
  return (
    <>
      <div className={`grade-campos c${colunas}`}>
        {visiveis.filter(c => c.tipo !== 'fornecedores').map(c => {
          const numero = c.tipo === 'numero'
          if (c.multiplo) return <Multiplo key={c.id} numero={numero} {...props(c)} />
          if (c.tipo === 'data') return <CampoData key={c.id} {...props(c)} />
          if (c.tipo === 'lista' || c.tipo === 'sim_nao') return <CampoEscolha key={c.id} {...props(c)} opcoes={c.tipo === 'lista' ? c.opcoes : ['Sim', 'Não']} />
          return <CampoTexto key={c.id} {...props(c)} maxLength={numero ? 40 : 300} inputMode={numero ? 'numeric' : undefined} placeholder={numero ? 'Só números' : undefined} />
        })}
      </div>
      {visiveis.filter(c => c.tipo === 'fornecedores').map(c => <Fornecedores key={c.id} campo={c} {...props(c)} />)}
    </>
  )
}

// vários valores no mesmo campo, guardados como "4521, 4522"
function Multiplo({ rotulo, ajuda, nota, valor, aoMudar, disabled, numero }) {
  const [itens, setItens] = useState(() => [...separar(valor), ...(valor ? [] : [''])])
  const trocar = novos => { setItens(novos); aoMudar(separar(novos.join(',')).join(', ')) }
  return (
    <div>
      {itens.map((v, i) => (
        <div key={i} className="multiplo">
          <Campo rotulo={i ? '' : rotulo} ajuda={ajuda}>
            <input value={v} disabled={disabled} maxLength={numero ? 40 : 300} inputMode={numero ? 'numeric' : undefined} aria-label={i ? `${rotulo} (${i + 1})` : undefined}
              placeholder={i ? `${i + 1}º ${numero ? 'ID' : 'valor'}` : numero ? 'Só números' : undefined} onChange={e => trocar(itens.with(i, e.target.value))} />
          </Campo>
          {i > 0 && !disabled && <BotaoIcone icone={X} titulo="Remover este campo" aoClicar={() => trocar(itens.filter((_, j) => j !== i))} />}
        </div>
      ))}
      {nota}
      {!disabled && <button type="button" className="link com-icone" title="Mais um mapa na mesma demanda (ex.: outra torre)" onClick={() => setItens([...itens, ''])}><Plus size={14} /> Adicionar outro</button>}
    </div>
  )
}

// ---------------------------------------------------------------- fornecedores
export function LinhaFornecedor({ r, farol }) {
  const { hoje } = useBora()
  const sinal = farol && sinalFornecedor(r, farol, hoje)
  const [icone, situacao] = r.recebido ? ['✅', `recebido ${br(r.recebido)}`]
    : r.solicitado ? [sinal ? ICONE_FAROL[sinal.cor] : '⏳', `aguardando, solicitado ${br(r.solicitado)}${sinal ? ` (${sinal.texto.slice('solicitado '.length)})` : ''}`]
      : ['⚪', 'ainda não solicitado']
  return (
    <div className="fornecedor">{icone} <b>{r.fornecedor || '(sem nome)'}</b> <span className="sutil">· {situacao}</span>
      {(r.contato || r.obs) && <small className="sutil">{[r.contato, r.obs].filter(Boolean).join(' · ')}</small>}
    </div>
  )
}

const VAZIO = { fornecedor: '', contato: '', solicitado: '', recebido: '', obs: '' }
function Fornecedores({ campo, rotulo, ajuda, nota, valor, aoMudar, disabled }) {
  const { hoje } = useBora()
  const [lista, setLista] = useState(() => (valor || []).map((r, n) => ({ ...r, n })))
  const [editando, setEditando] = useState([])
  const trocar = nova => { setLista(nova); aoMudar(nova.map(({ n, ...r }) => r)) }
  const mudar = (n, campos) => trocar(lista.map(r => (r.n === n ? { ...r, ...campos } : r)))
  const tirar = n => trocar(lista.filter(r => r.n !== n))
  const adicionar = () => {
    const n = Math.max(-1, ...lista.map(r => r.n)) + 1
    setLista([...lista, { ...VAZIO, n }])
    setEditando([...editando, n])
  }
  const resumo = resumoFornecedores(lista)
  return (
    <div className="bloco-lista">
      <h4 title={ajuda}>{rotulo} {resumo && <span className="sutil">· {resumo}</span>}</h4>
      {nota}
      {!lista.length && <p className="sutil pequeno">Nenhum fornecedor ainda.</p>}
      {lista.map(r => (editando.includes(r.n) && !disabled ? (
        <div key={r.n} className="painel">
          <div className="grade-campos c2">
            <CampoTexto rotulo="Fornecedor" valor={r.fornecedor} aoMudar={v => mudar(r.n, { fornecedor: v })} maxLength={80} autoFocus />
            <CampoTexto rotulo="Contato" valor={r.contato} aoMudar={v => mudar(r.n, { contato: v })} maxLength={200} placeholder="Ex.: Zap (11) 99999-0000 · vendas@fornecedor.com" />
            <CampoData rotulo="Solicitado em" valor={r.solicitado} aoMudar={v => mudar(r.n, { solicitado: v })} />
            <CampoData rotulo="Recebido em" valor={r.recebido} aoMudar={v => mudar(r.n, { recebido: v })} />
          </div>
          <CampoTexto rotulo="Observação" valor={r.obs} aoMudar={v => mudar(r.n, { obs: v })} maxLength={200} />
          <div className="acoes">
            <button type="button" className="secundario mini com-icone" onClick={() => setEditando(editando.filter(n => n !== r.n))}><Check size={15} /> Pronto</button>
            <button type="button" className="link" onClick={() => tirar(r.n)}>Remover</button>
          </div>
        </div>
      ) : (
        <div key={r.n} className="linha-fornecedor">
          <LinhaFornecedor r={r} farol={campo.farol} />
          {!disabled && (
            <span>
              {!r.solicitado ? <BotaoIcone icone={Send} titulo="Solicitado hoje" aoClicar={() => mudar(r.n, { solicitado: hoje })} />
                : !r.recebido && <BotaoIcone icone={PackageCheck} titulo="Recebido hoje" aoClicar={() => mudar(r.n, { recebido: hoje })} />}
              <BotaoIcone icone={Pencil} titulo="Editar" aoClicar={() => setEditando([...editando, r.n])} />
              <BotaoIcone icone={Trash2} titulo="Remover" perigo aoClicar={() => tirar(r.n)} />
            </span>
          )}
        </div>
      )))}
      {!disabled && <button type="button" className="link com-icone" onClick={adicionar}><Plus size={14} /> Adicionar fornecedor</button>}
    </div>
  )
}

// ---------------------------------------------------------------- etapas
// "Editar etapas": uma por linha. Mesma quantidade = renomeia na ordem; senão, casa pelo nome.
export const nomesDeTexto = texto => [...new Set(texto.split('\n').map(x => x.trim()).filter(Boolean))]
function aplicarNomes(texto, atuais) {
  const nomes = nomesDeTexto(texto)
  if (nomes.length === atuais.length) return atuais.map((r, i) => ({ ...r, etapa: nomes[i] }))
  return nomes.map(etapa => atuais.find(r => r.etapa === etapa) ?? { etapa, feito: false })
}

// marcar = pode marcar as feitas; editarLista = pode criar, apagar e renomear
export function Etapas({ etapas, aoMudar, marcar, editarLista }) {
  const [texto, setTexto] = useState(null)     // nulo = lista fechada para edição
  const lista = etapas ?? []
  if (!lista.length && !editarLista) return null
  const pode = marcar || editarLista
  return (
    <div className="bloco-lista">
      <h4>Etapas da demanda <Progresso etapas={lista} /></h4>
      {!lista.length && <p className="sutil pequeno">Nenhuma etapa nesta demanda.</p>}
      {lista.map((r, i) => (
        <label key={i} className="check etapa"><input type="checkbox" checked={r.feito} disabled={!pode} onChange={e => aoMudar(lista.with(i, { ...r, feito: e.target.checked }))} /> {r.etapa}</label>
      ))}
      {editarLista && (texto === null ? (
        <button type="button" className="link" onClick={() => setTexto(lista.map(r => r.etapa).join('\n'))}>{lista.length ? 'Editar etapas' : 'Criar etapas'}</button>
      ) : (
        <div className="painel">
          <CampoTexto rotulo="Uma etapa por linha, na ordem. Vale só para esta demanda; as etapas padrão da categoria não mudam." linhas={6} valor={texto} aoMudar={setTexto} autoFocus />
          <div className="acoes">
            <button type="button" className="mini" onClick={() => { aoMudar(aplicarNomes(texto, lista)); setTexto(null) }}>Aplicar</button>
            <button type="button" className="link" onClick={() => setTexto(null)}>Voltar</button>
          </div>
        </div>
      ))}
      {!pode && <p className="sutil pequeno">Só quem atualiza esta demanda marca as etapas.</p>}
    </div>
  )
}

export const EtapasLeitura = ({ etapas }) => Boolean(etapas?.length) && (
  <div className="bloco-lista">
    <h4>Etapas da demanda <Progresso etapas={etapas} /></h4>
    {etapas.map((r, i) => <div key={i}>{r.feito ? '✅' : '⬜'} {r.etapa}</div>)}
  </div>
)

// ---------------------------------------------------------------- avisos e leitura
export function AvisoFaltando({ campos, valores }) {
  const faltam = faltando(campos, valores, 'Concluída')
  return faltam.length > 0 && <p className="sutil pequeno"><ClipboardList size={14} className="na-linha" /> Para concluir, falta: {faltam.map(rotuloObrigatorio).join(', ')}.</p>
}

export function CamposLeitura({ campos, valores }) {
  const est = estados(campos, valores)
  const com = campos.filter(c => c.tipo !== 'checklist' && est[c.id] === 'ativo' && textoCampo(c, valores[c.id]))
  if (!com.length) return null
  return (
    <div className="bloco-lista">
      <h4>Dados de {valores.categoria}</h4>
      {com.filter(c => c.tipo !== 'fornecedores').map(c => <div key={c.id}><b>{c.rotulo}:</b> {textoCampo(c, valores[c.id])}</div>)}
      {com.filter(c => c.tipo === 'fornecedores').map(c => (
        <div key={c.id}><b>{c.rotulo}</b>{valores[c.id].map((r, i) => <LinhaFornecedor key={i} r={r} farol={c.farol} />)}</div>
      ))}
    </div>
  )
}
