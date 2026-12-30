-- =============================================================================
-- Cronograma do orçamento: liga as demandas do Bora Instal às apropriações do Orçaí.
--
-- A situação do levantamento mora só em orcai.apropriacoes.situacao; o cronograma lê de lá e guarda datas e pessoas.
-- Demanda e apropriação se ligam em cronograma_demandas. Cada mudança anda UM passo, de uma para a outra: a que o
-- banco faz não volta (pg_trigger_depth). A permissão é conferida no sistema em que a pessoa clicou; no outro só muda
-- a situação ou o status do que está ligado. Só liga quem já pode editar a apropriação no Orçaí.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Orçaí: situação "aprovada" e o que impede uma apropriação de ficar pronta
-- -----------------------------------------------------------------------------
set search_path = orcai;

alter table apropriacoes_padrao add column dias_levantamento smallint check (dias_levantamento > 0);   -- sugestão de prazo, em dias

alter table apropriacoes drop constraint apropriacoes_situacao_check;
alter table apropriacoes add constraint apropriacoes_situacao_check
  check (situacao in ('a_fazer', 'fazendo', 'pronta', 'aprovada', 'nao_se_aplica'));

-- Os mesmos problemas da visão "pendencias", só os que impedem. As tarefas são conferidas aqui, e não por tarefas_calc,
-- porque ela calcula o histograma de todas as obras antes de filtrar.
create function problemas_que_barram(p_apropriacoes int[]) returns table (apropriacao_id int, tipo text, problema text, n int)
language sql stable security definer set search_path = orcai as $$
  select c.apropriacao_id, 'item', p.problema, count(*)::int
    from itens_calc c cross join lateral unnest(c.problemas) p(problema)
   where c.apropriacao_id = any (p_apropriacoes) and p.problema in ('sem_preco', 'sem_quantidade', 'sem_multiplicador')
   group by 1, 2, 3
  union all
  select t.apropriacao_id, 'tarefa', x.problema, count(*)::int
    from tarefas t
    left join parametros p on p.id = t.qtd_param_id
    left join servicos s on s.id = t.servico_id
    left join entrega_servicos en on en.revisao_id = t.revisao_id and en.servico_id = t.servico_id
    cross join lateral (values
      ('sem_quantidade', case when t.qtd_param_id is not null then p.valor else t.qtd end is null),
      ('sem_preco', t.forma = 'servico' and coalesce(t.preco, case when en.servico_id is null then s.preco else en.preco end, 0) = 0)) x(problema, tem)
   where x.tem and t.apropriacao_id = any (p_apropriacoes)
   group by 1, 2, 3
$$;

-- erro com até 5 apropriações, sem valores
create function conferir_pronta(p_apropriacoes int[], p_acao text default 'concluir') returns void
language plpgsql stable security definer set search_path = orcai as $$
declare
  v_lista text[];
begin
  with partes as (
    select b.*, row_number() over (partition by b.apropriacao_id, b.tipo order by b.problema) as na_vez
      from problemas_que_barram(p_apropriacoes) b
  ), textos as (
    select p.apropriacao_id,
           array_agg(p.n || case when p.na_vez > 1 then '' when p.tipo = 'item' then case when p.n = 1 then ' item' else ' itens' end
                                 else case when p.n = 1 then ' tarefa' else ' tarefas' end end
                         || case p.problema when 'sem_preco' then ' sem preço' when 'sem_quantidade' then ' sem quantidade' else ' sem multiplicador' end
                     order by p.tipo, p.na_vez) as t
      from partes p group by p.apropriacao_id
  )
  select array_agg(a.numero || ' ' || a.nome || ' tem ' || case when cardinality(x.t) = 1 then x.t[1]
           else array_to_string(x.t[:cardinality(x.t) - 1], ', ') || ' e ' || x.t[cardinality(x.t)] end order by a.id)
    into v_lista from textos x join apropriacoes a on a.id = x.apropriacao_id;
  if v_lista is not null then
    raise exception 'Não dá para %: %. Corrija no Orçaí.', p_acao, array_to_string(v_lista[:5], '; ')
      || case when cardinality(v_lista) > 5 then format('; e mais %s', cardinality(v_lista) - 5) else '' end;
  end if;
end $$;

-- vale para todo caminho que muda a situação, e só na mudança: o que já está pronto continua
create function conferir_situacao() returns trigger
language plpgsql security definer set search_path = orcai as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then raise exception 'Uma apropriação nova não pode nascer aprovada.'; end if;
    return new;
  end if;
  if 'aprovada' in (old.situacao, new.situacao) and auth.uid() is not null and not eh_gestor() then
    raise exception 'Só o gestor do Orçaí aprova ou tira a aprovação (%).', new.numero;
  end if;
  if new.situacao = 'aprovada' then
    if old.situacao <> 'pronta' then raise exception 'Só dá para aprovar uma apropriação pronta (a % ainda não está).', new.numero; end if;
    perform conferir_pronta(array[new.id], 'aprovar');
  elsif new.situacao = 'pronta' and old.situacao <> 'aprovada' then
    perform conferir_pronta(array[new.id]);
  end if;
  return new;
