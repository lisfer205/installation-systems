-- =============================================================================
-- MapaPro — mapas de concorrência: área própria no banco (schema "mapas")
--
-- Todo mapa que cada obra precisa ter, com as datas tiradas do cronograma (linha de base):
--   prazo              = data do serviço no cronograma - antecipação do tipo de mapa
--   início recomendado = prazo - tempo médio de elaboração do tipo de mapa
-- A situação vem das demandas do Bora Instal, lida na hora. A ligação é automática (obra + disciplina) e pode ser trocada à mão.
--
-- Tipos, obras e datas entram pela tela (arquivo do cronograma): são dados da empresa e não ficam neste repositório.
-- O site não lê nem grava nas tabelas: só chama as funções liberadas no fim.
-- =============================================================================
insert into central.sistemas (ordem, id, nome, descricao, integrado) values
  (4, 'mapas', 'MapaPro', 'Mapas de concorrência: o que contratar em cada obra e até quando', true);

insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('mapas', 1, 'Mapas', 'ver',        'Ver os mapas de todas as obras', null),
  ('mapas', 2, 'Mapas', 'decidir',    'Cuidar dos mapas pendentes', 'Mostra “Mapas a iniciar” no Bora Instal e permite marcar “não se aplica” e “já concluído”.'),
  ('mapas', 3, 'Mapas', 'editar',     'Corrigir a data do serviço e a ligação com a demanda', null),
  ('mapas', 4, 'Configurações', 'configurar', 'Atualizar pelo cronograma e configurar tipos e obras', 'Antecipação, tempo de elaboração, disciplinas e obras em execução.');

insert into central.perfis (sistema_id, ordem, nome, tudo, permissoes) values
  ('mapas', 1, 'Gestor', true, '{}'),
  ('mapas', 2, 'Líder de mapas', false, array['ver', 'decidir', 'editar']),
  ('mapas', 3, 'Visualizador', false, array['ver']);

-- quem administra o site já entra como gestor daqui
insert into central.acessos (pessoa_id, sistema_id, perfil_id)
select p.id, 'mapas', f.id from central.pessoas p join central.perfis f on f.sistema_id = 'mapas' and f.tudo where p.gestor;

-- disciplinas que faltavam no Bora Instal para todo mapa ter a sua
update bora.campos_categoria c
   set opcoes = c.opcoes || array(select n from unnest(array['Reservatórios', 'Limpeza e manutenção de VRP', 'Escavação manual', 'Escavação mecanizada']) n
                                   where central.normalizar(n) not in (select central.normalizar(o) from unnest(c.opcoes) o))
 where c.id = 'mapa_disciplina';

create schema mapas;
grant usage on schema mapas to authenticated;
set check_function_bodies = off;
set search_path = mapas;

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table tipos (
  id          serial primary key,
  nome        text not null check (nome = trim(nome) and nome <> ''),
  antecipacao int  not null default 70 check (antecipacao between 0 and 730),   -- dias corridos entre o prazo do mapa e o serviço
  elaboracao  int  not null default 30 check (elaboracao between 0 and 365),    -- dias corridos para fazer o mapa
  disciplinas text[] not null default '{}',                                     -- disciplinas do Bora Instal que são este mapa
  ativo       boolean not null default true
);
create unique index tipo_nome_unico on tipos (central.normalizar(nome));

create table obras (
  obra_id  int primary key references central.obras,
  nome_lps text not null default '',              -- como a obra se chama no arquivo do cronograma
  ativa    boolean not null default true,         -- em execução: aparece nas telas
  arquivo  text not null default '',
  origem   text not null default '',
  lido_em  timestamptz
);

