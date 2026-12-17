-- =============================================================================
-- Bora Instal — gestão: Mapas, Painel, Faxina, Configurações (categorias, campos, parâmetros e grupos) e Minhas anotações
--
-- Mesmas regras e mensagens do programa em Python (core/servico.py, campos.py e anotacoes.py).
-- =============================================================================
set search_path = bora;
set check_function_bodies = off;

-- -----------------------------------------------------------------------------
-- Faxina: a mesma gravação da atualização rápida, para quem pode aplicar ações em lote
-- -----------------------------------------------------------------------------
create function faxina(p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = bora as $$
begin
  perform exigir(eu(), 'faxina_lote', 'Você não pode aplicar ações em lote.');
  return salvar_varias(p_itens);
end $$;

-- -----------------------------------------------------------------------------
-- Parâmetros e lista de categorias
-- -----------------------------------------------------------------------------
create function salvar_parametros(p jsonb) returns void
language plpgsql security definer set search_path = bora as $$
declare
  novo jsonb;
begin
  perform exigir(eu(), 'config_parametros', 'Você não pode alterar os parâmetros.');
  select jsonb_object_agg(chave, case when texto(p -> chave) ~ '^\d{1,4}$' then texto(p -> chave)::int else 0 end) into novo from config;
  if exists (select 1 from jsonb_each_text(novo) where value::int < 1) then raise exception 'Os valores precisam ser números maiores que zero.'; end if;
  if (novo ->> 'dias_alerta_amarelo')::int >= (novo ->> 'dias_alerta_vermelho')::int then raise exception 'O alerta amarelo precisa vir antes do vermelho.'; end if;
  update config set valor = (novo ->> chave)::int where valor <> (novo ->> chave)::int;
end $$;

-- A lista inteira, na ordem. A que sai da lista some das telas; se ainda for usada, as demandas antigas continuam com ela.
create function salvar_categorias(p_nomes text[]) returns void
language plpgsql security definer set search_path = bora as $$
declare
  v_nomes text[];
  v_nome text;
  v_atual text;
  n int := 0;
begin
  perform exigir(eu(), 'config_listas', 'Você não pode editar as listas.');
  select array_agg(nome order by o) into v_nomes
    from (select distinct on (lower(nome)) nome, o from (select btrim(x) nome, o from unnest(p_nomes) with ordinality t(x, o)) a where nome <> '' order by lower(nome), o) b;
  if v_nomes is null then raise exception 'A lista de categorias não pode ficar vazia.'; end if;
  update categorias set ativa = false;
  foreach v_nome in array v_nomes loop
    n := n + 1;
    select nome into v_atual from categorias where lower(nome) = lower(v_nome) order by nome = v_nome desc limit 1;
    if found then
      update categorias set nome = v_nome, ordem = n, ativa = true where nome = v_atual;       -- só mudou maiúscula: acompanha nas demandas
      update sugestoes set valores = valores || jsonb_build_object('categoria', v_nome) where v_atual <> v_nome and valores ->> 'categoria' = v_atual;
    else
      insert into categorias (nome, ordem) values (v_nome, n);
    end if;
  end loop;
  delete from categorias c where not ativa and not exists (select 1 from demandas where categoria = c.nome) and not exists (select 1 from campos_categoria where categoria = c.nome)
    and not exists (select 1 from sugestoes where situacao = 'Pendente' and valores ->> 'categoria' = c.nome);
end $$;

-- -----------------------------------------------------------------------------
-- Campos de cada categoria
-- -----------------------------------------------------------------------------
create function exigir_config_campos() returns void
language plpgsql stable set search_path = bora as $$
begin
  perform exigir(eu(), 'config_campos', 'Você não pode configurar os campos das categorias.');
end $$;

create function buscar_campo(p_id text) returns campos_categoria
language plpgsql set search_path = bora as $$
declare
  c campos_categoria;
begin
  select * into c from campos_categoria where id = p_id for update;
  if not found then raise exception 'Campo não encontrado (pode ter sido apagado).'; end if;
  return c;
end $$;

create function apelido(t text) returns text      -- "Data de Início" -> "data_de_inicio"
language sql immutable as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', '_', 'g'), '_')
$$;

create function validar_campo(c campos_categoria) returns void
language plpgsql stable set search_path = bora as $$
declare
  x record;
  v_outra text;
  v_datas text[] := array['data_inicio_prevista', 'data_inicio'];
begin
  if c.rotulo = '' then raise exception 'Informe o nome do campo.'; end if;
  if not exists (select 1 from categorias where nome = c.categoria) then raise exception 'Escolha a categoria.'; end if;
  if exists (select 1 from campos_categoria where lower(rotulo) = lower(c.rotulo) and categoria = c.categoria and id <> c.id) then
    raise exception 'Já existe um campo “%” em %.', c.rotulo, c.categoria;
  end if;
  if c.tipo not in ('texto', 'numero', 'data', 'lista', 'sim_nao', 'fornecedores', 'checklist') then raise exception 'Tipo de campo inválido.'; end if;
  if c.tipo = 'lista' and c.opcoes = '{}' then raise exception 'Uma lista precisa de pelo menos uma opção.'; end if;
  if c.tipo = 'checklist' then
    if c.opcoes = '{}' then raise exception 'Informe pelo menos uma etapa padrão.'; end if;
    select rotulo into v_outra from campos_categoria where tipo = 'checklist' and ativo and categoria = c.categoria and id <> c.id limit 1;
    if found then raise exception '% já tem etapas padrão (“%”). Edite esse campo.', c.categoria, v_outra; end if;
  end if;
  if (select count(distinct o) from unnest(c.opcoes) o) <> cardinality(c.opcoes) then
    raise exception '%', case c.tipo when 'checklist' then 'Há etapas repetidas.' else 'Há opções repetidas na lista.' end;
  end if;
  for x in select l ->> 'campo' campo, l ->> 'operador' operador, l ->> 'valor' valor,
                  (select tipo from campos_categoria i where i.id = l ->> 'campo' and i.categoria = c.categoria and i.id <> c.id) tipo
             from jsonb_array_elements(c.condicoes) l loop
    if x.tipo is null and not x.campo = any (v_datas) then
      raise exception 'Cada condição precisa apontar para outro campo da mesma categoria ou para uma data de início da demanda.';
    end if;
    if x.tipo = 'checklist' then raise exception 'As etapas padrão não podem ser usadas como condição de outro campo.'; end if;
    if x.operador not in ('preenchido', 'vazio', 'igual', 'diferente') then raise exception 'Condição inválida.'; end if;
    if x.operador in ('igual', 'diferente') and x.valor = '' then raise exception 'Na condição sobre %, informe o valor.', rotulo(x.campo); end if;
  end loop;
  if exists (
    with recursive liga as (
      select i.id de, l ->> 'campo' para from campos_categoria i, jsonb_array_elements(i.condicoes) l where i.categoria = c.categoria and i.id <> c.id
      union all select c.id, l ->> 'campo' from jsonb_array_elements(c.condicoes) l
    ), caminho as (select para from liga where de = c.id union select l.para from liga l join caminho p on l.de = p.para)
    select 1 from caminho where para = c.id) then
    raise exception 'Essas condições criam um ciclo (um campo depende do outro, que depende do primeiro).';
  end if;
  if c.obrigatorio is not null and ordem_status(c.obrigatorio) is null then raise exception 'Status de obrigatoriedade inválido.'; end if;
  if c.farol is not null then
    if c.tipo not in ('data', 'fornecedores') then raise exception 'Farol só existe para campos de data e para a tabela de fornecedores.'; end if;
    if c.farol ->> 'nome' = '' then raise exception 'Dê um nome curto ao farol (ex.: Início).'; end if;
    if (c.farol ->> 'amarelo')::int >= (c.farol ->> 'vermelho')::int then raise exception 'No farol, o amarelo precisa vir antes do vermelho.'; end if;
    if c.tipo = 'data' and not c.farol ->> 'ate' = any (v_datas || 'conclusao'::text)
       and not exists (select 1 from campos_categoria where id = c.farol ->> 'ate' and categoria = c.categoria and id <> c.id) then
      raise exception 'O farol precisa terminar na conclusão, num campo da mesma categoria ou numa data de início da demanda.';
    end if;
  end if;
end $$;

-- p: { id (vazio = campo novo), categoria, rotulo, tipo, opcoes, condicoes, efeito, obrigatorio, farol, ajuda, protegido }
create function salvar_campo(p jsonb) returns text
language plpgsql security definer set search_path = bora as $$
declare
  c campos_categoria;
  antigo campos_categoria;
  v_base text;
  n int := 2;
begin
  perform exigir_config_campos();
  lock table campos_categoria in share row exclusive mode;
  c.id := texto(p -> 'id'); c.categoria := texto(p -> 'categoria'); c.rotulo := left(texto(p -> 'rotulo'), 60); c.tipo := texto(p -> 'tipo');
  c.opcoes := array(select btrim(o) from jsonb_array_elements_text(case when jsonb_typeof(p -> 'opcoes') = 'array' then p -> 'opcoes' else '[]' end) with ordinality x(o, i) where btrim(o) <> '' order by i);
  c.condicoes := (select coalesce(jsonb_agg(jsonb_build_object('campo', texto(l -> 'campo'), 'operador', texto(l -> 'operador'),
                         'valor', case when l ->> 'operador' in ('igual', 'diferente') then texto(l -> 'valor') else '' end) order by i), '[]')
                    from jsonb_array_elements(case when jsonb_typeof(p -> 'condicoes') = 'array' then p -> 'condicoes' else '[]' end) with ordinality x(l, i));
  c.efeito := case when p ->> 'efeito' = 'esconder' and c.condicoes <> '[]' then 'esconder' else 'bloquear' end;
  c.obrigatorio := nullif(texto(p -> 'obrigatorio'), '');
  if jsonb_typeof(p -> 'farol') = 'object' then
    if texto(p #> '{farol,amarelo}') !~ '^-?\d{1,3}$' or texto(p #> '{farol,vermelho}') !~ '^-?\d{1,3}$' then raise exception 'No farol, informe os dias em números inteiros.'; end if;
    c.farol := jsonb_build_object('nome', left(texto(p #> '{farol,nome}'), 20), 'amarelo', texto(p #> '{farol,amarelo}')::int, 'vermelho', texto(p #> '{farol,vermelho}')::int,
      'ate', case when c.tipo = 'fornecedores' or texto(p #> '{farol,ate}') = '' then 'conclusao' else texto(p #> '{farol,ate}') end);
  end if;
  c.ajuda := left(texto(p -> 'ajuda'), 200);
  c.protegido := coalesce(p -> 'protegido' = 'true', false);

  if c.id = '' then
    v_base := coalesce(nullif(btrim(left(apelido(c.categoria), 12) || '_' || left(apelido(c.rotulo), 24), '_'), ''), 'campo');
    c.id := v_base;
    while exists (select 1 from campos_categoria where id = c.id)
       or c.id = any (campos_da_demanda() || array['id', 'versao', 'ultima_atualizacao', 'atualizado_por', 'criado_por', 'pendente', 'cancelar']) loop
      c.id := v_base || '_' || n;
      n := n + 1;
    end loop;
    c.ordem := coalesce((select max(ordem) from campos_categoria where categoria = c.categoria), 0) + 1;
    c.sistema := false; c.ativo := true; c.multiplo := false;
    perform validar_campo(c);
    insert into campos_categoria select c.*;
    return c.id;
  end if;

  antigo := buscar_campo(c.id);
  c.categoria := antigo.categoria; c.sistema := antigo.sistema; c.ordem := antigo.ordem; c.ativo := antigo.ativo; c.multiplo := antigo.multiplo;
  if c.tipo <> antigo.tipo then
    if antigo.sistema then raise exception '“%” é usado pela tela Mapas: o tipo não pode mudar.', antigo.rotulo; end if;
    if exists (select 1 from demandas where coalesce(campos ->> c.id, '') <> '') then
      raise exception 'Já há demandas com “%” preenchido: o tipo não pode mudar. Crie outro campo e arquive este.', antigo.rotulo;
    end if;
  end if;
  perform validar_campo(c);
  update campos_categoria set rotulo = c.rotulo, tipo = c.tipo, opcoes = c.opcoes, condicoes = c.condicoes, efeito = c.efeito, obrigatorio = c.obrigatorio,
    farol = c.farol, ajuda = c.ajuda, protegido = c.protegido where id = c.id;
  return c.id;
end $$;

-- Arquivado some das telas; os valores continuam guardados e dá para reativar.
create function arquivar_campo(p_id text, p_arquivar boolean) returns void
language plpgsql security definer set search_path = bora as $$
declare
  c campos_categoria;
  v_dependem text;
  v_outra text;
begin
  perform exigir_config_campos();
  c := buscar_campo(p_id);
  if p_arquivar then
    if c.sistema then raise exception '“%” é usado pela tela Mapas e não pode ser arquivado.', c.rotulo; end if;
    select string_agg(rotulo, ', ' order by categoria, ordem, rotulo) into v_dependem from campos_categoria o
     where o.ativo and o.id <> c.id and (o.farol ->> 'ate' = c.id or exists (select 1 from jsonb_array_elements(o.condicoes) l where l ->> 'campo' = c.id));
    if v_dependem is not null then raise exception 'Antes, tire “%” das condições ou do farol de: %.', c.rotulo, v_dependem; end if;
  elsif c.tipo = 'checklist' and not c.ativo then
    select rotulo into v_outra from campos_categoria where tipo = 'checklist' and ativo and categoria = c.categoria limit 1;
    if found then raise exception '% já tem etapas padrão (“%”). Edite esse campo.', c.categoria, v_outra; end if;
  end if;
  update campos_categoria set ativo = not p_arquivar where id = p_id;
end $$;

-- sobe (-1) ou desce (+1) na ordem em que aparece nos formulários
create function mover_campo(p_id text, p_passo int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  c campos_categoria;
  v_ids text[];
  i int;
begin
  perform exigir_config_campos();
  c := buscar_campo(p_id);
  v_ids := array(select id from campos_categoria where categoria = c.categoria order by ordem, rotulo);
  i := array_position(v_ids, p_id);
  if p_passo is null or abs(p_passo) <> 1 or i + p_passo not between 1 and cardinality(v_ids) then return; end if;
  v_ids[i] := v_ids[i + p_passo];
  v_ids[i + p_passo] := p_id;
  update campos_categoria set ordem = array_position(v_ids, id) where categoria = c.categoria;
end $$;

-- -----------------------------------------------------------------------------
-- Grupos: cada pessoa em no máximo um; o líder gerencia as demandas das pessoas do grupo
-- -----------------------------------------------------------------------------
create function exigir_gerenciar(u usuario) returns void
language plpgsql immutable set search_path = bora as $$
begin
  perform exigir(u, 'gerenciar_permissoes', 'Só o gestor pode gerenciar os grupos.');
end $$;

create function nome_grupo_livre(p_nome text, p_exceto int default 0) returns text
language plpgsql stable set search_path = bora as $$
declare
  v_nome text := left(btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')), 60);
begin
  if v_nome = '' then raise exception 'Informe o nome do grupo.'; end if;
  if exists (select 1 from grupos where lower(nome) = lower(v_nome) and id <> p_exceto) then raise exception 'Já existe um grupo chamado %.', v_nome; end if;
  return v_nome;
end $$;

create function buscar_grupo(p_id int) returns grupos
language plpgsql set search_path = bora as $$
declare
  g grupos;
begin
  select * into g from grupos where id = p_id for update;
  if not found then raise exception 'Grupo não encontrado (pode ter sido excluído).'; end if;
  return g;
end $$;

create function criar_grupo(p_nome text) returns int
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  g grupos;
begin
  perform exigir_gerenciar(u);
  insert into grupos (nome) values (nome_grupo_livre(p_nome)) returning * into g;
  perform anotar(null, u, 'grupo criado', '', g.nome);
  return g.id;
end $$;

create function salvar_grupo(p_id int, p_nome text, p_lideres uuid[], p_membros uuid[]) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  g grupos;
  v_nome text;
  v_lista text;
  x record;
begin
  perform exigir_gerenciar(u);
  g := buscar_grupo(p_id);
  v_nome := nome_grupo_livre(p_nome, p_id);
  p_lideres := coalesce(p_lideres, '{}'); p_membros := coalesce(p_membros, '{}');
  if exists (select 1 from unnest(p_lideres || p_membros) i where not exists (select 1 from central.pessoas where id = i)) then raise exception 'Pessoa não encontrada.'; end if;
  select string_agg(nome, ', ' order by nome) into v_lista from central.pessoas where id = any (p_lideres) and not ativo;
  if v_lista is not null then raise exception 'Pessoa inativa não pode ser líder: %.', v_lista; end if;
  select string_agg(format('%s (está em %s)', nome_de(m.pessoa_id), o.nome), ', ' order by nome_de(m.pessoa_id)) into v_lista
    from grupo_pessoas m join grupos o on o.id = m.grupo_id where m.pessoa_id = any (p_membros) and m.grupo_id <> p_id;
  if v_lista is not null then raise exception 'Cada pessoa fica em um grupo só. Tire do outro grupo antes: %.', v_lista; end if;

  if v_nome <> g.nome then
    update grupos set nome = v_nome where id = p_id;
    perform anotar(null, u, 'grupo renomeado', g.nome, v_nome);
  end if;
  for x in select p.nome, p.id, p.id = any (p_lideres) fica from central.pessoas p
            where (p.id = any (p_lideres)) <> exists (select 1 from grupo_lideres l where l.grupo_id = p_id and l.pessoa_id = p.id) order by 3, 1 loop
    if x.fica then insert into grupo_lideres values (p_id, x.id); else delete from grupo_lideres where grupo_id = p_id and pessoa_id = x.id; end if;
    perform anotar(null, u, 'líderes do grupo ' || v_nome, case when not x.fica then '- ' || x.nome end, case when x.fica then '+ ' || x.nome end);
  end loop;
  for x in select p.nome, p.id, p.id = any (p_membros) fica from central.pessoas p
            where (p.id = any (p_membros)) <> exists (select 1 from grupo_pessoas m where m.grupo_id = p_id and m.pessoa_id = p.id) order by 1 loop
    if x.fica then insert into grupo_pessoas values (x.id, p_id); else delete from grupo_pessoas where pessoa_id = x.id; end if;
    perform anotar(null, u, 'membros do grupo ' || v_nome, case when not x.fica then '- ' || x.nome end, case when x.fica then '+ ' || x.nome end);
  end loop;
end $$;

-- as pessoas do grupo ficam sem grupo; as demandas não mudam
create function excluir_grupo(p_id int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  g grupos;
begin
  perform exigir_gerenciar(u);
  g := buscar_grupo(p_id);
  delete from grupos where id = p_id;
  perform anotar(null, u, 'grupo excluído', g.nome);
end $$;

-- o que a aba Grupos mostra; nulo para quem não gerencia
create function detalhe_grupos(u usuario) returns jsonb
language sql stable set search_path = bora as $$
  select case when pode(u, 'gerenciar_permissoes') then jsonb_build_object(
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome,
        'lideres', array(select pessoa_id from grupo_lideres l where l.grupo_id = g.id order by nome_de(pessoa_id)),
        'membros', array(select pessoa_id from grupo_pessoas m where m.grupo_id = g.id order by nome_de(pessoa_id))) order by g.nome), '[]') from grupos g),
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'ativo', p.ativo and f.id is not null, 'perfil', coalesce(f.nome, ''),
        'lidera', central.permissoes_do_cadastro(p.id, 'bora') && array['andamento_grupo', 'checkin_grupo', 'prazo_grupo', 'campos_grupo', 'editar_grupo',
                       'responsavel_grupo', 'criar_grupo', 'aprovar_sugestoes_grupo']) order by p.nome), '[]')
      from central.pessoas p left join central.acessos a on a.pessoa_id = p.id and a.sistema_id = 'bora' left join central.perfis f on f.id = a.perfil_id
     where f.id is not null or exists (select 1 from grupo_pessoas m where m.pessoa_id = p.id) or exists (select 1 from grupo_lideres l where l.pessoa_id = p.id))) end
$$;

-- =============================================================================
-- Minhas anotações: cada pessoa só alcança as próprias (as funções não recebem o dono: é sempre quem está logado)
-- O texto vem do editor com formatação; a tela limpa o que chega antes de mostrar (src/bora/lib/html.js).
-- =============================================================================
create table cadernos (
  dono      uuid not null references central.pessoas on delete cascade,
  id        text not null check (id ~ '^[A-Za-z0-9_-]{6,40}$'),
  nome      text not null check (nome <> '' and length(nome) <= 40),
  cor       text not null default 'azul' check (cor in ('azul', 'verde', 'amarelo', 'laranja', 'vermelho', 'rosa', 'roxo', 'cinza')),
  criado_em timestamptz not null default now(),
  primary key (dono, id)
);
create table anotacoes (
  dono          uuid not null references central.pessoas on delete cascade,
  id            text not null check (id ~ '^[A-Za-z0-9_-]{6,40}$'),
  caderno       text,                                      -- vazio = sem caderno
  titulo        text not null default '' check (length(titulo) <= 160),
  conteudo      text not null default '' check (length(conteudo) <= 40000),
  cor           text not null default 'padrao' check (cor in ('padrao', 'amarelo', 'laranja', 'rosa', 'roxo', 'azul', 'verde', 'cinza')),
  fixada        boolean not null default false,
  criada_em     timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  rev           int not null default 1,                    -- sobe a cada gravação: percebe edição em dois aparelhos
  lixeira       timestamptz,                               -- quando foi para a lixeira
  primary key (dono, id),
  foreign key (dono, caderno) references cadernos
);
alter table cadernos enable row level security;
alter table anotacoes enable row level security;

create function dono() returns uuid
language plpgsql stable set search_path = bora as $$
declare
  u usuario := eu();
begin
  perform exigir(u, 'tela_anotacoes', 'Você não tem acesso às anotações.');
  return (u).id;
end $$;

create function hora_local(t timestamptz) returns text
language sql stable as $$ select coalesce(to_char(t at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), '') $$;

create function minhas_anotacoes() returns jsonb
language plpgsql stable security definer set search_path = bora as $$
declare
  v_dono uuid := dono();
begin
  return jsonb_build_object(
    'cadernos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'cor', cor, 'criado_em', hora_local(criado_em)) order by nome), '[]') from cadernos c where c.dono = v_dono),
    'notas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'caderno', coalesce(caderno, ''), 'titulo', titulo, 'conteudo', conteudo, 'cor', cor, 'fixada', fixada,
                     'criada_em', hora_local(criada_em), 'atualizada_em', hora_local(atualizada_em), 'rev', rev, 'lixeira', hora_local(lixeira)) order by criada_em, id), '[]')
                from anotacoes a where a.dono = v_dono));
