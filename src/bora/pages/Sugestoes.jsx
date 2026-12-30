import { useState } from 'react'
import { Check, ChevronDown, CircleCheckBig, SlidersHorizontal, X } from 'lucide-react'
import { BotaoAcao, BotaoSegurar } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { ROTULOS, brHora, paraQuemCriar, situacaoComIcone } from '../lib/regras'
import { CampoTexto, Confirmar, Etiqueta, Modos } from '../components/Comuns'
import { COR_SUGESTAO, FormProposta, camposDaProposta, useTextos } from '../components/Proposta'
import '../visual-criar.css'

export default function Sugestoes() {
  const { u, sugestoes, meusGrupos } = useBora()
  const [ver, setVer] = useState('pendentes')
  const decide = sugestoes.filter(s => s.decide)
  const pendentes = decide.filter(s => s.situacao === 'Pendente').sort((a, b) => a.criada_em.localeCompare(b.criada_em))
  const decididas = decide.filter(s => s.situacao !== 'Pendente').sort((a, b) => b.decidido_em.localeCompare(a.decidido_em))
  return (
    <>
      <h2>Sugestões</h2>
      <p className="sutil">Aprove como veio, aprove com ajustes ou reprove. Reprovada volta para quem sugeriu.</p>
      {!u.pode('aprovar_sugestoes') && <p className="sutil pequeno">Como líder, você decide as sugestões do seu grupo ({meusGrupos}). As outras ficam com os gestores.</p>}
      <Modos rotulo="Mostrar" valor={ver} aoMudar={setVer} opcoes={[['pendentes', `Pendentes (${pendentes.length})`], ['decididas', `Decididas (${decididas.length})`]]} />
      {ver === 'pendentes'
        ? pendentes.length ? <div key="pendentes" className="cascata">{pendentes.map(s => <Pendente key={`${s.id}-${s.versao}`} s={s} />)}</div> : <p className="nada bom"><CircleCheckBig size={26} /> Nenhuma sugestão esperando decisão.</p>
        : decididas.length ? <div key="decididas" className="cascata">{decididas.slice(0, 50).map(s => <Decidida key={s.id} s={s} />)}</div> : <p className="nada">Nenhuma sugestão decidida ainda.</p>}
    </>
  )
}

const titulo = s => (s.tipo === 'criacao' ? `Nova demanda: ${s.valores.titulo}` : `Alteração na #${s.demanda_id}: ${s.titulo_demanda ?? '(demanda excluída)'}`)