end $$;
create trigger conferir before update of situacao on apropriacoes for each row
  when (old.situacao is distinct from new.situacao) execute function conferir_situacao();
create trigger conferir_nova before insert on apropriacoes for each row
  when (new.situacao = 'aprovada') execute function conferir_situacao();
revoke all on function problemas_que_barram(int[]), conferir_pronta(int[], text), conferir_situacao() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Bora: permissões. Somam ao que cada perfil tem hoje, sem regravar a lista.
-- -----------------------------------------------------------------------------
set search_path = bora;

insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('bora', 16, 'Telas', 'tela_cronograma', 'Ver a tela Cronograma', 'Apropriações do orçamento de cada obra, com situação, responsável e datas. Não mostra preços.'),
  ('bora', 52, 'Cadastro', 'cronograma_editar', 'Editar o cronograma do orçamento', 'Responsável, apoio e datas, e ligar demandas às apropriações. Mudar a situação depende do Orçaí.');
update central.perfis set permissoes = permissoes || 'tela_cronograma'::text where sistema_id = 'bora' and not tudo;
update central.perfis set permissoes = permissoes || 'cronograma_editar'::text where sistema_id = 'bora' and nome = 'Líder';

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
-- Sem linha aqui = ainda sem planejamento. A apropriação já é de uma revisão: cada revisão tem o seu cronograma.
create table cronograma (
  apropriacao_id  int primary key references orcai.apropriacoes on delete cascade,
  responsavel     uuid references central.pessoas on delete set null,    -- não é o responsável do Orçaí, que trava a edição dos outros
  apoio           uuid references central.pessoas on delete set null,
  inicio_previsto date,
  fim_previsto    date,
  inicio_real     date,                                                  -- o banco preenche quando a situação muda
  fim_real        date,
  obs             text not null default '',
  versao          int not null default 1,
  check (inicio_previsto <= fim_previsto)
);

create table cronograma_demandas (
  demanda_id     int not null references demandas on delete cascade,
  apropriacao_id int not null references orcai.apropriacoes on delete cascade,
  automatica     boolean not null default false,                         -- a demanda foi concluída pelo banco: ele pode reabrir
  primary key (demanda_id, apropriacao_id)
);
create index on cronograma_demandas (apropriacao_id);
alter table cronograma enable row level security;                        -- sem políticas: só as funções
alter table cronograma_demandas enable row level security;

-- -----------------------------------------------------------------------------
-- Apoio
-- -----------------------------------------------------------------------------
create function obra_da_apropriacao(p int) returns int
language sql stable security definer set search_path = bora as $$
  select r.obra_id from orcai.apropriacoes a join orcai.revisoes r on r.id = a.revisao_id where a.id = p
$$;

create function numeros_ligados(p_demanda int) returns text
language sql stable set search_path = bora as $$
  select coalesce(string_agg(a.numero, ', ' order by a.id), '')
    from cronograma_demandas c join orcai.apropriacoes a on a.id = c.apropriacao_id where c.demanda_id = p_demanda
$$;

-- [{ id, inicio_previsto, fim_previsto }] conferido, em ordem e com datas aaaa-mm-dd. p_obra como na ficha da demanda.
create function normalizar_apropriacoes(p jsonb, p_obra text) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  x jsonb;
  v_id int;
  v_numero text;
  i date; f date;
  saida jsonb := '{}';
begin
  if p is null or p in ('null', '""') then return '[]'; end if;
  if jsonb_typeof(p) <> 'array' then raise exception 'Lista de apropriações inválida.'; end if;
  for x in select l from jsonb_array_elements(p) l loop
    if coalesce(x ->> 'id', '') !~ '^\d{1,9}$' then raise exception 'Apropriação inválida.'; end if;
    v_id := (x ->> 'id')::int;
    select numero into v_numero from orcai.apropriacoes where id = v_id;
    if not found then raise exception 'Apropriação não encontrada.'; end if;
    if obra_da_apropriacao(v_id)::text is distinct from p_obra then raise exception 'A apropriação % é de outra obra.', v_numero; end if;
    if saida ? v_id::text then raise exception 'A apropriação % está repetida.', v_numero; end if;
    i := para_data(texto(x -> 'inicio_previsto')); f := para_data(texto(x -> 'fim_previsto'));
    if i is null or f is null then raise exception 'Informe o início e o término da apropriação %.', v_numero; end if;
    if i > f then raise exception 'Apropriação %: o início (%) não pode ser depois do término (%).', v_numero, br(i), br(f); end if;
    saida := saida || jsonb_build_object(v_id, jsonb_build_object('id', v_id, 'inicio_previsto', iso(i), 'fim_previsto', iso(f)));
  end loop;
  return (select coalesce(jsonb_agg(value order by key::int), '[]') from jsonb_each(saida));
end $$;