end $$;

-- p_notas: [{ id, base_rev, rev, titulo, conteudo, cor, caderno, fixada, lixeira }]. base_rev = a versão em que a pessoa mexeu.
-- Se outro aparelho gravou no meio, nada se perde: a versão que chegou vira uma cópia.
create function salvar_anotacoes(p_notas jsonb) returns jsonb
language plpgsql security definer set search_path = bora as $$
declare
  v_dono uuid := dono();
  x jsonb;
  n anotacoes;
  atual anotacoes;
  v_id text;
  v_copia text;
  v_base int; v_rev int;
  v_lixeira boolean;
  v_gravadas jsonb := '[]'; v_conflitos jsonb := '{}'; v_recusadas jsonb := '{}';
begin
  for x in select l from jsonb_array_elements(p_notas) with ordinality t(l, i) order by i limit 30 loop
    v_id := coalesce(x ->> 'id', '');
    begin
      if v_id !~ '^[A-Za-z0-9_-]{6,40}$' then raise exception 'Anotação com identificação inválida.'; end if;
      n.titulo := btrim(regexp_replace(coalesce(x ->> 'titulo', ''), '\s+', ' ', 'g'));
      if length(n.titulo) > 150 then raise exception 'O título passou de 150 caracteres.'; end if;
      n.conteudo := btrim(coalesce(x ->> 'conteudo', ''));
      if n.conteudo !~ '<hr' and btrim(replace(regexp_replace(n.conteudo, '<[^>]*>', '', 'g'), '&nbsp;', ' '), E' \t\r\n ') = '' then n.conteudo := ''; end if;
      if length(n.conteudo) > 40000 then
        raise exception 'A anotação ficou grande demais para guardar (o limite é de uns 30 mil caracteres com a formatação). Divida em duas.';
      end if;
      n.cor := case when x ->> 'cor' in ('amarelo', 'laranja', 'rosa', 'roxo', 'azul', 'verde', 'cinza') then x ->> 'cor' else 'padrao' end;
      n.caderno := (select id from cadernos c where c.dono = v_dono and c.id = x ->> 'caderno');
      n.fixada := coalesce(x -> 'fixada' = 'true', false);
      v_lixeira := coalesce(x -> 'lixeira' = 'true', false);
      v_base := coalesce((x ->> 'base_rev')::int, 0); v_rev := coalesce((x ->> 'rev')::int, 0);
      select * into atual from anotacoes a where a.dono = v_dono and a.id = v_id for update;
      if not found then
        if n.titulo <> '' or n.conteudo <> '' then
          insert into anotacoes values (v_dono, v_id, n.caderno, n.titulo, n.conteudo, n.cor, n.fixada, agora(), agora(), greatest(v_rev, 1), case when v_lixeira then agora() end);
        end if;                                            -- vazia: nada a guardar
      elsif atual.rev = v_base then
        update anotacoes a set caderno = n.caderno, titulo = n.titulo, conteudo = n.conteudo, cor = n.cor, fixada = n.fixada, atualizada_em = agora(),
          rev = greatest(v_rev, v_base + 1), lixeira = case when v_lixeira then coalesce(a.lixeira, agora()) end where a.dono = v_dono and a.id = v_id;
      elsif not (atual.rev >= v_rev and atual.titulo = n.titulo and atual.conteudo = n.conteudo and atual.cor = n.cor and atual.fixada = n.fixada
                 and atual.caderno is not distinct from n.caderno) then      -- igual = pedido repetido, já gravado
        v_copia := left(replace(gen_random_uuid()::text, '-', ''), 16);
        insert into anotacoes values (v_dono, v_copia, n.caderno, left(coalesce(nullif(n.titulo, ''), 'Sem título'), 140) || ' (cópia)', n.conteudo, n.cor, n.fixada, agora(), agora(), 1);
        v_conflitos := v_conflitos || jsonb_build_object(v_id, v_copia);
        continue;
      end if;
      v_gravadas := v_gravadas || to_jsonb(v_id);
    exception when raise_exception then v_recusadas := v_recusadas || jsonb_build_object(v_id, sqlerrm);
    end;
  end loop;
  return jsonb_build_object('gravadas', v_gravadas, 'conflitos', v_conflitos, 'recusadas', v_recusadas);