create table mapas (
  id            serial primary key,
  obra_id       int not null references obras,
  tipo_id       int not null references tipos,
  data_servico  date,                             -- do cronograma
  data_manual   date,                             -- corrigida à mão: vale no lugar da do cronograma
  tarefa        text not null default '',
  cronograma    text not null default '',         -- exato, sinônimo, estimado, Não se aplica, SEM VÍNCULO; vazio = nunca lido
  observacao    text not null default '',
  decisao       text check (decisao in ('nao_se_aplica', 'concluido', 'aplica')),   -- aplica = vale mesmo que o cronograma diga que não
  motivo        text not null default '',
  decidido_por  text not null default '',
  decidido_em   timestamptz,
  unique (obra_id, tipo_id)
);
create index on mapas (tipo_id);

create table ligacoes (
  demanda_id int primary key references bora.demandas on delete cascade,
  mapa_id    int references mapas,                -- vazio = alguém disse que a demanda não é de nenhum mapa da lista
  manual     boolean not null default false,
  check (manual or mapa_id is not null)
);
create index on ligacoes (mapa_id);

create table historico (
  id      bigserial primary key,
  em      timestamptz not null default now(),
  mapa_id int not null references mapas on delete cascade,
  quem    text not null,
  campo   text not null,
  antes   text not null default '',
  depois  text not null default ''
);
create index on historico (mapa_id, em desc);

-- -----------------------------------------------------------------------------
-- Quem é e o que pode
-- -----------------------------------------------------------------------------
create function pode(p text) returns boolean
language sql stable security definer set search_path = mapas as $$ select p = any (central.permissoes_de(auth.uid(), 'mapas')) $$;

create function exigir(p text) returns text                -- devolve o nome de quem está usando
language plpgsql stable security definer set search_path = mapas as $$
begin
  if not pode(p) then raise exception 'Você não tem permissão para isso no MapaPro.'; end if;
  return (select nome from central.pessoas where id = auth.uid());
end $$;

create function anotar(p_mapa int, p_quem text, p_campo text, p_antes text, p_depois text) returns void
language sql set search_path = mapas as $$
  insert into historico (mapa_id, quem, campo, antes, depois)
  select p_mapa, p_quem, p_campo, coalesce(p_antes, ''), coalesce(p_depois, '') where coalesce(p_antes, '') <> coalesce(p_depois, '')
$$;

-- -----------------------------------------------------------------------------
-- Ligação com o Bora Instal
-- -----------------------------------------------------------------------------
create function categoria_mapa() returns text
language sql stable set search_path = mapas as $$ select categoria from bora.campos_categoria where id = 'mapa_tipo' $$;

-- o mapa que combina com a demanda: mesma obra e uma das disciplinas do tipo
create function mapa_da_demanda(d bora.demandas) returns int
language sql stable set search_path = mapas as $$
  select m.id from mapas m join tipos t on t.id = m.tipo_id
   where d.categoria = categoria_mapa() and m.obra_id = d.obra_id and coalesce(d.campos ->> 'mapa_disciplina', '') <> ''
     and central.normalizar(d.campos ->> 'mapa_disciplina') in (select central.normalizar(x) from unnest(t.disciplinas) x)
   order by t.ativo desc, m.id limit 1
$$;

create function ao_mudar_demanda() returns trigger
language plpgsql security definer set search_path = mapas as $$
declare
  v_mapa int;
begin
  if tg_op = 'UPDATE' and new.obra_id is not distinct from old.obra_id and new.categoria is not distinct from old.categoria
     and new.campos ->> 'mapa_disciplina' is not distinct from old.campos ->> 'mapa_disciplina' then return null; end if;
  delete from ligacoes where demanda_id = new.id;           -- mudou a obra ou a disciplina: a ligação feita à mão também deixa de valer
  v_mapa := mapa_da_demanda(new);
  if v_mapa is not null then insert into ligacoes (demanda_id, mapa_id) values (new.id, v_mapa); end if;
  return null;
end $$;
create trigger mapas_ligar after insert or update on bora.demandas for each row execute function ao_mudar_demanda();

