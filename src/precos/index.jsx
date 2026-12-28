import { useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { DatabaseBackup, Package, RefreshCw, Search } from 'lucide-react'
import Estrutura from '../comum/Estrutura'
import { Carregando } from '../comum/efeitos'
import { useSistema } from '../comum/sistema'
import { PrecosProvider, usePrecos } from './lib'
import Pesquisa from './pages/Pesquisa'
import Insumos from './pages/Insumos'
import Insumo from './pages/Insumo'
import Atualizar from './pages/Atualizar'
import './estilo.css'

const TELAS = [
  { id: 'pesquisa', secao: 'Preços', nome: 'Pesquisar preços', icone: Search, permissao: 'ver', Tela: Pesquisa },
  { id: 'insumos', secao: 'Preços', nome: 'Materiais', icone: Package, permissao: 'ver', Tela: Insumos },
  { id: 'insumo/:id', permissao: 'ver', Tela: Insumo },
  { id: 'atualizar', secao: 'Configurações', nome: 'Atualizar base', icone: DatabaseBackup, permissao: 'configurar', semBase: true, Tela: Atualizar },
]

export default function Precos() {
  return <PrecosProvider><Corpo /></PrecosProvider>
}

function Corpo() {
  const { pode } = useSistema()
  const { base, pronto, erro, recarregar } = usePrecos()
  const [lendo, setLendo] = useState(false)
  const telas = TELAS.filter(t => pode(t.permissao))
  const secoes = ['Preços', 'Configurações'].map(s => [s, telas.filter(t => t.secao === s).map(t => ({ caminho: `/precos/${t.id}`, nome: t.nome, icone: t.icone }))]).filter(([, i]) => i.length)
  return (
    <Estrutura sistema="precos" marca={<>Preço<b>Base</b></>} secoes={secoes}
      rodape={[{ nome: 'Recarregar dados', icone: RefreshCw, girando: lendo, aoClicar: async () => { setLendo(true); await recarregar(); setLendo(false) } }]}>
      <main className="precos">
        {erro && <div className="cartao" role="alert"><p className="erro">{erro}</p><button type="button" onClick={recarregar}>Tentar de novo</button></div>}
        {!pronto ? !erro && <Carregando /> : (
          <Routes>
            {telas.map(({ id, semBase, Tela }) => <Route key={id} path={id} element={base.itens || semBase ? <Tela /> : <BaseVazia />} />)}
            <Route path="*" element={<Navigate to="/precos/pesquisa" replace />} />
          </Routes>
        )}
      </main>
    </Estrutura>
  )
}

function BaseVazia() {
  const { pode } = useSistema()
  return (
    <div className="cartao vazio">
      <h2>A base de preços está vazia</h2>
      <p className="sutil">{pode('configurar') ? 'Envie os arquivos com os pedidos de compra para começar.' : 'Um gestor precisa enviar os pedidos de compra.'}</p>
      {pode('configurar') && <Link className="botao-p" to="/precos/atualizar">Atualizar base</Link>}
    </div>
  )
}
