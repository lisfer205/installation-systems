-- =============================================================================
-- Atarefando — área própria no banco (schema "atarefando")
-- Gestão de tarefas da mão de obra nas obras
--
-- É o estado final das migrations antigas (schema "public"), com as mesmas regras. O que mudou:
--   * pessoas, perfis, permissões, exceções e as obras de cada um vêm da Central;
--   * a obra é cadastrada na Central e incluída aqui (obras_do_sistema); "obras" é a visão das duas;
--   * feedbacks ficam na Central.
--
-- Travas principais:
--   * um item (obra + tarefa + local) não passa de 100% executado;
--   * um colaborador não tem duas tarefas abertas nem horários sobrepostos;
--   * nada é apagado: toda alteração vai para o histórico.
-- =============================================================================
create extension if not exists btree_gist;
create schema atarefando;
grant usage on schema atarefando to authenticated;
set search_path = atarefando;
set check_function_bodies = off;      -- as funções se chamam entre si, fora de ordem

-- -----------------------------------------------------------------------------
-- Catálogo de permissões e os perfis
-- -----------------------------------------------------------------------------
insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('atarefando', 10, 'Telas',      'tela_lancar',        'Ver a tela Lançar', null),
  ('atarefando', 11, 'Telas',      'tela_relatorio',     'Ver o Relatório', 'Mostra os lançamentos das obras que a pessoa vê.'),
  ('atarefando', 12, 'Telas',      'tela_obras',         'Ver a tela Obras', 'Consultar locais, tarefas e preços. Alterar depende dos cadastros.'),
  ('atarefando', 20, 'Obras',      'todas_obras',        'Ver e lançar em todas as obras', 'Sem esta, só nas obras escolhidas para a pessoa (tela Pessoas).'),
  ('atarefando', 30, 'Lançar',     'lancar_tarefa',      'Lançar tarefa', null),
  ('atarefando', 31, 'Lançar',     'lancar_retrabalho',  'Lançar retrabalho', null),
  ('atarefando', 32, 'Lançar',     'lancar_adicional',   'Lançar adicional', null),
  ('atarefando', 33, 'Lançar',     'lancar_improdutivo', 'Lançar improdutivo', null),
  ('atarefando', 34, 'Lançar',     'lancar_premio',      'Lançar prêmio', null),
  ('atarefando', 35, 'Lançar',     'lancar_retroativo',  'Informar horário passado', 'Sem esta, só "Começar agora".'),
  ('atarefando', 40, 'Andamento',  'andamento_outros',   'Concluir e cancelar lançamentos de outras pessoas', 'Sem esta, só os que a própria pessoa lançou. O líder da obra sempre mexe nos lançamentos dos membros.'),
  ('atarefando', 51, 'Aprovação',  'fechar_competencia', 'Fechar a competência', 'Fase 2.'),
  ('atarefando', 60, 'Valores',    'ver_valores',        'Ver valores em R$', 'Esconde os valores nas telas e no relatório.'),
  ('atarefando', 61, 'Valores',    'ver_salarios',       'Ver salários', 'Dos colaboradores que trabalharam nas obras da pessoa.'),
  ('atarefando', 70, 'Cadastros',  'cad_obras',          'Obras: incluir, encerrar e retirar do Atarefando', 'O nome e a cidade são da lista de obras do site principal.'),
  ('atarefando', 71, 'Cadastros',  'cad_locais',         'Torres, pavimentos, aptos e áreas comuns', null),
  ('atarefando', 72, 'Cadastros',  'cad_precos',         'Tarefas e preços', null),
  ('atarefando', 73, 'Cadastros',  'cad_valor_funcao',   'Valor por função', null),
  ('atarefando', 74, 'Cadastros',  'cad_colaboradores',  'Colaboradores, salários e importação do LG', null),
  ('atarefando', 75, 'Cadastros',  'cad_funcoes',        'Funções operacionais e de-para do LG', null),
  ('atarefando', 80, 'Relatórios', 'exportar',           'Exportar para Excel', null);

update central.perfis set cargo = 'gestor' where sistema_id = 'atarefando' and nome = 'Gestor';
update central.perfis set cargo = 'lider',
       permissoes = array['tela_lancar', 'tela_obras', 'lancar_tarefa', 'lancar_retrabalho', 'lancar_adicional',
                          'lancar_improdutivo', 'lancar_retroativo', 'andamento_outros', 'ver_valores', 'ver_salarios']
 where sistema_id = 'atarefando' and nome = 'Líder';
update central.perfis set cargo = 'membro',
       permissoes = array['tela_lancar', 'tela_obras', 'lancar_tarefa', 'lancar_retrabalho', 'lancar_adicional',
                          'lancar_improdutivo', 'lancar_retroativo', 'ver_valores']
 where sistema_id = 'atarefando' and nome = 'Membro';

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type tipo_local        as enum ('torre', 'pavimento', 'apto', 'area_comum');
-- em que tipo de local a tarefa é lançada
create type nivel_tarefa      as enum ('apto', 'pavimento', 'torre', 'verba');
create type tipo_lancamento   as enum ('tarefa', 'retrabalho', 'adicional', 'premio', 'improdutivo');
create type status_lancamento as enum ('em_execucao', 'concluido', 'aprovado', 'recusado', 'cancelado', 'fechado');
create type categoria_funcao  as enum ('oficial', 'meio_oficial', 'ajudante', 'nao_producao');

-- -----------------------------------------------------------------------------
-- Obras que usam o Atarefando. Encerrar aqui não encerra nos outros sistemas.
-- -----------------------------------------------------------------------------
create table obras_do_sistema (
  id    int primary key references central.obras,
  ativa boolean not null default true
);

create view obras with (security_invoker = true) as
select o.id, o.nome, o.cidade, o.spe, o.cnpj, o.centro_custo, s.ativa and o.ativa as ativa
from obras_do_sistema s
join central.obras o on o.id = s.id;

-- -----------------------------------------------------------------------------
-- Funções operacionais e valor por função (D6, D6b, D6c)
--   valor-hora = salário de referência ÷ 22 ÷ 8,8   (sem PIV)
--   diária     = salário de referência ÷ 22
-- -----------------------------------------------------------------------------
create table funcoes (
  id            smallserial primary key,
  nome          text not null unique,
  disciplina    text,                       -- ELE, HDS… (null = ambas)
  categoria     categoria_funcao not null,
  -- na divisão 60/40 (D4): em qual grupo a função entra
  grupo_divisao text not null default 'oficial' check (grupo_divisao in ('oficial', 'ajudante'))
);

create table obra_funcao_valor (
  id                 serial primary key,
  obra_id            int not null references obras_do_sistema on delete cascade,
  funcao_id          smallint not null references funcoes,
  salario_referencia numeric(12,2) not null check (salario_referencia > 0),
  vigente_desde      date not null default current_date,
  unique (obra_id, funcao_id, vigente_desde)
);

-- de-para do cargo do LG: só SUGERE a função operacional na importação
create table cargos_lg (
  cargo     text primary key,
  funcao_id smallint references funcoes on delete set null
);

-- -----------------------------------------------------------------------------
-- Locais da obra: torre → pavimento → apto; áreas comuns
--   peso: fração do pavimento que conta como "tipo" (D18)
--   ala: só em apto; agrupa e permite escolher a ala inteira no Lançar
-- -----------------------------------------------------------------------------
create table locais (
  id      serial primary key,
  obra_id int not null references obras_do_sistema on delete cascade,
  pai_id  int references locais on delete cascade,
  tipo    tipo_local not null,
  nome    text not null,
  ordem   int not null default 0,
  peso    numeric(5,3) not null default 1 check (peso > 0 and peso <= 1),
  ativo   boolean not null default true,
  ala     text,
  unique nulls not distinct (obra_id, pai_id, nome),
  constraint ala_so_em_apto check (ala is null or (tipo = 'apto' and length(trim(ala)) > 0))
);
create index on locais (obra_id, tipo);
create index on locais (pai_id);

-- -----------------------------------------------------------------------------
-- Serviços, tarefas da obra (vêm do orçamento) e preços com vigência
-- -----------------------------------------------------------------------------
create table servicos (
  id         serial primary key,
  codigo     text not null unique,
  descricao  text not null,
  disciplina text not null,
  ativo      boolean not null default true
);

create table tarefas_obra (
  id               serial primary key,
  obra_id          int not null references obras_do_sistema on delete cascade,
  servico_id       int references servicos,          -- ligação ao catálogo padrão (pode vir depois)
  codigo           text,                             -- código na planilha da obra
  descricao        text not null,
  disciplina       text not null,
  apropriacao      text,                             -- código da apropriação no Sienge
  nivel            nivel_tarefa not null,
  torre_id         int references locais,            -- preço específico de uma torre (null = todas)
  horas_planejadas numeric(10,2),
  ativa            boolean not null default true,
  origem           text,                             -- arquivo/aba de onde veio
  criada_em        timestamptz not null default now(),
  unique nulls not distinct (obra_id, descricao, nivel, torre_id)
);
create index on tarefas_obra (obra_id);

create table precos (
  id            serial primary key,
  tarefa_id     int not null references tarefas_obra on delete cascade,
  -- valor por unidade do nível (por apto, por pavimento, por torre ou a verba inteira), sem PIV e sem imposto
  valor         numeric(12,2) not null check (valor >= 0),
  vigente_desde date not null default current_date,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  unique (tarefa_id, vigente_desde)
);

-- -----------------------------------------------------------------------------
-- Colaboradores (importados do LG) e salários com vigência
-- -----------------------------------------------------------------------------
create table colaboradores (
  id           serial primary key,
  matricula    text unique,
  nome         text not null,
  funcao_id    smallint references funcoes,
  ativo        boolean not null default true,
  admissao     date,
  criado_em    timestamptz not null default now(),
  centro_custo text,                        -- como vieram do LG
  cargo_lg     text
);

create table salarios (
  id             serial primary key,
  colaborador_id int not null references colaboradores on delete cascade,
  valor          numeric(12,2) not null check (valor > 0),
  vigente_desde  date not null,
  unique (colaborador_id, vigente_desde)
);

