-- =============================================================================
-- PreçoBase: base de preços de compra de materiais (schema "precos")
--
-- Cada item é uma linha de insumo de um pedido do Sienge. Os dados entram pela tela "Atualizar base", um arquivo por ano:
-- o arquivo traz todos os pedidos do período, então carregar troca o período inteiro de uma vez.
-- As obras daqui são os nomes do Sienge, outra lista: não são as de central.obras.
--
-- Os dados são da empresa e não ficam neste repositório.
-- O site não lê nem grava nas tabelas: só chama as funções liberadas no fim.
-- =============================================================================
insert into central.sistemas (ordem, id, nome, descricao, integrado) values
  (5, 'precos', 'PreçoBase', 'Preços de compra de materiais: quanto se pagou, onde e de quem', true);

insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('precos', 1, 'Preços', 'ver',        'Pesquisar os preços de todas as obras', null),
  ('precos', 2, 'Preços', 'exportar',   'Exportar para Excel', null),
  ('precos', 3, 'Configurações', 'configurar', 'Atualizar a base', 'Envia o arquivo com os pedidos de um período, que substitui o que havia nele.');

insert into central.perfis (sistema_id, ordem, nome, tudo, permissoes) values
  ('precos', 1, 'Gestor', true, '{}'),
  ('precos', 2, 'Consulta', false, array['ver', 'exportar']),
  ('precos', 3, 'Visualizador', false, array['ver']);

-- quem administra o site já entra como gestor daqui
insert into central.acessos (pessoa_id, sistema_id, perfil_id)
select p.id, 'precos', f.id from central.pessoas p join central.perfis f on f.sistema_id = 'precos' and f.tudo where p.gestor;

create schema precos;
grant usage on schema precos to authenticated;
set check_function_bodies = off;
set search_path = precos;

