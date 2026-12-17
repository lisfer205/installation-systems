import { useEffect, useRef } from 'react'
import { msgErro } from '../../comum/supabase'
import { area, useBora } from '../lib/dados'
import { limparHtml } from '../lib/html'
import Mural from '../anotacoes/anotacoes'
import '../anotacoes/anotacoes.css'

const CHAMADAS = {
  salvar: a => ['salvar_anotacoes', { p_notas: a.notas.map(n => ({ ...n, conteudo: limparHtml(n.conteudo) })) }],
  excluir: a => ['excluir_anotacoes', { p_ids: a.ids }],
  caderno: a => ['salvar_caderno', { p: a.caderno }],
  caderno_excluir: a => ['excluir_caderno', { p_id: a.id }],
}

// Liga o mural às gravações: cada ação vai para o banco e a resposta volta junto com o que está gravado.
export default function Anotacoes() {
  const { u, avisar } = useBora()
  const caixa = useRef(null)
  const nome = u.nome.split(' ')[0]
  useEffect(() => {
    const mural = new Mural(caixa.current)
    let gravado = { notas: [], cadernos: [] }
    let lidoEm = 0
    const mostrar = resultado => mural.receber({ ...gravado, nome, resultado })
    async function ler() {
      const { data, error } = await area.rpc('minhas_anotacoes')
      if (error) return error
      lidoEm = Date.now()
      gravado = { cadernos: data.cadernos, notas: data.notas.map(n => ({ ...n, conteudo: limparHtml(n.conteudo) })) }
    }
    // Continua mesmo depois de sair da tela: o que ainda faltava salvar é enviado.
    mural.dispararAcao = async (_, acao) => {
      const { data, error: falha } = await area.rpc(...CHAMADAS[acao.tipo](acao))
      const error = falha ?? await ler()       // se não deu para reler, manda de novo: o banco reconhece o que já gravou
      mostrar({
        pedido: acao.pedido, ...(acao.tipo === 'salvar' ? data : {}),
        ...(error && { erro: msgErro(error), erro_tipo: error.code === 'P0001' ? 'regra' : 'dados' }),
      })
    }
    const abrir = async () => {
      const erro = await ler()
      if (erro) avisar('erro', msgErro(erro)); else mostrar()
    }
    abrir()
    // voltou para a aba depois de um tempo: busca o que mudou em outro aparelho
    const voltou = () => document.visibilityState === 'visible' && Date.now() - lidoEm > 60000 && !mural.voo && abrir()
    document.addEventListener('visibilitychange', voltou)
    return () => {
      document.removeEventListener('visibilitychange', voltou)
      mural.fecharEditor()
      mural.destruir()
      mural.app.remove()
    }
  }, [nome, avisar])
  return (
    <>
      <h2>Minhas anotações</h2>
      <p className="sutil">Seu cantinho para anotar o que quiser: post-its com texto formatado, listas de tarefas e cadernos. Salva sozinho enquanto você escreve.</p>
      <div ref={caixa} />
    </>
  )
}
