-- Ajuda de cada apropriação padrão: o que entra, em que locais, o que não entra.
-- Todos que usam o Orçaí leem; só o gestor do Orçaí escreve, e só por salvar_ajuda().
-- O texto fica fora do repositório (é carregado direto no banco).
set search_path = orcai;

alter table apropriacoes_padrao
  add column ajuda         text,
  add column ajuda_em      timestamptz,
  add column ajuda_por     uuid references central.pessoas on delete set null;

-- Quem tem "Lista padrão de apropriações" não mexe na ajuda pela tabela: só o gestor, pela função.
create function travar_ajuda() returns trigger
language plpgsql set search_path = orcai as $$
begin
  if auth.uid() is not null and current_setting('orcai.salvando_ajuda', true) is distinct from 'sim'
     and (new.ajuda, new.ajuda_em, new.ajuda_por) is distinct from (old.ajuda, old.ajuda_em, old.ajuda_por) then
    raise exception 'A ajuda da apropriação só muda pelo botão de ajuda, por um gestor.';
  end if;
  return new;
end $$;
create trigger travar_ajuda before update on apropriacoes_padrao for each row execute function travar_ajuda();

create function salvar_ajuda(p_padrao int, p_texto text) returns timestamptz
language plpgsql security definer set search_path = orcai as $$
declare
  v_em timestamptz := now();
  v_n  int;
begin
  if not eh_gestor() then
    raise exception 'Só um gestor do Orçaí muda a ajuda.';
  end if;
  perform set_config('orcai.salvando_ajuda', 'sim', true);
  update apropriacoes_padrao
     set ajuda = nullif(btrim(p_texto), ''), ajuda_em = v_em, ajuda_por = auth.uid()
   where id = p_padrao;
  get diagnostics v_n = row_count;
  perform set_config('orcai.salvando_ajuda', '', true);
  if v_n = 0 then
    raise exception 'Apropriação padrão não encontrada.';
  end if;
  return v_em;
end $$;

revoke execute on function salvar_ajuda(int, text) from public, anon;
grant execute on function salvar_ajuda(int, text) to authenticated;
revoke execute on function travar_ajuda() from public, anon;