-- início e prazo da demanda, quando não vierem: o menor início e o maior término das apropriações
create function datas_das_apropriacoes(p jsonb) returns jsonb
language sql immutable set search_path = bora as $$
  select case when jsonb_typeof(p -> 'apropriacoes') <> 'array' or p -> 'apropriacoes' = '[]' then p else p
    || case when texto(p -> 'data_inicio_prevista') = '' then jsonb_build_object('data_inicio_prevista', (select iso(min(para_data(l ->> 'inicio_previsto'))) from jsonb_array_elements(p -> 'apropriacoes') l)) else '{}' end
    || case when texto(p -> 'prazo') = '' then jsonb_build_object('prazo', (select iso(max(para_data(l ->> 'fim_previsto'))) from jsonb_array_elements(p -> 'apropriacoes') l)) else '{}' end end
$$;

-- -----------------------------------------------------------------------------
-- Demanda → apropriação
-- -----------------------------------------------------------------------------
create function cronograma_da_demanda() returns trigger
language plpgsql security definer set search_path = bora as $$
declare
  v_ligadas int[];
  v_antes text;
begin
  if new.obra_id is distinct from old.obra_id then                       -- mudou de obra: a ligação deixa de valer
    v_antes := numeros_ligados(new.id);
    delete from cronograma_demandas c where c.demanda_id = new.id and obra_da_apropriacao(c.apropriacao_id) is distinct from new.obra_id;
    if found then
      insert into historico (em, demanda_id, quem, campo, antes, depois) values (agora(), new.id, new.atualizado_por, 'apropriações', v_antes, numeros_ligados(new.id));
    end if;
  end if;
  if pg_trigger_depth() > 1 then return null; end if;                    -- foi a apropriação que mudou a demanda

  v_ligadas := array(select apropriacao_id from cronograma_demandas where demanda_id = new.id);
  if v_ligadas = '{}' then return null; end if;
  if new.status = old.status then                                        -- só corrigiram a data da conclusão
    update cronograma set fim_real = new.data_conclusao, versao = versao + 1
     where apropriacao_id = any (v_ligadas) and fim_real = old.data_conclusao and new.data_conclusao is not null;
    return null;
  end if;
  update cronograma_demandas set automatica = false where demanda_id = new.id and automatica;

  -- trava antes de olhar as outras demandas: duas concluídas ao mesmo tempo não se perdem
  perform 1 from orcai.apropriacoes where id = any (v_ligadas) order by id for update;

  if new.status = 'Concluída' then
    -- fica pronta a que não tem outra demanda aberta. Obra entregue: só se quem concluiu é gestor do Orçaí
    v_ligadas := array(select a.id from orcai.apropriacoes a
       where a.id = any (v_ligadas) and a.situacao in ('a_fazer', 'fazendo') and orcai.aceita_edicao(a.revisao_id)
         and not exists (select 1 from cronograma_demandas c join demandas o on o.id = c.demanda_id
                          where c.apropriacao_id = a.id and o.id <> new.id and o.status not in ('Concluída', 'Cancelada')));
    perform orcai.conferir_pronta(v_ligadas);                            -- com problema, a demanda também não conclui
    update orcai.apropriacoes set situacao = 'pronta' where id = any (v_ligadas);
    update cronograma set fim_real = new.data_conclusao where apropriacao_id = any (v_ligadas);
  elsif new.status <> 'Cancelada' and cardinality(v_ligadas) = 1 then    -- com várias, o banco não adivinha qual começou ou voltou
    update orcai.apropriacoes a set situacao = 'fazendo'
     where a.id = v_ligadas[1] and orcai.aceita_edicao(a.revisao_id)
       and ((a.situacao = 'a_fazer' and new.status <> 'Não Iniciada') or (a.situacao = 'pronta' and old.status = 'Concluída'));
  end if;
  return null;
end $$;
create trigger sincronizar after update on demandas for each row
  when (old.status is distinct from new.status or old.obra_id is distinct from new.obra_id or old.data_conclusao is distinct from new.data_conclusao)
  execute function cronograma_da_demanda();

-- -----------------------------------------------------------------------------
-- Apropriação → datas reais e demandas
-- -----------------------------------------------------------------------------
create function cronograma_da_apropriacao() returns trigger
language plpgsql security definer set search_path = bora as $$
declare
  -- a mudança já foi autorizada no Orçaí: aplica com todas as permissões, em nome de quem clicou (como aprovar_sugestao)
  a usuario := row(auth.uid(), coalesce(nome_de(auth.uid()), 'Orçaí'), array(select chave from central.permissoes where sistema_id = 'bora'), '{}'::uuid[]);
  x record;
  d demandas;
  v_para text;
