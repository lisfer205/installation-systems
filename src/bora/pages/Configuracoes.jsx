import { useState } from 'react'
import { Download, Save, Trash2, TriangleAlert, UsersRound } from 'lucide-react'
import { msgErro } from '../../comum/supabase'
import { area, useBora } from '../lib/dados'
import { baixarPlanilha } from '../lib/planilha'
import { CampoTexto, Confirmar, IconeGravar, Modos } from '../components/Comuns'
import { Filtro } from '../components/Filtros'
import { BotaoSegurar } from '../../comum/efeitos'
import ConfigCampos from './ConfigCampos'
import '../visual-criar.css'

const ABAS = [['Categorias', 'config_listas', Categorias], ['Campos das categorias', 'config_campos', ConfigCampos], ['Parâmetros', 'config_parametros', Parametros], ['Grupos', 'gerenciar_permissoes', Grupos],
  ['Cópia dos dados', 'gerenciar_permissoes', Copia]]

export default function Configuracoes() {
  const { u } = useBora()
  const abas = ABAS.filter(([, p]) => u.pode(p))
  const [aba, setAba] = useState(abas[0][0])
  const Tela = abas.find(([nome]) => nome === aba)[2]
  return (
    <>
      <h2>Configurações</h2>
      <p className="sutil">Categorias, campos de cada categoria, parâmetros dos alertas e grupos. Pessoas, senhas, permissões e obras ficam no site principal.</p>
      <Modos abas rotulo="Configurações" valor={aba} aoMudar={setAba} opcoes={abas.map(([nome]) => [nome, nome])} />
      <div key={aba} className="troca"><Tela /></div>
    </>
  )
}

function Categorias() {
  const { categorias, gravar, gravando, avisar } = useBora()
  const [texto, setTexto] = useState(categorias.join('\n'))
  async function salvar(ev) {
    ev.preventDefault()
    const r = await gravar('salvar_categorias', { p_nomes: texto.split('\n') }, 'Categorias salvas.')
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <form className="cartao formulario" onSubmit={salvar}>
      <CampoTexto rotulo="Categorias (uma por linha)" linhas={18} valor={texto} aoMudar={setTexto} />
      <p className="sutil pequeno">A ordem daqui é a das listas. Trocar o nome de uma categoria ou tirá-la não muda as demandas já gravadas. Status e prioridades são fixos, porque as regras dependem deles.</p>
      <button className="com-icone principal" disabled={gravando}><IconeGravar icone={Save} gravando={gravando} /> Salvar categorias</button>
    </form>
  )
}

const PARAMETROS = [['limite_por_pessoa', 'Limite de demandas abertas por pessoa', 100], ['dias_vence_em_breve', '“Vence em breve” = vence em até N dias', 60],
  ['dias_alerta_amarelo', 'Sem atualizar: amarelo a partir de N dias', 60], ['dias_alerta_vermelho', 'Sem atualizar: vermelho a partir de N dias', 90]]
function Parametros() {
  const { config, gravar, gravando, avisar } = useBora()
  const [valores, setValores] = useState(config)
  async function salvar(ev) {
    ev.preventDefault()
    const r = await gravar('salvar_parametros', { p: valores }, 'Parâmetros salvos.')
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <form className="cartao formulario" onSubmit={salvar}>
      <div className="grade-campos c2">
        {PARAMETROS.map(([k, rotulo, max]) => <CampoTexto key={k} rotulo={rotulo} type="number" min={1} max={max} required valor={valores[k]} aoMudar={v => setValores(x => ({ ...x, [k]: v }))} />)}
      </div>
      <button className="com-icone principal" disabled={gravando}><IconeGravar icone={Save} gravando={gravando} /> Salvar parâmetros</button>
    </form>
  )
}