-- todo tipo ativo existe em toda obra; depois refaz as ligações automáticas
create function completar() returns void
language plpgsql set search_path = mapas as $$
begin
  insert into mapas (obra_id, tipo_id) select o.obra_id, t.id from obras o cross join tipos t where t.ativo on conflict (obra_id, tipo_id) do nothing;
  delete from ligacoes where not manual;
  insert into ligacoes (demanda_id, mapa_id)
  select x.id, x.mapa from (select d.id, mapa_da_demanda(d) mapa from bora.demandas d where d.categoria = categoria_mapa()) x
   where x.mapa is not null on conflict (demanda_id) do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- Os mapas, com datas e situação
-- -----------------------------------------------------------------------------
create view lista as
select m.id, m.obra_id, o.ativa and t.ativo as ativo, c.nome as obra, m.tipo_id, t.nome as mapa, t.disciplinas, t.antecipacao, t.elaboracao,
       s.servico, s.servico - t.antecipacao as prazo, s.servico - t.antecipacao - t.elaboracao as inicio,
       m.data_servico, m.data_manual, m.tarefa, m.cronograma, m.observacao, m.decisao, m.motivo, m.decidido_por, m.decidido_em,
       coalesce(d.demandas, '[]') as demandas,
       case when m.decisao = 'nao_se_aplica' then 'Não se aplica'
            when m.decisao = 'concluido' then 'Concluído'
            when d.andando > 0 then 'Em andamento'
            when d.abertas > 0 then 'Demanda criada'
            when d.concluidas > 0 then 'Concluído'
            when m.decisao is null and m.data_manual is null and m.cronograma = 'Não se aplica' then 'Não se aplica'
            else 'Pendente' end as situacao
  from mapas m
  join obras o on o.obra_id = m.obra_id
  join central.obras c on c.id = m.obra_id
  join tipos t on t.id = m.tipo_id
  cross join lateral (select coalesce(m.data_manual, m.data_servico) as servico) s
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'status', x.status, 'responsavel', coalesce(p.nome, ''), 'inicio_previsto', x.data_inicio_prevista,
                       'inicio', x.data_inicio, 'prazo', x.prazo, 'conclusao', x.data_conclusao, 'tipo', coalesce(x.campos ->> 'mapa_tipo', ''),
                       'plataforma', coalesce(x.campos ->> 'mapa_plataforma', ''), 'frequenza', coalesce(x.campos ->> 'mapa_id_frequenza', ''),
                       'aprovacao', coalesce(x.campos ->> 'mapa_enviado_aprovacao', '')) order by x.id) as demandas,
           count(*) filter (where x.status in ('Em Andamento', 'Em Revisão', 'Bloqueada')) as andando,
           count(*) filter (where x.status = 'Não Iniciada') as abertas,
           count(*) filter (where x.status = 'Concluída') as concluidas
      from ligacoes l join bora.demandas x on x.id = l.demanda_id left join central.pessoas p on p.id = x.responsavel
     where l.mapa_id = m.id) d on true;

create function hoje() returns date language sql stable set search_path = mapas as $$ select bora.hoje() $$;