-- Maiúsculas, sem acento, espaço simples. Não usa a de central: aqui as colunas são collate "C", em que upper() só muda letra sem acento
-- ("válvula" viraria "VáLVULA" e a pesquisa não acharia). Trocar cada letra acentuada dá o mesmo resultado em qualquer banco.
create function normalizar(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select trim(regexp_replace(upper(translate(p collate "C", 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑø', 'AAAAAEEEEIIIIOOOOOUUUUCNAAAAAEEEEIIIIOOOOOUUUUCNØ')), '\s+', ' ', 'g'))
$$;

-- -----------------------------------------------------------------------------
-- Tabelas. Nomes até 1200 letras (enviar_lote confere): mais que isso pode não caber no índice de nome único.
-- "busca" = nome sem acento e em maiúsculas: serve para pesquisar e para ordenar. Collate "C": ordena e compara bem mais rápido.
-- -----------------------------------------------------------------------------
create table insumos      (id serial primary key, nome text collate "C" not null unique check (nome <> ''), busca text collate "C" not null generated always as (normalizar(nome)) stored);
create table obras        (id serial primary key, nome text collate "C" not null unique check (nome <> ''), busca text collate "C" not null generated always as (normalizar(nome)) stored);
create table fornecedores (id serial primary key, nome text collate "C" not null unique check (nome <> ''), busca text collate "C" not null generated always as (normalizar(nome)) stored);
create table compradores  (id serial primary key, nome text collate "C" not null unique check (nome <> ''), busca text collate "C" not null generated always as (normalizar(nome)) stored);
create table condicoes    (id serial primary key, nome text collate "C" not null unique check (nome <> ''), busca text collate "C" not null generated always as (normalizar(nome)) stored);
create table unidades     (id serial primary key, nome text collate "C" not null unique, busca text collate "C" not null generated always as (normalizar(nome)) stored);   -- '' = sem unidade

-- Sem chave estrangeira de propósito: só concluir_carga grava aqui, já com os números certos, e a conferência linha a linha pesaria na carga.
create table itens (
  id            serial,
  data          date not null,
  insumo_id     int  not null,
  unidade_id    int  not null,
  obra_id       int,                    -- vazio = o pedido não informa (idem fornecedor, comprador e condição)
  fornecedor_id int,
  comprador_id  int,
  condicao_id   int,
  autorizado    boolean not null,
  pedido        text collate "C" not null,
  preco         numeric,
  preco_liquido numeric,
  quantidade    numeric,
  primary key (data, id)
);
create index on itens (insumo_id);

create table cargas (
  id           serial primary key,
  pessoa_id    uuid not null,
  quem         text not null,
  arquivo      text not null,
  inicio       date not null,
  fim          date not null check (fim >= inicio),
  itens        int,
  iniciada_em  timestamptz not null default now(),
  concluida_em timestamptz                -- vazio = ainda recebendo os lotes
);

-- sala de espera dos lotes, já conferidos. Sem índice de propósito: enche e esvazia a cada carga.
create table espera (
  carga_id int not null references cargas on delete cascade,
  lote     int not null,
  linha    int not null,
  autorizado boolean not null,
  data     date not null,
  insumo   text collate "C" not null,
  unidade  text collate "C" not null,
  pedido   text collate "C" not null,
  obra     text collate "C",
  fornecedor text collate "C",
  comprador  text collate "C",
  condicao   text collate "C",
  preco         numeric,
  preco_liquido numeric,
  quantidade    numeric
);

-- -----------------------------------------------------------------------------
-- Quem é e o que pode
-- -----------------------------------------------------------------------------
create function pode(p text) returns boolean
language sql stable security definer set search_path = precos, pg_temp as $$ select p = any (central.permissoes_de(auth.uid(), 'precos')) $$;

create function exigir(p text) returns text                -- devolve o nome de quem está usando
language plpgsql stable security definer set search_path = precos, pg_temp as $$
begin
  if not pode(p) then raise exception 'Você não tem permissão para isso no PreçoBase.'; end if;
  return (select nome from central.pessoas where id = auth.uid());
end $$;

-- -----------------------------------------------------------------------------
-- Filtros: o texto da pessoa nunca entra no SQL. ler_filtros confere e guarda os valores; onde() monta só a condição, que lê os valores de $1.
-- -----------------------------------------------------------------------------
create type filtro as (
  insumo text[], fornecedor text[], obra text[], obras int[], fornecedores int[], unidades int[], pedido text, inicio date, fim date,
  preco_min numeric, preco_max numeric, insumo_id int, autorizado boolean
);

create function dia(p text) returns date                   -- AAAA-MM-DD; nulo = data que não existe
language plpgsql immutable set search_path = precos, pg_temp as $$
begin
  if p !~ '^(19|20)\d\d-\d\d-\d\d$' then return null; end if;
  return make_date(left(p, 4)::int, substr(p, 6, 2)::int, right(p, 2)::int);
exception when datetime_field_overflow then return null;
end $$;

create function lista(p jsonb, p_nome text) returns text[]
language plpgsql immutable set search_path = precos, pg_temp as $$
begin
  if jsonb_typeof(p) <> 'array' or exists (select 1 from jsonb_array_elements(p) x where jsonb_typeof(x) not in ('string', 'number')) then
    raise exception 'O filtro de % precisa ser uma lista.', p_nome;
  end if;
  return nullif(array(select jsonb_array_elements_text(p)), '{}');
end $$;

create function numeros(p jsonb, p_nome text) returns int[]
language plpgsql immutable set search_path = precos, pg_temp as $$
declare
  v text[] := lista(p, p_nome);
begin
  if exists (select 1 from unnest(v) x where x !~ '^\d{1,9}$') then raise exception 'Há um item inválido no filtro de %.', p_nome; end if;
  return v::int[];
end $$;

create function termos(p text) returns text[]             -- as palavras digitadas em um campo
language plpgsql immutable set search_path = precos, pg_temp as $$
declare
  v text[];
begin
  if length(p) > 200 then raise exception 'Cada campo da pesquisa pode ter no máximo 200 letras.'; end if;
  v := array(select distinct x from regexp_split_to_table(normalizar(p), ' ') x where x <> '');
  if cardinality(v) > 15 then raise exception 'Cada campo da pesquisa pode ter no máximo 15 palavras.'; end if;
  return nullif(v, '{}');
end $$;

create function ler_filtros(p jsonb) returns filtro
language plpgsql stable set search_path = precos, pg_temp as $$
declare
  f filtro;
  c text; v jsonb; t text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return f; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'Os filtros vieram em um formato inválido.'; end if;
  for c, v in select * from jsonb_each(p) loop
    t := btrim(v #>> '{}');
    continue when coalesce(t, '') = '';                    -- filtro vazio = sem filtro
    if c in ('insumo', 'fornecedor', 'obra', 'pedido', 'inicio', 'fim', 'preco_min', 'preco_max', 'insumo_id', 'autorizado') and jsonb_typeof(v) in ('object', 'array') then
      raise exception 'O filtro "%" veio em um formato inválido.', c;
    end if;
    case c
      when 'insumo' then f.insumo := termos(t);
      when 'fornecedor' then f.fornecedor := termos(t);
      when 'obra' then f.obra := termos(t);
      when 'obras' then f.obras := numeros(v, 'obra');
      when 'fornecedores' then f.fornecedores := numeros(v, 'fornecedor');
      when 'unidades' then
        if lista(v, 'unidade') is not null then f.unidades := array(select id from unidades where nome = any (lista(v, 'unidade'))); end if;
      when 'pedido' then f.pedido := normalizar(t);
      when 'inicio', 'fim' then
        if dia(t) is null then raise exception 'A data "%" não é válida.', left(t, 30); end if;
        if c = 'inicio' then f.inicio := dia(t); else f.fim := dia(t); end if;
      when 'preco_min', 'preco_max' then
        if t !~ '^\d{1,12}(\.\d{1,10})?$' then raise exception 'O preço "%" não é válido.', left(t, 30); end if;
        if c = 'preco_min' then f.preco_min := t::numeric; else f.preco_max := t::numeric; end if;
      when 'insumo_id' then
        if t !~ '^\d{1,9}$' then raise exception 'O material informado não é válido.'; end if;
        f.insumo_id := t::int;
      when 'autorizado' then
        if t not in ('true', 'false') then raise exception 'O filtro de autorizado precisa ser sim ou não.'; end if;
        f.autorizado := t::boolean;
      else raise exception 'Filtro desconhecido: "%".', left(c, 30);
    end case;
  end loop;
  if f.inicio > f.fim then raise exception 'A data inicial é depois da data final.'; end if;
  if f.preco_min > f.preco_max then raise exception 'O preço mínimo é maior que o preço máximo.'; end if;
  return f;
end $$;

-- insumo, fornecedor e obra: todas as palavras digitadas no campo precisam aparecer no nome daquele campo, em qualquer ordem. strpos: % e _ são texto comum.
create function onde_nome(p_coluna text, p_tabela text, p_campo text, p_qtd int) returns text
language sql immutable set search_path = precos, pg_temp as $$
  select format('i.%I in (select id from %I where %s)', p_coluna, p_tabela, string_agg(format('strpos(busca, ($1).%I[%s]) > 0', p_campo, n), ' and ')) from generate_series(1, p_qtd) n
$$;

-- Todos os filtros se somam (e).
create function onde(f filtro) returns text
language sql immutable set search_path = precos, pg_temp as $$
  select concat_ws(' and ', 'true',
    case when f.insumo_id is not null then 'i.insumo_id = ($1).insumo_id' end,
    case when f.unidades is not null then 'i.unidade_id = any (($1).unidades)' end,
    case when f.obras is not null then 'i.obra_id = any (($1).obras)' end,
    case when f.fornecedores is not null then 'i.fornecedor_id = any (($1).fornecedores)' end,
    case when f.inicio is not null then 'i.data >= ($1).inicio' end,
    case when f.fim is not null then 'i.data <= ($1).fim' end,
    case when f.preco_min is not null then 'i.preco >= ($1).preco_min' end,
    case when f.preco_max is not null then 'i.preco <= ($1).preco_max' end,
    case when f.autorizado is not null then 'i.autorizado = ($1).autorizado' end,
    case when f.pedido is not null then 'strpos(upper(i.pedido), ($1).pedido) > 0' end,
    case when f.insumo is not null then onde_nome('insumo_id', 'insumos', 'insumo', cardinality(f.insumo)) end,
    case when f.fornecedor is not null then onde_nome('fornecedor_id', 'fornecedores', 'fornecedor', cardinality(f.fornecedor)) end,
    case when f.obra is not null then onde_nome('obra_id', 'obras', 'obra', cardinality(f.obra)) end)
$$;

create function conferir_pagina(p_limite int, p_pular int) returns void
language plpgsql stable set search_path = precos, pg_temp as $$
begin
  perform exigir('ver');
  if p_limite is null or p_limite not between 1 and 5000 then raise exception 'Peça de 1 a 5000 linhas por vez.'; end if;
  if p_pular is null or p_pular < 0 then raise exception 'A página pedida não é válida.'; end if;
  if p_limite > 200 then perform exigir('exportar'); end if;
end $$;

-- -----------------------------------------------------------------------------
-- Consultas
-- -----------------------------------------------------------------------------
create function abrir() returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp set work_mem = '32MB' set jit = off as $$
begin
  perform exigir('ver');
  return (select jsonb_build_object(
    'hoje', (now() at time zone 'America/Sao_Paulo')::date,
    'inicio', (select min(data) from itens), 'fim', (select max(data) from itens),
    'atualizado_em', (select max(concluida_em) from cargas),
    'itens', (select count(*) from itens),
    'pedidos', (select count(*) from (select distinct pedido from itens where pedido <> '') x),
    'insumos', (select count(*) from insumos),
    'obras', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by busca, id), '[]') from obras),
    'fornecedores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by busca, id), '[]') from fornecedores),
    'unidades', (select coalesce(jsonb_agg(nome order by busca, id), '[]') from unidades where nome <> '')));
end $$;

create function buscar(p_filtros jsonb, p_ordem text default 'data', p_desc boolean default true, p_limite int default 50, p_pular int default 0) returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp set work_mem = '32MB' set jit = off as $$
declare
  f filtro;
  v_onde text; v_chave text; v_juncao text := ''; v_sentido text := case when p_desc is false then 'asc' else 'desc' end;
  v_total bigint; v_linhas jsonb;
begin
  perform conferir_pagina(p_limite, p_pular);
  v_chave := case p_ordem
    when 'data' then 'i.data' when 'preco' then 'i.preco' when 'preco_liquido' then 'i.preco_liquido' when 'quantidade' then 'i.quantidade' when 'autorizado' then 'i.autorizado'
    when 'pedido' then 'lpad(nullif(i.pedido, ''''), 40)'      -- 900/16 antes de 1000/16
    when 'insumo' then 'o.busca' when 'obra' then 'o.busca' when 'fornecedor' then 'o.busca' when 'comprador' then 'o.busca' when 'condicao' then 'o.busca'
    when 'unidade' then 'nullif(o.busca, '''')' end;
  if v_chave is null then raise exception 'Não dá para ordenar por "%".', left(p_ordem, 30); end if;
  v_juncao := case p_ordem when 'insumo' then 'join insumos o on o.id = i.insumo_id' when 'unidade' then 'join unidades o on o.id = i.unidade_id'
    when 'obra' then 'left join obras o on o.id = i.obra_id' when 'fornecedor' then 'left join fornecedores o on o.id = i.fornecedor_id'
    when 'comprador' then 'left join compradores o on o.id = i.comprador_id' when 'condicao' then 'left join condicoes o on o.id = i.condicao_id' else '' end;
  if p_ordem <> 'data' then v_sentido := v_sentido || ' nulls last'; end if;       -- a data nunca é vazia, e assim usa o índice
  f := ler_filtros(p_filtros);
  v_onde := onde(f);

  execute 'select count(*) from itens i where ' || v_onde into v_total using f;
  execute format($q$
    with p as materialized (select i.*, %1$s as chave from itens i %2$s where %3$s order by chave %4$s, i.id %5$s limit $2 offset $3)
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'insumo_id', p.insumo_id, 'insumo', n.nome, 'unidade', u.nome, 'preco', p.preco, 'preco_liquido', p.preco_liquido,
             'quantidade', p.quantidade, 'data', p.data, 'pedido', p.pedido, 'obra', coalesce(b.nome, ''), 'fornecedor', coalesce(e.nome, ''),
             'comprador', coalesce(c.nome, ''), 'condicao', coalesce(d.nome, ''), 'autorizado', p.autorizado) order by p.chave %4$s, p.id %5$s), '[]')
      from p join insumos n on n.id = p.insumo_id join unidades u on u.id = p.unidade_id
      left join obras b on b.id = p.obra_id left join fornecedores e on e.id = p.fornecedor_id
      left join compradores c on c.id = p.comprador_id left join condicoes d on d.id = p.condicao_id $q$,
    v_chave, v_juncao, v_onde, v_sentido, split_part(v_sentido, ' ', 1)) into v_linhas using f, p_limite, p_pular;
  return jsonb_build_object('total', v_total, 'linhas', v_linhas);