-- -----------------------------------------------------------------------------
-- Competências (16 a 15). referencia = 1º dia do mês de pagamento
-- -----------------------------------------------------------------------------
create table competencias (
  referencia  date primary key check (extract(day from referencia) = 1),
  inicio      date not null,
  fim         date not null,
  status      text not null default 'aberta' check (status in ('aberta', 'em_revisao', 'fechada')),
  fechada_por uuid references central.pessoas,
  fechada_em  timestamptz
);

-- -----------------------------------------------------------------------------
-- Lançamentos: quem, quando e em que etapa da aprovação
--   Lançamento concluído entra em aprovação numa ETAPA:
--     membro → 'lider' (se a obra tem líder; senão 'gestor');  líder e gestor → 'gestor'.
--   O líder da obra aprova a etapa 'lider' (sobe para 'gestor'); o gestor dá a aprovação final.
--   Devolver: etapa 'devolvido' com comentário; quem lançou corrige e reenvia. Recusar libera o saldo.
-- -----------------------------------------------------------------------------
create table lancamentos (
  id                     bigserial primary key,
  tipo                   tipo_lancamento not null,
  obra_id                int not null references obras_do_sistema,
  valor_total            numeric(12,2),
  inicio                 timestamptz not null,
  termino                timestamptz,
  status                 status_lancamento not null default 'em_execucao',
  descricao              text,      -- adicional / prêmio: o que foi feito
  causa                  text,      -- retrabalho: causa (D7)
  motivo_improdutivo     text,
  justificativa          text,      -- cancelamento, recusa
  lancamento_original_id bigint references lancamentos,
  competencia            date,
  lancado_por            uuid not null default auth.uid() references central.pessoas,
  lancado_em             timestamptz not null default now(),
  concluido_em           timestamptz,
  aprovado_por           uuid references central.pessoas,
  aprovado_em            timestamptz,
  horas                  numeric(6,2),
  horas_fora             numeric(8,2),
  etapa                  text check (etapa in ('lider', 'gestor', 'devolvido')),
  aprovado_lider_por     uuid references central.pessoas,
  aprovado_lider_em      timestamptz,
  devolucao              text,

  constraint termino_depois_do_inicio check (termino is null or termino > inicio),
  constraint concluido_tem_termino    check (status in ('em_execucao', 'cancelado') or termino is not null),
  constraint retrabalho_tem_causa     check (tipo <> 'retrabalho' or length(trim(coalesce(causa, ''))) > 0),
  constraint adicional_tem_descricao  check (tipo not in ('adicional', 'premio') or length(trim(coalesce(descricao, ''))) > 0),
  constraint improdutivo_tem_motivo   check (tipo <> 'improdutivo' or length(trim(coalesce(motivo_improdutivo, ''))) > 0),
  constraint cancelado_tem_motivo     check (status not in ('cancelado', 'recusado') or length(trim(coalesce(justificativa, ''))) > 0),
  constraint etapa_so_em_aprovacao    check ((status = 'concluido') = (etapa is not null)),
  constraint devolvido_tem_motivo     check (etapa is distinct from 'devolvido' or length(trim(coalesce(devolucao, ''))) > 0)
);
create index on lancamentos (obra_id, status);
create index on lancamentos (competencia);

-- Quem executou e quanto cabe a cada um (D4: 60% oficiais / 40% ajudantes, editável)
create table lancamento_colaboradores (
  lancamento_id  bigint not null references lancamentos on delete cascade,
  colaborador_id int not null references colaboradores,
  participacao   numeric(5,2) check (participacao > 0 and participacao <= 100),   -- só tarefa e prêmio
  valor          numeric(12,2),
  -- cópias mantidas por gatilho, usadas nas travas abaixo
  periodo        tstzrange not null,
  ativo          boolean not null default true,
  primary key (lancamento_id, colaborador_id),
  -- D8: nada de duas tarefas abertas nem horários sobrepostos para o mesmo colaborador
  constraint sem_sobreposicao exclude using gist (colaborador_id with =, periodo with &&) where (ativo)
);
create index on lancamento_colaboradores (colaborador_id);

-- O que foi feito e onde
create table lancamento_itens (
  id             bigserial primary key,
  lancamento_id  bigint not null references lancamentos on delete cascade,
  tarefa_id      int not null references tarefas_obra,
  local_id       int not null references locais,
  percentual     smallint check (percentual between 1 and 100),   -- D3 (só tarefa)
  quantidade     numeric(10,3) not null default 1 check (quantidade > 0),
  valor_unitario numeric(12,2),
  valor          numeric(12,2),
  -- cópias do lançamento mantidas por gatilho, usadas na trava
  tipo           tipo_lancamento not null,
  ativo          boolean not null default true,
  unique (lancamento_id, tarefa_id, local_id)
);
create index on lancamento_itens (tarefa_id, local_id) where tipo = 'tarefa' and ativo;
create index on lancamento_itens (lancamento_id);

-- Sugestões: correção de lançamento (proposta no formato do editar_lancamento, decidida por quem pode
-- editar) e ajuste na base da obra (texto e print, decidido pelo gestor)
create table sugestoes (
  id            bigserial primary key,
  tipo          text not null check (tipo in ('lancamento', 'base')),
  obra_id       int not null references obras_do_sistema on delete cascade,
  lancamento_id bigint references lancamentos on delete cascade,
  assunto       text,                -- base: Tarefas e preços, Locais, Valor por função, Outro
  texto         text,                -- comentário de quem sugere
  proposta      jsonb,               -- lançamento: o mesmo formato do editar_lancamento()
  resumo        text[],              -- lançamento: as mudanças em palavras ("Torre A · 501: 50% → 70%")
  anexo         text,                -- caminho no bucket "atarefando": <pessoa>/<arquivo>
  status        text not null default 'pendente' check (status in ('pendente', 'aceita', 'recusada')),
  resposta      text,
  criado_por    uuid not null default auth.uid() references central.pessoas,
  criado_em     timestamptz not null default now(),
  decidido_por  uuid references central.pessoas,
  decidido_em   timestamptz,
  constraint lancamento_tem_proposta check (tipo <> 'lancamento' or (lancamento_id is not null and proposta is not null)),
  constraint base_tem_texto          check (tipo <> 'base' or length(trim(coalesce(texto, ''))) > 0)
);
create index on sugestoes (status, obra_id);
create index on sugestoes (lancamento_id);

-- Alerta do colaborador cujas tarefas não cobriram o salário (D5)
create table alertas_colaborador (
  id             bigserial primary key,
  colaborador_id int not null references colaboradores,
  competencia    date not null,
  tipo           text not null default 'tarefas_abaixo_do_salario',
  prejuizo       numeric(12,2),
  aberto_em      timestamptz not null default now(),
  justificativa  text,
  fechado_por    uuid references central.pessoas,
  fechado_em     timestamptz,
  constraint fechado_justificado check (fechado_em is null or length(trim(coalesce(justificativa, ''))) > 0)
);

-- Histórico de tudo (nada é apagado)
create table historico (
  id          bigserial primary key,
  tabela      text not null,
  registro_id text not null,
  acao        text not null,
  antes       jsonb,
  depois      jsonb,
  usuario     uuid default auth.uid(),
  em          timestamptz not null default now()
);
create index on historico (tabela, registro_id);
create index historico_por_lancamento on historico (tabela, ((coalesce(depois, antes) ->> 'lancamento_id')))
  where tabela in ('lancamento_itens', 'lancamento_colaboradores');

-- =============================================================================
-- Quem pode o quê (security definer: leem sem passar pelas travas de linha)
-- =============================================================================
create function tem(p text) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select p = any (central.permissoes_de(auth.uid(), 'atarefando'))
$$;

-- tem acesso ao Atarefando, não está bloqueado e já criou a própria senha
create function eh_usuario() returns boolean
language sql stable security definer set search_path = atarefando as $$
  select exists (select 1 from central.acessos a join central.pessoas p on p.id = a.pessoa_id
                  where a.pessoa_id = auth.uid() and a.sistema_id = 'atarefando' and p.ativo and not p.senha_provisoria)
$$;

-- perfil Gestor do Atarefando
create function eh_gestor() returns boolean
language sql stable security definer set search_path = atarefando as $$
  select eh_usuario() and exists (select 1 from central.acessos a join central.perfis f on f.id = a.perfil_id
                                   where a.pessoa_id = auth.uid() and a.sistema_id = 'atarefando' and f.tudo)
$$;

create function minhas_obras() returns setof int
language sql stable security definer set search_path = atarefando as $$
  select obra_id from central.acesso_obras
   where pessoa_id = auth.uid() and sistema_id = 'atarefando' and eh_usuario()
$$;

create function pode_ver_obra(o int) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select tem('todas_obras') or o in (select minhas_obras())
$$;

-- D12/D12b: o líder vê os colaboradores que já trabalharam nas obras dele (histórico inteiro)
create function colaboradores_visiveis() returns setof int
language sql stable security definer set search_path = atarefando as $$
  select distinct lc.colaborador_id
  from lancamento_colaboradores lc
  join lancamentos l on l.id = lc.lancamento_id
  where l.obra_id in (select minhas_obras())
$$;

create function pode_ver_lancamento(l_id bigint, l_obra int) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select pode_ver_obra(l_obra)
      or exists (select 1 from lancamento_colaboradores lc
                 where lc.lancamento_id = l_id
                   and lc.colaborador_id in (select colaboradores_visiveis()))
$$;

-- cargo na escada de aprovação: membro, líder ou gestor
create function cargo_de(p_usuario uuid) returns text
language sql stable security definer set search_path = atarefando as $$
  select coalesce((select f.cargo from central.acessos a
                     join central.pessoas p on p.id = a.pessoa_id
                     join central.perfis f on f.id = a.perfil_id
                    where a.pessoa_id = p_usuario and a.sistema_id = 'atarefando' and p.ativo), 'membro')
$$;

create function meu_cargo() returns text
language sql stable security definer set search_path = atarefando as $$
  select cargo_de(auth.uid())
$$;