begin
  if old.situacao in ('pronta', 'aprovada') and new.situacao in ('pronta', 'aprovada') then return null; end if;   -- conferência não mexe em nada
  insert into cronograma as c (apropriacao_id, inicio_real, fim_real)
  values (new.id, case when new.situacao = 'fazendo' then hoje() end, case when new.situacao = 'pronta' then hoje() end)
  on conflict (apropriacao_id) do update set
    inicio_real = coalesce(c.inicio_real, excluded.inicio_real), fim_real = excluded.fim_real, versao = c.versao + 1;
  if pg_trigger_depth() > 1 then return null; end if;                    -- foi a demanda que mudou a apropriação

  for x in select demanda_id from cronograma_demandas where apropriacao_id = new.id order by demanda_id loop
    begin
      d := buscar(x.demanda_id);                                         -- trava a demanda antes de contar
      v_para := case
        when new.situacao in ('pronta', 'nao_se_aplica') and d.status not in ('Concluída', 'Cancelada')
             and not exists (select 1 from cronograma_demandas c join orcai.apropriacoes p on p.id = c.apropriacao_id
                              where c.demanda_id = d.id and p.situacao in ('a_fazer', 'fazendo'))
             and exists (select 1 from cronograma_demandas c join orcai.apropriacoes p on p.id = c.apropriacao_id
                          where c.demanda_id = d.id and p.situacao in ('pronta', 'aprovada')) then 'Concluída'
        when new.situacao = 'fazendo' and d.status = 'Não Iniciada' then 'Em Andamento'
        when new.situacao in ('a_fazer', 'fazendo') and d.status = 'Concluída'
             and exists (select 1 from cronograma_demandas where demanda_id = d.id and automatica) then 'Em Andamento' end;
      continue when v_para is null;
      perform aplicar(d, jsonb_build_object('status', v_para), a);
      perform anotar(d.id, a, 'cronograma', '', format('%s pela apropriação %s no Orçaí', v_para, new.numero));
      update cronograma_demandas set automatica = v_para = 'Concluída' where demanda_id = d.id;
    exception when raise_exception then
      null;   -- falta campo obrigatório na demanda: o Orçaí não trava; a linha do cronograma avisa e diz o que falta
    end;
  end loop;
  return null;
end $$;
create trigger sincronizar after update of situacao on orcai.apropriacoes for each row
  when (old.situacao is distinct from new.situacao) execute function cronograma_da_apropriacao();

-- -----------------------------------------------------------------------------
-- Ligar demandas e apropriações
-- -----------------------------------------------------------------------------
-- p = a lista inteira: o que não vier deixa de estar ligado
create function ligar(d demandas, p jsonb, u usuario) returns void
language plpgsql set search_path = bora as $$
declare
  v_lista jsonb := normalizar_apropriacoes(p, d.obra_id::text);
  v_antes text := numeros_ligados(d.id);
  x record;
  a orcai.apropriacoes;
  c cronograma;
  v_nova boolean;
begin
  perform exigir(u, 'cronograma_editar', 'Você não pode ligar demandas ao cronograma.');
  for x in select (l ->> 'id')::int id, (l ->> 'inicio_previsto')::date i, (l ->> 'fim_previsto')::date f from jsonb_array_elements(v_lista) l loop
    select * into a from orcai.apropriacoes where id = x.id for update;
    select * into c from cronograma where apropriacao_id = x.id;
    v_nova := not exists (select 1 from cronograma_demandas where demanda_id = d.id and apropriacao_id = x.id);
    continue when not v_nova and c.inicio_previsto = x.i and c.fim_previsto = x.f;
    if not orcai.pode_editar_apropriacao(x.id) then
      raise exception 'Você não pode ligar demandas à apropriação %: é preciso poder editá-la no Orçaí.', a.numero;
    end if;
    if v_nova and a.situacao = 'nao_se_aplica' then raise exception 'A apropriação % está como "Não se aplica".', a.numero; end if;
    insert into cronograma as z (apropriacao_id, responsavel, inicio_previsto, fim_previsto) values (x.id, d.responsavel, x.i, x.f)
    on conflict (apropriacao_id) do update set responsavel = coalesce(z.responsavel, excluded.responsavel),
      inicio_previsto = excluded.inicio_previsto, fim_previsto = excluded.fim_previsto, versao = z.versao + 1;
    insert into cronograma_demandas (demanda_id, apropriacao_id) values (d.id, x.id) on conflict do nothing;
  end loop;
  for x in select l.apropriacao_id id, p2.numero, p2.revisao_id from cronograma_demandas l join orcai.apropriacoes p2 on p2.id = l.apropriacao_id
            where l.demanda_id = d.id and not exists (select 1 from jsonb_array_elements(v_lista) e where (e ->> 'id')::int = l.apropriacao_id) loop
    if not orcai.aceita_edicao(x.revisao_id) then raise exception 'Obra entregue: só o gestor do Orçaí desliga a apropriação %.', x.numero; end if;
    delete from cronograma_demandas where demanda_id = d.id and apropriacao_id = x.id;
  end loop;
  if numeros_ligados(d.id) <> v_antes then perform anotar(d.id, u, 'apropriações', v_antes, numeros_ligados(d.id)); end if;
end $$;