create function abrir() returns jsonb
language plpgsql stable security definer set search_path = mapas as $$
begin
  perform exigir('ver');
  return jsonb_build_object(
    'hoje', hoje(),
    'mapas', (select coalesce(jsonb_agg(to_jsonb(l) order by l.inicio nulls last, l.obra, l.mapa), '[]') from lista l where l.ativo),
    'obras', (select coalesce(jsonb_agg(to_jsonb(o) || jsonb_build_object('nome', c.nome) order by c.nome), '[]') from obras o join central.obras c on c.id = o.obra_id),
    -- tempo real: mapas criados do zero e já concluídos no Bora Instal
    'tipos', (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('media_real', r.media, 'concluidos', r.n) order by t.nome), '[]')
                from tipos t cross join lateral (
                  select round(avg(d.data_conclusao - d.data_inicio))::int media, count(*)::int n
                    from ligacoes l join mapas m on m.id = l.mapa_id join bora.demandas d on d.id = l.demanda_id
                   where m.tipo_id = t.id and d.status = 'Concluída' and d.campos ->> 'mapa_tipo' = 'Criação' and d.data_conclusao >= d.data_inicio) r),
    'sem_mapa', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'titulo', d.titulo, 'obra_id', d.obra_id, 'obra', coalesce(c.nome, 'Geral'), 'status', d.status,
                                 'disciplina', coalesce(d.campos ->> 'mapa_disciplina', '')) order by d.id), '[]')
                   from bora.demandas d left join central.obras c on c.id = d.obra_id
                  where pode('editar') and d.categoria = categoria_mapa() and d.status <> 'Cancelada' and not exists (select 1 from ligacoes l where l.demanda_id = d.id)),
    'disciplinas', (select to_jsonb(opcoes) from bora.campos_categoria where id = 'mapa_disciplina'),
    'obras_central', case when pode('configurar') then (select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by nome) from central.obras where ativa) else '[]' end);
end $$;

-- para o Bora Instal: os mapas sem demanda. Nulo = a pessoa não cuida dos mapas.
create function pendentes() returns jsonb
language sql stable security definer set search_path = mapas as $$
  select case when pode('decidir') then
    (select coalesce(jsonb_agg(to_jsonb(l) order by l.inicio nulls last, l.obra, l.mapa), '[]') from lista l where l.ativo and l.situacao = 'Pendente') end
$$;

create function historico_do_mapa(p_mapa int) returns jsonb
language plpgsql stable security definer set search_path = mapas as $$
begin
  perform exigir('ver');
  return (select coalesce(jsonb_agg(jsonb_build_object('em', em, 'quem', quem, 'campo', campo, 'antes', antes, 'depois', depois) order by id desc), '[]') from historico where mapa_id = p_mapa);
end $$;

-- -----------------------------------------------------------------------------
-- Ações
-- -----------------------------------------------------------------------------
create function nome_decisao(p text) returns text
language sql immutable as $$ select case p when 'nao_se_aplica' then 'Não se aplica' when 'concluido' then 'Já concluído' when 'aplica' then 'Precisa ser feito' else '' end $$;

-- p_decisao: nao_se_aplica, concluido, aplica ou vazio (desfaz)
create function decidir(p_mapas int[], p_decisao text, p_motivo text default '') returns int
language plpgsql security definer set search_path = mapas as $$
declare
  v_quem text := exigir('decidir');
  m mapas;
  n int := 0;
begin
  if coalesce(p_decisao, '') not in ('', 'nao_se_aplica', 'concluido', 'aplica') then raise exception 'Decisão desconhecida.'; end if;
  for m in select * from mapas where id = any (p_mapas) order by id for update loop
    update mapas set decisao = nullif(p_decisao, ''), motivo = left(btrim(coalesce(p_motivo, '')), 500), decidido_por = v_quem, decidido_em = now() where id = m.id;
    perform anotar(m.id, v_quem, 'decisão', nome_decisao(m.decisao), nome_decisao(p_decisao) || case when btrim(coalesce(p_motivo, '')) <> '' then ': ' || left(btrim(p_motivo), 500) else '' end);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Escolha pelo menos um mapa.'; end if;
  return n;
end $$;

-- vazio = volta a valer a data do cronograma
create function corrigir_data(p_mapa int, p_data date) returns void
language plpgsql security definer set search_path = mapas as $$
declare
  v_quem text := exigir('editar');
  v_antes date;
begin
  select data_manual into v_antes from mapas where id = p_mapa for update;
  if not found then raise exception 'Mapa não encontrado.'; end if;
  update mapas set data_manual = p_data where id = p_mapa;
  perform anotar(p_mapa, v_quem, 'data do serviço corrigida', bora.br(v_antes), bora.br(p_data));
end $$;

-- p_mapa vazio = a demanda não é de nenhum mapa da lista
create function ligar(p_demanda int, p_mapa int) returns void
language plpgsql security definer set search_path = mapas as $$
declare
  v_quem text := exigir('editar');
  v_antes int;
