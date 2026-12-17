-- A API do Supabase recusa update sem where: a lista de categorias não gravava.
set search_path = bora;

create or replace function salvar_categorias(p_nomes text[]) returns void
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
  update categorias set ativa = false where ativa;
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