end $$;

create function resumo(p_filtros jsonb) returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp set work_mem = '32MB' set jit = off as $$
declare
  f filtro;
  v jsonb;
begin
  perform exigir('ver');
  f := ler_filtros(p_filtros);
  if onde(f) = 'true' then                                 -- sem filtro, os cadastros já dizem quase tudo
    return jsonb_build_object('itens', (select count(*) from itens), 'pedidos', (select count(*) from (select distinct pedido from itens where pedido <> '') x),
      'insumos', (select count(*) from insumos), 'obras', (select count(*) from obras), 'fornecedores', (select count(*) from fornecedores));
  end if;
  execute format($q$
    with m as materialized (select pedido, insumo_id, obra_id, fornecedor_id from itens i where %s)
    select jsonb_build_object('itens', (select count(*) from m),
      'pedidos', (select count(*) from (select distinct pedido from m where pedido <> '') x),
      'insumos', (select count(*) from (select distinct insumo_id from m) x),
      'obras', (select count(*) from (select distinct obra_id from m where obra_id is not null) x),
      'fornecedores', (select count(*) from (select distinct fornecedor_id from m where fornecedor_id is not null) x)) $q$, onde(f)) into v using f;
  return v;
end $$;

-- Estatísticas: só preço acima de R$ 0,01 entra. Zero e centavo são lançamentos simbólicos, que derrubariam o mínimo, a média e o último preço.
-- A última compra é a mais recente com preço que vale; o fornecedor e a data são os dela. O item simbólico continua contando como compra.
create function valido(p numeric) returns numeric           -- sem search_path: assim o banco embute a conta na consulta, bem mais rápido
language sql immutable as $$ select case when p > 0.01 then p end $$;

