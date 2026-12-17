-- =============================================================================
-- Cópia única: projeto antigo do Orçaí → área nova (orcai) e Central.
-- As linhas do projeto antigo chegam antes, como estão, em copia_orcai.linhas (tabela, linha);
-- copia_orcai.pessoas e copia_orcai.obras dizem o número de cada um na Central.
-- Tudo ou nada, e para se a área nova já tiver dados.
-- =============================================================================
begin;

do $$
declare
  v_tabelas constant text[] := array['incc', 'disciplinas', 'insumos', 'apropriacoes_padrao', 'parametros_padrao', 'funcoes_padrao', 'servicos',
    'tarefas_padrao', 'revisoes', 'torres', 'tipos_apto', 'parametros', 'apropriacoes', 'subapropriacoes', 'itens', 'precos_obra',
    'funcoes', 'tarefas', 'tarefa_horas', 'equipe_ajustes', 'historico'];
  t text;
  r record;
  n bigint;
  m bigint;
begin
  if exists (select 1 from orcai.obras_do_sistema) or exists (select 1 from orcai.insumos) then
    raise exception 'A área nova já tem dados. Nada foi copiado.';
  end if;
  if exists (select 1 from copia_orcai.linhas l where l.tabela = 'obras'
              and not exists (select 1 from copia_orcai.obras o join central.obras c on c.id = o.para
                               where o.de = (l.linha ->> 'id')::int and central.normalizar(c.nome) = central.normalizar(l.linha ->> 'nome'))) then
    raise exception 'Há obra sem par na Central.';
  end if;

  -- o histórico das contas de teste, que não existem mais, fica de fora já na carga
  if exists (select 1 from copia_orcai.linhas where tabela = 'historico' and (linha ->> 'usuario')::uuid not in (select de from copia_orcai.pessoas)) then
    raise exception 'Há histórico de pessoa sem par na Central.';
  end if;
  -- pessoas e obras passam a ter o número da Central
  for r in select * from copia_orcai.pessoas loop
    update copia_orcai.linhas set linha = replace(linha::text, r.de::text, r.para::text)::jsonb where linha::text like '%' || r.de || '%';
  end loop;
  update copia_orcai.linhas l set linha = jsonb_set(l.linha, '{obra_id}', to_jsonb(o.para))
    from copia_orcai.obras o where l.tabela in ('revisoes', '#revisoes_calc') and (l.linha ->> 'obra_id')::int = o.de;

  update central.perfis p set permissoes = array(select jsonb_array_elements_text(l.linha -> 'permissoes'))
    from copia_orcai.linhas l where l.tabela = 'perfis' and p.sistema_id = 'orcai' and p.nome = l.linha ->> 'nome' and not p.tudo;

  alter table orcai.obras_do_sistema disable trigger user;
  insert into orcai.obras_do_sistema (id, ativa, criada_em)
    select o.para, (l.linha ->> 'ativa')::boolean, (l.linha ->> 'criada_em')::timestamptz
      from copia_orcai.linhas l join copia_orcai.obras o on o.de = (l.linha ->> 'id')::int where l.tabela = 'obras';
  alter table orcai.obras_do_sistema enable trigger user;

  -- gatilhos desligados: valores, datas e autores entram como estão
  foreach t in array v_tabelas loop
    execute format('alter table orcai.%I disable trigger user', t);
    -- parametros_padrao já veio com a migration: entra só o que faltar, e a conferência abaixo exige que fique igual
    execute format('insert into orcai.%1$I select (jsonb_populate_record(null::orcai.%1$I, linha)).* from copia_orcai.linhas where tabela = %1$L', t)
      || case when t = 'parametros_padrao' then ' on conflict do nothing' else '' end;
    execute format('alter table orcai.%I enable trigger user', t);
    execute format('select count(*) from orcai.%I', t) into n;
    select count(*) into m from copia_orcai.linhas where tabela = t;
    if n <> m then raise exception 'Tabela %: % linhas na antiga e % na nova.', t, m, n; end if;
    execute format('select count(*) from ((select linha from copia_orcai.linhas where tabela = %1$L except all select to_jsonb(x) from orcai.%1$I x)
                    union all (select to_jsonb(x) from orcai.%1$I x except all select linha from copia_orcai.linhas where tabela = %1$L)) d', t) into n;
    if n <> 0 then raise exception 'Tabela %: % linha(s) com conteúdo diferente.', t, n; end if;
  end loop;

  -- a numeração continua de onde parou
  for r in select linha ->> 'nome' nome, (linha ->> 'valor')::bigint valor from copia_orcai.linhas
            where tabela = '#sequencias' and to_regclass('orcai.' || (linha ->> 'nome')) is not null and linha ->> 'valor' is not null loop
    perform setval(to_regclass('orcai.' || r.nome), r.valor);
  end loop;

  -- as contas: mesmo resultado em cada apropriação, item, tarefa e na obra
  for r in select * from (values ('itens_calc'), ('tarefas_calc'), ('apropriacoes_calc'), ('revisoes_calc'), ('pendencias'), ('equipe_calc'), ('mao_obra_calc')) v(visao) loop
    execute format('select count(*) from ((select linha from copia_orcai.linhas where tabela = %1$L except all select to_jsonb(x) from orcai.%2$I x)
                    union all (select to_jsonb(x) from orcai.%2$I x except all select linha from copia_orcai.linhas where tabela = %1$L)) d', '#' || r.visao, r.visao) into n;
    if n <> 0 then raise exception 'Conta %: % linha(s) com resultado diferente.', r.visao, n; end if;
  end loop;
end $$;

commit;
