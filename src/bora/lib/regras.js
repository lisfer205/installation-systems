// O que as telas mostram: situação do prazo, faróis, ordem de urgência e o que a pessoa pode mudar em cada demanda.
// São os mesmos cálculos do programa em Python (core/regras.py e core/campos.py). Quem garante as regras é o banco.
// Datas são textos 'aaaa-mm-dd'; '' = vazio. u = { id, pode(chave), equipe: [ids das pessoas dos grupos que lidera] }.

export const STATUS = ['Não Iniciada', 'Em Andamento', 'Em Revisão', 'Bloqueada', 'Concluída', 'Cancelada']
export const ABERTOS = STATUS.slice(0, 4)
export const PRIORIDADES = ['Urgente', 'Alta', 'Média', 'Baixa']
const PESO = { Urgente: 40, Alta: 25, 'Média': 10, Baixa: 0 }

export const ATRASADA = 'Atrasada', BREVE = 'Vence em breve', NO_PRAZO = 'No prazo', SEM_PRAZO = 'Sem prazo'
export const SITUACOES = [ATRASADA, BREVE, NO_PRAZO, SEM_PRAZO, 'Entregue no prazo', 'Entregue com atraso', 'Entregue', 'Cancelada']
export const ICONE_SITUACAO = {
  [ATRASADA]: '🔴', [BREVE]: '🟡', [NO_PRAZO]: '🟢', 'Entregue no prazo': '🟢', 'Entregue com atraso': '🟠', Entregue: '⚪', [SEM_PRAZO]: '⚪', Cancelada: '⚫',
}
// nome da cor (classe cor-*) de cada situação e status
export const COR_SITUACAO = {
  [ATRASADA]: 'vermelho', [BREVE]: 'amarelo', [NO_PRAZO]: 'verde', 'Entregue no prazo': 'verde', 'Entregue com atraso': 'laranja',
}
export const COR_STATUS = { 'Em Andamento': 'azul', 'Em Revisão': 'revisao', Bloqueada: 'roxo', 'Concluída': 'verde' }

export const ROTULOS = {
  titulo: 'Título', obra: 'Obra', categoria: 'Categoria', descricao: 'Descrição', responsavel: 'Responsável', prioridade: 'Prioridade', status: 'Status',
  aguardando_quem: 'Aguardando quem', prazo: 'Prazo', prazo_original: 'Prazo original', qtd_reprogramacoes: 'Reprogramações', data_criacao: 'Criada em',
  data_inicio_prevista: 'Início previsto', data_inicio: 'Início real', data_conclusao: 'Conclusão', ultima_atualizacao: 'Última atualização',
  atualizado_por: 'Atualizado por', criado_por: 'Criado por', observacoes: 'Observações', revisao: 'Revisão pendente', etapas: 'Etapas da demanda',
  cancelar: 'Cancelar a demanda',
}
export const CAMPOS_DATA = ['prazo', 'prazo_original', 'data_criacao', 'data_inicio_prevista', 'data_inicio', 'data_conclusao']

export const AJUDA_INICIO_PREVISTO = 'Quando a demanda deve começar. Conta no SLA: só quem pode alterar o prazo muda direto; os outros pedem em Sugerir demanda → Alterar uma demanda.'
export const AJUDA_INICIO_REAL = 'Quando começou de fato. Preenchido sozinho quando o status sai de Não Iniciada; dá para corrigir.'
export const AVISO_TRAVADO = 'Conta no SLA: muda só por sugestão (Sugerir demanda → Alterar uma demanda).'

// ---------------------------------------------------------------- datas
const emDias = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5
export const diasEntre = (de, ate) => emDias(ate) - emDias(de)
export const br = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')
export const brCurta = d => br(d).slice(0, 5)
export const brHora = t => (t ? new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).replace(',', '') : '')

