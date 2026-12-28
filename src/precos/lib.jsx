// O que as telas usam. O miolo fica em nucleo.jsx, que os componentes importam direto (sem importação em círculo).
export * from './nucleo'

// <Filtros ocultar={['insumo', ...]} foco dica="..." />: painel completo, ligado ao endereço (useFiltros).
//   ocultar: insumo, fornecedores, obras (o texto e a lista), unidades, pedido, periodo, preco, autorizado
// <TabelaPrecos filtros={p_filtros} ocultar={['insumo', 'unidade']} />: consulta `buscar` sozinha; ordem e página ficam no endereço.
export { default as Filtros } from './componentes/Filtros'
export { default as TabelaPrecos } from './componentes/TabelaPrecos'