create function sou_gestor() returns boolean
language sql stable security definer set search_path = atarefando as $$
  select cargo_de(auth.uid()) = 'gestor'
$$;

-- líder ligado à obra (tela Pessoas)
create function lider_da_obra(p_usuario uuid, p_obra int) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select cargo_de(p_usuario) = 'lider'
     and exists (select 1 from central.acesso_obras
                  where pessoa_id = p_usuario and sistema_id = 'atarefando' and obra_id = p_obra)
$$;

-- primeira etapa da aprovação de quem lançou
create function etapa_inicial(p_obra int, p_autor uuid) returns text
language sql stable security definer set search_path = atarefando as $$
  select case when cargo_de(p_autor) = 'membro'
               and exists (select 1 from central.acesso_obras o
                            where o.sistema_id = 'atarefando' and o.obra_id = p_obra
                              and o.pessoa_id <> p_autor and cargo_de(o.pessoa_id) = 'lider')
              then 'lider' else 'gestor' end
$$;

-- a transação está dentro de uma das funções do fluxo de aprovação?
create function em_fluxo() returns boolean
language sql stable set search_path = atarefando as $$
  select coalesce(current_setting('atarefando.fluxo', true), '') = 'on'
$$;

-- Quem pode editar (itens, equipe, horário), concluir ou cancelar
create function pode_editar_lancamento(l lancamentos) returns boolean
language plpgsql stable security definer set search_path = atarefando as $$
declare
  v_eu    uuid := auth.uid();
  v_cargo text := cargo_de(auth.uid());
begin
  if l.status not in ('em_execucao', 'concluido') or not pode_ver_obra(l.obra_id) then
    return false;
  end if;
  if v_cargo = 'gestor' then
    return true;
  end if;
  -- quem lançou: até alguém acima aprovar
  if l.lancado_por = v_eu then
    return l.status = 'em_execucao' or l.aprovado_lider_por is null;
  end if;
  -- líder da obra: lançamentos dos membros, até o gestor aprovar
  if v_cargo = 'lider' and lider_da_obra(v_eu, l.obra_id) and cargo_de(l.lancado_por) = 'membro' then
    return true;
  end if;
  -- em execução: concluir e cancelar o de outras pessoas
  return l.status = 'em_execucao' and tem('andamento_outros');
end $$;

create function pode_editar_lancamento_id(p_id bigint) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select coalesce((select pode_editar_lancamento(l) from lancamentos l where l.id = p_id), false)
$$;

-- Quem decide (aprova, devolve, recusa) o lançamento na etapa em que ele está
create function pode_decidir_lancamento(l lancamentos) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select l.status = 'concluido' and pode_ver_obra(l.obra_id) and (
           sou_gestor()
        or (l.etapa = 'lider' and l.lancado_por <> auth.uid()
            and lider_da_obra(auth.uid(), l.obra_id) and cargo_de(l.lancado_por) = 'membro'))
$$;

-- quem pode mexer nos itens e na equipe de um lançamento
create function pode_alterar_lancamento(l lancamentos) returns void
language plpgsql stable security definer set search_path = atarefando as $$
begin
  if not pode_ver_obra(l.obra_id) then
    raise exception 'Você não tem acesso a esta obra.';
  end if;
  if l.status = 'fechado' then
    raise exception 'Lançamento % já está fechado na competência.', l.id;
  end if;
  if em_fluxo() then
    return;   -- o próprio lançamento atualizando itens e equipe (cancelar, aprovar, mudar horário)
  end if;
  if not pode_editar_lancamento(l) then
    raise exception 'Você não pode mais alterar o lançamento % (%).%', l.id,
      case when l.status = 'concluido' and l.aprovado_lider_por is not null then 'já aprovado pelo líder'
           when l.status = 'concluido' then 'em aprovação'
           else l.status::text end,
      case when l.status = 'concluido' then ' Envie uma sugestão de correção.' else '' end;
  end if;
end $$;

create function pode_decidir_sugestao(s sugestoes) returns boolean
language sql stable security definer set search_path = atarefando as $$
  select s.status = 'pendente' and (
           sou_gestor()
        or (s.tipo = 'lancamento' and pode_editar_lancamento_id(s.lancamento_id)))
$$;

-- =============================================================================
-- Datas, horas, preços e divisão
-- =============================================================================
-- dia 16/11 a 15/12 → competência 01/12
create function competencia_de(t timestamptz) returns date
language sql stable set search_path = atarefando as $$
  select case
    when extract(day from (t at time zone 'America/Sao_Paulo')) >= 16
      then (date_trunc('month', (t at time zone 'America/Sao_Paulo')) + interval '1 month')::date
    else date_trunc('month', (t at time zone 'America/Sao_Paulo'))::date
  end
$$;

-- Horas
-- Trechos de trabalho do expediente num dia (vazio no sábado e no domingo)
create function expediente_do_dia(d date) returns table (ini timestamptz, fim timestamptz)
language sql stable set search_path = atarefando as $$
  select (d + j.a) at time zone 'America/Sao_Paulo', (d + j.b) at time zone 'America/Sao_Paulo'
  from (values (time '07:00', time '12:00'),
               (time '13:12', case when extract(isodow from d) = 5 then time '16:00' else time '17:00' end)) j(a, b)
  where extract(isodow from d) between 1 and 5
$$;

-- Horas entre início e término, descontando o almoço (12:00–13:12)
create function horas_uteis(i timestamptz, t timestamptz) returns numeric
language sql stable strict set search_path = atarefando as $$
  select round(greatest(0,
           extract(epoch from (t - i))
           - coalesce((
               select sum(greatest(0, extract(epoch from
                        least(t, (d::date + time '13:12') at time zone 'America/Sao_Paulo')
                      - greatest(i, (d::date + time '12:00') at time zone 'America/Sao_Paulo'))))
               from generate_series((i at time zone 'America/Sao_Paulo')::date::timestamp,
                                    (t at time zone 'America/Sao_Paulo')::date::timestamp, interval '1 day') d), 0)
         ) / 3600.0, 2)
$$;

-- Horas dentro do expediente
create function horas_expediente(i timestamptz, t timestamptz) returns numeric
language sql stable strict set search_path = atarefando as $$
  select round(coalesce((
           select sum(greatest(0, extract(epoch from least(t, e.fim) - greatest(i, e.ini))))
           from generate_series((i at time zone 'America/Sao_Paulo')::date::timestamp,
                                (t at time zone 'America/Sao_Paulo')::date::timestamp, interval '1 day') d,
                expediente_do_dia(d::date) e), 0) / 3600.0, 2)
$$;

-- Preço vigente de uma tarefa numa data
create function preco_vigente(t int, d date) returns numeric
language sql stable set search_path = atarefando as $$
  select valor from precos
  where tarefa_id = t and vigente_desde <= d
  order by vigente_desde desc
  limit 1
$$;

-- Valor-hora da função na obra numa data (D6c: salário ÷ 22 ÷ 8,8, sem PIV)
create function valor_hora(p_obra int, p_funcao smallint, d date) returns numeric
language sql stable set search_path = atarefando as $$
  select round(salario_referencia / 22 / 8.8, 2)
  from obra_funcao_valor
  where obra_id = p_obra and funcao_id = p_funcao and vigente_desde <= d
  order by vigente_desde desc
  limit 1
$$;

-- Quanto cabe a um colaborador num lançamento
create function valor_do_colaborador(l lancamentos, p_colab int, p_participacao numeric) returns numeric
language plpgsql stable security definer set search_path = atarefando as $$
declare
  v_funcao smallint;
  v_nome   text;
  v_vh     numeric;
begin
  if l.tipo in ('tarefa', 'premio') then
    return case when l.valor_total is null or p_participacao is null then null
                else round(l.valor_total * p_participacao / 100.0, 2) end;
  elsif l.tipo = 'improdutivo' then
    return 0;
  end if;

  -- adicional e retrabalho: horas × valor-hora da função do colaborador na obra
  select funcao_id, nome into v_funcao, v_nome from colaboradores where id = p_colab;
  if v_funcao is null then
    raise exception 'O colaborador % está sem função cadastrada.', v_nome;
  end if;
  v_vh := valor_hora(l.obra_id, v_funcao, (l.inicio at time zone 'America/Sao_Paulo')::date);
  if v_vh is null then
    raise exception 'A função % não tem valor definido nesta obra (aba "Valor por função").',
      (select nome from funcoes where id = v_funcao);
  end if;
  return case when l.horas is null then null else round(l.horas * v_vh, 2) end;
end $$;

-- Divisão padrão (D4/D4b): 60% entre os oficiais e 40% entre os ajudantes;
-- se só há um grupo, 100% dividido igualmente. O primeiro absorve o arredondamento.
create function divisao_padrao(p_colabs int[]) returns table (colaborador_id int, participacao numeric)
language sql stable security definer set search_path = atarefando as $$
  with c as (
    select x.id, x.ord, coalesce(f.grupo_divisao, 'oficial') as g
    from unnest(p_colabs) with ordinality as x(id, ord)
    left join colaboradores co on co.id = x.id
    left join funcoes f on f.id = co.funcao_id
  ), n as (
    select count(*) filter (where g = 'oficial') as nof, count(*) filter (where g = 'ajudante') as naj from c
  ), b as (
    select c.id, c.ord,
           round(case when n.nof = 0 or n.naj = 0 then 100.0 / (n.nof + n.naj)
                      when c.g = 'oficial' then 60.0 / n.nof
                      else 40.0 / n.naj end, 2) as p
    from c, n
  )
  select b.id, b.p + case when b.ord = 1 then 100 - (select sum(p) from b) else 0 end
  from b order by b.ord
$$;

