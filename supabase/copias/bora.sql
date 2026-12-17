-- =============================================================================
-- Cópia única: planilha do Bora Instal → área nova (bora) e acessos na Central.
-- Antes chegam: copia_bora.dados (a planilha inteira em uma linha JSON), copia_bora.pessoas (nome → pessoa da Central)
-- e copia_bora.obras (nome na planilha → obra da Central; vazio = Geral).
-- Tudo ou nada, e para se a área nova já tiver demandas.
-- =============================================================================
begin;

create function pg_temp.pessoa(p text) returns uuid language plpgsql as $$
declare v uuid;
begin
  if coalesce(p, '') = '' then return null; end if;
  select id into v from copia_bora.pessoas where nome = p;
  if v is null then raise exception 'Pessoa sem par na Central: %', p; end if;
  return v;
end $$;
create function pg_temp.obra(p text) returns int language plpgsql as $$
declare v int; achou boolean;
begin
  if coalesce(p, '') = '' then return null; end if;
  select id, true into v, achou from copia_bora.obras where nome = p;
  if achou is null then raise exception 'Obra sem par na Central: %', p; end if;
  return v;
end $$;
-- nomes viram os números da Central dentro das sugestões
create function pg_temp.valores(v jsonb) returns jsonb language sql as $$
  select v || case when coalesce(v ->> 'responsavel', '') <> '' then jsonb_build_object('responsavel', pg_temp.pessoa(v ->> 'responsavel')) else '{}' end
           || case when coalesce(v ->> 'obra', '') <> '' then jsonb_build_object('obra', coalesce(pg_temp.obra(v ->> 'obra')::text, 'geral')) else '{}' end
$$;
create function pg_temp.quando(t text) returns timestamptz language sql as $$ select nullif(t, '')::timestamp at time zone 'America/Sao_Paulo' $$;

do $$
declare
  j jsonb := (select d from copia_bora.dados);
  v_fixos constant jsonb := '{"gestor": "Gestor", "lider": "Líder", "equipe": "Equipe", "visualizador": "Visualizador"}';
  c jsonb;
  v_perfil smallint;
  n int;