create function ligar_demanda(p_id int, p_apropriacoes jsonb, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  d demandas := buscar(p_id);
begin
  perform conferir_versao(d, p_versao);
  if not (d.responsavel is not distinct from (u).id or 'titulo' = any (campos_editaveis(u, d.responsavel))) then
    raise exception 'Você não pode mudar as apropriações desta demanda.';
  end if;
  perform ligar(d, p_apropriacoes, u);
  update demandas set ultima_atualizacao = agora(), atualizado_por = (u).nome, versao = versao + 1 where id = p_id;
end $$;

-- [{ ...campos da demanda, apropriacoes }]: todas ou nenhuma
create function criar_ligadas(p_lista jsonb) returns int[]
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  x record;
  d demandas;
  v_id int;
  v_ids int[] := '{}';
  v_erros text[] := '{}';
begin
  if jsonb_typeof(p_lista) is distinct from 'array' or jsonb_array_length(p_lista) not between 1 and 40 then raise exception 'Crie de 1 a 40 demandas por vez.'; end if;
  for x in select l, n from jsonb_array_elements(p_lista) with ordinality e(l, n) loop
    begin
      v_id := criar_demanda(datas_das_apropriacoes(x.l || jsonb_build_object('apropriacoes', normalizar_apropriacoes(x.l -> 'apropriacoes', x.l ->> 'obra'))));
      if jsonb_array_length(coalesce(nullif(x.l -> 'apropriacoes', 'null'), '[]')) > 0 then
        select * into d from demandas where id = v_id;
        perform ligar(d, x.l -> 'apropriacoes', u);
      end if;
      v_ids := v_ids || v_id;
    exception when raise_exception then
      if jsonb_array_length(p_lista) = 1 then raise; end if;
      v_erros := v_erros || format('- Linha %s%s: %s', x.n, coalesce(' (' || nullif(titulo_padrao(x.l ->> 'titulo'), '') || ')', ''), sqlerrm);
    end;
  end loop;
  if cardinality(v_erros) > 0 then raise exception E'Nada foi criado. Corrija as linhas abaixo e tente de novo:\n\n%', array_to_string(v_erros, E'\n'); end if;
  return v_ids;
end $$;

-- -----------------------------------------------------------------------------
-- Sugestão de demanda nova leva as apropriações. Quem aprova é que precisa poder ligar.
-- As três funções são as de antes, com as linhas de "apropriacoes".
-- -----------------------------------------------------------------------------
create or replace function proposta_criacao(p jsonb) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  f jsonb := '{}';
  k text;
  c campos_categoria;
  v_aprs jsonb := normalizar_apropriacoes(p -> 'apropriacoes', p ->> 'obra');
begin
  p := datas_das_apropriacoes(p || jsonb_build_object('apropriacoes', v_aprs));
  foreach k in array array['titulo', 'obra', 'categoria', 'descricao', 'data_inicio_prevista', 'prazo', 'prioridade', 'responsavel'] loop
    f := f || jsonb_build_object(k, normalizar(k, p -> k));
  end loop;
  if f ->> 'titulo' = '' then raise exception 'Informe o título da demanda.'; end if;
  if f ->> 'data_inicio_prevista' = '' then raise exception 'Informe o início previsto da demanda.'; end if;
  if f ->> 'prioridade' not in ('', 'Urgente', 'Alta', 'Média', 'Baixa') then raise exception 'Prioridade inválida: %', f ->> 'prioridade'; end if;
  for c in select * from campos_categoria where categoria = f ->> 'categoria' and ativo and tipo <> 'checklist' and p ? id order by ordem, rotulo loop
    f := f || jsonb_build_object(c.id, normalizar_campo(c, p -> c.id));
    perform validar_opcao(c, f -> c.id);
  end loop;
  f := limpar_campos(f);
  if v_aprs <> '[]' then f := f || jsonb_build_object('apropriacoes', v_aprs); end if;
  return (select jsonb_object_agg(key, value) from jsonb_each(f) where value <> '""');
end $$;

-- quem edita ou ajusta sem mandar "apropriacoes" não apaga as que já estavam na sugestão; lista vazia apaga
create function manter_apropriacoes(p jsonb, p_antes jsonb) returns jsonb
language sql immutable as $$
  select case when p ? 'apropriacoes' or not p_antes ? 'apropriacoes' then p else p || jsonb_build_object('apropriacoes', p_antes -> 'apropriacoes') end
$$;

create or replace function editar_sugestao(p_id int, p jsonb, p_motivo text, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes := buscar_sugestao(p_id);
  r jsonb;
begin
  perform exigir_autor(s, u);
  perform conferir_versao_sugestao(s, p_versao);
  if s.tipo = 'edicao' then
    perform exigir_motivo(p_motivo);
    r := preparar_edicao(s.demanda_id, p, u, s.id);      -- compara com a demanda de agora
  else
    perform exigir(u, 'sugerir_criacao', 'Você não pode sugerir demandas novas.');
    r := jsonb_build_object('proposta', proposta_criacao(manter_apropriacoes(p, s.valores)), 'antes', '{}'::jsonb);
  end if;
  update sugestoes set valores = r -> 'proposta', valores_antes = r -> 'antes', motivo = btrim(coalesce(p_motivo, '')), atualizada_em = agora(),
    situacao = 'Pendente', decidido_por = '', decidido_em = null, comentario = '', versao = versao + 1,
    registro = registrar(registro, case when s.situacao = 'Reprovada' then 'Corrigida e reenviada.' else 'Editada pelo autor.' end)
  where id = s.id;
end $$;

create or replace function aprovar_sugestao(p_id int, p_versao int, p_ajustes jsonb default null, p_comentario text default '', p_confirmar_conflito boolean default false) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes := pendente_para_decidir(p_id, u, p_versao);
  -- quem aprova autoriza a mudança inteira: aplica com todas as permissões
  a usuario := row((u).id, (u).nome, array(select chave from central.permissoes where sistema_id = 'bora'), '{}'::uuid[]);
  d demandas;
  f jsonb;
  mudam jsonb;
  v_origem text := format('sugestão #%s de %s', s.id, nome_de(s.autor));
  v_conflitos text;
  v_comentario text := btrim(coalesce(p_comentario, ''));
  v_situacao text;
begin
  if s.tipo = 'criacao' then
    f := proposta_criacao(coalesce(manter_apropriacoes(p_ajustes, s.valores), s.valores));
    perform conferir_lider(u, s, f);
    s.demanda_id := inserir(montar_nova(f, a), a, format('criação (%s)', v_origem), nome_de(s.autor));
    if f ? 'apropriacoes' then
      d := buscar(s.demanda_id);
      perform ligar(d, f -> 'apropriacoes', u);          -- aqui valem as permissões de quem aprova
    end if;
  else
    d := buscar(s.demanda_id);
    select string_agg(rotulo(key), ', ') into v_conflitos from jsonb_each(s.valores_antes)
     where key <> 'cancelar' and coalesce(ficha(d) -> key, '""') <> value;
    if v_conflitos is not null and not p_confirmar_conflito then
      raise exception 'A demanda #% mudou depois da sugestão (%). Confira os valores e confirme para aplicar mesmo assim.', d.id, v_conflitos;
    end if;
    f := case when p_ajustes is null then s.valores else proposta_edicao(d, p_ajustes) -> 'proposta' end;
    perform conferir_lider(u, s, f);
    select coalesce(jsonb_object_agg(key, value), '{}') into mudam
      from jsonb_each((f - 'cancelar') || case when f ->> 'cancelar' = 'sim' then '{"status": "Cancelada"}' else '{}' end::jsonb)
     where value <> coalesce(ficha(d) -> key, '""');
    if mudam <> '{}' then
      perform aplicar(d, mudam, a, v_origem || ': ' || s.motivo);
      perform anotar(d.id, u, 'sugestão aprovada', '', v_origem);
    end if;
  end if;
  v_situacao := case when f <> s.valores then 'Aprovada com ajustes' else 'Aprovada' end;
  update sugestoes set situacao = v_situacao, demanda_id = s.demanda_id, decidido_por = (u).nome, decidido_em = agora(), comentario = v_comentario,
    valores_aplicados = f, atualizada_em = agora(), versao = versao + 1,
    registro = registrar(registro, v_situacao || ' por ' || (u).nome || case when v_comentario <> '' then ': ' || v_comentario else '.' end)
  where id = s.id;
end $$;

-- -----------------------------------------------------------------------------
-- A tela
-- -----------------------------------------------------------------------------
create function exigir_tela_cronograma() returns void
language plpgsql stable set search_path = bora as $$
begin
  perform exigir(eu(), 'tela_cronograma', 'Você não pode ver o cronograma.');
end $$;

-- obras ativas com orçamento, pela última revisão
create function obras_cronograma() returns jsonb
language plpgsql stable security definer set search_path = bora as $$
begin
  perform exigir_tela_cronograma();
  return (select coalesce(jsonb_agg(jsonb_build_object('obra_id', o.id, 'nome', o.nome, 'entregue', e.revisao_id is not null,
                   'total', x.total, 'feitas', x.feitas, 'aprovadas', x.aprovadas) order by e.revisao_id is not null, o.nome), '[]')
    from orcai.obras_do_sistema s
    join central.obras o on o.id = s.id
    cross join lateral (select id from orcai.revisoes where obra_id = s.id order by numero desc limit 1) r
    left join orcai.entregas e on e.revisao_id = r.id
    cross join lateral (select count(*) filter (where situacao <> 'nao_se_aplica') total, count(*) filter (where situacao in ('pronta', 'aprovada')) feitas,
                               count(*) filter (where situacao = 'aprovada') aprovadas from orcai.apropriacoes where revisao_id = r.id) x
   where s.ativa and o.ativa);
end $$;

create function abrir_cronograma(p_obra int) returns jsonb
language plpgsql stable security definer set search_path = bora as $$
declare
  u usuario := eu();
  r orcai.revisoes;
  v_aceita boolean;
  v_gestor boolean := orcai.eh_gestor();
begin
  perform exigir_tela_cronograma();
  select * into r from orcai.revisoes where obra_id = p_obra order by numero desc limit 1;
  if not found then raise exception 'Esta obra não tem orçamento no Orçaí.'; end if;
  v_aceita := orcai.aceita_edicao(r.id);
  return (
    with aprs as materialized (select * from orcai.apropriacoes where revisao_id = r.id),
    barram as materialized (select apropriacao_id, sum(n)::int n from orcai.problemas_que_barram(array(select id from aprs)) group by 1),
    dems as materialized (
      select d.id, d.titulo, d.status, d.responsavel, d.prazo, d.status not in ('Concluída', 'Cancelada') aberta,
             case when d.status not in ('Concluída', 'Cancelada') then faltando(ficha(d) || '{"status": "Concluída"}') end falta,
             not exists (select 1 from cronograma_demandas l join orcai.apropriacoes p on p.id = l.apropriacao_id
                          where l.demanda_id = d.id and p.situacao in ('a_fazer', 'fazendo')) resolvida     -- nada mais a levantar nela
        from demandas d where exists (select 1 from cronograma_demandas l join aprs on aprs.id = l.apropriacao_id where l.demanda_id = d.id)),
    ligadas as materialized (
      select l.apropriacao_id,
             jsonb_agg(jsonb_build_object('id', d.id, 'titulo', d.titulo, 'status', d.status, 'responsavel', d.responsavel, 'prazo', d.prazo, 'falta', d.falta) order by d.id) demandas,
             jsonb_agg(distinct d.responsavel) filter (where d.status <> 'Cancelada' and d.responsavel is not null) responsaveis,
             max(d.prazo) filter (where d.aberta) prazo,
             bool_or(d.aberta) aberta, bool_or(d.aberta and d.resolvida) sobrou, bool_or(d.status = 'Concluída') concluida
        from cronograma_demandas l join dems d on d.id = l.demanda_id group by 1)
    select jsonb_build_object('revisao', r.numero, 'aceita_edicao', v_aceita, 'edita', v_aceita and pode(u, 'cronograma_editar'), 'gestor_orcai', v_gestor,
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', a.id, 'numero', a.numero, 'nome', a.nome, 'disciplina', i.nome, 'disciplina_numero', i.numero, 'situacao', a.situacao,
          'versao', coalesce(c.versao, 0), 'responsavel', c.responsavel, 'apoio', c.apoio,
          'responsaveis', case when c.responsavel is not null then jsonb_build_array(c.responsavel) else coalesce(x.responsaveis, '[]') end,
          'inicio_previsto', c.inicio_previsto, 'fim_previsto', c.fim_previsto, 'inicio_real', c.inicio_real, 'fim_real', c.fim_real,
          'obs', coalesce(c.obs, ''), 'dias_sugeridos', p.dias_levantamento, 'barram', coalesce(b.n, 0),
          'muda_situacao', orcai.pode_editar_apropriacao(a.id) and (a.situacao <> 'aprovada' or v_gestor),
          'demandas', coalesce(x.demandas, '[]'),
          'aviso', case when a.situacao in ('pronta', 'aprovada') and x.sobrou then 'demanda_aberta'
                        when a.situacao = 'nao_se_aplica' and x.sobrou then 'nao_se_aplica_com_demanda'
                        when a.situacao in ('a_fazer', 'fazendo') and x.concluida and not x.aberta then 'demanda_concluida'
                        when a.situacao in ('a_fazer', 'fazendo') and c.fim_previsto > x.prazo then 'prazo_depois_da_demanda' end)
          order by i.numero, split_part(a.numero, '.', 2)::int), '[]')
        from aprs a join orcai.disciplinas i on i.id = a.disciplina_id
        left join orcai.apropriacoes_padrao p on p.id = a.padrao_id
        left join cronograma c on c.apropriacao_id = a.id
        left join barram b on b.apropriacao_id = a.id
        left join ligadas x on x.apropriacao_id = a.id)));
