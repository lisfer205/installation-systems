-- =============================================================================
-- Central — permissões de cada sistema
--
-- O catálogo entra junto com o sistema. Cada perfil é um conjunto de permissões, e uma pessoa pode ter
-- exceções (ganhar ou perder uma permissão só para ela). Quem administra tudo é o gestor da Central.
-- =============================================================================
create table central.permissoes (
  sistema_id text not null references central.sistemas,
  chave      text not null,
  grupo      text not null,
  rotulo     text not null,
  ajuda      text,
  ordem      int  not null,
  primary key (sistema_id, chave)
);

alter table central.perfis
  add column permissoes text[] not null default '{}',
  add column cargo      text check (cargo in ('membro', 'lider', 'gestor')),   -- só onde há escada de aprovação (Atarefando)
  add constraint perfil_gestor_tem_cargo_gestor check (not tudo or cargo is null or cargo = 'gestor');
alter table central.perfis alter column ordem set default 100;
create unique index um_gestor_por_sistema on central.perfis (sistema_id) where tudo;

-- só chaves do catálogo daquele sistema, sem repetição, na ordem do catálogo
create function central.limpar_perfil() returns trigger
language plpgsql security definer set search_path = central as $$
begin
  new.nome := trim(new.nome);
  new.permissoes := array(select p.chave from permissoes p
                           where p.sistema_id = new.sistema_id and p.chave = any (new.permissoes) order by p.ordem);
  return new;
end $$;
create trigger limpar before insert or update on central.perfis for each row execute function central.limpar_perfil();
create trigger hist after insert or update or delete on central.perfis for each row execute function central.registrar_historico();

-- exceções por pessoa; sem acesso ao sistema, não há exceção
create table central.excecoes (
  pessoa_id  uuid not null,
  sistema_id text not null,
  permissao  text not null,
  efeito     text not null check (efeito in ('dar', 'retirar')),
  primary key (pessoa_id, sistema_id, permissao),
  foreign key (pessoa_id, sistema_id) references central.acessos on delete cascade,
  foreign key (sistema_id, permissao) references central.permissoes on delete cascade
);
create trigger hist after insert or update or delete on central.excecoes for each row execute function central.registrar_historico();

-- obras de cada pessoa em cada sistema (para quem não vê todas)
create table central.acesso_obras (
  pessoa_id  uuid not null,
  sistema_id text not null,
  obra_id    int  not null references central.obras on delete cascade,
  primary key (pessoa_id, sistema_id, obra_id),
  foreign key (pessoa_id, sistema_id) references central.acessos on delete cascade
);
create index on central.acesso_obras (obra_id);
create trigger hist after insert or update or delete on central.acesso_obras for each row execute function central.registrar_historico();

-- -----------------------------------------------------------------------------
-- O que cada um pode. Bloqueado, sem acesso ou com senha provisória = nada.
-- -----------------------------------------------------------------------------
create function central.permissoes_de(p_pessoa uuid, p_sistema text) returns text[]
language sql stable security definer set search_path = central as $$
  select coalesce((
    select array(
      select c.chave
        from permissoes c
        left join excecoes e on e.pessoa_id = a.pessoa_id and e.sistema_id = a.sistema_id and e.permissao = c.chave
       where c.sistema_id = a.sistema_id
         and case e.efeito when 'dar' then true when 'retirar' then false else f.tudo or c.chave = any (f.permissoes) end
       order by c.ordem)
      from acessos a
      join pessoas p on p.id = a.pessoa_id
      join perfis f on f.id = a.perfil_id
     where a.pessoa_id = p_pessoa and a.sistema_id = p_sistema and p.ativo and not p.senha_provisoria), '{}')
$$;

-- o que o site precisa saber ao abrir um sistema; nulo = sem acesso
create function central.meu_acesso(p_sistema text) returns jsonb
language sql stable security definer set search_path = central as $$
  select jsonb_build_object('perfil', f.nome, 'tudo', f.tudo, 'cargo', f.cargo, 'permissoes', permissoes_de(a.pessoa_id, a.sistema_id))
    from acessos a
    join pessoas p on p.id = a.pessoa_id
    join perfis f on f.id = a.perfil_id
   where a.pessoa_id = auth.uid() and a.sistema_id = p_sistema and p.ativo and not p.senha_provisoria
$$;

-- -----------------------------------------------------------------------------
-- Cadastro de pessoas: agora com as obras de cada sistema
-- -----------------------------------------------------------------------------
drop function central.criar_pessoa(uuid, text, text, boolean, jsonb);
drop function central.gravar_acessos(uuid, jsonb);