function Grupos() {
  const { gestao_grupos: { grupos, pessoas }, gravar, gravando, avisar } = useBora()
  const [novo, setNovo] = useState('')
  const emGrupo = grupos.flatMap(g => g.membros)
  const sem = pessoas.filter(p => p.ativo && !emGrupo.includes(p.id)).map(p => p.nome)
  async function criar(ev) {
    ev.preventDefault()
    const r = await gravar('criar_grupo', { p_nome: novo }, `Grupo ${novo.trim()} criado. Escolha os líderes e as pessoas dele.`)
    if (r.erro) avisar('erro', r.erro); else setNovo('')
  }
  return (
    <div className="formulario">
      <p className="sutil pequeno">Cada pessoa fica em um grupo só. O líder gerencia as demandas cujo responsável está no grupo, conforme as permissões “Líder de grupo” do perfil dele (o perfil Líder já vem com elas).
        Uma pessoa pode liderar vários grupos. Gestores já gerenciam tudo e não precisam ser líderes.</p>
      {grupos.map(g => <Grupo key={JSON.stringify(g)} g={g} pessoas={pessoas} livres={pessoas.filter(p => g.membros.includes(p.id) || (p.ativo && !emGrupo.includes(p.id)))} />)}
      {!grupos.length && <p className="nada">Nenhum grupo ainda. Crie o primeiro abaixo.</p>}
      {grupos.length > 0 && sem.length > 0 && <p className="sutil pequeno">Sem grupo: {sem.join(', ')}.</p>}
      <form className="cartao" onSubmit={criar}>
        <CampoTexto rotulo="Novo grupo" valor={novo} aoMudar={setNovo} maxLength={60} placeholder="Ex.: Orçamento" />
        <button className="com-icone" disabled={gravando || !novo.trim()}><UsersRound size={16} /> Criar grupo</button>
      </form>
    </div>
  )
}

function Grupo({ g, pessoas, livres }) {
  const { gravar, gravando, avisar } = useBora()
  const [nome, setNome] = useState(g.nome)
  const [lideres, setLideres] = useState(g.lideres)
  const [membros, setMembros] = useState(g.membros)
  const daLista = g.lideres.map(id => pessoas.find(p => p.id === id))
  async function chamar(funcao, args, sucesso) {
    const r = await gravar(funcao, { p_id: g.id, ...args }, sucesso)
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <form className="cartao grupo-config" onSubmit={e => { e.preventDefault(); chamar('salvar_grupo', { p_nome: nome, p_lideres: lideres, p_membros: membros }, `Grupo ${nome.trim()} salvo.`) }}>
      <p><b>{g.nome}</b> · {g.membros.length} pessoa(s) · líder(es): {daLista.map(p => p.nome).join(', ') || 'nenhum'}</p>
      {daLista.filter(p => p.ativo && !p.lidera).map(p => (
        <p key={p.id} className="aviso"><TriangleAlert size={16} className="na-linha" /> {p.nome} é líder, mas o perfil ({p.perfil}) não tem as permissões de líder de grupo. Mude o perfil para Líder em Pessoas, no site principal.</p>
      ))}
      <div className="grade-campos c3">
        <CampoTexto rotulo="Nome do grupo" valor={nome} aoMudar={setNome} maxLength={60} />
        <Filtro rotulo="Líder(es)" vazio="Escolha" opcoes={pessoas.filter(p => p.ativo || g.lideres.includes(p.id))} escolhidos={lideres} aoMudar={setLideres} />
        <Filtro rotulo="Pessoas do grupo" vazio="Escolha" opcoes={livres} escolhidos={membros} aoMudar={setMembros} />
      </div>
      <p className="sutil pequeno">Quem já está em outro grupo não aparece: tire de lá antes.</p>
      <div className="acoes quebra-linha">
        <button className="com-icone" disabled={gravando}><Save size={16} /> Salvar grupo</button>
        <Confirmar rotulo="Excluir grupo" icone={Trash2} className="perigo">
          <p>Excluir <b>{g.nome}</b>? As pessoas ficam sem grupo; as demandas não mudam.</p>
          <BotaoSegurar className="perigo-cheio mini" disabled={gravando} aoConfirmar={() => chamar('excluir_grupo', {}, `Grupo ${g.nome} excluído.`)}><Trash2 size={15} /> Segure para excluir</BotaoSegurar>
        </Confirmar>
      </div>
    </form>
  )
}

function Copia() {
  const { hoje, avisar } = useBora()
  const [baixando, setBaixando] = useState(false)
  async function baixar() {
    setBaixando(true)
    try {
      const { data, error } = await area.rpc('copia_planilha')
      if (error) throw error
      await baixarPlanilha(data, hoje)
      avisar('ok', 'Cópia baixada.')
    } catch (e) { avisar('erro', msgErro(e)) } finally { setBaixando(false) }
  }
  return (
    <div className="formulario">
      <p>Baixa um Excel com as mesmas abas e colunas da planilha antiga do Google: demandas, histórico, sugestões, listas, parâmetros, campos e grupos.</p>
      <p className="sutil pequeno">Serve para voltar ao programa anterior sem perder o que foi lançado aqui. Não leva senhas nem as anotações, que são de cada pessoa. O arquivo tem nomes e demandas da equipe: guarde em lugar seguro.</p>
      <button type="button" className="com-icone principal" disabled={baixando} onClick={baixar}><IconeGravar icone={Download} gravando={baixando} /> {baixando ? 'Preparando…' : 'Baixar cópia dos dados'}</button>
    </div>
  )
}