end $$;

-- apaga de vez, só o que já está na lixeira
create function excluir_anotacoes(p_ids text[]) returns int
language plpgsql security definer set search_path = bora as $$
declare
  v_dono uuid := dono();
  n int;
begin
  delete from anotacoes a where a.dono = v_dono and a.lixeira is not null and a.id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

create function salvar_caderno(p jsonb) returns text
language plpgsql security definer set search_path = bora as $$
declare
  v_dono uuid := dono();
  v_id text := coalesce(p ->> 'id', '');
  v_nome text := btrim(regexp_replace(coalesce(p ->> 'nome', ''), '\s+', ' ', 'g'));
  v_cor text := case when p ->> 'cor' in ('verde', 'amarelo', 'laranja', 'vermelho', 'rosa', 'roxo', 'cinza') then p ->> 'cor' else 'azul' end;
begin
  if v_nome = '' then raise exception 'Dê um nome ao caderno.'; end if;
  if length(v_nome) > 40 then raise exception 'O nome do caderno pode ter até 40 caracteres.'; end if;
  if v_id !~ '^[A-Za-z0-9_-]{6,40}$' then raise exception 'Caderno com identificação inválida.'; end if;
  perform pg_advisory_xact_lock(hashtext('bora.cadernos' || v_dono));
  if exists (select 1 from cadernos c where c.dono = v_dono and lower(c.nome) = lower(v_nome) and c.id <> v_id) then
    raise exception 'Você já tem um caderno chamado “%”.', v_nome;
  end if;
  update cadernos c set nome = v_nome, cor = v_cor where c.dono = v_dono and c.id = v_id;
  if not found then
    if (select count(*) from cadernos c where c.dono = v_dono) >= 40 then raise exception 'O limite é de 40 cadernos.'; end if;
    insert into cadernos values (v_dono, v_id, v_nome, v_cor, agora());
  end if;
  return v_id;