-- =============================================================================
-- Gatilhos
-- =============================================================================
-- Histórico genérico
create function registrar_historico() returns trigger
language plpgsql security definer set search_path = atarefando as $$
begin
  insert into historico (tabela, registro_id, acao, antes, depois)
  values (
    tg_table_name,
    coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id'),
             concat_ws(':', to_jsonb(coalesce(new, old)) ->> 'lancamento_id', to_jsonb(coalesce(new, old)) ->> 'colaborador_id')),
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger hist after insert or update or delete on lancamentos              for each row execute function registrar_historico();
create trigger hist after insert or update or delete on lancamento_colaboradores for each row execute function registrar_historico();
create trigger hist after insert or update or delete on lancamento_itens         for each row execute function registrar_historico();
create trigger hist after insert or update or delete on precos                   for each row execute function registrar_historico();
create trigger hist after insert or update or delete on tarefas_obra             for each row execute function registrar_historico();
create trigger hist after insert or update or delete on salarios                 for each row execute function registrar_historico();
create trigger hist after insert or update or delete on obra_funcao_valor        for each row execute function registrar_historico();
create trigger hist after insert or update or delete on alertas_colaborador      for each row execute function registrar_historico();
create trigger hist after insert or update or delete on sugestoes                for each row execute function registrar_historico();
create trigger hist after insert or update or delete on obras_do_sistema         for each row execute function registrar_historico();

-- Gatilho do lançamento
create function validar_lancamento() returns trigger
language plpgsql security definer set search_path = atarefando as $$
declare
  v_fluxo  boolean := em_fluxo();
  v_comp   competencias;
  v_rotulo text;
begin
  if tg_op = 'UPDATE' then
    if old.status = 'fechado' then
      raise exception 'Lançamento % já está fechado na competência e não pode ser alterado.', old.id;
    end if;
    if old.status in ('cancelado', 'recusado') and new.status <> old.status then
      raise exception 'Lançamento % está %: faça um lançamento novo em vez de reabrir.', old.id, old.status;
    end if;
    if new.tipo <> old.tipo or new.obra_id <> old.obra_id then
      raise exception 'Tipo e obra do lançamento não mudam: cancele e lance de novo.';
    end if;
  end if;

  -- Competência fechada não recebe nada novo
  new.competencia := competencia_de(new.inicio);
  select * into v_comp from competencias where referencia = new.competencia;
  if found and v_comp.status = 'fechada' and new.status <> 'fechado' then
    raise exception 'A competência %/% está fechada.', extract(month from new.competencia), extract(year from new.competencia);
  end if;

  if not pode_ver_obra(new.obra_id) then
    raise exception 'Você não tem acesso a esta obra.';
  end if;

  -- Aprovação, recusa e etapa: só pelas funções do fluxo
  if not v_fluxo then
    if tg_op = 'INSERT' then
      if new.status not in ('em_execucao', 'concluido') then
        raise exception 'Lançamento novo entra em execução ou concluído.';
      end if;
      new.aprovado_lider_por := null; new.aprovado_lider_em := null; new.devolucao := null;
    else
      if new.status in ('aprovado', 'recusado') and new.status <> old.status then
        raise exception 'Aprovar, devolver e recusar só pelos botões da tela Aprovação.';
      end if;
      new.etapa := old.etapa;
      new.aprovado_lider_por := old.aprovado_lider_por; new.aprovado_lider_em := old.aprovado_lider_em;
      new.devolucao := old.devolucao;
    end if;
  end if;
  if new.status = 'fechado' and (tg_op = 'INSERT' or old.status <> 'fechado') and not tem('fechar_competencia') then
    raise exception 'Sem permissão para fechar a competência.';
  end if;

  if tg_op = 'INSERT' then
    if not tem('lancar_' || new.tipo) then
      select lower(rotulo) into v_rotulo from central.permissoes where sistema_id = 'atarefando' and chave = 'lancar_' || new.tipo;
      raise exception 'Seu perfil não tem permissão para %.', coalesce(v_rotulo, new.tipo::text);
    end if;
    if not tem('lancar_retroativo') and (new.inicio < now() - interval '30 minutes' or new.termino is not null) then
      raise exception 'Seu perfil só permite lançar começando agora (sem informar horário passado).';
    end if;
    new.lancado_por := auth.uid();
    new.lancado_em  := now();
  else
    new.lancado_por := old.lancado_por;
    new.lancado_em  := old.lancado_em;
    if not v_fluxo and not pode_editar_lancamento(old) then
      raise exception 'Você não pode alterar o lançamento % (%).', old.id,
        case when old.status = 'concluido' and old.aprovado_lider_por is not null then 'já aprovado pelo líder'
             when old.status = 'concluido' then 'em aprovação; só quem lançou, o líder da obra ou o gestor'
             when old.status = 'em_execucao' then 'só quem lançou, o líder da obra ou quem cuida do andamento de outros'
             else old.status::text end;
    end if;
  end if;

  -- Nada no futuro (tolerância de 15 min para relógios desacertados)
  if new.inicio > now() + interval '15 minutes' or new.termino > now() + interval '15 minutes' then
    raise exception 'Início e término não podem estar no futuro.';
  end if;

  -- Etapa: ao concluir, entra na escada; fora da aprovação, não tem etapa
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status = 'em_execucao') then
    new.concluido_em := now();
    new.etapa := etapa_inicial(new.obra_id, new.lancado_por);
    new.aprovado_lider_por := null; new.aprovado_lider_em := null; new.devolucao := null;
  end if;
  if new.status <> 'concluido' then
    new.etapa := null;
  end if;
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status <> 'aprovado') then
    new.aprovado_por := auth.uid();
    new.aprovado_em := now();
  end if;

  -- Horas e valor: sempre calculados aqui
  new.horas := horas_uteis(new.inicio, new.termino);
  if new.tipo = 'tarefa' then
    new.valor_total := (select sum(valor) from lancamento_itens where lancamento_id = new.id);
  elsif new.tipo = 'improdutivo' then
    new.valor_total := 0;
  elsif new.tipo in ('adicional', 'retrabalho') then
    new.valor_total := (select sum(valor_do_colaborador(new, c.colaborador_id, c.participacao))
                        from lancamento_colaboradores c where c.lancamento_id = new.id);
  elsif new.valor_total is null or new.valor_total <= 0 then
    raise exception 'Informe o valor do prêmio.';
  end if;

  return new;
end $$;
create trigger validar before insert or update on lancamentos for each row execute function validar_lancamento();

-- roda depois do "validar" (ordem alfabética), que já calculou as horas
create function calcular_horas_fora() returns trigger
language plpgsql set search_path = atarefando as $$
begin
  new.horas_fora := case when new.termino is null then null
                         else greatest(0, new.horas - horas_expediente(new.inicio, new.termino)) end;
  return new;
end $$;
create trigger validar_horas before insert or update on lancamentos for each row execute function calcular_horas_fora();

-- Itens e equipe acompanham o lançamento: é o sistema mexendo, não a pessoa
create function sincronizar_colaboradores() returns trigger
language plpgsql security definer set search_path = atarefando as $$
declare
  v_ativo boolean := new.status not in ('cancelado', 'recusado');
  v_antes text := coalesce(current_setting('atarefando.fluxo', true), '');
begin
  perform set_config('atarefando.fluxo', 'on', true);
  update lancamento_colaboradores
     set periodo = tstzrange(new.inicio, new.termino, '[)'),
         ativo   = v_ativo,
         valor   = valor_do_colaborador(new, colaborador_id, participacao)
   where lancamento_id = new.id;

  update lancamento_itens set ativo = v_ativo
   where lancamento_id = new.id and ativo <> v_ativo;

  -- mudou o dia do início: o preço vigente pode ser outro
  if (new.inicio at time zone 'America/Sao_Paulo')::date <> (old.inicio at time zone 'America/Sao_Paulo')::date then
    update lancamento_itens set percentual = percentual where lancamento_id = new.id;
  end if;
  perform set_config('atarefando.fluxo', v_antes, true);
  return new;
end $$;
create trigger sincronizar after update of inicio, termino, status, valor_total on lancamentos
  for each row execute function sincronizar_colaboradores();

-- Colaborador do lançamento: período, ativo, participação e valor
create function preparar_colaborador() returns trigger
language plpgsql security definer set search_path = atarefando as $$
declare
  l      lancamentos;
  v_nome text;
begin
  select * into l from lancamentos where id = new.lancamento_id;
  perform pode_alterar_lancamento(l);
  if tg_op = 'INSERT' then
    if not exists (select 1 from colaboradores where id = new.colaborador_id and ativo) then
      raise exception 'Colaborador inativo não pode ser lançado.';
    end if;
    select nome into v_nome from colaboradores where id = new.colaborador_id and funcao_id is null;
    if found then
      raise exception '% está sem função operacional: defina na tela Colaboradores.', v_nome;
    end if;
  end if;

  new.periodo := tstzrange(l.inicio, l.termino, '[)');
  new.ativo   := l.status not in ('cancelado', 'recusado');
  if l.tipo in ('tarefa', 'premio') then
    if new.participacao is null then
      raise exception 'Informe a participação de cada colaborador.';
    end if;
  else
    new.participacao := null;
  end if;
  new.valor := valor_do_colaborador(l, new.colaborador_id, new.participacao);
  return new;
end $$;
create trigger preparar before insert or update of participacao, lancamento_id, colaborador_id on lancamento_colaboradores
  for each row execute function preparar_colaborador();

-- Entrou ou saiu alguém de um adicional/retrabalho: recalcula o total
create function totalizar_por_colaborador() returns trigger
language plpgsql security definer set search_path = atarefando as $$
begin
  update lancamentos set valor_total = null
   where id = coalesce(new.lancamento_id, old.lancamento_id) and tipo in ('adicional', 'retrabalho');
  return null;
end $$;
create trigger totalizar after insert or delete or update of participacao on lancamento_colaboradores
  for each row execute function totalizar_por_colaborador();

-- Item: só a quantidade muda de regra ("aprovar" virou cargo gestor)
create function validar_item() returns trigger
language plpgsql security definer set search_path = atarefando as $$
declare
  l        lancamentos;
  v_tarefa tarefas_obra;
  v_local  locais_completos;
  v_ja     int;
  v_preco  numeric;
  v_dia    date;