function Pendente({ s }) {
  const { u, porId, responsaveis, nomeDe, carga, limite, gravar, gravando, avisar } = useBora()
  const { rotulo, texto } = useTextos()
  const [ajustando, setAjustando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const criacao = s.tipo === 'criacao'
  const demanda = criacao ? undefined : porId[s.demanda_id]
  const semDemanda = !criacao && !demanda
  const pessoas = u.pode('aprovar_sugestoes') ? responsaveis : paraQuemCriar(u, responsaveis)
  const proposta = s.valores
  const campos = camposDaProposta(proposta)
  // mudou na demanda depois da sugestão
  const mudou = k => demanda && k !== 'cancelar' && k in s.valores_antes && JSON.stringify(demanda[k] ?? '') !== JSON.stringify(s.valores_antes[k])
  const conflito = campos.some(mudou)
  const falta = criacao ? ['responsavel', 'prioridade', 'data_inicio_prevista'].filter(k => !proposta[k]).map(k => ROTULOS[k]) : []
  const novo = proposta.responsavel
  const sobrecarga = novo && novo !== demanda?.responsavel && carga(novo) + 1 > limite

  async function decidir(funcao, args, sucesso) {
    const r = await gravar(funcao, { p_id: s.id, p_versao: s.versao, ...args }, sucesso)
    if (r.conflito) avisar('erro', r.erro)
    return r.conflito ? undefined : r.erro
  }
  const aprovar = (extra = {}) => decidir('aprovar_sugestao', { p_confirmar_conflito: confirmar, ...extra }, `Sugestão #${s.id} aprovada.`)
  async function aprovarDireto() {
    const problema = await aprovar() ?? ''
    setErro(problema)
    return !problema
  }
  // ajustes de uma demanda nova: já vem com quem sugeriu como responsável e prioridade média
  const inicial = criacao ? { responsavel: pessoas.some(p => p.id === s.autor) ? s.autor : '', prioridade: 'Média', ...proposta } : proposta
  return (
    <section className="cartao sugestao cor-amarelo">
      <h4>#{s.id} · {titulo(s)} <Etiqueta texto={criacao ? 'Nova demanda' : 'Alteração'} cor="azul" /></h4>
      <p className="sutil pequeno">Sugerida por {s.autor_nome} em {brHora(s.criada_em)}{demanda && ` · responsável atual: ${nomeDe(demanda.responsavel) || '—'} · ${situacaoComIcone(demanda)}`}</p>
      {s.motivo && <p className="quebra"><b>Motivo:</b> {s.motivo}</p>}
      {semDemanda && <p className="erro">A demanda desta sugestão foi excluída. Reprove a sugestão.</p>}
      {demanda && (
        <div className="tabela-rolavel">
          <table>
            <thead><tr><th>Campo</th><th>Atual</th><th>Proposto</th></tr></thead>
            <tbody>
              {campos.map(k => (
                <tr key={k}>
                  <td>{rotulo(k)}</td>
                  <td>{k !== 'cancelar' && texto(k, demanda[k])}{mudou(k) && ` ⚠️ era ${texto(k, s.valores_antes[k])} quando foi sugerida`}</td>
                  <td><mark>{texto(k, proposta[k])}</mark></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {criacao && <div className="dados-sugestao">{campos.map(k => <div key={k} className="quebra"><b>{rotulo(k)}:</b> {texto(k, proposta[k], proposta)}</div>)}</div>}
      {conflito && (
        <>
          <p className="aviso">A demanda mudou depois da sugestão nos campos marcados com ⚠️. Confira antes de aplicar.</p>
          <label className="check" title="Os valores propostos substituem os de agora."><input type="checkbox" checked={confirmar} onChange={e => setConfirmar(e.target.checked)} /> Aplicar mesmo assim</label>
        </>
      )}
      {sobrecarga && <p className="aviso">{nomeDe(novo)} já tem {carga(novo)} demandas abertas (acima do limite).</p>}
      {falta.length > 0 && <p className="sutil pequeno">Falta: {falta.join(', ')}. Use Aprovar com ajustes.</p>}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes espaco quebra-linha decisao">
        <BotaoAcao className="aprovar" disabled={gravando || falta.length > 0 || semDemanda} aoClicar={aprovarDireto}><Check size={15} /> Aprovar</BotaoAcao>
        <button type="button" className="secundario mini com-icone" disabled={semDemanda} aria-expanded={ajustando} onClick={() => setAjustando(!ajustando)}><SlidersHorizontal size={15} /> Aprovar com ajustes</button>
        <Confirmar rotulo="Reprovar" icone={X} className="perigo mini">
          <CampoTexto rotulo="Motivo da reprovação *" linhas={3} maxLength={300} valor={motivo} aoMudar={setMotivo} ajuda="Volta para quem sugeriu, que pode corrigir e reenviar." />
          <BotaoSegurar className="perigo-cheio mini" disabled={gravando} aoConfirmar={async () => setErro(await decidir('reprovar_sugestao', { p_motivo: motivo }, `Sugestão #${s.id} reprovada.`) ?? '')}><X size={15} /> Segure para reprovar</BotaoSegurar>
        </Confirmar>
      </div>
      {ajustando && <FormProposta ajustes tipo={s.tipo} inicial={inicial} demanda={demanda} pessoas={pessoas} botao="Confirmar aprovação" aoEnviar={(p_ajustes, p_comentario) => aprovar({ p_ajustes, p_comentario })} />}
    </section>
  )
}

function Decidida({ s }) {
  return (
    <section className={`cartao sugestao cor-${COR_SUGESTAO[s.situacao] ?? 'cinza'}`}>
      <h4>#{s.id} · {titulo(s)} <Etiqueta texto={s.situacao} cor={COR_SUGESTAO[s.situacao]} /></h4>
      <p className="sutil pequeno">Sugerida por {s.autor_nome} · decidida por {s.decidido_por} em {brHora(s.decidido_em).slice(0, 10)}{s.tipo === 'criacao' && s.demanda_id && s.situacao !== 'Reprovada' && ` · virou a demanda #${s.demanda_id}`}</p>
      {s.comentario && <p className="quebra"><b>Comentário:</b> {s.comentario}</p>}
      <details className="dobra linha-tempo"><summary>Linha do tempo <ChevronDown size={16} className="seta" /></summary><pre className="registro">{s.registro}</pre></details>
    </section>
  )
}