end $$;

-- as anotações do caderno não são apagadas: ficam sem caderno
create function excluir_caderno(p_id text) returns int
language plpgsql security definer set search_path = bora as $$
declare
  v_dono uuid := dono();
  n int;
begin
  perform 1 from cadernos c where c.dono = v_dono and c.id = p_id for update;
  if not found then raise exception 'Caderno não encontrado. Recarregue a tela.'; end if;
  update anotacoes a set caderno = null, atualizada_em = agora(), rev = rev + 1 where a.dono = v_dono and a.caderno = p_id;
  get diagnostics n = row_count;
  delete from cadernos c where c.dono = v_dono and c.id = p_id;
  return n;
end $$;

-- =============================================================================
-- O que a tela recebe ao abrir: + grupos para quem gerencia e o total de sugestões para o Painel;
-- a tela Mapas acompanha a categoria dos campos do Mapa
-- =============================================================================
create or replace function abrir() returns jsonb
language plpgsql stable security definer set search_path = bora as $$
declare
  u usuario := eu();
  v_todas boolean := pode(u, 'tela_todas', 'tela_painel', 'tela_faxina', 'duplicar', 'sugerir_edicao_outras', 'aprovar_sugestoes');
  v_carga boolean := v_todas or pode(u, 'criar', 'criar_grupo', 'editar_responsavel', 'responsavel_grupo', 'aprovar_sugestoes_grupo');
  v_mapas text := case when pode(u, 'tela_mapas') then (select categoria from campos_categoria where id = 'mapa_tipo') end;
