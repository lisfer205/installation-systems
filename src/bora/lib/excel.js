import { CAMPOS_DATA, ICONE_FAROL, ROTULOS, br, farois } from './regras'

const COLUNAS = ['id', 'titulo', 'obra', 'categoria', 'descricao', 'responsavel', 'prioridade', 'status', 'aguardando_quem', 'prazo', 'prazo_original', 'qtd_reprogramacoes',
  'data_criacao', 'data_inicio_prevista', 'data_inicio', 'data_conclusao', 'ultima_atualizacao', 'atualizado_por', 'criado_por', 'observacoes', 'revisao', 'etapas']

// o Excel não tem fuso: a data vai como se fosse UTC
const data = (v, format = 'dd/mm/yyyy') => (v ? { value: new Date(`${v.slice(0, 10)}T${v.slice(11, 19) || '00:00:00'}Z`), type: Date, format } : null)

function textoCampo(c, v) {
  if (c.tipo === 'data') return data(v)
  if (c.tipo === 'fornecedores') {
    return (v || []).map(r => `${r.fornecedor} (solicitado ${br(r.solicitado) || '—'}, recebido ${br(r.recebido) || '—'})${r.contato && ` contato: ${r.contato}`}${r.obs && ` ${r.obs}`}`).join('; ')
  }
  return v
}

// Todas as colunas gravadas, as calculadas e os campos das categorias exportadas. As etapas já têm a coluna delas.
// Devolve [cabeçalho, ...linhas] com valores simples ou { value, type, format }.
export function tabelaDemandas(demandas, { campos, camposDa, nomeDe, obraDe, hoje }) {
  const categorias = new Set(demandas.map(e => e.categoria))
  const extras = campos.filter(c => c.ativo && c.tipo !== 'checklist' && categorias.has(c.categoria))
  const repetido = c => extras.filter(x => x.rotulo === c.rotulo).length > 1
  const valor = (e, k) => {
    if (k === 'obra') return obraDe(e.obra)
    if (k === 'responsavel') return nomeDe(e.responsavel)
    if (k === 'etapas') return (e.etapas ?? []).map(r => `${r.feito ? '✔' : '☐'} ${r.etapa}`).join('; ')
    if (k === 'ultima_atualizacao') return data(e[k], 'dd/mm/yyyy hh:mm')
    return CAMPOS_DATA.includes(k) ? data(e[k]) : e[k]
  }
  return [
    [...COLUNAS.map(k => (k === 'id' ? 'ID' : ROTULOS[k])), 'Situação do prazo', 'Dias p/ entrega', 'Dias sem atualizar', 'Tempo gasto (dias)',
      ...extras.map(c => (repetido(c) ? `${c.categoria} · ${c.rotulo}` : c.rotulo)), 'Faróis'],
    ...demandas.map(e => [
      ...COLUNAS.map(k => valor(e, k)), e.situacao, e.aberta ? e.dias_para_entrega : null, e.dias_sem_atualizar, e.tempo_gasto,
      ...extras.map(c => (c.categoria === e.categoria ? textoCampo(c, e[c.id]) : null)),
      farois(camposDa(e.categoria), e, hoje).map(s => `${ICONE_FAROL[s.cor]} ${s.nome}`).join(' '),
    ]),
  ]
}

export async function exportar(demandas, dados) {
  const { default: gravarExcel } = await import('write-excel-file/browser')
  const [cabecalho, ...linhas] = tabelaDemandas(demandas, dados)
  const celula = v => (v === null || v === undefined || v === '' ? null : typeof v === 'object' ? v : { value: v })
  const largura = (nome, i) => Math.min(50, Math.max(10, nome.length + 2, ...linhas.slice(0, 50).map(l => (typeof l[i] === 'string' ? l[i].length + 2 : 12))))
  await gravarExcel([cabecalho.map(value => ({ value, fontWeight: 'bold' })), ...linhas.map(l => l.map(celula))], {
    sheet: 'Demandas', stickyRowsCount: 1, stickyColumnsCount: 2, columns: cabecalho.map((nome, i) => ({ width: largura(nome, i) })),
  }).toFile(`bora_instal_demandas_${dados.hoje}.xlsx`)
}