end $$;

create function apropriacoes_da_demanda(p_id int) returns jsonb
language plpgsql stable security definer set search_path = bora as $$
begin
  perform exigir_tela_cronograma();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nome', a.nome, 'situacao', a.situacao,
             'inicio_previsto', c.inicio_previsto, 'fim_previsto', c.fim_previsto, 'barram', coalesce(b.n, 0)) order by i.numero, split_part(a.numero, '.', 2)::int), '[]')
    from cronograma_demandas l
    join orcai.apropriacoes a on a.id = l.apropriacao_id
    join orcai.disciplinas i on i.id = a.disciplina_id
    left join cronograma c on c.apropriacao_id = a.id
    left join (select apropriacao_id, sum(n)::int n from orcai.problemas_que_barram(array(select apropriacao_id from cronograma_demandas where demanda_id = p_id)) group by 1) b
      on b.apropriacao_id = a.id
   where l.demanda_id = p_id);
end $$;

-- [{ id, versao, ...só o que mudou }]: todas ou nenhuma. versao 0 = linha ainda sem planejamento.
create function salvar_linhas_cronograma(p_linhas jsonb) returns void
language plpgsql security definer set search_path = bora as $$
declare
  x jsonb;
  a orcai.apropriacoes;
  c cronograma;
  k text; t text;
