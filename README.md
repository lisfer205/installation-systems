# InstalSystem

Site principal: um login, uma lista de pessoas e de obras para todos os sistemas.

- `src/central`: entrada, pessoas, permissões, obras e feedbacks. `src/comum`: partes usadas por todos os sistemas.
- `src/atarefando`: lançamento de tarefas das obras. O estilo dele fica preso a `.atarefando`.
- `src/orcai`: orçamentos executivos. O cálculo fica em um lugar só, nas visões `itens_calc` e `tarefas_calc` do banco. Estilo preso a `.orcai`.
- `src/mapas`: MapaPro, os mapas de concorrência de cada obra. As datas vêm do cronograma, e a situação vem das demandas do Bora Instal. Estilo preso a `.mapas`.
- `src/precos`: PreçoBase, os preços de compra de materiais (pedidos do Sienge). A base entra pela tela "Atualizar base", um arquivo por ano, e não fica aqui. Estilo preso a `.precos`.
- Sistema novo: uma pasta em `src/`, uma linha em `SISTEMAS` (`src/App.jsx`) e uma área no banco; as permissões vêm de `central.meu_acesso`.
- `supabase/migrations`: o banco. Só este repositório muda o banco do projeto. Cada sistema tem a sua área (schema). `supabase/copias`: cópias únicas das tabelas antigas.
- A segurança fica no banco (RLS). O código é público: dados da empresa ficam em `dados/`, fora do Git.

```
npm install
cp .env.example .env.local   # endereço e chave pública do Supabase
npm run dev
npm run test:db
```
