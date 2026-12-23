import { useState } from 'react'
import { useAuth } from '../comum/auth'
import FormSenha from '../comum/FormSenha'
import './visual-inicio.css'

// Quem entrou com a senha provisória cria a própria. Até lá, o banco não mostra nada.
export default function PrimeiraSenha() {
  const { pessoa, sair, recarregar } = useAuth()
  const [pronto, setPronto] = useState(false)
  return (
    <div className="centro entrada">
      <div className="cartao login">
        <div className="entrada-faixa">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="48" height="48" />
          <h2>Olá, {pessoa.nome.split(' ')[0]}. Crie a sua senha</h2>
        </div>
        <div className="entrada-corpo">
          <p className="sutil">A senha que você recebeu é provisória. Escolha uma que só você saiba.</p>
          {pronto ? <p className="ok">Senha criada. Abrindo…</p> : <FormSenha aoSalvar={() => { setPronto(true); recarregar() }} aoCancelar={sair} textoCancelar="Sair" />}
        </div>
      </div>
    </div>
  )
}
