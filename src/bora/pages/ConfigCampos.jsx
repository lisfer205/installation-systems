import { useState } from 'react'
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Lock, Pencil, Plus, Save } from 'lucide-react'
import { BotaoIcone, Chave } from '../../comum/ui'
import { useBora } from '../lib/dados'
import { COM_VALOR, DATAS_INICIO, OPERADORES, TIPOS, regrasDoCampo, rotuloCampo, textoDiasFarol } from '../lib/regras'
import { Campo, CampoEscolha, CampoTexto, IconeGravar, Modos } from '../components/Comuns'
import '../visual-criar.css'

const deObjeto = o => Object.entries(o).map(([id, nome]) => ({ id, nome }))

// Os campos próprios de cada categoria (ex.: Mapa): aparecem nos formulários e no Excel exportado
export default function ConfigCampos() {
  const { campos, categorias, gravar, gravando, avisar } = useBora()
  const todas = [...new Set([...campos.filter(c => c.ativo).map(c => c.categoria), ...categorias])]
  const [categoria, setCategoria] = useState(todas[0])
  const [editando, setEditando] = useState(null)           // nulo = a lista; 'novo' ou o id do campo
  const lista = campos.filter(c => c.categoria === categoria)
  const quantos = c => campos.filter(x => x.ativo && x.categoria === c).length
  async function chamar(funcao, args, sucesso) {
    const r = await gravar(funcao, args, sucesso)
    if (r.erro) avisar('erro', r.erro)
  }
  if (editando) {
    return <FormCampo key={editando} categoria={categoria} alvo={lista.find(c => c.id === editando)} outros={lista.filter(c => c.ativo && c.id !== editando)} aoFechar={() => setEditando(null)} />
  }
  return (
    <div className="formulario">
      <p className="sutil pequeno">Cada categoria pode ter campos próprios (ex.: Mapa). Eles aparecem nos formulários das demandas dessa categoria e entram no Excel exportado.</p>
      <CampoEscolha rotulo="Categoria" valor={categoria} aoMudar={setCategoria} obrigatorio opcoes={todas.map(c => ({ id: c, nome: quantos(c) ? `${c} (${quantos(c)} campos)` : c }))} />
      {!lista.length && <p className="nada">{categoria} ainda não tem campos próprios.</p>}
      {lista.map((c, i) => {
        const regras = regrasDoCampo(c, lista)
        return (
          <div key={c.id} className={`cartao campo-config${c.ativo ? '' : ' inativa'}`}>
            <div>
              <b>{c.rotulo}</b> <span className="sutil">· {TIPOS[c.tipo]}{c.sistema && <> · <Lock size={12} className="na-linha" /> usado pela tela Mapas</>}{!c.ativo && ' · arquivado'}</span>
              {c.opcoes.length > 0 && <small>{c.tipo === 'checklist' ? 'Etapas padrão' : 'Opções'}: {c.opcoes.join(', ')}</small>}
              {regras && <small>{regras}</small>}
            </div>
            <span>
              <BotaoIcone icone={ArrowUp} titulo="Subir" disabled={i === 0 || gravando} aoClicar={() => chamar('mover_campo', { p_id: c.id, p_passo: -1 })} />
              <BotaoIcone icone={ArrowDown} titulo="Descer" disabled={i === lista.length - 1 || gravando} aoClicar={() => chamar('mover_campo', { p_id: c.id, p_passo: 1 })} />
              <BotaoIcone icone={Pencil} titulo="Editar" aoClicar={() => setEditando(c.id)} />
              <BotaoIcone icone={c.ativo ? Archive : ArchiveRestore} disabled={c.sistema || gravando}
                titulo={c.sistema ? 'Usado pela tela Mapas: não pode ser arquivado.' : c.ativo ? 'Arquivar (some das telas; os valores continuam guardados)' : 'Reativar'}
                aoClicar={() => chamar('arquivar_campo', { p_id: c.id, p_arquivar: c.ativo }, `${c.rotulo} ${c.ativo ? 'arquivado' : 'reativado'}.`)} />
            </span>
          </div>
        )
      })}
      <button type="button" className="com-icone principal" onClick={() => setEditando('novo')}><Plus size={16} /> Novo campo</button>
    </div>
  )
}