begin
  select * into l from lancamentos where id = new.lancamento_id;
  perform pode_alterar_lancamento(l);
  if not sou_gestor() then
    -- quantidade é sempre 1 para quem não é gestor
    new.quantidade := case when tg_op = 'INSERT' then 1 else old.quantidade end;
  end if;
  if l.tipo not in ('tarefa', 'retrabalho') then
    raise exception 'Só tarefa e retrabalho têm serviço e local.';
  end if;

  select * into v_tarefa from tarefas_obra     where id = new.tarefa_id;
  select * into v_local  from locais_completos where id = new.local_id;

  if tg_op = 'UPDATE' then
    if new.lancamento_id <> old.lancamento_id or new.tarefa_id <> old.tarefa_id or new.local_id <> old.local_id then
      raise exception 'O item não muda de serviço nem de local: remova e lance outro.';
    end if;
  else
    if v_tarefa.obra_id <> l.obra_id or v_local.obra_id <> l.obra_id then
      raise exception 'Tarefa e local precisam ser da mesma obra do lançamento.';
    end if;
    if not v_tarefa.ativa then
      raise exception 'A tarefa "%" está inativa.', v_tarefa.descricao;
    end if;
    if not v_local.ativo then
      raise exception 'O local % está desativado.', v_local.caminho;
    end if;
    if (v_tarefa.nivel = 'apto'      and v_local.tipo <> 'apto')
    or (v_tarefa.nivel = 'pavimento' and v_local.tipo <> 'pavimento')
    or (v_tarefa.nivel = 'torre'     and v_local.tipo <> 'torre') then
      raise exception 'A tarefa "%" é lançada por %, mas o local % é %.', v_tarefa.descricao, v_tarefa.nivel, v_local.caminho, v_local.tipo;
    end if;
    if v_tarefa.torre_id is not null and v_local.torre_id is distinct from v_tarefa.torre_id then
      raise exception 'A tarefa "%" tem preço só para outra torre.', v_tarefa.descricao;
    end if;
  end if;

  new.tipo  := l.tipo;
  new.ativo := l.status not in ('cancelado', 'recusado');

  if l.tipo = 'tarefa' then
    if new.percentual is null then
      raise exception 'Informe o %% executado em %.', v_local.caminho;
    end if;
    if new.ativo then
      perform pg_advisory_xact_lock(new.tarefa_id, new.local_id);
      select coalesce(sum(percentual), 0) into v_ja
      from lancamento_itens
      where tipo = 'tarefa' and ativo
        and tarefa_id = new.tarefa_id and local_id = new.local_id
        and id <> new.id;
      if v_ja + new.percentual > 100 then
        raise exception '% já tem % lançado. Só cabem mais %. Para pagar de novo, lance como retrabalho.',
          v_local.caminho, v_ja || '%', (100 - v_ja) || '%';
      end if;
    end if;
    v_dia := (l.inicio at time zone 'America/Sao_Paulo')::date;
    v_preco := preco_vigente(new.tarefa_id, v_dia);
    if v_preco is null then
      raise exception 'A tarefa "%" não tem preço vigente em %.', v_tarefa.descricao, to_char(v_dia, 'DD/MM/YYYY');
    end if;
    new.valor_unitario := v_preco;
    new.valor := round(v_preco * new.quantidade * v_local.peso * new.percentual / 100.0, 2);
  else
    new.percentual := null;
    new.valor_unitario := null;
    new.valor := null;
  end if;
  return new;
end $$;
create trigger validar before insert or update on lancamento_itens for each row execute function validar_item();

-- Item mudou: recalcula o total da tarefa
create function totalizar_por_item() returns trigger
language plpgsql security definer set search_path = atarefando as $$
begin
  update lancamentos set valor_total = null
   where id = coalesce(new.lancamento_id, old.lancamento_id) and tipo = 'tarefa';
  return null;
end $$;
create trigger totalizar after insert or delete or update of percentual, quantidade on lancamento_itens
  for each row execute function totalizar_por_item();

-- No fim da transação: tem colaborador, a divisão soma 100% e tarefa/retrabalho têm local
create function conferir_lancamento() returns trigger
language plpgsql security definer set search_path = atarefando as $$
declare
  v_id   bigint := coalesce(to_jsonb(new) ->> 'lancamento_id', to_jsonb(new) ->> 'id',
                            to_jsonb(old) ->> 'lancamento_id', to_jsonb(old) ->> 'id')::bigint;
  l      lancamentos;
  v_n    int;
  v_soma numeric;
begin
  select * into l from lancamentos where id = v_id;
  if not found then
    return null;
  end if;
  select count(*), coalesce(sum(participacao), 0) into v_n, v_soma
  from lancamento_colaboradores where lancamento_id = v_id;
  if v_n = 0 then
    raise exception 'Escolha pelo menos um colaborador.';
  end if;
  if l.tipo in ('tarefa', 'premio') and v_soma <> 100 then
    raise exception 'A divisão entre os colaboradores precisa somar 100%% (hoje soma %).', round(v_soma, 2) || '%';
  end if;
  if l.tipo in ('tarefa', 'retrabalho') and not exists (select 1 from lancamento_itens where lancamento_id = v_id) then
    raise exception 'Escolha pelo menos um local.';
  end if;
  return null;
end $$;
create constraint trigger conferir after insert on lancamentos
  deferrable initially deferred for each row execute function conferir_lancamento();
create constraint trigger conferir after insert or update or delete on lancamento_colaboradores
  deferrable initially deferred for each row execute function conferir_lancamento();
create constraint trigger conferir after delete on lancamento_itens
  deferrable initially deferred for each row execute function conferir_lancamento();

-- =============================================================================
-- Visões
-- =============================================================================
-- Locais com o caminho legível ("Torre A · 1503") e a torre de cada um
create view locais_completos with (security_invoker = true) as
select l.id, l.obra_id, l.pai_id, l.tipo, l.nome, l.ordem, l.peso, l.ativo,
       case when l.tipo = 'torre' then l.id
            when p.tipo = 'torre' then p.id
            when a.tipo = 'torre' then a.id end                      as torre_id,
       case when l.tipo = 'apto' then concat_ws(' · ', a.nome, l.nome)
            else concat_ws(' · ', a.nome, p.nome, l.nome) end         as caminho,
       l.ala
from locais l
left join locais p on p.id = l.pai_id
left join locais a on a.id = p.pai_id;

-- Preço atual de cada tarefa
create view tarefas_com_preco with (security_invoker = true) as
select t.*, preco_vigente(t.id, current_date) as preco_atual
from tarefas_obra t;

-- Valor-hora por obra e função (vigente hoje)
create view valor_hora_funcao with (security_invoker = true) as
select distinct on (v.obra_id, v.funcao_id)
       v.obra_id, v.funcao_id, f.nome as funcao,
       v.salario_referencia,
       round(v.salario_referencia / 22, 2)        as diaria,
       round(v.salario_referencia / 22 / 8.8, 2)  as valor_hora,
       v.vigente_desde
from obra_funcao_valor v
join funcoes f on f.id = v.funcao_id
where v.vigente_desde <= current_date
order by v.obra_id, v.funcao_id, v.vigente_desde desc;

-- Quantos usos cada função tem (avisa antes de editar e impede a exclusão)
create view funcoes_uso with (security_invoker = true) as
select f.*,
       (select count(*) from colaboradores c where c.funcao_id = f.id)::int       as colaboradores,
       (select count(*) from obra_funcao_valor v where v.funcao_id = f.id)::int   as valores_obra
from funcoes f;

-- Quanto de cada item já foi executado (para colorir a grade)
create view execucao_itens with (security_invoker = true) as
select l.obra_id, i.tarefa_id, i.local_id,
       sum(i.percentual)::int                          as percentual,
       bool_or(l.status = 'em_execucao')               as em_execucao,
       bool_and(l.status in ('aprovado', 'fechado'))   as aprovado
from lancamento_itens i
join lancamentos l on l.id = i.lancamento_id
where i.tipo = 'tarefa' and i.ativo
group by l.obra_id, i.tarefa_id, i.local_id;

-- Lançamento com nomes, itens, equipe, etapa e o que a pessoa pode fazer.
-- Sem "Ver valores em R$", os valores vêm vazios.
create view lancamentos_detalhe with (security_invoker = true) as
select l.id, l.tipo, l.obra_id, l.inicio, l.termino, l.status, l.descricao, l.causa, l.motivo_improdutivo,
       l.justificativa, l.lancamento_original_id, l.competencia, l.lancado_por, l.lancado_em, l.concluido_em,
       l.aprovado_por, l.aprovado_em, l.horas,
       case when tem('ver_valores') then l.valor_total end as valor_total,
       o.nome  as obra_nome,
       u.nome  as lancado_por_nome,
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'id', i.id, 'tarefa_id', i.tarefa_id, 'tarefa', t.descricao, 'codigo', t.codigo,
                  'disciplina', t.disciplina, 'nivel', t.nivel,
                  'local_id', i.local_id, 'local', lc.caminho, 'percentual', i.percentual,
                  'valor', case when tem('ver_valores') then i.valor end)
                  order by lc.torre_id, lc.pai_id, lc.ordem, lc.nome)
         from lancamento_itens i
         left join tarefas_obra t      on t.id = i.tarefa_id
         left join locais_completos lc on lc.id = i.local_id
         where i.lancamento_id = l.id), '[]'::jsonb) as itens,
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'id', c.colaborador_id, 'nome', co.nome, 'matricula', co.matricula, 'funcao', f.nome,
                  'participacao', c.participacao,
                  'valor', case when tem('ver_valores') then c.valor end)
                  order by co.nome)
         from lancamento_colaboradores c
         left join colaboradores co on co.id = c.colaborador_id
         left join funcoes f        on f.id = co.funcao_id
         where c.lancamento_id = l.id), '[]'::jsonb) as colaboradores,
       l.horas_fora,
       l.etapa,
       l.devolucao,
       l.aprovado_lider_por,
       l.aprovado_lider_em,
       ul.nome as aprovado_lider_nome,
       ua.nome as aprovado_por_nome,
       cargo_de(l.lancado_por) as lancado_por_cargo,
       pode_editar_lancamento(l) as pode_editar,
       pode_decidir_lancamento(l) as pode_decidir,
       (select count(*)::int from sugestoes s where s.lancamento_id = l.id and s.status = 'pendente') as sugestoes_pendentes
