import { useEffect, useId, useRef, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { data, preco, useFiltros, usePrecos } from '../nucleo'
import CampoNome from './CampoNome'
import Selecao from './Selecao'
import { aparar, igual, useRascunho } from './rascunho'

const ATALHOS = [['30 dias', { dias: 30 }], ['6 meses', { meses: 6 }], ['12 meses', { meses: 12 }], ['5 anos', { meses: 60 }], ['10 anos', { meses: 120 }], ['Tudo', null]]

// '2026-03-31' menos 1 mês = '2026-02-28'. Conta em UTC: o dia não muda com o fuso.
export function voltar(hoje, { dias = 0, meses = 0 }) {
  const [a, m, d] = hoje.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m - meses, 0)).getUTCDate()
  return new Date(Date.UTC(a, m - 1 - meses, Math.min(d, ultimo) - dias)).toISOString().slice(0, 10)
}

// "1.234,56" → 1234.56; "" → null; o que não é número → undefined
export function lerPreco(t) {
  let v = t.replace(/R\$|\s/g, '')
  if (!v) return null
  if (v.includes(',')) v = v.replaceAll('.', '').replace(',', '.')
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(v)) v = v.replaceAll('.', '')
  return /^(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : undefined
}
const lerData = t => (!t ? '' : /^(19|20)\d\d-\d\d-\d\d$/.test(t) ? t : undefined)

const mostrarPreco = n => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 }))

function Busca({ valor, aoMudar, foco, dica }) {
  const { campo } = useRascunho(valor, igual, aparar, aoMudar)
  const ref = useRef(null)
  // no celular o teclado cobriria a tela: foca só onde há mouse
  useEffect(() => { if (foco && matchMedia('(pointer: fine)').matches) ref.current.focus({ preventScroll: true }) }, [foco])
  return (
    <div className="busca-p" role="search">
      <Search size={22} aria-hidden="true" />
      <input ref={ref} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck="false" aria-label="Material" placeholder={dica} {...campo} />
      {campo.value && <button type="button" className="icone" title="Apagar o material" aria-label="Apagar o material" onClick={() => { campo.onChange({ target: { value: '' } }); aoMudar(null); ref.current.focus() }}><X size={18} /></button>}
    </div>
  )
}

function Campo({ rotulo, valor, mostrar = igual, ler = aparar, aoMudar, erro, espera, ...resto }) {
  const { campo, invalido } = useRascunho(valor, mostrar, ler, aoMudar, espera)
  const id = useId()
  return (
    <label className="campo-p">{rotulo}
      <input {...resto} {...campo} className={invalido ? 'ruim' : ''} aria-invalid={invalido} aria-describedby={invalido ? id : undefined} />
      {invalido && <small id={id} className="texto-erro">{erro}</small>}
    </label>
  )
}

const ESCONDIDOS = ['unidades', 'autorizado', 'preco', 'periodo']