begin
  if exists (select 1 from bora.demandas) or exists (select 1 from bora.historico) or exists (select 1 from bora.sugestoes) or exists (select 1 from bora.anotacoes) then
    raise exception 'A área nova já tem demandas ou anotações. Nada foi copiado.';
  end if;

  update bora.config x set valor = (j -> 'config' ->> x.chave)::int where j -> 'config' ? x.chave;
  insert into bora.categorias (nome, ordem) select o, i from jsonb_array_elements_text(j -> 'categorias') with ordinality z(o, i)
    on conflict (nome) do update set ordem = excluded.ordem;
  insert into bora.categorias (nome, ordem, ativa)      -- usadas por demandas ou campos, mas fora da lista
    select distinct x, 1000, false from (select d ->> 'categoria' x from jsonb_array_elements(j -> 'demandas') d
                                         union select f ->> 'categoria' from jsonb_array_elements(j -> 'campos') f) z
     where x <> '' on conflict do nothing;
  update bora.categorias set ativa = j -> 'categorias' ? nome;

  insert into bora.campos_categoria (id, categoria, rotulo, tipo, opcoes, ordem, condicoes, efeito, obrigatorio, farol, ajuda, sistema, ativo, protegido, multiplo)
    select f.id, f.categoria, f.rotulo, f.tipo, f.opcoes, f.ordem, f.condicoes, f.efeito, f.obrigatorio, nullif(f.farol, 'null'), f.ajuda, f.sistema, f.ativo, f.protegido, f.multiplo
      from jsonb_array_elements(j -> 'campos') x, jsonb_populate_record(null::bora.campos_categoria, x) f
    on conflict (id) do update set categoria = excluded.categoria, rotulo = excluded.rotulo, tipo = excluded.tipo, opcoes = excluded.opcoes, ordem = excluded.ordem,
      condicoes = excluded.condicoes, efeito = excluded.efeito, obrigatorio = excluded.obrigatorio, farol = excluded.farol, ajuda = excluded.ajuda,
      sistema = excluded.sistema, ativo = excluded.ativo, protegido = excluded.protegido, multiplo = excluded.multiplo;

  -- cargos → perfis
  create temp table cargo_perfil (cargo text primary key, perfil smallint) on commit drop;
  for c in select x from jsonb_array_elements(j -> 'cargos') x loop
    select id into v_perfil from central.perfis where sistema_id = 'bora' and nome = coalesce(v_fixos ->> (c ->> 'id'), c ->> 'nome');
    if v_perfil is null then
      insert into central.perfis (sistema_id, nome) values ('bora', c ->> 'nome') returning id into v_perfil;
    end if;
    update central.perfis set nome = c ->> 'nome', permissoes = array(select jsonb_array_elements_text(c -> 'permissoes')) where id = v_perfil;
    insert into cargo_perfil values (c ->> 'id', v_perfil);
  end loop;
  insert into central.acessos (pessoa_id, sistema_id, perfil_id)
    select pg_temp.pessoa(p ->> 'nome'), 'bora', k.perfil from jsonb_array_elements(j -> 'pessoas') p join cargo_perfil k on k.cargo = p ->> 'cargo' where (p ->> 'ativo')::boolean
    on conflict (pessoa_id, sistema_id) do update set perfil_id = excluded.perfil_id;
  insert into central.excecoes (pessoa_id, sistema_id, permissao, efeito)
    select pg_temp.pessoa(e ->> 'nome'), 'bora', e ->> 'permissao', e ->> 'efeito' from jsonb_array_elements(j -> 'excecoes') e
     where exists (select 1 from central.permissoes where sistema_id = 'bora' and chave = e ->> 'permissao')
       and exists (select 1 from central.acessos where sistema_id = 'bora' and pessoa_id = pg_temp.pessoa(e ->> 'nome'))
    on conflict (pessoa_id, sistema_id, permissao) do update set efeito = excluded.efeito;

  for c in select x from jsonb_array_elements(j -> 'grupos') x loop
    insert into bora.grupos (nome) values (c ->> 'nome') returning id into n;
    insert into bora.grupo_pessoas select pg_temp.pessoa(p ->> 'nome'), n from jsonb_array_elements(j -> 'pessoas') p where p ->> 'grupo' = c ->> 'id';
    insert into bora.grupo_lideres select n, pg_temp.pessoa(l) from jsonb_array_elements_text(c -> 'lideres') l;
  end loop;

  insert into bora.demandas
    select (d ->> 'id')::int, d ->> 'titulo', pg_temp.obra(d ->> 'obra'), nullif(d ->> 'categoria', ''), d ->> 'descricao', pg_temp.pessoa(d ->> 'responsavel'),
           d ->> 'prioridade', d ->> 'status', d ->> 'aguardando_quem', nullif(d ->> 'prazo', '')::date, nullif(d ->> 'prazo_original', '')::date,
           (d ->> 'qtd_reprogramacoes')::int, nullif(d ->> 'data_criacao', '')::date, nullif(d ->> 'data_inicio_prevista', '')::date, nullif(d ->> 'data_inicio', '')::date,
           nullif(d ->> 'data_conclusao', '')::date, pg_temp.quando(d ->> 'ultima_atualizacao'), d ->> 'atualizado_por', d ->> 'criado_por', d ->> 'observacoes',
           d ->> 'revisao', nullif(d -> 'etapas', 'null'), d -> 'campos'
      from jsonb_array_elements(j -> 'demandas') d;

  insert into bora.sugestoes (id, tipo, demanda_id, autor, criada_em, atualizada_em, situacao, valores, valores_antes, motivo, decidido_por, decidido_em, comentario, valores_aplicados, registro)
    select (s ->> 'id')::int, s ->> 'tipo', nullif(s ->> 'id_demanda', '')::int, pg_temp.pessoa(s ->> 'autor'), pg_temp.quando(s ->> 'data_criacao'), pg_temp.quando(s ->> 'atualizada_em'),
           s ->> 'situacao', pg_temp.valores(s -> 'valores'), pg_temp.valores(s -> 'valores_antes'), s ->> 'motivo', s ->> 'decidido_por', pg_temp.quando(s ->> 'decidido_em'),
           s ->> 'comentario', case when jsonb_typeof(s -> 'valores_aplicados') = 'object' then pg_temp.valores(s -> 'valores_aplicados') end, s ->> 'registro'
      from jsonb_array_elements(j -> 'sugestoes') s;

  insert into bora.historico (em, demanda_id, quem, campo, antes, depois)
    select pg_temp.quando(h ->> 'data_hora'), case when h ->> 'id_demanda' ~ '^\d+$' then (h ->> 'id_demanda')::int end, h ->> 'usuario', h ->> 'campo', h ->> 'valor_antes', h ->> 'valor_depois'
      from jsonb_array_elements(j -> 'historico') with ordinality z(h, i) order by i;

  insert into bora.cadernos (dono, id, nome, cor, criado_em)
    select pg_temp.pessoa(k ->> 'dono'), k ->> 'id', k ->> 'nome', k ->> 'cor', coalesce(pg_temp.quando(k ->> 'criado_em'), now()) from jsonb_array_elements(j -> 'cadernos') k;
  insert into bora.anotacoes (dono, id, caderno, titulo, conteudo, cor, fixada, criada_em, atualizada_em, rev, lixeira)
    select pg_temp.pessoa(a ->> 'dono'), a ->> 'id', nullif(a ->> 'caderno', ''), a ->> 'titulo', a ->> 'conteudo', a ->> 'cor', (a ->> 'fixada')::boolean,
           coalesce(pg_temp.quando(a ->> 'criada_em'), now()), coalesce(pg_temp.quando(a ->> 'atualizada_em'), now()), greatest((a ->> 'rev')::int, 1), pg_temp.quando(a ->> 'lixeira')
      from jsonb_array_elements(j -> 'anotacoes') a;

  -- conferência: cada demanda, campo a campo
  select count(*) into n from jsonb_array_elements(j -> 'demandas') d left join bora.demandas x on x.id = (d ->> 'id')::int
   where x.id is null or (bora.ficha(x) - 'versao') || jsonb_build_object('etapas', coalesce(x.etapas, 'null')) is distinct from
     (d - 'campos') || (d -> 'campos') || jsonb_build_object('obra', coalesce(pg_temp.obra(d ->> 'obra')::text, 'geral'), 'responsavel', coalesce(pg_temp.pessoa(d ->> 'responsavel')::text, ''));
  if n > 0 then raise exception '% demanda(s) com conteúdo diferente da planilha.', n; end if;
  if (select count(*) from bora.demandas) <> jsonb_array_length(j -> 'demandas') or (select count(*) from bora.historico) <> jsonb_array_length(j -> 'historico')
     or (select count(*) from bora.sugestoes) <> jsonb_array_length(j -> 'sugestoes')
     or (select count(*) from bora.cadernos) <> coalesce(jsonb_array_length(j -> 'cadernos'), 0) or (select count(*) from bora.anotacoes) <> coalesce(jsonb_array_length(j -> 'anotacoes'), 0) then raise exception 'Quantidade de linhas diferente da planilha.'; end if;
end $$;

commit;