begin
  if not exists (select 1 from bora.demandas where id = p_demanda and categoria = categoria_mapa()) then raise exception 'A demanda #% não é de mapa.', p_demanda; end if;
  if p_mapa is not null and not exists (select 1 from mapas m join bora.demandas d on d.obra_id = m.obra_id where m.id = p_mapa and d.id = p_demanda) then
    raise exception 'O mapa e a demanda precisam ser da mesma obra.';
  end if;
  select mapa_id into v_antes from ligacoes where demanda_id = p_demanda;
  insert into ligacoes values (p_demanda, p_mapa, true) on conflict (demanda_id) do update set mapa_id = excluded.mapa_id, manual = true;
  if v_antes is distinct from p_mapa then
    if v_antes is not null then perform anotar(v_antes, v_quem, 'demanda', '#' || p_demanda, ''); end if;
    if p_mapa is not null then perform anotar(p_mapa, v_quem, 'demanda', '', '#' || p_demanda); end if;
  end if;
end $$;

create function salvar_tipo(p jsonb) returns int
language plpgsql security definer set search_path = mapas as $$
declare
  v_id int := nullif(p ->> 'id', '')::int;
  v_nome text := upper(btrim(regexp_replace(coalesce(p ->> 'nome', ''), '\s+', ' ', 'g')));
  v_disc text[] := array(select distinct btrim(x) from jsonb_array_elements_text(coalesce(p -> 'disciplinas', '[]')) x where btrim(x) <> '' order by 1);
  v_outro text;
begin
  perform exigir('configurar');
  if v_nome = '' then raise exception 'Informe o nome do mapa.'; end if;
  if coalesce(p ->> 'antecipacao', '') !~ '^\d{1,3}$' or coalesce(p ->> 'elaboracao', '') !~ '^\d{1,3}$' then raise exception 'Informe a antecipação e a elaboração em dias.'; end if;
  if exists (select 1 from tipos where central.normalizar(nome) = central.normalizar(v_nome) and id is distinct from v_id) then raise exception 'Já existe o mapa %.', v_nome; end if;
  select t.nome || ' (' || x || ')' into v_outro from tipos t, unnest(t.disciplinas) x
   where t.id is distinct from v_id and central.normalizar(x) in (select central.normalizar(y) from unnest(v_disc) y) limit 1;
  if v_outro is not null then raise exception 'Esta disciplina já é de outro mapa: %.', v_outro; end if;
  if v_id is null then
    insert into tipos (nome, antecipacao, elaboracao, disciplinas) values (v_nome, (p ->> 'antecipacao')::int, (p ->> 'elaboracao')::int, v_disc) returning id into v_id;
  else
    update tipos set nome = v_nome, antecipacao = (p ->> 'antecipacao')::int, elaboracao = (p ->> 'elaboracao')::int, disciplinas = v_disc,
           ativo = coalesce((p ->> 'ativo')::boolean, ativo) where id = v_id;
    if not found then raise exception 'Tipo de mapa não encontrado.'; end if;
  end if;
  perform completar();
  return v_id;
end $$;

create function salvar_obra(p_obra int, p_ativa boolean) returns void
language plpgsql security definer set search_path = mapas as $$
begin
  perform exigir('configurar');
  insert into obras (obra_id, ativa) values (p_obra, p_ativa) on conflict (obra_id) do update set ativa = excluded.ativa;
  perform completar();
end $$;

-- Arquivo do cronograma (gerado pela Central de Comandos). A tela já escolheu a obra de cada bloco:
-- { tipos: [{ nome, antecipacao, disciplinas }], obras: [{ obra_id, nome, arquivo, origem, mapas: [{ mapa, data_servico, tarefa, situacao, observacao }] }] }
-- Tipo que já existe não muda: a antecipação e as disciplinas passam a ser as da tela. Decisões e datas corrigidas à mão ficam.
create function importar(p jsonb) returns jsonb
language plpgsql security definer set search_path = mapas as $$
declare
  v_quem text := exigir('configurar');
  t jsonb; o jsonb; x jsonb;
  v_obra int; v_tipo int; v_antes date; v_data date; v_id int;
  n_obras int := 0; n_mapas int := 0; n_mudou int := 0;