-- p_acessos: { "orcai": 5, "bora": null } → perfil em cada sistema; null tira o acesso. Sistema que não vem não muda.
-- p_obras:   { "atarefando": [1, 5] }     → as obras da pessoa naquele sistema. Sistema que não vem não muda.
create function central.gravar_acessos(p_pessoa uuid, p_acessos jsonb, p_obras jsonb default '{}') returns void
language plpgsql security definer set search_path = central as $$
begin
  if not eh_gestor() then raise exception 'Só um gestor muda os acessos.'; end if;
  delete from acessos a using jsonb_each(coalesce(p_acessos, '{}')) x
   where a.pessoa_id = p_pessoa and a.sistema_id = x.key and x.value = 'null'::jsonb;
  insert into acessos (pessoa_id, sistema_id, perfil_id)
  select p_pessoa, x.key, (x.value #>> '{}')::smallint from jsonb_each(coalesce(p_acessos, '{}')) x where x.value <> 'null'::jsonb
  on conflict (pessoa_id, sistema_id) do update set perfil_id = excluded.perfil_id where acessos.perfil_id <> excluded.perfil_id;

  delete from acesso_obras o using jsonb_each(coalesce(p_obras, '{}')) x
   where o.pessoa_id = p_pessoa and o.sistema_id = x.key and not x.value @> to_jsonb(o.obra_id);
  insert into acesso_obras (pessoa_id, sistema_id, obra_id)
  select p_pessoa, x.key, o.id::int
    from jsonb_each(coalesce(p_obras, '{}')) x, jsonb_array_elements_text(x.value) o(id)
   where exists (select 1 from acessos a where a.pessoa_id = p_pessoa and a.sistema_id = x.key)
  on conflict do nothing;
end $$;

-- a conta já foi criada no Auth pelo site; aqui ela ganha nome e acessos, tudo ou nada
create function central.criar_pessoa(p_id uuid, p_nome text, p_login text, p_gestor boolean default false,
                                     p_acessos jsonb default '{}', p_obras jsonb default '{}') returns void
language plpgsql security definer set search_path = central as $$
begin
  if not eh_gestor() then raise exception 'Só um gestor cadastra pessoas.'; end if;
  if not exists (select 1 from auth.users where id = p_id and email = email_do_login(p_login)) then
    raise exception 'A conta de acesso de "%" não foi criada.', p_login;
  end if;
  insert into pessoas (id, nome, login, gestor) values (p_id, p_nome, p_login, coalesce(p_gestor, false));
  perform gravar_acessos(p_id, p_acessos, p_obras);
end $$;

-- -----------------------------------------------------------------------------
-- Acesso às linhas
-- -----------------------------------------------------------------------------
alter table central.permissoes   enable row level security;
alter table central.excecoes     enable row level security;
alter table central.acesso_obras enable row level security;

create policy ler     on central.permissoes   for select to authenticated using ((select central.eh_pessoa()));
create policy criar   on central.perfis       for insert to authenticated with check ((select central.eh_gestor()) and not tudo);
create policy editar  on central.perfis       for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy excluir on central.perfis       for delete to authenticated using ((select central.eh_gestor()) and not tudo);
create policy ler     on central.excecoes     for select to authenticated using (pessoa_id = (select auth.uid()) or (select central.eh_gestor()));
create policy criar   on central.excecoes     for insert to authenticated with check ((select central.eh_gestor()));
create policy editar  on central.excecoes     for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy excluir on central.excecoes     for delete to authenticated using ((select central.eh_gestor()));
create policy ler     on central.acesso_obras for select to authenticated using (pessoa_id = (select auth.uid()) or (select central.eh_gestor()));

-- o catálogo não se edita pela API; "tudo" (perfil Gestor) não se liga nem desliga
grant select on central.permissoes, central.excecoes, central.acesso_obras to authenticated;
grant insert (sistema_id, nome, permissoes, cargo), update (nome, permissoes, cargo), delete on central.perfis to authenticated;
grant usage, select on sequence central.perfis_id_seq to authenticated;
grant insert, update, delete on central.excecoes to authenticated;
revoke execute on function central.limpar_perfil(), central.permissoes_de(uuid, text), central.meu_acesso(text),
  central.gravar_acessos(uuid, jsonb, jsonb), central.criar_pessoa(uuid, text, text, boolean, jsonb, jsonb) from public;
grant execute on function central.meu_acesso(text), central.gravar_acessos(uuid, jsonb, jsonb),
  central.criar_pessoa(uuid, text, text, boolean, jsonb, jsonb) to authenticated;
