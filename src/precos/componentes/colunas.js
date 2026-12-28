// Colunas de uma linha de pedido, na ordem da tela, da cópia e da exportação. As de "extra" só aparecem ao abrir a linha.
export const COLUNAS = [
  { id: 'data', nome: 'Data', tipo: 'data', largura: 12 },
  { id: 'insumo', nome: 'Material', largura: 60 },
  { id: 'unidade', nome: 'Un.', completo: 'Unidade', largura: 9 },
  { id: 'preco', nome: 'Preço', tipo: 'preco', largura: 14 },
  { id: 'quantidade', nome: 'Quantidade', tipo: 'numero', largura: 13 },
  { id: 'fornecedor', nome: 'Fornecedor', largura: 42 },
  { id: 'obra', nome: 'Obra', largura: 36 },
  { id: 'pedido', nome: 'Pedido', largura: 12 },
  { id: 'preco_liquido', nome: 'Preço líquido', tipo: 'preco', largura: 14, extra: true },
  { id: 'comprador', nome: 'Comprador', largura: 26, extra: true },
  { id: 'condicao', nome: 'Condição de pagamento', largura: 26, extra: true },
  { id: 'autorizado', nome: 'Autorizado', tipo: 'sim', largura: 12, extra: true },
]
export const nomeColuna = c => c.completo ?? c.nome

export const simNao = v => (v === true ? 'Sim' : v === false ? 'Não' : '')
export const nulo = v => v === null || v === undefined
// sem quebra de linha, tabulação nem caractere de controle: cada campo fica na sua célula
export const limpo = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