begin
  if coalesce(jsonb_array_length(p -> 'obras'), 0) = 0 then raise exception 'O arquivo não tem nenhuma obra.'; end if;
  for t in select * from jsonb_array_elements(coalesce(p -> 'tipos', '[]')) loop
    insert into tipos (nome, antecipacao, disciplinas)
    select upper(btrim(t ->> 'nome')), (t ->> 'antecipacao')::int,
           array(select d from jsonb_array_elements_text(coalesce(t -> 'disciplinas', '[]')) d
                  where central.normalizar(d) not in (select central.normalizar(y) from tipos z, unnest(z.disciplinas) y))
    on conflict (central.normalizar(nome)) do nothing;
  end loop;
  for o in select * from jsonb_array_elements(p -> 'obras') loop
    v_obra := (o ->> 'obra_id')::int;
    if v_obra is null then raise exception 'Escolha a obra de "%".', o ->> 'nome'; end if;
    insert into obras (obra_id, nome_lps, arquivo, origem, lido_em) values (v_obra, coalesce(o ->> 'nome', ''), coalesce(o ->> 'arquivo', ''), coalesce(o ->> 'origem', ''), now())
    on conflict (obra_id) do update set nome_lps = excluded.nome_lps, arquivo = excluded.arquivo, origem = excluded.origem, lido_em = now();
    n_obras := n_obras + 1;
    for x in select * from jsonb_array_elements(o -> 'mapas') loop
      select id into v_tipo from tipos where central.normalizar(nome) = central.normalizar(x ->> 'mapa');
      if v_tipo is null then raise exception 'O mapa "%" não está na lista de tipos.', x ->> 'mapa'; end if;
      v_data := nullif(x ->> 'data_servico', '')::date;
      v_antes := null;
      select data_servico into v_antes from mapas where obra_id = v_obra and tipo_id = v_tipo;
      insert into mapas (obra_id, tipo_id, data_servico, tarefa, cronograma, observacao)
      values (v_obra, v_tipo, v_data, coalesce(x ->> 'tarefa', ''), coalesce(x ->> 'situacao', ''), coalesce(x ->> 'observacao', ''))
      on conflict (obra_id, tipo_id) do update set data_servico = excluded.data_servico, tarefa = excluded.tarefa, cronograma = excluded.cronograma, observacao = excluded.observacao
      returning id into v_id;
      if v_antes is distinct from v_data then
        perform anotar(v_id, v_quem, 'data do serviço no cronograma', bora.br(v_antes), bora.br(v_data));
        if v_antes is not null then n_mudou := n_mudou + 1; end if;
      end if;
      n_mapas := n_mapas + 1;
    end loop;
  end loop;
  perform completar();
  return jsonb_build_object('obras', n_obras, 'mapas', n_mapas, 'mudaram', n_mudou);
end $$;

-- -----------------------------------------------------------------------------
-- Liberações: nenhuma tabela, só as funções abaixo
-- -----------------------------------------------------------------------------
alter table tipos enable row level security;
alter table obras enable row level security;
alter table mapas enable row level security;
alter table ligacoes enable row level security;
alter table historico enable row level security;
revoke execute on all functions in schema mapas from public;
grant execute on function abrir(), pendentes(), historico_do_mapa(int), decidir(int[], text, text), corrigir_data(int, date), ligar(int, int),
  salvar_tipo(jsonb), salvar_obra(int, boolean), importar(jsonb) to authenticated;

reset check_function_bodies;
reset search_path;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central, atarefando, orcai, bora, mapas';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