from lancamentos l
left join obras o            on o.id = l.obra_id
left join central.pessoas u  on u.id = l.lancado_por
left join central.pessoas ul on ul.id = l.aprovado_lider_por
left join central.pessoas ua on ua.id = l.aprovado_por;

create view sugestoes_detalhe with (security_invoker = true) as
select s.*,
       o.nome  as obra_nome,
       u.nome  as criado_por_nome,
       d.nome  as decidido_por_nome,
       pode_decidir_sugestao(s) as pode_decidir
from sugestoes s
left join obras o           on o.id = s.obra_id
left join central.pessoas u on u.id = s.criado_por
left join central.pessoas d on d.id = s.decidido_por;

-- =============================================================================
-- Funções chamadas pelas telas (uma transação cada)
-- =============================================================================
-- RPCs (uma transação: o lançamento, os itens e os colaboradores entram juntos)
-- p = { tipo, obra_id, inicio, termino?, descricao?, causa?, motivo_improdutivo?, valor_total? (prêmio),
--       itens: [{tarefa_id, local_id, percentual}], colaboradores: [{id, participacao?}] }
-- Sem término = em execução; com término = concluído. Sem participação = divisão padrão 60/40.
create function lancar(p jsonb) returns bigint
language plpgsql security invoker set search_path = atarefando as $$
declare
  v_id     bigint;
  v_tipo   tipo_lancamento := (p ->> 'tipo')::tipo_lancamento;
  v_partes jsonb := coalesce(p -> 'colaboradores', '[]'::jsonb);
  v_colabs int[];
begin
  select array_agg((c ->> 'id')::int order by o) into v_colabs
  from jsonb_array_elements(v_partes) with ordinality as x(c, o);
  if v_colabs is null then
    raise exception 'Escolha pelo menos um colaborador.';
  end if;
  if (select count(distinct x) from unnest(v_colabs) x) <> cardinality(v_colabs) then
    raise exception 'Há colaborador repetido no lançamento.';
  end if;
  if v_tipo in ('tarefa', 'retrabalho') and jsonb_array_length(coalesce(p -> 'itens', '[]'::jsonb)) = 0 then
    raise exception 'Escolha pelo menos um local.';
  end if;

  insert into lancamentos (tipo, obra_id, inicio, termino, status, descricao, causa, motivo_improdutivo,
                           lancamento_original_id, valor_total)
  values (v_tipo, (p ->> 'obra_id')::int, (p ->> 'inicio')::timestamptz, nullif(p ->> 'termino', '')::timestamptz,
          case when nullif(p ->> 'termino', '') is null then 'em_execucao' else 'concluido' end::status_lancamento,
          nullif(trim(p ->> 'descricao'), ''), nullif(trim(p ->> 'causa'), ''), nullif(trim(p ->> 'motivo_improdutivo'), ''),
          (p ->> 'lancamento_original_id')::bigint, (p ->> 'valor_total')::numeric)
  returning id into v_id;

  insert into lancamento_itens (lancamento_id, tarefa_id, local_id, percentual)
  select v_id, (i ->> 'tarefa_id')::int, (i ->> 'local_id')::int, (i ->> 'percentual')::smallint
  from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) i;

  if v_tipo in ('tarefa', 'premio')
     and exists (select 1 from jsonb_array_elements(v_partes) c where nullif(c ->> 'participacao', '') is null) then
    insert into lancamento_colaboradores (lancamento_id, colaborador_id, participacao)
    select v_id, d.colaborador_id, d.participacao from divisao_padrao(v_colabs) d;
  else
    insert into lancamento_colaboradores (lancamento_id, colaborador_id, participacao)
    select v_id, (c ->> 'id')::int, nullif(c ->> 'participacao', '')::numeric
    from jsonb_array_elements(v_partes) c;
  end if;

  return v_id;
end $$;

-- Lançamento em lote
-- p = [ {mesmo formato do lancar()}, ... ]  → ids na mesma ordem. Tudo ou nada.
create function lancar_lote(p jsonb) returns bigint[]
language plpgsql security invoker set search_path = atarefando as $$
declare
  v_ids bigint[] := '{}';
  v_x   jsonb;
  v_n   int;
  v_det text;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 then
    raise exception 'O lote está vazio.';
  end if;
  for v_x, v_n in select x, o from jsonb_array_elements(p) with ordinality as t(x, o) loop
    begin
      v_ids := v_ids || lancar(v_x);
      -- confere já (equipe, divisão, locais) para o erro dizer a linha
      set constraints all immediate;
      set constraints all deferred;
    exception when others then
      get stacked diagnostics v_det = pg_exception_detail;
      raise exception 'Linha %: %', v_n, sqlerrm using detail = coalesce(v_det, '');
    end;
  end loop;
  return v_ids;
end $$;

-- Conclui uma tarefa aberta. p_itens = [{id, percentual}]: percentual 0 = não fez aquele local (sai do lançamento)
create function concluir_lancamento(p_id bigint, p_termino timestamptz, p_itens jsonb default '[]'::jsonb) returns void
language plpgsql security invoker set search_path = atarefando as $$
begin
  if not exists (select 1 from lancamentos where id = p_id and status = 'em_execucao') then
    raise exception 'Este lançamento não está mais em execução.';
  end if;

  delete from lancamento_itens i
   using jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) x
   where i.id = (x ->> 'id')::bigint and i.lancamento_id = p_id and coalesce((x ->> 'percentual')::int, 0) = 0;

  update lancamento_itens i set percentual = (x ->> 'percentual')::smallint
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) x
   where i.id = (x ->> 'id')::bigint and i.lancamento_id = p_id and (x ->> 'percentual')::int > 0
     and i.percentual is distinct from (x ->> 'percentual')::smallint;

  update lancamentos set termino = p_termino, status = 'concluido' where id = p_id;
end $$;

-- Editar em aprovação: quem pode editar (não só quem aprova). Devolvido + editado = reenviado.
create function editar_lancamento(p_id bigint, p jsonb) returns void
language plpgsql security definer set search_path = atarefando as $$
declare
  l        lancamentos;
  v_partes jsonb := coalesce(p -> 'colaboradores', '[]'::jsonb);
  v_itens  jsonb := coalesce(p -> 'itens', '[]'::jsonb);
  v_colabs int[];
begin
  select * into l from lancamentos where id = p_id for update;
  if not found or not pode_ver_obra(l.obra_id) then
    raise exception 'Lançamento % não encontrado.', p_id;
  end if;
  if l.status <> 'concluido' then
    raise exception 'Só lançamentos concluídos (em aprovação) podem ser editados. Este está %.', l.status;
  end if;
  if not pode_editar_lancamento(l) then
    raise exception 'Você não pode mais editar o lançamento %: envie uma sugestão de correção.', p_id;
  end if;
  if nullif(p ->> 'termino', '') is null then
    raise exception 'Informe o término.';
  end if;

  select array_agg((c ->> 'id')::int order by o) into v_colabs
  from jsonb_array_elements(v_partes) with ordinality as x(c, o);
  if v_colabs is null then
    raise exception 'Escolha pelo menos um colaborador.';
  end if;
  if (select count(distinct x) from unnest(v_colabs) x) <> cardinality(v_colabs) then
    raise exception 'Há colaborador repetido no lançamento.';
  end if;
  if l.tipo in ('tarefa', 'retrabalho') and jsonb_array_length(v_itens) = 0 then
    raise exception 'Escolha pelo menos um local.';
  end if;
  if l.tipo not in ('tarefa', 'retrabalho') then
    v_itens := '[]'::jsonb;
  end if;

  -- primeiro sai o que não fica (itens e colaboradores), para não esbarrar no horário novo
  delete from lancamento_itens i
   where i.lancamento_id = p_id
     and not exists (select 1 from jsonb_array_elements(v_itens) x
                      where (x ->> 'tarefa_id')::int = i.tarefa_id and (x ->> 'local_id')::int = i.local_id);
  delete from lancamento_colaboradores c
   where c.lancamento_id = p_id and c.colaborador_id <> all (v_colabs);

  update lancamentos
     set inicio = (p ->> 'inicio')::timestamptz,
         termino = (p ->> 'termino')::timestamptz,
         descricao = nullif(trim(p ->> 'descricao'), ''),
         causa = nullif(trim(p ->> 'causa'), ''),
         motivo_improdutivo = nullif(trim(p ->> 'motivo_improdutivo'), ''),
         valor_total = case when l.tipo = 'premio' then (p ->> 'valor_total')::numeric else valor_total end
   where id = p_id;

  -- itens que ficaram mudam o %; os novos entram
  update lancamento_itens i set percentual = (x ->> 'percentual')::smallint
    from jsonb_array_elements(v_itens) x
   where i.lancamento_id = p_id and (x ->> 'tarefa_id')::int = i.tarefa_id and (x ->> 'local_id')::int = i.local_id
     and i.percentual is distinct from (x ->> 'percentual')::smallint;
  insert into lancamento_itens (lancamento_id, tarefa_id, local_id, percentual)
  select p_id, (x ->> 'tarefa_id')::int, (x ->> 'local_id')::int, (x ->> 'percentual')::smallint
    from jsonb_array_elements(v_itens) x
   where not exists (select 1 from lancamento_itens i
                      where i.lancamento_id = p_id and i.tarefa_id = (x ->> 'tarefa_id')::int and i.local_id = (x ->> 'local_id')::int);

  -- sem participação em tarefa/prêmio = divisão padrão 60/40
  if l.tipo in ('tarefa', 'premio')
     and exists (select 1 from jsonb_array_elements(v_partes) c where nullif(c ->> 'participacao', '') is null) then
    select jsonb_agg(jsonb_build_object('id', d.colaborador_id, 'participacao', d.participacao))
      into v_partes from divisao_padrao(v_colabs) d;
  end if;

  update lancamento_colaboradores c set participacao = nullif(x ->> 'participacao', '')::numeric
    from jsonb_array_elements(v_partes) x
   where c.lancamento_id = p_id and c.colaborador_id = (x ->> 'id')::int
     and c.participacao is distinct from nullif(x ->> 'participacao', '')::numeric;
  insert into lancamento_colaboradores (lancamento_id, colaborador_id, participacao)
  select p_id, (x ->> 'id')::int, nullif(x ->> 'participacao', '')::numeric
    from jsonb_array_elements(v_partes) x
   where not exists (select 1 from lancamento_colaboradores c where c.lancamento_id = p_id and c.colaborador_id = (x ->> 'id')::int);

  -- recalcula o total com tudo no lugar
  update lancamentos set valor_total = valor_total where id = p_id;

  -- devolvido e corrigido: volta para a escada
  if l.etapa = 'devolvido' then
    perform reenviar_lancamento(p_id);
  end if;
