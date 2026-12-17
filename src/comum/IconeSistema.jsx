import { LayoutGrid } from 'lucide-react'

// Ícones dos sistemas, só em vermelho, branco e azul. O Bora Instal é o B dele; os outros são um símbolo do que fazem.
const AZUL = '#1b3a6b'
const VERMELHO = '#c12033'
const ICONES = {
  bora: { fundo: VERMELHO, tracos: [
    ['M15 29.7H32.6A9.4 9.4 0 0 1 32.6 48.5H15V14.5H30.5A7.6 7.6 0 0 1 30.5 29.7H15', '#fff', 5.2],
    ['M40.5 22l8-8M44.8 26.3l8-8M49.1 30.6l8-8', '#fff', 3.4]] },
  // capacete e visto: a tarefa feita pela mão de obra
  atarefando: { fundo: AZUL, tracos: [
    ['M14.5 34V31A17.5 17.5 0 0 1 49.5 31V34', '#fff', 4.6], ['M8.5 36H55.5', '#fff', 5], ['M26.5 26V12.5H37.5V26', '#fff', 4],
    ['M23 46.5l6.5 6.5L42 41.5', '#f03a3e', 4.8]] },
  // folha com o cifrão: o orçamento
  orcai: { fundo: '#fff', borda: AZUL, tracos: [
    ['M37 10.5H16V53.5H48V21.5Z', AZUL, 4.6], ['M36.5 10.5V22H48', AZUL, 3.6],
    ['M39 29.5H29.5A3.9 3.9 0 0 0 29.5 37.3H34.5A3.9 3.9 0 0 1 34.5 45.1H25M32 25.5V49', VERMELHO, 3.6]] },
}

export default function IconeSistema({ id, tamanho }) {
  const i = ICONES[id]
  if (!i) return <LayoutGrid size={tamanho} strokeWidth={1.6} aria-hidden="true" />
  return (
    <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill={i.borda ?? i.fundo} />
      {i.borda && <rect x="3" y="3" width="58" height="58" rx="12" fill={i.fundo} />}
      {i.tracos.map(([d, cor, largura]) => <path key={d} d={d} fill="none" stroke={cor} strokeWidth={largura} />)}
    </svg>
  )
}