begin
  return jsonb_build_object(
    'hoje', iso(hoje()),
    'equipe', to_jsonb((u).equipe),
    'config', (select jsonb_object_agg(chave, valor) from config),
    'categorias', (select coalesce(jsonb_agg(nome order by ordem, nome), '[]') from categorias where ativa),
    'campos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.categoria, c.ordem, c.rotulo), '[]') from campos_categoria c),
    'obras', (select coalesce(jsonb_agg(jsonb_build_object('id', id::text, 'nome', nome, 'ativa', ativa) order by nome), '[]') from central.obras),
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'lidero', exists (select 1 from grupo_lideres l where l.grupo_id = g.id and l.pessoa_id = (u).id)) order by nome), '[]') from grupos g),
    'gestao_grupos', detalhe_grupos(u),
    'sugestoes_pendentes', case when pode(u, 'tela_painel') then (select count(*) from sugestoes where situacao = 'Pendente') end,
    -- quem tem acesso e quem já foi responsável ou autor, para os nomes antigos continuarem aparecendo
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'responsavel', pode_ser_responsavel(p.id),
                       'grupo', (select grupo_id from grupo_pessoas g where g.pessoa_id = p.id and p.ativo),
                       'abertas', case when v_carga then (select count(*) from demandas d where d.responsavel = p.id and d.status not in ('Concluída', 'Cancelada')) end) order by p.nome), '[]')
                  from central.pessoas p
                 where exists (select 1 from central.acessos a where a.pessoa_id = p.id and a.sistema_id = 'bora')
                    or exists (select 1 from demandas d where d.responsavel = p.id) or exists (select 1 from sugestoes s where s.autor = p.id)),
    'demandas', (select coalesce(jsonb_agg(ficha(d) || jsonb_build_object('pendente', (select jsonb_build_object('id', s.id, 'autor', nome_de(s.autor))
                          from sugestoes s where s.demanda_id = d.id and s.tipo = 'edicao' and s.situacao = 'Pendente')) order by d.id), '[]')
                   from demandas d
                  where v_todas or d.responsavel = (u).id or d.responsavel = any ((u).equipe) or d.categoria = v_mapas),
    'sugestoes', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('autor_nome', nome_de(s.autor), 'decide', decidivel(u, s),
                          'titulo_demanda', (select titulo from demandas d where d.id = s.demanda_id)) order by s.id), '[]')
                    from sugestoes s where s.situacao <> 'Excluída' and (s.autor = (u).id or decidivel(u, s))));
end $$;

revoke execute on all functions in schema bora from public;
grant execute on function faxina(jsonb), salvar_parametros(jsonb), salvar_categorias(text[]), salvar_campo(jsonb), arquivar_campo(text, boolean), mover_campo(text, int),
  criar_grupo(text), salvar_grupo(int, text, uuid[], uuid[]), excluir_grupo(int),
  minhas_anotacoes(), salvar_anotacoes(jsonb), excluir_anotacoes(text[]), salvar_caderno(jsonb), excluir_caderno(text) to authenticated;

reset check_function_bodies;
reset search_path;
do $$ begin if exists (select 1 from pg_roles where rolname = 'authenticator') then notify pgrst, 'reload schema'; end if; end $$;