const NOVO = { id: '', rotulo: '', tipo: 'texto', ajuda: '', opcoes: [], condicoes: [], efeito: 'bloquear', obrigatorio: '', protegido: false, farol: null }
const OBRIGATORIO = { '': 'Não é obrigatório', 'Não Iniciada': 'Não Iniciada', 'Em Andamento': 'Em Andamento', 'Em Revisão': 'Em Revisão', 'Concluída': 'Concluída (obrigatório para concluir)' }

function FormCampo({ categoria, alvo, outros, aoFechar }) {
  const { gravar, gravando } = useBora()
  const [c, setC] = useState(alvo ?? NOVO)
  const [opcoes, setOpcoes] = useState(c.opcoes.join('\n'))
  const [erro, setErro] = useState('')
  const mudar = novo => setC(x => ({ ...x, ...novo }))
  const nomes = (ids, prefixo = '') => ids.map(id => ({ id, nome: prefixo + rotuloCampo(id, outros) }))
  const temFarol = c.tipo === 'data' || c.tipo === 'fornecedores'
  const { farol } = c
  const mudarFarol = novo => mudar({ farol: { ...farol, ...novo } })
  const linhas = [...c.condicoes, ...(c.condicoes.length < 3 ? [null] : [])]          // até três, com uma em branco para a próxima
  const mudarCondicao = (n, nova) => mudar({ condicoes: linhas.with(n, nova).filter(Boolean) })

  async function salvar(ev) {
    ev.preventDefault()
    const r = await gravar('salvar_campo', { p: { ...c, categoria, opcoes: c.tipo === 'checklist' || c.tipo === 'lista' ? opcoes.split('\n') : [], farol: temFarol ? farol : null } }, `Campo “${c.rotulo.trim()}” salvo.`)
    if (r.erro) setErro(r.erro); else aoFechar()
  }
  return (
    <form className="cartao formulario troca" onSubmit={salvar}>
      <h3>{alvo ? `Editar “${alvo.rotulo}”` : `Novo campo em ${categoria}`}</h3>
      <div className="grade-campos c2">
        <CampoTexto rotulo="Nome do campo *" valor={c.rotulo} aoMudar={v => mudar({ rotulo: v })} maxLength={60} />
        <CampoEscolha rotulo="Tipo" valor={c.tipo} aoMudar={v => mudar({ tipo: v })} obrigatorio disabled={Boolean(alvo?.sistema)} opcoes={deObjeto(TIPOS)} ajuda="Campos usados pela tela Mapas não mudam de tipo." />
      </div>
      <CampoTexto rotulo="Explicação (aparece no ícone de ajuda)" valor={c.ajuda} aoMudar={v => mudar({ ajuda: v })} maxLength={200} />
      {c.tipo === 'lista' && <CampoTexto rotulo="Opções da lista (uma por linha) *" linhas={7} valor={opcoes} aoMudar={setOpcoes} ajuda="Só estes valores são aceitos. Tirar uma opção não apaga o que já foi preenchido." />}
      {c.tipo === 'checklist' && (
        <CampoTexto rotulo="Etapas padrão (uma por linha, na ordem) *" linhas={7} valor={opcoes} aoMudar={setOpcoes} placeholder={'Levantamento\nCotação\nEqualização\nEnvio'}
          ajuda="Toda demanda nova desta categoria já nasce com estas etapas. O gestor acrescenta, tira ou renomeia em cada demanda. Mudar aqui vale para as demandas criadas depois (e para as antigas que ainda não tiveram as etapas salvas). Uma categoria tem uma lista só." />
      )}

      <div className="bloco-lista">
        <h4>Condições <span className="sutil pequeno">(todas precisam valer)</span></h4>
        {linhas.map((x, n) => {
          const ref = outros.find(o => o.id === x?.campo)
          const valores = ref?.tipo === 'lista' ? ref.opcoes : ref?.tipo === 'sim_nao' ? ['Sim', 'Não'] : null
          const doValor = { rotulo: 'Valor', valor: x?.valor, aoMudar: v => mudarCondicao(n, { ...x, valor: v }) }
          return (
            <div key={n} className="grade-campos c3">
              <CampoEscolha rotulo={`Campo ${n + 1}`} vazio="— nenhuma —" valor={x?.campo} opcoes={nomes([...DATAS_INICIO, ...outros.filter(o => o.tipo !== 'checklist').map(o => o.id)])}
                aoMudar={v => mudarCondicao(n, v ? { campo: v, operador: x?.operador ?? 'preenchido', valor: '' } : null)} />
              {x && <CampoEscolha rotulo="Condição" obrigatorio valor={x.operador} opcoes={deObjeto(OPERADORES)} aoMudar={v => mudarCondicao(n, { ...x, operador: v })} />}
              {x && COM_VALOR.includes(x.operador) && (valores ? <CampoEscolha {...doValor} opcoes={valores} /> : <CampoTexto {...doValor} />)}
            </div>
          )
        })}
        {c.condicoes.length > 0 && (
          <>
            <p className="pequeno">Quando a condição não vale:</p>
            <Modos rotulo="Quando a condição não vale" valor={c.efeito} aoMudar={v => mudar({ efeito: v })} opcoes={[['bloquear', 'Bloquear'], ['esconder', 'Esconder']]} />
            <p className="sutil pequeno">Bloqueado aparece cinza com um aviso. Nos dois casos, o valor é apagado ao salvar.</p>
          </>
        )}
      </div>

      <Campo rotulo="Obrigatório a partir do status" ajuda="Só é cobrado quando o campo está valendo (condições atendidas).">
        <select value={c.obrigatorio ?? ''} onChange={e => mudar({ obrigatorio: e.target.value })}>{deObjeto(OBRIGATORIO).map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
      </Campo>
      <p><Chave ligado={c.protegido} aoMudar={v => mudar({ protegido: v })} rotulo="Protegido: só quem pode alterar o prazo muda direto; os outros sugerem"
        titulo="Para datas que contam no SLA. Quem não pode alterar o prazo vê o campo cinza e pede a mudança em Sugerir demanda → Alterar uma demanda." /></p>
      {temFarol && (
        <div className="bloco-lista">
          <Chave ligado={Boolean(farol)} rotulo="Farol (verde, amarelo e vermelho nos cards)" aoMudar={v => mudar({ farol: v ? alvo?.farol ?? { nome: c.rotulo.slice(0, 20), ate: 'conclusao', amarelo: 5, vermelho: 10 } : null })} />
          {farol && (
            <>
              <div className="grade-campos c2">
                <CampoTexto rotulo="Nome curto do farol *" valor={farol.nome} aoMudar={v => mudarFarol({ nome: v })} maxLength={20} />
                {c.tipo === 'data' ? <CampoEscolha rotulo="Vale até" obrigatorio valor={farol.ate} aoMudar={v => mudarFarol({ ate: v })} opcoes={[{ id: 'conclusao', nome: 'a demanda ser concluída' }, ...nomes([...DATAS_INICIO, ...outros.map(o => o.id)], 'preencher ')]} />
                  : <p className="sutil pequeno">Cada fornecedor solicitado fica verde, amarelo ou vermelho até ser recebido. No card vale o mais atrasado.</p>}
                <CampoTexto rotulo="🟡 Amarelo: dias depois da data (negativo = antes)" type="number" min={-365} max={365} required valor={farol.amarelo} aoMudar={v => mudarFarol({ amarelo: v })} />
                <CampoTexto rotulo="🔴 Vermelho: dias depois da data (negativo = antes)" type="number" min={-365} max={365} required valor={farol.vermelho} aoMudar={v => mudarFarol({ vermelho: v })} />
              </div>
              <p className="sutil pequeno">Amarelo {textoDiasFarol(+farol.amarelo)} e vermelho {textoDiasFarol(+farol.vermelho)} (dias corridos).</p>
            </>
          )}
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        <button className="com-icone principal" disabled={gravando}><IconeGravar icone={Save} gravando={gravando} /> Salvar campo</button>
        <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
      </div>
    </form>
  )
}