end $$;

-- Fluxo: aprovar, devolver, recusar e reenviar
-- Aprova vários de uma vez. Líder: etapa 'lider' → 'gestor'. Gestor: aprovação final.
create function aprovar_lancamentos(p_ids bigint[]) returns int
language plpgsql security definer set search_path = atarefando as $$
declare
  l    lancamentos;
  v_id bigint;
  v_n  int := 0;
begin
  perform set_config('atarefando.fluxo', 'on', true);
  foreach v_id in array coalesce(p_ids, '{}') loop
    select * into l from lancamentos where id = v_id for update;
    if not found or not pode_ver_obra(l.obra_id) then
      raise exception 'Lançamento % não encontrado.', v_id;
    end if;
    if l.status <> 'concluido' or l.etapa not in ('lider', 'gestor') then
      raise exception 'Só lançamentos concluídos (em aprovação) podem ser aprovados. O % está %.', v_id,
        case when l.etapa = 'devolvido' then 'devolvido para correção' else l.status::text end;
    end if;
    if not pode_decidir_lancamento(l) then
      raise exception 'Você não pode aprovar o lançamento % (%).', v_id,
        case when l.etapa = 'gestor' then 'aguarda o gestor' else 'aguarda o líder da obra' end;
    end if;
    if sou_gestor() then
      update lancamentos set status = 'aprovado' where id = v_id;
    else
      update lancamentos set etapa = 'gestor', aprovado_lider_por = auth.uid(), aprovado_lider_em = now() where id = v_id;
    end if;
    v_n := v_n + 1;
  end loop;
  perform set_config('atarefando.fluxo', '', true);
  return v_n;
end $$;

create function devolver_lancamento(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = atarefando as $$
declare
  l lancamentos;
begin
  select * into l from lancamentos where id = p_id for update;
  if not found or not pode_ver_obra(l.obra_id) then
    raise exception 'Lançamento % não encontrado.', p_id;
  end if;
  if l.status <> 'concluido' or l.etapa = 'devolvido' then
    raise exception 'Só lançamentos em aprovação podem ser devolvidos.';
  end if;
  if not pode_decidir_lancamento(l) then
    raise exception 'Você não pode devolver o lançamento %.', p_id;
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Diga o que precisa ser corrigido.';
  end if;
  perform set_config('atarefando.fluxo', 'on', true);
  update lancamentos set etapa = 'devolvido', devolucao = trim(p_motivo),
                         aprovado_lider_por = null, aprovado_lider_em = null
   where id = p_id;
  perform set_config('atarefando.fluxo', '', true);
end $$;

create function recusar_lancamento(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = atarefando as $$
declare
  l lancamentos;
begin
  select * into l from lancamentos where id = p_id for update;
  if not found or not pode_ver_obra(l.obra_id) then
    raise exception 'Lançamento % não encontrado.', p_id;
  end if;
  if l.status <> 'concluido' then
    raise exception 'Só lançamentos concluídos podem ser recusados.';
  end if;
  if not pode_decidir_lancamento(l) then
    raise exception 'Você não pode recusar o lançamento %.', p_id;
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da recusa.';
  end if;
  perform set_config('atarefando.fluxo', 'on', true);
  update lancamentos set status = 'recusado', justificativa = trim(p_motivo) where id = p_id;
  perform set_config('atarefando.fluxo', '', true);
end $$;

-- Devolvido → sobe a escada de novo (quem pode editar reenvia)
create function reenviar_lancamento(p_id bigint) returns void
language plpgsql security definer set search_path = atarefando as $$
declare
  l lancamentos;
  v_antes text := coalesce(current_setting('atarefando.fluxo', true), '');
begin
  select * into l from lancamentos where id = p_id for update;
  if not found or l.status <> 'concluido' or l.etapa is distinct from 'devolvido' then
    raise exception 'Só lançamentos devolvidos podem ser reenviados.';
  end if;
  if not pode_editar_lancamento(l) then
    raise exception 'Você não pode reenviar o lançamento %.', p_id;
  end if;
  perform set_config('atarefando.fluxo', 'on', true);
  update lancamentos set etapa = etapa_inicial(l.obra_id, l.lancado_por), devolucao = null,
                         aprovado_lider_por = null, aprovado_lider_em = null
   where id = p_id;
  perform set_config('atarefando.fluxo', v_antes, true);
end $$;

-- Correção de lançamento: para quem não pode mais editar
create function sugerir_correcao(p_id bigint, p jsonb, p_resumo text[], p_texto text default null) returns bigint
language plpgsql security definer set search_path = atarefando as $$
declare
  l    lancamentos;
  v_id bigint;
begin
  select * into l from lancamentos where id = p_id;
  if not found or not pode_ver_lancamento(l.id, l.obra_id) or not eh_usuario() then
    raise exception 'Lançamento % não encontrado.', p_id;
  end if;
  if l.status <> 'concluido' then
    raise exception 'Só dá para sugerir correção em lançamento que está em aprovação.';
  end if;
  if pode_editar_lancamento(l) then
    raise exception 'Você ainda pode editar este lançamento: edite direto.';
  end if;
  if coalesce(cardinality(p_resumo), 0) = 0 then
    raise exception 'A sugestão não muda nada no lançamento.';
  end if;
  insert into sugestoes (tipo, obra_id, lancamento_id, proposta, resumo, texto)
  values ('lancamento', l.obra_id, p_id, p, p_resumo, nullif(trim(p_texto), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Ajuste na base da obra (preço, tarefa, local, valor por função…)
create function sugerir_ajuste(p_obra int, p_assunto text, p_texto text, p_anexo text default null) returns bigint
language plpgsql security definer set search_path = atarefando as $$
declare
  v_id bigint;
begin
  if not eh_usuario() or not pode_ver_obra(p_obra) then
    raise exception 'Você não tem acesso a esta obra.';
  end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then
    raise exception 'Descreva o ajuste.';
  end if;
  if p_anexo is not null and split_part(p_anexo, '/', 1) <> auth.uid()::text then
    raise exception 'Anexo inválido.';
  end if;
  insert into sugestoes (tipo, obra_id, assunto, texto, anexo)
  values ('base', p_obra, nullif(trim(p_assunto), ''), trim(p_texto), p_anexo)
  returning id into v_id;
  return v_id;
end $$;

-- Aceitar (correção de lançamento: aplica a proposta) ou recusar
create function decidir_sugestao(p_id bigint, p_aceitar boolean, p_resposta text default null) returns void
language plpgsql security definer set search_path = atarefando as $$
declare
  s sugestoes;
begin
  select * into s from sugestoes where id = p_id for update;
  if not found then
    raise exception 'Sugestão % não encontrada.', p_id;
  end if;
  if s.status <> 'pendente' then
    raise exception 'Esta sugestão já foi decidida.';
  end if;
  if not pode_decidir_sugestao(s) then
    raise exception 'Você não pode decidir esta sugestão.%',
      case when s.tipo = 'base' then ' Ajustes na base da obra são decididos pelo gestor.' else '' end;
  end if;
  if not p_aceitar and length(trim(coalesce(p_resposta, ''))) = 0 then
    raise exception 'Diga por que a sugestão foi recusada.';
  end if;
  if p_aceitar and s.tipo = 'lancamento' then
    perform editar_lancamento(s.lancamento_id, s.proposta);
  end if;
  update sugestoes set status = case when p_aceitar then 'aceita' else 'recusada' end,
                       resposta = nullif(trim(p_resposta), ''), decidido_por = auth.uid(), decidido_em = now()
   where id = p_id;
end $$;

create function alteracoes_lancamento(p_id bigint)
returns table (id bigint, em timestamptz, usuario text, tabela text, acao text, antes jsonb, depois jsonb,
               tarefa_nome text, local_nome text, colaborador_nome text)
language plpgsql stable security definer set search_path = atarefando as $$
declare
  v_ocultar text[] := case when tem('ver_valores') then '{}'::text[] else array['valor', 'valor_total', 'valor_unitario'] end;
begin
  if not exists (select 1 from lancamentos l where l.id = p_id and pode_ver_lancamento(l.id, l.obra_id)) then
    raise exception 'Lançamento % não encontrado.', p_id;
  end if;
  return query
  select h.id, h.em, u.nome, h.tabela, h.acao, h.antes - v_ocultar, h.depois - v_ocultar,
         t.descricao, lc.caminho, co.nome
    from historico h
    left join central.pessoas u   on u.id = h.usuario
    left join tarefas_obra t      on h.tabela = 'lancamento_itens' and t.id = (coalesce(h.depois, h.antes) ->> 'tarefa_id')::int
    left join locais_completos lc on h.tabela = 'lancamento_itens' and lc.id = (coalesce(h.depois, h.antes) ->> 'local_id')::int
    left join colaboradores co    on h.tabela = 'lancamento_colaboradores' and co.id = (coalesce(h.depois, h.antes) ->> 'colaborador_id')::int
   where (h.tabela = 'lancamentos' and h.registro_id = p_id::text)
      or (h.tabela in ('lancamento_itens', 'lancamento_colaboradores')
          and (coalesce(h.depois, h.antes) ->> 'lancamento_id') = p_id::text)
   order by h.id;
end $$;

-- Substitui uma função por outra em todo lugar e apaga a antiga
create function substituir_funcao(p_de smallint, p_para smallint) returns void
language plpgsql security invoker set search_path = atarefando as $$
begin
  if not tem('cad_funcoes') then
    raise exception 'Sem permissão para alterar funções.';
  end if;
  if p_de = p_para then
    raise exception 'Escolha uma função diferente.';
  end if;
  if not exists (select 1 from funcoes where id = p_para) then
    raise exception 'Função de destino não existe.';
  end if;

  update colaboradores set funcao_id = p_para where funcao_id = p_de;
  update cargos_lg     set funcao_id = p_para where funcao_id = p_de;
  delete from obra_funcao_valor a
   using obra_funcao_valor b
   where a.funcao_id = p_de and b.funcao_id = p_para
     and a.obra_id = b.obra_id and a.vigente_desde = b.vigente_desde;
  update obra_funcao_valor set funcao_id = p_para where funcao_id = p_de;
  delete from funcoes where id = p_de;
end $$;

-- criar_torre: cada apto pode vir como texto ("1501") ou objeto ({"nome": "1501A", "ala": "A"})
create function criar_torre(p jsonb) returns int
language plpgsql security invoker set search_path = atarefando as $$
declare
  v_obra  int := (p ->> 'obra_id')::int;
  v_torre int;
  v_pav   int;
  r       jsonb;
begin
  if not tem('cad_locais') then
    raise exception 'Sem permissão para cadastrar locais.';
  end if;
  if length(trim(coalesce(p ->> 'nome', ''))) = 0 then
    raise exception 'Dê um nome para a torre.';
  end if;
  if jsonb_array_length(coalesce(p -> 'pavimentos', '[]'::jsonb)) = 0 then
    raise exception 'A torre precisa de pelo menos um pavimento.';
  end if;

  insert into locais (obra_id, pai_id, tipo, nome, ordem)
  values (v_obra, null, 'torre', trim(p ->> 'nome'),
          coalesce((select max(ordem) + 1 from locais where obra_id = v_obra and pai_id is null), 1))
  returning id into v_torre;

  for r in select * from jsonb_array_elements(p -> 'pavimentos') loop
    insert into locais (obra_id, pai_id, tipo, nome, ordem, peso)
    values (v_obra, v_torre, 'pavimento',
            coalesce(nullif(trim(r ->> 'nome'), ''), (r ->> 'numero') || 'º Pavimento'),
            (r ->> 'numero')::int, coalesce((r ->> 'peso')::numeric, 1))
    returning id into v_pav;

    insert into locais (obra_id, pai_id, tipo, nome, ordem, ala)
    select v_obra, v_pav, 'apto', x.nome, x.o, x.ala
    from (
      select trim(case jsonb_typeof(a) when 'string' then a #>> '{}' else a ->> 'nome' end) as nome,
             case jsonb_typeof(a) when 'object' then nullif(trim(a ->> 'ala'), '') end    as ala,
             o
      from jsonb_array_elements(coalesce(r -> 'aptos', '[]'::jsonb)) with ordinality as e(a, o)
    ) x
    where x.nome <> '';
  end loop;

  return v_torre;
end $$;

-- =============================================================================
-- Acesso às linhas
-- =============================================================================
alter table obras_do_sistema         enable row level security;
alter table funcoes                  enable row level security;
alter table obra_funcao_valor        enable row level security;
alter table cargos_lg                enable row level security;
alter table locais                   enable row level security;
alter table servicos                 enable row level security;
alter table tarefas_obra             enable row level security;
alter table precos                   enable row level security;
alter table colaboradores            enable row level security;
alter table salarios                 enable row level security;
alter table competencias             enable row level security;
alter table lancamentos              enable row level security;
alter table lancamento_colaboradores enable row level security;
alter table lancamento_itens         enable row level security;
alter table sugestoes                enable row level security;
alter table alertas_colaborador      enable row level security;
alter table historico                enable row level security;

-- Obras e o que é delas: lê quem vê a obra. Escrito por extenso (e não com pode_ver_obra) para o banco
-- conferir a permissão uma vez por consulta, e não uma vez por linha.
create policy ler      on obras_do_sistema  for select to authenticated using ((select tem('todas_obras')) or id in (select minhas_obras()));
create policy escrever on obras_do_sistema  for all to authenticated using ((select tem('cad_obras')))         with check ((select tem('cad_obras')));
create policy ler      on obra_funcao_valor for select to authenticated using ((select tem('todas_obras')) or obra_id in (select minhas_obras()));
create policy escrever on obra_funcao_valor for all to authenticated using ((select tem('cad_valor_funcao')))  with check ((select tem('cad_valor_funcao')));
create policy ler      on locais            for select to authenticated using ((select tem('todas_obras')) or obra_id in (select minhas_obras()));
create policy escrever on locais            for all to authenticated using ((select tem('cad_locais')))        with check ((select tem('cad_locais')));
create policy ler      on tarefas_obra      for select to authenticated using ((select tem('todas_obras')) or obra_id in (select minhas_obras()));
create policy escrever on tarefas_obra      for all to authenticated using ((select tem('cad_precos')))        with check ((select tem('cad_precos')));
create policy ler      on precos            for select to authenticated
  using ((select tem('todas_obras')) or exists (select 1 from tarefas_obra t where t.id = tarefa_id and t.obra_id in (select minhas_obras())));
create policy escrever on precos            for all to authenticated using ((select tem('cad_precos')))        with check ((select tem('cad_precos')));

-- Catálogos gerais
create policy ler      on funcoes           for select to authenticated using ((select eh_usuario()));
create policy escrever on funcoes           for all to authenticated using ((select tem('cad_funcoes')))       with check ((select tem('cad_funcoes')));
create policy ler      on cargos_lg         for select to authenticated using ((select eh_usuario()));
create policy escrever on cargos_lg         for all to authenticated using ((select tem('cad_funcoes')))       with check ((select tem('cad_funcoes')));
create policy ler      on servicos          for select to authenticated using ((select eh_usuario()));
create policy escrever on servicos          for all to authenticated using ((select tem('cad_precos')))        with check ((select tem('cad_precos')));
create policy ler      on competencias      for select to authenticated using ((select eh_usuario()));
create policy escrever on competencias      for all to authenticated using ((select tem('fechar_competencia'))) with check ((select tem('fechar_competencia')));

-- Colaboradores: o líder escolhe qualquer ativo; salário só dos que trabalharam nas obras dele (D12)
create policy ler      on colaboradores     for select to authenticated using ((ativo and (select eh_usuario())) or (select tem('cad_colaboradores')));
create policy escrever on colaboradores     for all to authenticated using ((select tem('cad_colaboradores'))) with check ((select tem('cad_colaboradores')));
create policy ler      on salarios          for select to authenticated
  using ((select tem('cad_colaboradores')) or ((select tem('ver_salarios')) and colaborador_id in (select colaboradores_visiveis())));
create policy escrever on salarios          for all to authenticated using ((select tem('cad_colaboradores'))) with check ((select tem('cad_colaboradores')));

-- Lançamentos: as regras finas ficam nos gatilhos. Sem política de exclusão: cancelar = status 'cancelado'.
create policy ler      on lancamentos       for select to authenticated using (pode_ver_lancamento(id, obra_id));
create policy lancar   on lancamentos       for insert to authenticated with check (pode_ver_obra(obra_id));
create policy editar   on lancamentos       for update to authenticated using (pode_ver_obra(obra_id)) with check (pode_ver_obra(obra_id));

create policy ler      on lancamento_colaboradores for select to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_lancamento(l.id, l.obra_id)));
create policy lancar   on lancamento_colaboradores for insert to authenticated
  with check (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_obra(l.obra_id)));
create policy editar   on lancamento_colaboradores for update to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_obra(l.obra_id)));
create policy remover  on lancamento_colaboradores for delete to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and l.status = 'em_execucao' and pode_editar_lancamento(l)));