-- Primeiro calcula só a coluna da ordenação para todos; o resto, só para os materiais da página.
create function insumos(p_filtros jsonb, p_ordem text default 'compras', p_desc boolean default true, p_limite int default 50, p_pular int default 0) returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp set work_mem = '32MB' set jit = off as $$
declare
  f filtro;
  v_valor text; v_chave text := 'g.valor'; v_juncao text := ''; v_onde text; v_fonte text;
  v jsonb;
begin
  perform conferir_pagina(p_limite, p_pular);
  v_valor := case p_ordem
    when 'compras' then 'count(*)' when 'insumo' then 'null::int' when 'unidade' then 'null::int'
    when 'minimo' then 'min(valido(i.preco))' when 'maximo' then 'max(valido(i.preco))' when 'media' then 'avg(valido(i.preco))'
    when 'mediana' then 'avg(i.preco) filter (where i.vez in ((i.validos + 1) / 2, i.validos / 2 + 1))'
    when 'ultima_data' then 'coalesce(max(i.data) filter (where i.preco > 0.01), max(i.data))'
    when 'ultimo_preco' then '(array_agg(valido(i.preco) order by valido(i.preco) is null, i.data desc, i.id desc))[1]'
    when 'ultimo_fornecedor' then '(array_agg(i.fornecedor_id order by valido(i.preco) is null, i.data desc, i.id desc))[1]' end;
  if v_valor is null then raise exception 'Não dá para ordenar por "%".', left(p_ordem, 30); end if;
  if p_ordem = 'insumo' then v_chave := 'o.busca'; v_juncao := 'join insumos o on o.id = g.insumo_id';
  elsif p_ordem = 'unidade' then v_chave := 'nullif(o.busca, '''')'; v_juncao := 'join unidades o on o.id = g.unidade_id';
  elsif p_ordem = 'ultimo_fornecedor' then v_chave := 'o.busca'; v_juncao := 'left join fornecedores o on o.id = g.valor'; end if;
  f := ler_filtros(p_filtros);
  v_onde := onde(f);
  v_fonte := 'itens i where ' || v_onde;
  if p_ordem = 'mediana' then                              -- uma ordenação só para todos: a função de mediana do banco faria uma por material
    v_fonte := '(select i.insumo_id, i.unidade_id, valido(i.preco) as preco, count(valido(i.preco)) over (partition by i.insumo_id, i.unidade_id) as validos,
                        row_number() over (partition by i.insumo_id, i.unidade_id order by valido(i.preco)) as vez from itens i where ' || v_onde || ') i';
  end if;

  execute format($q$
    with g as materialized (select i.insumo_id, i.unidade_id, %1$s as valor from %6$s group by 1, 2),
    p as materialized (
      select x.*, row_number() over () as n
        from (select g.insumo_id, g.unidade_id from g %3$s order by %4$s %5$s nulls last, g.insumo_id, g.unidade_id limit $2 offset $3) x),
    e as (
      select p.n, p.insumo_id, p.unidade_id, count(*) as compras, min(valido(i.preco)) as minimo, max(valido(i.preco)) as maximo,
             round(avg(valido(i.preco)), 4) as media,
             round((percentile_cont(0.5) within group (order by valido(i.preco)))::numeric, 4) as mediana,
             (array_agg(i.id order by valido(i.preco) is null, i.data desc, i.id desc))[1] as ultimo,
             (array_agg(i.data order by valido(i.preco) is null, i.data desc, i.id desc))[1] as ultima_data
        from p join itens i on i.insumo_id = p.insumo_id and i.unidade_id = p.unidade_id where %2$s group by 1, 2, 3)
    select jsonb_build_object('total', (select count(*) from g), 'linhas', coalesce(jsonb_agg(jsonb_build_object(
             'insumo_id', e.insumo_id, 'insumo', s.nome, 'unidade', u.nome, 'compras', e.compras, 'ultimo_preco', valido(l.preco), 'ultima_data', e.ultima_data,
             'ultimo_fornecedor', coalesce(o.nome, ''), 'minimo', e.minimo, 'mediana', e.mediana, 'media', e.media, 'maximo', e.maximo) order by e.n), '[]'))
      from e join itens l on l.data = e.ultima_data and l.id = e.ultimo join insumos s on s.id = e.insumo_id join unidades u on u.id = e.unidade_id
      left join fornecedores o on o.id = l.fornecedor_id $q$,
    v_valor, v_onde, v_juncao, v_chave, case when p_desc is false then 'asc' else 'desc' end, v_fonte) into v using f, p_limite, p_pular;
  return v;
end $$;

create function insumo(p_insumo int, p_unidade text, p_filtros jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp set jit = off as $$
declare
  f filtro;
  v_nome text; v_unidade int; v jsonb;
begin
  perform exigir('ver');
  select nome into v_nome from insumos where id = p_insumo;
  if not found then raise exception 'Material não encontrado.'; end if;
  select id into v_unidade from unidades where nome = coalesce(p_unidade, '');
  f := ler_filtros(p_filtros);
  f.insumo_id := p_insumo;                                 -- o material e a unidade da tela valem no lugar dos filtros
  f.unidades := array[coalesce(v_unidade, 0)];

  execute format($q$
    with m as materialized (select i.*, valido(i.preco) as p, to_char(i.data, 'YYYY-MM') as mes from itens i where %s)
    select (select jsonb_build_object('compras', count(*), 'quantidade', coalesce(sum(quantidade), 0), 'minimo', min(p), 'maximo', max(p), 'media', round(avg(p), 4),
                   'mediana', round((percentile_cont(0.5) within group (order by p))::numeric, 4),
                   'media_ponderada', round(sum(p * quantidade) filter (where quantidade > 0) / nullif(sum(quantidade) filter (where p is not null), 0), 4)) from m)
      || coalesce((select jsonb_build_object('ultimo_preco', m.p, 'ultima_data', m.data, 'ultimo_fornecedor', coalesce(o.nome, ''))
                     from m left join fornecedores o on o.id = m.fornecedor_id order by m.p is null, m.data desc, m.id desc limit 1),
                  '{"ultimo_preco": null, "ultima_data": null, "ultimo_fornecedor": ""}')
      || jsonb_build_object(
           'meses', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]') from (
             select mes, count(*) as compras, min(p) as minimo, round((percentile_cont(0.5) within group (order by p))::numeric, 4) as mediana, max(p) as maximo
               from m where p is not null group by mes) x),
           'fornecedores', (select coalesce(jsonb_agg(to_jsonb(x) order by x.compras desc, x.id), '[]') from (
             select o.id, o.nome, count(*) as compras, (array_agg(p order by p is null, data desc, m.id desc))[1] as ultimo_preco, (array_agg(data order by p is null, data desc))[1] as ultima_data,
                    min(p) as minimo, round((percentile_cont(0.5) within group (order by p))::numeric, 4) as mediana
               from m join fornecedores o on o.id = m.fornecedor_id group by o.id) x),
           'obras', (select coalesce(jsonb_agg(to_jsonb(x) order by x.compras desc, x.id), '[]') from (
             select o.id, o.nome, count(*) as compras, (array_agg(p order by p is null, data desc, m.id desc))[1] as ultimo_preco, (array_agg(data order by p is null, data desc))[1] as ultima_data,
                    round((percentile_cont(0.5) within group (order by p))::numeric, 4) as mediana
               from m join obras o on o.id = m.obra_id group by o.id) x)) $q$, onde(f)) into v using f;
  return jsonb_build_object('insumo_id', p_insumo, 'insumo', v_nome, 'unidade', coalesce(p_unidade, ''),
    'unidades', (select coalesce(jsonb_agg(nome order by busca, id), '[]') from unidades
                  where id in (select unidade_id from itens where insumo_id = p_insumo) and id is distinct from v_unidade)) || v;
end $$;

-- -----------------------------------------------------------------------------
-- Carga: iniciar, enviar os lotes, concluir. Nada muda na base até concluir.
-- -----------------------------------------------------------------------------
create function minha_carga(p_carga int) returns cargas     -- trava a carga até o fim da chamada
language plpgsql set search_path = precos, pg_temp as $$
declare
  c cargas;
begin
  perform exigir('configurar');
  select * into c from cargas where id = p_carga and pessoa_id = auth.uid() for update;
  if not found then raise exception 'Carga não encontrada. Comece de novo.'; end if;
  if c.concluida_em is not null then raise exception 'Esta carga já foi concluída.'; end if;
  return c;
end $$;

create function iniciar_carga(p_inicio date, p_fim date, p_arquivo text) returns jsonb
language plpgsql security definer set search_path = precos, pg_temp as $$
declare
  v_quem text := exigir('configurar');
  v_id int;
begin
  if p_inicio is null or p_fim is null or p_inicio < '1990-01-01' or p_fim > '2099-12-31' then raise exception 'O período do arquivo não é válido.'; end if;
  if p_inicio > p_fim then raise exception 'A data inicial é depois da data final.'; end if;
  -- as abandonadas por outras pessoas saem depois de um dia, para não ocupar espaço
  delete from cargas where concluida_em is null and (pessoa_id = auth.uid() or iniciada_em < now() - interval '1 day');
  insert into cargas (pessoa_id, quem, arquivo, inicio, fim) values (auth.uid(), v_quem, left(btrim(coalesce(p_arquivo, '')), 200), p_inicio, p_fim) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- Aspas e travessões colados do Word chegam do Sienge como caracteres invisíveis, que somem no Excel: viram os comuns. O hífen invisível sai.
create function limpar(p text) returns text
language sql immutable as $$ select btrim(translate(p, U&'\0093\0094\0091\0092\0096\0097\00AD', '""''''--')) $$;