begin
  perform exigir(eu(), 'cronograma_editar', 'Você não pode editar o cronograma.');
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 120 then raise exception 'Salve de 1 a 120 linhas por vez.'; end if;
  for x in select l from jsonb_array_elements(p_linhas) l order by (l ->> 'id')::int loop
    select * into a from orcai.apropriacoes where id = (x ->> 'id')::int for update;
    if not found then raise exception 'Apropriação não encontrada. Atualize a tela.'; end if;
    if not orcai.aceita_edicao(a.revisao_id) then raise exception 'Obra entregue: só o gestor do Orçaí muda o cronograma.'; end if;
    select * into c from cronograma where apropriacao_id = a.id;
    if coalesce(c.versao, 0) is distinct from (x ->> 'versao')::int then
      raise exception 'A linha % mudou depois que você abriu a tela. Nada foi gravado. Confira e salve de novo.', a.numero using hint = 'conflito';
    end if;
    c.apropriacao_id := a.id; c.obs := coalesce(c.obs, '');
    for k in select key from jsonb_each(x) where key not in ('id', 'versao') loop
      t := texto(x -> k);
      if k in ('inicio_previsto', 'fim_previsto', 'inicio_real', 'fim_real') and t <> '' and para_data(t) is null then raise exception '%: data inválida (%).', a.numero, t; end if;
      if k in ('responsavel', 'apoio') and t <> '' and not exists (select 1 from central.pessoas q where q.id::text = t and pode_ser_responsavel(q.id)) then
        raise exception '%: esta pessoa não pode ser responsável nem apoio.', a.numero;
      end if;
      case k
        when 'responsavel' then c.responsavel := nullif(t, '')::uuid;
        when 'apoio' then c.apoio := nullif(t, '')::uuid;
        when 'inicio_previsto' then c.inicio_previsto := para_data(t);
        when 'fim_previsto' then c.fim_previsto := para_data(t);
        when 'inicio_real' then c.inicio_real := para_data(t);
        when 'fim_real' then c.fim_real := para_data(t);
        when 'obs' then c.obs := t;
        else raise exception 'Campo desconhecido: %', k;
      end case;
    end loop;
    if c.inicio_previsto > c.fim_previsto then raise exception '%: o início previsto não pode ser depois do término previsto.', a.numero; end if;
    if x ?| array['inicio_real', 'fim_real'] then
      if c.inicio_real > c.fim_real then raise exception '%: o início real não pode ser depois da conclusão.', a.numero; end if;
      if c.fim_real is not null and a.situacao not in ('pronta', 'aprovada') then raise exception '%: a data de conclusão só vale para apropriação pronta.', a.numero; end if;
    end if;
    c.versao := coalesce(c.versao, 0) + 1;
    delete from cronograma where apropriacao_id = a.id;
    insert into cronograma select c.*;
  end loop;
