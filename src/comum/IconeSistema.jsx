import { LayoutGrid } from 'lucide-react'

// Ícones dos sistemas: desenho branco em fundo azul ou vermelho, sempre com os três tracinhos da EBM dentro do desenho.
const AZUL = '#1b3a6b'
const VERMELHO = '#c12033'

// Os três tracinhos, com a inclinação e o espaço do Bora Instal. x, y = começo do primeiro; e = escala.
const Tracinhos = ({ x, y, cor, e = 1 }) => (
  <path d="M0 0l8-8M4.3 4.3l8-8M8.6 8.6l8-8" transform={`translate(${x} ${y}) scale(${e})`} fill="none" stroke={cor} strokeWidth="3.4" />
)

const ICONES = {
  bora: [VERMELHO, (
    <>
      <path d="M15 29.7H32.6A9.4 9.4 0 0 1 32.6 48.5H15V14.5H30.5A7.6 7.6 0 0 1 30.5 29.7H15" fill="none" stroke="#fff" strokeWidth="5.2" />
      <Tracinhos x={40.5} y={22} cor="#fff" />
    </>
  )],
  // capacete e visto: a tarefa feita pela mão de obra
  atarefando: [AZUL, (
    <>
      <path d="M15 31.6A1.5 1.5 0 0 1 13.5 30.1A18.5 18.5 0 0 1 24.5 13.4V12.5A3 3 0 0 1 27.5 9.5H36.5A3 3 0 0 1 39.5 12.5V13.4A18.5 18.5 0 0 1 50.5 30.1A1.5 1.5 0 0 1 49 31.6Z" fill="#fff" />
      <path d="M10.5 36.2H53.5" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M23.5 47.5l6.3 6.3L42.5 41.8" fill="none" stroke="#f03a3e" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <Tracinhos x={25.2} y={21.6} cor={AZUL} e={0.82} />
    </>
  )],
  // calculadora: o orçamento
  orcai: [AZUL, (
    <>
      <rect x="14" y="8.5" width="36" height="47" rx="7.5" fill="#fff" />
      <rect x="19.5" y="14" width="25" height="16" rx="3.5" fill={AZUL} />
      {[23.3, 32].map(x => [37.8, 46.8].map(y => <circle key={`${x} ${y}`} cx={x} cy={y} r="2.9" fill={AZUL} />))}
      <rect x="37.8" y="34.9" width="5.8" height="14.8" rx="2.9" fill={VERMELHO} />
      <Tracinhos x={26} y={21.8} cor="#fff" e={0.72} />
    </>
  )],
  // mapa dobrado com os tracinhos: os mapas de concorrência
  mapas: [VERMELHO, (
    <>
      <path d="M11 18.5L25 13L39 18.5L53 13V45.5L39 51L25 45.5L11 51Z" fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
      <path d="M25 13V45.5M39 18.5V51" stroke={VERMELHO} strokeWidth="2.4" />
      <Tracinhos x={25.2} y={29} cor={AZUL} e={0.8} />
    </>
  )],
  // etiqueta de preço: a base de preços de compra
  precos: [AZUL, (
    <>
      <path fillRule="evenodd" d="M12 16.5A5.5 5.5 0 0 1 17.5 11H30.5A6 6 0 0 1 34.7 12.7L52 30A5.5 5.5 0 0 1 52 37.8L37.8 52A5.5 5.5 0 0 1 30 52L12.7 34.7A6 6 0 0 1 11 30.5ZM16.4 20.9A4.5 4.5 0 1 0 25.4 20.9A4.5 4.5 0 1 0 16.4 20.9Z" fill="#fff" />
      <Tracinhos x={26.2} y={34.4} cor={VERMELHO} e={0.92} />
    </>
  )],
}

export default function IconeSistema({ id, tamanho }) {
  if (!ICONES[id]) return <LayoutGrid size={tamanho} strokeWidth={1.6} aria-hidden="true" />
  const [fundo, desenho] = ICONES[id]
  return (
    <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill={fundo} />
      {desenho}
    </svg>
  )
}