create policy ler      on lancamento_itens for select to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_lancamento(l.id, l.obra_id)));
create policy lancar   on lancamento_itens for insert to authenticated
  with check (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_obra(l.obra_id)));
create policy editar   on lancamento_itens for update to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and pode_ver_obra(l.obra_id)));
create policy remover  on lancamento_itens for delete to authenticated
  using (exists (select 1 from lancamentos l where l.id = lancamento_id and l.status = 'em_execucao' and pode_editar_lancamento(l)));

-- Sugestões: gravadas só pelas funções
create policy ler      on sugestoes for select to authenticated
  using (criado_por = auth.uid() or (select sou_gestor())
         or (tipo = 'lancamento' and pode_editar_lancamento_id(lancamento_id)));

create policy ler      on alertas_colaborador for select to authenticated
  using ((select sou_gestor()) or colaborador_id in (select colaboradores_visiveis()));
create policy escrever on alertas_colaborador for all to authenticated using ((select sou_gestor())) with check ((select sou_gestor()));

create policy ler      on historico for select to authenticated using ((select eh_gestor()));

-- =============================================================================
-- Permissões da API: sem login, nada. Logado: o que as políticas acima deixarem.
-- =============================================================================
grant select on all tables in schema atarefando to authenticated;
grant insert, update, delete on obras_do_sistema, funcoes, obra_funcao_valor, cargos_lg, locais, servicos, tarefas_obra, precos,
  colaboradores, salarios, competencias, lancamentos, lancamento_colaboradores, lancamento_itens, alertas_colaborador to authenticated;
grant usage, select on all sequences in schema atarefando to authenticated;
revoke execute on all functions in schema atarefando from public;
grant execute on all functions in schema atarefando to authenticated;

reset check_function_bodies;
reset search_path;

-- -----------------------------------------------------------------------------
-- Supabase: prints das sugestões e publicação da área na API
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('atarefando', 'atarefando', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$ create policy "atarefando: enviar na própria pasta" on storage.objects for insert to authenticated
      with check (bucket_id = 'atarefando' and (storage.foldername(name))[1] = auth.uid()::text and atarefando.eh_usuario()) $p$;
    execute $p$ create policy "atarefando: ver o próprio ou gestor" on storage.objects for select to authenticated
      using (bucket_id = 'atarefando' and ((storage.foldername(name))[1] = auth.uid()::text or atarefando.sou_gestor())) $p$;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central, atarefando';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
