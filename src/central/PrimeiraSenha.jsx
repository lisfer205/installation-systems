import { useState } from 'react'
import { useAuth } from '../comum/auth'
import FormSenha from '../comum/FormSenha'

// Quem entrou com a senha provisória cria a própria. Até lá, o banco não mostra nada.
export default function PrimeiraSenha() {
  const { pessoa, sair, recarregar } = useAuth()
  const [pronto, setPronto] = useState(false)
  return (
    <div className="centro">
      <div className="cartao login">
        <h2>Olá, {pessoa.nome.split(' ')[0]}. Crie a sua senha</h2>
        <p className="sutil">A senha que você recebeu é provisória. Escolha uma que só você saiba.</p>
        {pronto ? <p className="ok">Senha criada. Abrindo…</p> : <FormSenha aoSalvar={() => { setPronto(true); recarregar() }} aoCancelar={sair} textoCancelar="Sair" />}
      </div>
    </div>
  )
}
