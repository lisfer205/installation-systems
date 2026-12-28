import { Filtros, TabelaPrecos, data, numero, useConsulta, useFiltros, usePrecos } from '../lib'

const INDICADORES = [['itens', 'Itens'], ['pedidos', 'Pedidos'], ['insumos', 'Materiais'], ['obras', 'Obras'], ['fornecedores', 'Fornecedores']]

export default function Pesquisa() {
  const { base } = usePrecos()
  const [filtros] = useFiltros()
  const { dados, erro, carregando, repetir } = useConsulta('resumo', { p_filtros: filtros })
  return (
    <>
      <div className="titulo-linha">
        <h2>Pesquisar preços</h2>
        <span className="sutil pequeno">Pedidos de compra de {data(base.inicio)} a {data(base.fim)}</span>
      </div>
      <Filtros foco />
      {erro ? <p className="erro" role="alert">Não consegui ler os totais. {erro} <button type="button" className="link" onClick={repetir}>Tentar de novo</button></p> : (
        <dl className={`indicadores-p ${carregando ? 'lendo-p' : ''}`} aria-busy={carregando}>
          {INDICADORES.map(([k, nome]) => <div key={k}><dt>{nome}</dt><dd>{dados ? numero(dados[k]) : <span className="esqueleto" />}</dd></div>)}
        </dl>
      )}
      <TabelaPrecos filtros={filtros} />
    </>
  )
}