// ---------------------------------------------------------------- quem pode o quê
const alcance = (u, d, prefixo) => u.pode(`${prefixo}_todas`)
  || (Boolean(d.responsavel) && d.responsavel === u.id && u.pode(`${prefixo}_proprias`))
  || (u.equipe.includes(d.responsavel) && u.pode(`${prefixo}_grupo`))
export const podeAndamento = (u, d) => alcance(u, d, 'andamento')
export const podePrazo = (u, d) => alcance(u, d, 'prazo')
export const podeCheckIn = (u, d) => alcance(u, d, 'checkin')
export const podeCampos = (u, d) => alcance(u, d, 'campos')

const POR_PERMISSAO = {
  editar_dados: ['titulo', 'descricao', 'obra', 'categoria'], editar_responsavel: ['responsavel'], editar_prioridade: ['prioridade'],
  editar_observacoes: ['observacoes'], corrigir_datas: ['data_inicio', 'data_conclusao'], faxina_revisar: ['revisao'], cancelar: ['status'], editar_etapas: ['etapas'],
}
const DO_GRUPO = { editar_grupo: ['titulo', 'descricao', 'obra', 'categoria', 'prioridade', 'observacoes'], responsavel_grupo: ['responsavel'] }

// campos que a pessoa pode alterar direto nesta demanda (os da categoria: podeCampos e extrasTravados)
export function camposEditaveis(u, d) {
  const campos = new Set()
  const somar = mapa => Object.entries(mapa).forEach(([p, nomes]) => u.pode(p) && nomes.forEach(n => campos.add(n)))
  if (podeAndamento(u, d)) ['status', 'observacoes', 'aguardando_quem', 'data_inicio', 'etapas'].forEach(n => campos.add(n))
  if (podePrazo(u, d)) ['prazo', 'data_inicio_prevista'].forEach(n => campos.add(n))
  somar(POR_PERMISSAO)
  if (u.equipe.includes(d.responsavel)) somar(DO_GRUPO)
  return campos
}

// campos protegidos que a pessoa vê, mas só muda por sugestão
export const extrasTravados = (u, d, campos) => new Set(podeCampos(u, d) && !podePrazo(u, d) ? campos.filter(c => c.protegido).map(c => c.id) : [])

export function podeMudarStatus(u, d, para) {
  const de = d.status
  if (de === para) return true
  if ((de === 'Cancelada' || para === 'Cancelada') && !u.pode('cancelar')) return false
  if (para === 'Cancelada') return true
  return podeAndamento(u, d) && (para !== 'Concluída' || u.pode('concluir')) && (de !== 'Concluída' || u.pode('reabrir'))
}
export const statusPermitidos = (u, d) => STATUS.filter(s => podeMudarStatus(u, d, s))

// para quem a pessoa pode passar uma demanda e para quem pode criar (o líder: só o grupo dele)
export const paraQuemPassar = (u, pessoas) => pessoas.filter(p => u.pode('editar_responsavel') || u.equipe.includes(p.id))
export const paraQuemCriar = (u, pessoas) => pessoas.filter(p => u.pode('criar') || (u.pode('criar_grupo') && (u.equipe.includes(p.id) || p.id === u.id)))

export const podeSugerirEdicao = (u, d) => ABERTOS.includes(d.status) && u.pode(d.responsavel === u.id ? 'sugerir_edicao_proprias' : 'sugerir_edicao_outras')

// ---------------------------------------------------------------- valores calculados de cada demanda
function situacaoPrazo(d, hoje, breve) {
  if (d.status === 'Cancelada') return 'Cancelada'
  if (d.status === 'Concluída') return !d.prazo || !d.data_conclusao ? 'Entregue' : d.data_conclusao <= d.prazo ? 'Entregue no prazo' : 'Entregue com atraso'
  if (!d.prazo) return SEM_PRAZO
  if (d.prazo < hoje) return ATRASADA
  return diasEntre(hoje, d.prazo) <= breve ? BREVE : NO_PRAZO
}