export default function Filtros({ ocultar = [], foco = false, dica = 'Pesquise o material: cimento cp 50, tubo pvc 100…' }) {
  const { base } = usePrecos()
  const [f, mudar, limpar] = useFiltros()
  const [aberto, setAberto] = useState(false)      // só no celular; no computador os campos ficam sempre à vista
  const [vez, setVez] = useState(0)                // limpar recomeça os campos, mesmo os que ainda não tinham sido enviados
  const id = useId()
  const tem = k => !ocultar.includes(k)
  const de = (lista, x) => lista.find(o => o.id === x)?.nome ?? `nº ${x}`
  const etiquetas = [
    f.insumo && ['insumo', `Material: ${f.insumo}`, { insumo: null }],
    f.fornecedor && ['fornecedores', `Fornecedor: ${f.fornecedor}`, { fornecedor: null }, 'texto'],
    ...(f.fornecedores ?? []).map(x => ['fornecedores', `Fornecedor: ${de(base.fornecedores, x)}`, { fornecedores: f.fornecedores.filter(y => y !== x) }, x]),
    f.obra && ['obras', `Obra: ${f.obra}`, { obra: null }, 'texto'],
    ...(f.obras ?? []).map(x => ['obras', `Obra: ${de(base.obras, x)}`, { obras: f.obras.filter(y => y !== x) }, x]),
    f.pedido && ['pedido', `Pedido: ${f.pedido}`, { pedido: null }],
    ...(f.unidades ?? []).map(x => ['unidades', `Unidade: ${x || 'sem unidade'}`, { unidades: f.unidades.filter(y => y !== x) }, x]),
    (f.inicio || f.fim) && ['periodo', f.inicio && f.fim ? `Data: ${data(f.inicio)} a ${data(f.fim)}` : f.inicio ? `Desde ${data(f.inicio)}` : `Até ${data(f.fim)}`, { inicio: null, fim: null }],
    (f.preco_min !== undefined || f.preco_max !== undefined) && ['preco', `Preço: ${[f.preco_min !== undefined && `de ${preco(f.preco_min)}`, f.preco_max !== undefined && `até ${preco(f.preco_max)}`].filter(Boolean).join(' ')}`, { preco_min: null, preco_max: null }],
    f.autorizado !== undefined && ['autorizado', f.autorizado ? 'Autorizados' : 'Não autorizados', { autorizado: null }],
  ].filter(e => e && tem(e[0]))
  const nomes = ['fornecedores', 'obras', 'pedido'].some(tem)      // sempre à vista; os outros, no celular, atrás do botão
  const escondidos = etiquetas.filter(e => ESCONDIDOS.includes(e[0])).length
  const unidades = base.unidades.map(u => ({ id: u, nome: u || 'sem unidade' }))
  return (
    <section className="cartao filtros-p" aria-label="Filtros">
      {tem('insumo') && (
        <>
          <Busca key={vez} valor={f.insumo} foco={foco || vez > 0} dica={dica} aoMudar={v => mudar({ insumo: v })} />
          <p className="sutil pequeno ajuda-p">Os campos se somam: só aparece o que combina com todos os preenchidos. Basta um pedaço de cada nome.</p>
        </>
      )}
      <div className="campos-p" key={`c${vez}`}>
        {tem('fornecedores') && <CampoNome rotulo="Fornecedor" dica="Parte do nome" opcoes={base.fornecedores} texto={f.fornecedor} escolhidos={f.fornecedores} aoDigitar={v => mudar({ fornecedor: v })} aoEscolher={v => mudar({ fornecedores: v, fornecedor: null })} />}
        {tem('obras') && <CampoNome rotulo="Obra" dica="Parte do nome" opcoes={base.obras} texto={f.obra} escolhidos={f.obras} aoDigitar={v => mudar({ obra: v })} aoEscolher={v => mudar({ obras: v, obra: null })} />}
        {tem('pedido') && <Campo rotulo="Pedido" type="text" placeholder="ex.: 1234/26" autoComplete="off" valor={f.pedido} aoMudar={v => mudar({ pedido: v })} />}
        <button type="button" className="secundario com-icone abrir-filtros" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(!aberto)}><SlidersHorizontal size={17} />{nomes ? 'Mais filtros' : 'Período'}{escondidos > 0 && ` (${escondidos})`}</button>
        <div id={id} className={`mais-campos ${aberto ? 'aberto' : ''}`}>
          {tem('unidades') && <Selecao rotulo="Unidade" vazio="Todas" opcoes={unidades} escolhidos={f.unidades} aoMudar={v => mudar({ unidades: v })} />}
          {tem('autorizado') && (
            <label className="campo-p">Autorizado
              <select value={f.autorizado === undefined ? '' : f.autorizado ? 'sim' : 'nao'} onChange={e => mudar({ autorizado: { sim: true, nao: false }[e.target.value] })}>
                <option value="">Todos</option><option value="sim">Sim</option><option value="nao">Não</option>
              </select>
            </label>
          )}
          {tem('preco') && (
            <>
              <Campo rotulo="Preço de (R$)" type="text" inputMode="decimal" placeholder="sem mínimo" autoComplete="off" valor={f.preco_min} mostrar={mostrarPreco} ler={lerPreco} erro="Digite um número" espera={500} aoMudar={v => mudar({ preco_min: v })} />
              <Campo rotulo="Preço até (R$)" type="text" inputMode="decimal" placeholder="sem máximo" autoComplete="off" valor={f.preco_max} mostrar={mostrarPreco} ler={lerPreco} erro="Digite um número" espera={500} aoMudar={v => mudar({ preco_max: v })} />
            </>
          )}
          {tem('periodo') && (
            <div className="periodo-p">
              <div className="atalhos-p" role="group" aria-label="Período">
                {ATALHOS.map(([nome, quanto]) => {
                  const inicio = quanto && voltar(base.hoje, quanto)
                  const ligado = !f.fim && (f.inicio ?? null) === inicio
                  return <button key={nome} type="button" className={ligado ? 'ligado' : ''} aria-pressed={ligado} onClick={() => mudar({ inicio, fim: null })}>{nome}</button>
                })}
              </div>
              <Campo rotulo="Data de" type="date" valor={f.inicio} ler={lerData} erro="Data incompleta" espera={700} aoMudar={v => mudar({ inicio: v })} />
              <Campo rotulo="Data até" type="date" valor={f.fim} ler={lerData} erro="Data incompleta" espera={700} aoMudar={v => mudar({ fim: v })} />
            </div>
          )}
        </div>
      </div>
      {f.inicio && f.fim && f.inicio > f.fim && <p className="aviso" role="alert">A data inicial vem depois da final. Troque uma delas.</p>}
      {f.preco_min > f.preco_max && <p className="aviso" role="alert">O preço mínimo é maior que o máximo. Troque um deles.</p>}
      {etiquetas.length > 0 && (
        <div className="etiquetas-p" role="group" aria-label="Filtros ativos">
          {etiquetas.map(([tipo, nome, tirar, x]) => (
            <button key={`${tipo} ${x ?? ''}`} type="button" onClick={() => mudar(tirar)} title={`Tirar: ${nome}`} aria-label={`Tirar o filtro ${nome}`}><span>{nome}</span><X size={14} /></button>
          ))}
          <button type="button" className="link" onClick={() => { limpar(); setVez(vez + 1) }}>Limpar tudo</button>
        </div>
      )}
    </section>
  )
}
