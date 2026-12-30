import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { ChartNoAxesColumn, ChevronLeft, GitCompareArrows, HardHat, ListChecks, Lock, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { supabase, msgErro } from '../lib/supabase'
import { brl, mesAno, num } from '../lib/util'
import Levantamento from './Levantamento'
import DadosObra from './DadosObra'
import Pendencias from './Pendencias'
import MaoDeObra from './MaoDeObra'
import Resumo from './Resumo'
import Comparar from './Comparar'
import { Carregando } from '../../comum/efeitos'
import '../visual-obras.css'

export default function Obra() {
  const { id } = useParams()
  const [rev, setRev] = useState(null)
  const [erro, setErro] = useState('')

  const recarregar = useCallback(async () => {
    // acha a revisão primeiro: pelo id dela o banco soma só esta obra; pelo obra_id somaria todas
    const ultima = await supabase.from('revisoes').select('id').eq('obra_id', id).order('numero', { ascending: false }).limit(1)
    if (ultima.error) return setErro(msgErro(ultima.error))
    if (!ultima.data.length) return setErro('Obra não encontrada, ou você não tem acesso a ela.')
    const { data, error } = await supabase.from('revisoes_calc').select('*').eq('id', ultima.data[0].id)
    if (error) return setErro(msgErro(error))
    if (!data.length) return setErro('Obra não encontrada, ou você não tem acesso a ela.')
    setRev(data[0])
  }, [id])
  useEffect(() => { setRev(null); setErro(''); recarregar() }, [recarregar])

  if (erro) return <p className="erro">{erro} <Link to="/orcai/obras">Voltar para as obras</Link></p>
  if (!rev) return <Carregando />
  const fechada = rev.situacao === 'fechada'
  return (
    <>
      <div className="cabeca-obra">
        <Link to="/orcai/obras" className="voltar" title="Voltar para as obras"><ChevronLeft size={20} /></Link>
        <div>
          <h2>{rev.obra} <span className="sutil">R{String(rev.numero).padStart(2, '0')}</span></h2>
          <span className="sutil pequeno">
            {fechada ? <><Lock size={12} /> Revisão fechada</> : rev.entregue_em ? <span title="A base de preços não muda mais esta obra"><Lock size={12} /> Entregue, só o gestor edita</span> : 'Em edição'} · INCC {mesAno(rev.mes_incc)}
            {rev.arredondamento === 'normal' && ' · arredondamento da planilha original'}
          </span>
        </div>
        <dl className="numeros">
          <div><dt>Material</dt><dd>{brl(rev.material)}</dd></div>
          <div><dt title="Contratos, taxas e verbas de serviço">Serviço</dt><dd>{brl(rev.servico)}</dd></div>
          <div><dt title="Equipe própria e preço por serviço">Mão de obra</dt><dd>{brl(rev.mao_obra)}</dd></div>
          {rev.area_construida > 0 && <div><dt>Por m²</dt><dd>{brl(rev.total / rev.area_construida)}</dd></div>}
          {rev.aptos > 0 && <div><dt>Por apto</dt><dd>{brl(rev.total / rev.aptos)}</dd></div>}
          <div className="forte"><dt>Total</dt><dd>{brl(rev.total)}</dd></div>
        </dl>
      </div>
      <nav className="abas abas-obra">
        <NavLink to={`/orcai/obras/${id}/levantamento`}><ListChecks size={17} />Levantamento</NavLink>
        <NavLink to={`/orcai/obras/${id}/mao-de-obra`}><HardHat size={17} />Mão de obra</NavLink>
        <NavLink to={`/orcai/obras/${id}/dados`}><SlidersHorizontal size={17} />Dados da obra</NavLink>
        <NavLink to={`/orcai/obras/${id}/resumo`}><ChartNoAxesColumn size={17} />Resumo</NavLink>
        <NavLink to={`/orcai/obras/${id}/comparar`}><GitCompareArrows size={17} />Comparar</NavLink>
        <NavLink to={`/orcai/obras/${id}/pendencias`}><TriangleAlert size={17} />Pendências {rev.pendencias > 0 && <span className="contador">{num(rev.pendencias, 0)}</span>}</NavLink>
      </nav>
      <Routes>
        <Route path="levantamento" element={<Levantamento rev={rev} aoMudar={recarregar} />} />
        <Route path="levantamento/:apr" element={<Levantamento rev={rev} aoMudar={recarregar} />} />
        <Route path="mao-de-obra" element={<MaoDeObra rev={rev} aoMudar={recarregar} />} />
        <Route path="dados" element={<DadosObra rev={rev} aoMudar={recarregar} />} />
        <Route path="resumo" element={<Resumo rev={rev} />} />
        <Route path="comparar" element={<Comparar rev={rev} />} />
        <Route path="pendencias" element={<Pendencias rev={rev} />} />
        <Route path="*" element={<Navigate to={`/orcai/obras/${id}/levantamento`} replace />} />
      </Routes>
    </>
  )
}