export function enriquecer(d, hoje, cfg) {
  const aberta = ABERTOS.includes(d.status)
  const dias = d.ultima_atualizacao ? diasEntre(d.ultima_atualizacao, hoje) : null
  const nivel = dias === null ? 'nunca' : dias >= cfg.dias_alerta_vermelho ? 'vermelho' : dias >= cfg.dias_alerta_amarelo ? 'amarelo' : 'ok'
  return {
    ...d, aberta, nivel,
    situacao: situacaoPrazo(d, hoje, cfg.dias_vence_em_breve),
    dias_para_entrega: d.prazo ? diasEntre(hoje, d.prazo) : null,
    dias_sem_atualizar: dias,
    sem_atualizar: aberta && (nivel === 'vermelho' || nivel === 'nunca'),   // só se cobra atualização de demanda aberta
    tempo_gasto: d.data_inicio ? Math.max(diasEntre(d.data_inicio, d.data_conclusao || hoje), 0) : null,
  }
}

export function textoAtualizacao({ dias_sem_atualizar: dias }) {
  if (dias === null) return 'nunca atualizada'
  return dias === 0 ? 'atualizada hoje' : dias === 1 ? 'atualizada ontem' : `atualizada há ${dias} dias`
}
export function textoPrazo({ aberta, dias_para_entrega: dias }) {
  if (!aberta || dias === null) return ''
  if (dias < 0) return `atrasada ${-dias} dia${dias < -1 ? 's' : ''}`
  return dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : `faltam ${dias} dias`
}
export const situacaoComIcone = e => (e.status === 'Bloqueada' ? `🟣 Bloqueada (${e.situacao.toLowerCase()})` : `${ICONE_SITUACAO[e.situacao]} ${e.situacao}`)
export function atualizacaoComIcone(e) {
  const icone = e.aberta ? { vermelho: '🔴 ', nunca: '🔴 ', amarelo: '🟡 ' }[e.nivel] ?? '' : ''
  return icone + textoAtualizacao(e)
}

// atrasadas, depois sem atualizar, depois vence em breve, depois o resto; em cada grupo, pelo prazo e pela prioridade
const grupoUrgencia = e => (e.situacao === ATRASADA ? 0 : e.nivel !== 'ok' ? 1 : e.situacao === BREVE ? 2 : 3)
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
export const porUrgencia = (a, b) => grupoUrgencia(a) - grupoUrgencia(b) || comparar(a.prazo || '9999', b.prazo || '9999') || (PESO[b.prioridade] ?? 0) - (PESO[a.prioridade] ?? 0)
export const maisRecente = (a, b) => comparar(b.data_conclusao || b.ultima_atualizacao || '', a.data_conclusao || a.ultima_atualizacao || '')

export const contar = abertas => ({
  atrasadas: abertas.filter(e => e.situacao === ATRASADA).length,
  semAtualizar: abertas.filter(e => e.sem_atualizar).length,
  breve: abertas.filter(e => e.situacao === BREVE).length,
})

export function tituloAutomatico(categoria, obra, disciplina) {
  const inicio = categoria === 'Mapa' ? (disciplina ? `Mapa de ${disciplina}` : 'Mapa') : categoria
  return [inicio, obra].filter(Boolean).join(' – ').replace(/\s+/g, ' ').trim().toUpperCase()
}

// ---------------------------------------------------------------- campos da categoria: condições e obrigatórios
const temValor = v => (Array.isArray(v) ? v.length > 0 : Boolean(v))
const vale = (cond, v) => {
  switch (cond.operador) {
    case 'preenchido': return temValor(v)
    case 'vazio': return !temValor(v)
    case 'igual': return (v || '') === cond.valor
    case 'diferente': return (v || '') !== cond.valor
    default: return true
  }
}

