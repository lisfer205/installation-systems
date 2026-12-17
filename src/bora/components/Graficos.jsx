import { useState } from 'react'

// Dica que aparece ao passar o mouse ou chegar com o teclado. dica(texto) = o que colocar na marca do gráfico.
export function useDica() {
  const [aberta, setAberta] = useState(null)
  const fechar = () => setAberta(null)
  const dica = texto => {
    const abrir = e => {
      const r = e.currentTarget.getBoundingClientRect()
      setAberta({ texto, left: Math.min(Math.max(r.left + r.width / 2, 110), innerWidth - 110), top: r.top })
    }
    return { 'aria-label': texto, onMouseEnter: abrir, onMouseLeave: fechar, onFocus: abrir, onBlur: fechar }
  }
  return [dica, aberta && <div className="dica-grafico" style={{ left: aberta.left, top: aberta.top }}>{aberta.texto}</div>]
}

// itens: [[nome, cor]]. cor = classe cor-* ou estado do B.I.
export const Legenda = ({ itens }) => <div className="legenda">{itens.map(([nome, cor]) => <span key={nome}><i className={`cor-${cor}`} />{nome}</span>)}</div>

// Um pedaço de barra ou coluna; com aoClicar, vira botão
export function Pedaco({ n, cor, apagado, aoClicar, ...resto }) {
  const props = { className: `pedaco cor-${cor}${apagado ? ' apagado' : ''}`, style: { flexGrow: n }, ...resto }
  return aoClicar ? <button type="button" {...props} onClick={e => { e.stopPropagation(); aoClicar(e.shiftKey) }} /> : <span role="img" {...props} />
}

// Barras deitadas: linhas = [{ nome, partes: [{ n, cor, texto, ...Pedaco }] }]
export function Barras({ linhas }) {
  const [dica, balao] = useDica()
  const total = l => l.partes.reduce((s, p) => s + p.n, 0)
  const maior = Math.max(...linhas.map(total))
  return (
    <div className="barras">
      {linhas.map(l => (
        <div key={l.nome} className="barra-linha" style={{ '--parte': total(l) / maior }}>
          <span className="nome" title={l.nome}>{l.nome}</span>
          <span className="pilha">{l.partes.map(({ texto, ...p }, i) => <Pedaco key={i} {...p} {...dica(texto)} />)}</span>
          <b>{total(l)}</b>
        </div>
      ))}
      {balao}
    </div>
  )
}
