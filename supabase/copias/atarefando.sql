-- =============================================================================
-- Cópia única: tabelas antigas do Atarefando (public) → área nova (atarefando) e Central.
-- Só lê as antigas. Tudo ou nada, e para se a área nova já tiver dados.
--   npx supabase db query --remote=<projeto> --yes -f supabase/copias/atarefando.sql
-- =============================================================================
begin isolation level repeatable read;

do $$
declare
  v_tabelas constant text[] := array['funcoes', 'obra_funcao_valor', 'cargos_lg', 'locais', 'servicos', 'tarefas_obra', 'precos',
    'colaboradores', 'salarios', 'competencias', 'lancamentos', 'lancamento_colaboradores', 'lancamento_itens', 'sugestoes',
    'alertas_colaborador', 'historico'];
  t         text;
  v_colunas text;
  v_antes   bigint;
  v_depois  bigint;
  v_falta   text;
  r         record;
begin
  if exists (select 1 from atarefando.obras_do_sistema) or exists (select 1 from atarefando.historico) then
    raise exception 'A área nova já tem dados. Nada foi copiado.';
  end if;

  -- a obra e a pessoa precisam existir na Central com o mesmo número
  select string_agg(o.nome, ', ') into v_falta from public.obras o
   where not exists (select 1 from central.obras c where c.id = o.id and central.normalizar(c.nome) = central.normalizar(o.nome));
  if v_falta is not null then raise exception 'Obras sem par na Central: %', v_falta; end if;
  select string_agg(u.login, ', ') into v_falta from public.usuarios u where not exists (select 1 from central.pessoas p where p.id = u.id);
  if v_falta is not null then raise exception 'Pessoas sem cadastro na Central: %', v_falta; end if;

  -- perfis como estão hoje, pelo nome
  insert into central.perfis (sistema_id, nome, cargo, permissoes)
  select 'atarefando', p.nome, p.cargo, p.permissoes from public.perfis p where not p.tudo
  on conflict (sistema_id, nome) do update set cargo = excluded.cargo, permissoes = excluded.permissoes;

  insert into central.acessos (pessoa_id, sistema_id, perfil_id)
  select u.id, 'atarefando', c.id
    from public.usuarios u
    join public.perfis p on p.id = u.perfil_id
    join central.perfis c on c.sistema_id = 'atarefando' and (c.nome = p.nome or (c.tudo and p.tudo))
  on conflict (pessoa_id, sistema_id) do update set perfil_id = excluded.perfil_id;

  insert into central.excecoes (pessoa_id, sistema_id, permissao, efeito)
  select e.usuario_id, 'atarefando', e.permissao, e.efeito
    from public.usuario_permissoes e join central.permissoes c on c.sistema_id = 'atarefando' and c.chave = e.permissao;
  insert into central.acesso_obras (pessoa_id, sistema_id, obra_id) select usuario_id, 'atarefando', obra_id from public.usuario_obra;

  alter table atarefando.obras_do_sistema disable trigger user;
  insert into atarefando.obras_do_sistema (id, ativa) select id, ativa from public.obras;
  alter table atarefando.obras_do_sistema enable trigger user;

  -- com os gatilhos desligados: os valores e o histórico entram como estão, sem recalcular
  foreach t in array v_tabelas loop
    select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position) into v_colunas
      from information_schema.columns c where c.table_schema = 'atarefando' and c.table_name = t;
    execute format('alter table atarefando.%I disable trigger user', t);
    -- os tipos (torre, apto, tarefa…) têm os mesmos nomes nas duas áreas, mas são outros: passam por texto
    execute format('insert into atarefando.%I (%s) select %s from public.%I', t, v_colunas,
      (select string_agg(case when c.data_type = 'USER-DEFINED' and c.udt_schema = 'public'
                              then format('%I::text::atarefando.%I', c.column_name, c.udt_name) else format('%I', c.column_name) end, ', ' order by n.ordinal_position)
         from information_schema.columns c
         join information_schema.columns n on n.table_schema = 'atarefando' and n.table_name = t and n.column_name = c.column_name
        where c.table_schema = 'public' and c.table_name = t), t);
    execute format('alter table atarefando.%I enable trigger user', t);

    execute format('select count(*) from public.%I', t) into v_antes;
    execute format('select count(*) from atarefando.%I', t) into v_depois;
    if v_antes <> v_depois then raise exception 'Tabela %: % linhas na antiga e % na nova.', t, v_antes, v_depois; end if;
    -- conteúdo linha a linha, sem depender da ordem das colunas
    execute format('select count(*) from (select to_jsonb(x) from public.%1$I x except all select to_jsonb(y) from atarefando.%1$I y) d', t) into v_depois;
    if v_depois <> 0 then raise exception 'Tabela %: % linha(s) com conteúdo diferente.', t, v_depois; end if;
  end loop;

  -- a numeração continua de onde parou
  for r in select c.table_name, c.column_name from information_schema.columns c
            where c.table_schema = 'atarefando' and c.column_default like 'nextval%' loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), s.last_value, s.is_called) from %s s',
                   'atarefando.' || r.table_name, r.column_name, pg_get_serial_sequence('public.' || r.table_name, r.column_name));
  end loop;
end $$;

commit;