// { id: 'ativo' | 'bloquear' | 'esconder' }. Um campo que não está valendo conta como vazio para os outros.
export function estados(campos, valores) {
  const porId = Object.fromEntries(campos.map(c => [c.id, c]))
  const saida = {}
  const resolver = (c, visitando) => {
    if (saida[c.id]) return saida[c.id]
    if (visitando.includes(c.id)) return 'ativo'
    const caminho = [...visitando, c.id]
    const falhou = c.condicoes.some(x => !vale(x, porId[x.campo] && resolver(porId[x.campo], caminho) !== 'ativo' ? '' : valores[x.campo]))
    return (saida[c.id] = falhou ? c.efeito : 'ativo')
  }
  campos.forEach(c => resolver(c, []))
  return saida
}

const rotuloDe = (id, campos) => campos.find(c => c.id === id)?.rotulo ?? ROTULOS[id] ?? id

// por que o campo está bloqueado: "Preencha antes: Início real."
export function avisoBloqueio(campo, campos, valores) {
  const est = estados(campos, valores)
  const texto = campo.condicoes
    .filter(x => !vale(x, est[x.campo] && est[x.campo] !== 'ativo' ? '' : valores[x.campo]))
    .map(x => {
      const alvo = rotuloDe(x.campo, campos)
      if (x.operador === 'preenchido') return `preencha antes: ${alvo}`
      return `só vale quando ${alvo} ${{ vazio: 'está vazio', igual: `é igual a ${x.valor}`, diferente: `é diferente de ${x.valor}` }[x.operador]}`
    }).join('; ')
  return texto && `${texto[0].toUpperCase()}${texto.slice(1)}.`
}

// Bloqueada conta como Em Andamento; Cancelada nunca cobra
const ORDEM = { 'Não Iniciada': 0, 'Em Andamento': 1, Bloqueada: 1, 'Em Revisão': 2, 'Concluída': 3 }
export const obrigatorioEm = (c, status) => Boolean(c.obrigatorio) && status in ORDEM && ORDEM[status] >= ORDEM[c.obrigatorio]
const preenchido = (c, valores) => (c.tipo === 'checklist' ? (valores.etapas ?? []).every(e => e.feito) : temValor(valores[c.id]))
export const rotuloObrigatorio = c => (c.tipo === 'checklist' ? 'Etapas da demanda (todas feitas)' : c.rotulo)

export function faltando(campos, valores, status) {
  const est = estados(campos, valores)
  return campos.filter(c => est[c.id] === 'ativo' && obrigatorioEm(c, status) && !preenchido(c, valores))
}

// o que pedir antes de mudar o status: os obrigatórios vazios e os obrigatórios que dependem deles
export function paraOStatus(campos, valores, status) {
  const pedir = new Set(faltando(campos, valores, status).map(c => c.id))
  if (!pedir.size) return []
  for (let antes = -1; antes !== pedir.size;) {
    antes = pedir.size
    campos.forEach(c => obrigatorioEm(c, status) && c.condicoes.some(x => pedir.has(x.campo)) && pedir.add(c.id))
  }
  return campos.filter(c => pedir.has(c.id))
}

export function ajudaCampo(c) {
  const oque = c.tipo === 'checklist' ? 'Todas as etapas feitas' : 'Obrigatório'
  const quando = c.obrigatorio && (c.obrigatorio === 'Concluída' ? `${oque} para concluir` : `${oque} a partir de ${c.obrigatorio}`)
  return [c.ajuda, quando].filter(Boolean).join(' · ') || undefined
}

