# Sistemas da Instalações

Site principal: um login, uma lista de pessoas e de obras para todos os sistemas.

- `src/central`: entrada, pessoas, obras e feedbacks. `src/comum`: partes usadas por todos os sistemas.
- `supabase/migrations`: o banco. Só este repositório muda o banco do projeto. Cada sistema tem a sua área (schema).
- A segurança fica no banco (RLS). O código é público: dados da empresa ficam em `dados/`, fora do Git.

```
npm install
cp .env.example .env.local   # endereço e chave pública do Supabase
npm run dev
npm run test:db
```