end $$;

-- o mesmo que mudar no Orçaí: vale a permissão de lá. Todas ou nenhuma.
create function mudar_situacao(p_apropriacoes int[], p_situacao text) returns void
language plpgsql security definer set search_path = bora as $$
declare
  a orcai.apropriacoes;
  v_mudam int[] := '{}';
begin
  perform exigir_tela_cronograma();
  if p_situacao is null or p_situacao not in ('a_fazer', 'fazendo', 'pronta', 'aprovada', 'nao_se_aplica') then raise exception 'Situação inválida.'; end if;
  if coalesce(cardinality(p_apropriacoes), 0) = 0 then raise exception 'Escolha pelo menos uma apropriação.'; end if;
  for a in select * from orcai.apropriacoes where id = any (p_apropriacoes) order by id for update loop
    if not orcai.pode_editar_apropriacao(a.id) then
      raise exception 'Você não pode mudar a situação da apropriação % no Orçaí. Se há uma demanda sua ligada a ela, conclua a demanda.', a.numero;
    end if;
    if a.situacao <> p_situacao then v_mudam := v_mudam || a.id; end if;
  end loop;
  if p_situacao = 'pronta' then       -- a lista inteira no aviso; o gatilho confere de novo, uma por uma
    perform orcai.conferir_pronta(array(select id from orcai.apropriacoes where id = any (v_mudam) and situacao <> 'aprovada'));
  end if;
  update orcai.apropriacoes set situacao = p_situacao where id = any (v_mudam);
end $$;

-- -----------------------------------------------------------------------------
-- Liberações
-- -----------------------------------------------------------------------------
revoke execute on function obra_da_apropriacao(int), numeros_ligados(int), normalizar_apropriacoes(jsonb, text), datas_das_apropriacoes(jsonb), manter_apropriacoes(jsonb, jsonb),
  cronograma_da_demanda(), cronograma_da_apropriacao(), ligar(demandas, jsonb, usuario), exigir_tela_cronograma(),
  ligar_demanda(int, jsonb, int), criar_ligadas(jsonb), obras_cronograma(), abrir_cronograma(int), apropriacoes_da_demanda(int),
  salvar_linhas_cronograma(jsonb), mudar_situacao(int[], text) from public;
grant execute on function ligar_demanda(int, jsonb, int), criar_ligadas(jsonb), obras_cronograma(), abrir_cronograma(int), apropriacoes_da_demanda(int),
  salvar_linhas_cronograma(jsonb), mudar_situacao(int[], text) to authenticated;

reset search_path;
do $$ begin if exists (select 1 from pg_roles where rolname = 'authenticator') then notify pgrst, 'reload schema'; end if; end $$;