// ---------------------------------------------------------------- faróis: { nome, cor, texto }
const GRAVIDADE = { verde: 0, amarelo: 1, vermelho: 2 }
export const ICONE_FAROL = { verde: '🟢', amarelo: '🟡', vermelho: '🔴' }
function tempo(referencia, hoje) {
  const dias = diasEntre(referencia, hoje)
  if (dias < 0) return dias === -1 ? 'falta 1 dia' : `faltam ${-dias} dias`
  return dias === 0 ? 'hoje' : `há ${dias} dia${dias > 1 ? 's' : ''}`
}
function cor(referencia, farol, hoje) {
  const dias = diasEntre(referencia, hoje)
  return dias >= farol.vermelho ? 'vermelho' : dias >= farol.amarelo ? 'amarelo' : 'verde'
}
export const sinalFornecedor = (r, farol, hoje) => (r.solicitado && !r.recebido
  ? { nome: r.fornecedor, cor: cor(r.solicitado, farol, hoje), texto: `solicitado ${tempo(r.solicitado, hoje)}` } : null)

const doCampo = (c, valores, hoje) => {
  const { nome, ate } = c.farol
  const v = valores[c.id]
  if (c.tipo === 'fornecedores') {
    const linhas = v || []
    if (!linhas.some(r => r.solicitado)) return null
    const pendentes = linhas.map(r => sinalFornecedor(r, c.farol, hoje)).filter(Boolean)
    if (!pendentes.length) return { nome, cor: 'verde', texto: 'todos recebidos' }
    const pior = pendentes.reduce((a, b) => (GRAVIDADE[b.cor] > GRAVIDADE[a.cor] ? b : a))
    const antigo = linhas.filter(r => r.solicitado && !r.recebido).map(r => r.solicitado).sort()[0]
    return {
      nome, cor: pior.cor,
      texto: pendentes.length > 1 ? `${pendentes.length} aguardando resposta, o mais antigo solicitado ${tempo(antigo, hoje)}` : `${pendentes[0].nome}: ${pendentes[0].texto}`,
    }
  }
  if (!v) return null
  if (ate !== 'conclusao' && temValor(valores[ate])) return { nome, cor: 'verde', texto: 'ok' }
  return { nome, cor: cor(v, c.farol, hoje), texto: `${br(v)} (${tempo(v, hoje)})` }
}

// Farol do início previsto, em toda demanda aberta (amarelo 3 dias antes, vermelho no dia, até o início real), e os da categoria
const FAROL_INICIO = { nome: 'Início', amarelo: -3, vermelho: 0 }
export function farois(campos, e, hoje) {
  if (!ABERTOS.includes(e.status)) return []
  const est = estados(campos, e)
  const previsto = e.data_inicio_prevista
  const inicio = previsto && {
    nome: 'Início', cor: e.data_inicio ? 'verde' : cor(previsto, FAROL_INICIO, hoje),
    texto: e.data_inicio ? `começou em ${br(e.data_inicio)}` : `${br(previsto)} (${tempo(previsto, hoje)})`,
  }
  return [inicio, ...campos.filter(c => c.farol && est[c.id] === 'ativo').map(c => doCampo(c, e, hoje))].filter(Boolean)
}

// ---------------------------------------------------------------- textos dos campos da categoria
export const separar = v => (v || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean)
export function resumoFornecedores(linhas) {
  if (!linhas?.length) return ''
  const solicitados = linhas.filter(r => r.solicitado)
  const aPedir = linhas.length - solicitados.length
  return `${solicitados.filter(r => r.recebido).length} de ${solicitados.length} recebidos${aPedir ? ` · ${aPedir} a solicitar` : ''}`
}
export const textoCampo = (c, v) => (c.tipo === 'data' ? br(v) : c.tipo === 'fornecedores' ? resumoFornecedores(v) : v || '')

// "Criação · Kit PEX · #123" para o card
export function linhaResumo(campos, e) {
  const est = estados(campos, e)
  return campos.filter(c => e[c.id] && est[c.id] === 'ativo' && ['lista', 'numero', 'sim_nao'].includes(c.tipo))
    .map(c => (c.tipo === 'numero' ? separar(e[c.id]).map(v => `#${v}`).join(' ') : e[c.id])).slice(0, 4).join(' · ')
}
export const etapasFeitas = e => (e.etapas ?? []).filter(x => x.feito).length