-- cada item: insumo, unidade, preco, preco_liquido, quantidade, data, pedido, obra, fornecedor, comprador, condicao, autorizado
create function enviar_lote(p_carga int, p_numero int, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = precos, pg_temp as $$
declare
  c cargas := minha_carga(p_carga);
  v_qtd int; v_item int; v_erro text;
begin
  if p_numero is null or p_numero < 0 then raise exception 'O número do lote não é válido.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'O lote % não é uma lista de itens.', p_numero; end if;
  v_qtd := jsonb_array_length(p_itens);
  if v_qtd not between 1 and 2000 then raise exception 'O lote % tem % itens: envie de 1 a 2000 por vez.', p_numero, v_qtd; end if;

  select n, erro into v_item, v_erro from (
    select n, case
      when jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 12 then 'precisa ter os 12 campos'
      when exists (select 1 from unnest(array[0, 1, 5, 6, 7, 8, 9, 10]) k where jsonb_typeof(x -> k) not in ('string', 'null')) then 'há um texto em formato inválido'
      when limpar(coalesce(x ->> 0, '')) = '' then 'está sem o insumo'
      when exists (select 1 from unnest(array[0, 1, 7, 8, 9, 10]) k where length(x ->> k) > 1200) then 'há um texto com mais de 1200 letras'
      when length(btrim(x ->> 6)) > 40 then 'o número do pedido tem mais de 40 letras'
      when exists (select 1 from unnest(array[2, 3, 4]) k where jsonb_typeof(x -> k) not in ('number', 'null')) then 'preço ou quantidade não é número'
      when exists (select 1 from unnest(array[2, 3, 4]) k where (x ->> k)::numeric < 0) then 'preço ou quantidade negativa'
      when exists (select 1 from unnest(array[2, 3, 4]) k where (x ->> k)::numeric >= 1e12) then 'preço ou quantidade alta demais'
      when dia(coalesce(x ->> 5, '')) is null then 'a data "' || left(coalesce(x ->> 5, ''), 30) || '" não é válida'
      when dia(x ->> 5) not between c.inicio and c.fim then 'a data ' || (x ->> 5) || ' está fora do período do arquivo'
      when jsonb_typeof(x -> 11) <> 'boolean' then 'autorizado precisa ser sim ou não' end as erro
    from jsonb_array_elements(p_itens) with ordinality l(x, n)) e
   where erro is not null order by n limit 1;
  if v_erro is not null then raise exception 'Lote %, item %: %.', p_numero, v_item, v_erro; end if;

  delete from espera where carga_id = p_carga and lote = p_numero;      -- lote reenviado substitui o anterior
  insert into espera (carga_id, lote, linha, insumo, unidade, preco, preco_liquido, quantidade, data, pedido, obra, fornecedor, comprador, condicao, autorizado)
  select p_carga, p_numero, n, limpar(x ->> 0), limpar(coalesce(x ->> 1, '')), trim_scale(round((x ->> 2)::numeric, 6)), trim_scale(round((x ->> 3)::numeric, 6)), trim_scale(round((x ->> 4)::numeric, 6)),
         (x ->> 5)::date, btrim(coalesce(x ->> 6, '')), nullif(limpar(x ->> 7), ''), nullif(limpar(x ->> 8), ''), nullif(limpar(x ->> 9), ''), nullif(limpar(x ->> 10), ''), (x ->> 11)::boolean
    from jsonb_array_elements(p_itens) with ordinality l(x, n);
  return jsonb_build_object('recebidos', v_qtd);
end $$;

-- cabe com folga nos 8 s de costume; os 60 s são reserva para um dia de banco lento (a API do Supabase aplica o limite da função)
create function concluir_carga(p_carga int, p_total int) returns jsonb
language plpgsql security definer set search_path = precos, pg_temp set work_mem = '32MB' set jit = off set statement_timeout = '60s' as $$
declare
  c cargas := minha_carga(p_carga);
  v_qtd int; v_antes int;
begin
  select count(*) into v_qtd from espera where carga_id = p_carga;
  if v_qtd = 0 then raise exception 'Nenhum item foi recebido.'; end if;
  if v_qtd is distinct from p_total then raise exception 'Chegaram % itens, mas o arquivo tem %. Envie de novo.', v_qtd, coalesce(p_total::text, 'um total desconhecido'); end if;
  lock table itens in share row exclusive mode;            -- uma carga por vez; as consultas continuam
  analyze espera (carga_id);                               -- para o banco saber o tamanho da carga

  insert into insumos (nome) select distinct insumo from espera h where carga_id = p_carga and not exists (select 1 from insumos o where o.nome = h.insumo);
  insert into unidades (nome) select distinct unidade from espera h where carga_id = p_carga and not exists (select 1 from unidades o where o.nome = h.unidade);
  insert into obras (nome) select distinct obra from espera h where carga_id = p_carga and obra is not null and not exists (select 1 from obras o where o.nome = h.obra);
  insert into fornecedores (nome) select distinct fornecedor from espera h where carga_id = p_carga and fornecedor is not null and not exists (select 1 from fornecedores o where o.nome = h.fornecedor);
  insert into compradores (nome) select distinct comprador from espera h where carga_id = p_carga and comprador is not null and not exists (select 1 from compradores o where o.nome = h.comprador);
  insert into condicoes (nome) select distinct condicao from espera h where carga_id = p_carga and condicao is not null and not exists (select 1 from condicoes o where o.nome = h.condicao);

  delete from itens where data between c.inicio and c.fim;
  get diagnostics v_antes = row_count;
  insert into itens (data, insumo_id, unidade_id, obra_id, fornecedor_id, comprador_id, condicao_id, autorizado, pedido, preco, preco_liquido, quantidade)
  select h.data, i.id, u.id, o.id, f.id, p.id, d.id, h.autorizado, h.pedido, h.preco, h.preco_liquido, h.quantidade
    from espera h join insumos i on i.nome = h.insumo join unidades u on u.nome = h.unidade
    left join obras o on o.nome = h.obra left join fornecedores f on f.nome = h.fornecedor
    left join compradores p on p.nome = h.comprador left join condicoes d on d.nome = h.condicao
   where h.carga_id = p_carga order by h.data, h.lote, h.linha;

  -- cadastro que ficou sem nenhum item sai
  if v_antes > 0 then
    delete from insumos x      where not exists (select 1 from itens where insumo_id = x.id);
    delete from unidades x     where not exists (select 1 from itens where unidade_id = x.id);
    delete from obras x        where not exists (select 1 from itens where obra_id = x.id);
    delete from fornecedores x where not exists (select 1 from itens where fornecedor_id = x.id);
    delete from compradores x  where not exists (select 1 from itens where comprador_id = x.id);
    delete from condicoes x    where not exists (select 1 from itens where condicao_id = x.id);
  end if;
  delete from espera where carga_id = p_carga;
  update cargas set itens = v_qtd, concluida_em = clock_timestamp() where id = p_carga;
  analyze itens (data, insumo_id, unidade_id, obra_id, fornecedor_id);   -- sem esperar o automático
  return jsonb_build_object('itens', v_qtd, 'antes', v_antes, 'inicio', c.inicio, 'fim', c.fim);
end $$;

create function cancelar_carga(p_carga int) returns void
language plpgsql security definer set search_path = precos, pg_temp as $$
begin
  perform minha_carga(p_carga);
  delete from cargas where id = p_carga;
end $$;

create function cargas() returns jsonb
language plpgsql stable security definer set search_path = precos, pg_temp as $$
begin
  perform exigir('configurar');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'arquivo', arquivo, 'inicio', inicio, 'fim', fim, 'itens', itens, 'quem', quem, 'em', concluida_em)
                                    order by concluida_em desc, id desc), '[]') from cargas where concluida_em is not null);
end $$;

-- -----------------------------------------------------------------------------
-- Liberações: nenhuma tabela, só as funções abaixo
-- -----------------------------------------------------------------------------
alter table insumos enable row level security;
alter table obras enable row level security;
alter table fornecedores enable row level security;
alter table compradores enable row level security;
alter table condicoes enable row level security;
alter table unidades enable row level security;
alter table itens enable row level security;
alter table cargas enable row level security;
alter table espera enable row level security;
revoke execute on all functions in schema precos from public;
grant execute on function abrir(), buscar(jsonb, text, boolean, int, int), resumo(jsonb), insumos(jsonb, text, boolean, int, int), insumo(int, text, jsonb),
  iniciar_carga(date, date, text), enviar_lote(int, int, jsonb), concluir_carga(int, int), cancelar_carga(int), cargas() to authenticated;

reset check_function_bodies;
reset search_path;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central, atarefando, orcai, bora, mapas, precos';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
