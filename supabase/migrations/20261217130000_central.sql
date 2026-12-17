-- =============================================================================
-- Sistemas da Instalações — Central
--
-- Pessoas, obras, quem acessa qual sistema e feedbacks, uma vez só para todos os sistemas.
-- Cada sistema tem a sua área (schema) no banco. A segurança fica no banco: o código do site é público.
-- =============================================================================
create schema central;
grant usage on schema central to authenticated;

-- -----------------------------------------------------------------------------
-- Sistemas e perfis de cada um
-- -----------------------------------------------------------------------------
create table central.sistemas (
  id        text primary key check (id ~ '^[a-z]+$'),
  nome      text not null unique,
  descricao text not null,
  ordem     int  not null,
  ativo     boolean not null default true,
  endereco  text,                       -- site atual, enquanto o sistema não está dentro do site principal
  integrado boolean not null default false
);

create table central.perfis (
  id         smallserial primary key,
  sistema_id text not null references central.sistemas,
  nome       text not null check (length(trim(nome)) > 0),
  tudo       boolean not null default false,       -- o Gestor do sistema
  ordem      int not null default 0,
  unique (sistema_id, nome),
  unique (id, sistema_id)
);

insert into central.sistemas (ordem, id, nome, descricao) values
  (1, 'atarefando', 'Atarefando',  'Tarefas da mão de obra nas obras'),
  (2, 'orcai',      'Orçaí',       'Orçamentos executivos de instalações'),
  (3, 'bora',       'Bora Instal', 'Demandas do departamento');

insert into central.perfis (sistema_id, ordem, nome, tudo) values
  ('atarefando', 1, 'Gestor', true), ('atarefando', 2, 'Líder', false), ('atarefando', 3, 'Membro', false),
  ('orcai', 1, 'Gestor', true), ('orcai', 2, 'Orçamentista', false), ('orcai', 3, 'Visualizador', false),
  ('bora', 1, 'Gestor', true), ('bora', 2, 'Líder', false), ('bora', 3, 'Equipe', false), ('bora', 4, 'Visualizador', false);

-- -----------------------------------------------------------------------------
-- Pessoas, acessos e obras
-- -----------------------------------------------------------------------------
create table central.pessoas (
  id               uuid primary key references auth.users on delete cascade,
  nome             text not null check (length(trim(nome)) > 0),
  login            text not null unique check (login ~ '^[a-z0-9._-]{3,}$'),
  gestor           boolean not null default false,   -- cuida da Central: pessoas, obras e acessos
  ativo            boolean not null default true,
  senha_provisoria boolean not null default true,    -- enquanto não cria a própria senha, não vê nada
  criado_em        timestamptz not null default now()
);

create table central.acessos (
  pessoa_id  uuid not null references central.pessoas on delete cascade,
  sistema_id text not null references central.sistemas,
  perfil_id  smallint not null,
  primary key (pessoa_id, sistema_id),
  foreign key (perfil_id, sistema_id) references central.perfis (id, sistema_id)
);
create index on central.acessos (perfil_id);

-- maiúsculas, sem acento, espaço simples: "Now  Laguna" e "NOW LAGUNA" são a mesma obra
create function central.normalizar(t text) returns text
language sql immutable parallel safe set search_path = central as $$
  select trim(regexp_replace(translate(upper(coalesce(t, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'), '\s+', ' ', 'g'))
$$;

create table central.obras (
  id           serial primary key,
  nome         text not null check (length(trim(nome)) > 0),
  cidade       text,
  centro_custo text,
  spe          text,
  cnpj         text,
  ativa        boolean not null default true,
  criada_em    timestamptz not null default now()
);
create unique index obra_nome_unico on central.obras (central.normalizar(nome));

-- -----------------------------------------------------------------------------
-- Quem é quem
-- -----------------------------------------------------------------------------
create function central.eh_pessoa() returns boolean
language sql stable security definer set search_path = central as $$
  select exists (select 1 from pessoas where id = auth.uid() and ativo and not senha_provisoria)
$$;

create function central.eh_gestor() returns boolean
language sql stable security definer set search_path = central as $$
  select exists (select 1 from pessoas where id = auth.uid() and ativo and gestor and not senha_provisoria)
$$;

-- -----------------------------------------------------------------------------
-- Histórico: quem mudou o quê. Importações (sem login) não entram.
-- -----------------------------------------------------------------------------
create table central.historico (
  id          bigserial primary key,
  tabela      text not null,
  registro_id text not null,
  acao        text not null,
  antes       jsonb,
  depois      jsonb,
  usuario     uuid default auth.uid(),
  em          timestamptz not null default now()
);
create index on central.historico (tabela, registro_id);

create function central.registrar_historico() returns trigger
language plpgsql security definer set search_path = central as $$
declare
  v_linha jsonb := to_jsonb(coalesce(new, old));
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and to_jsonb(new) = to_jsonb(old) then return new; end if;
  insert into historico (tabela, registro_id, acao, antes, depois)
  values (tg_table_name, coalesce(v_linha ->> 'id', concat_ws(':', v_linha ->> 'pessoa_id', v_linha ->> 'sistema_id')), lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger hist after insert or update or delete on central.pessoas for each row execute function central.registrar_historico();
create trigger hist after insert or update or delete on central.acessos for each row execute function central.registrar_historico();
create trigger hist after insert or update or delete on central.obras   for each row execute function central.registrar_historico();

-- -----------------------------------------------------------------------------
-- Travas
-- -----------------------------------------------------------------------------
create function central.proteger_pessoa() returns trigger
language plpgsql security definer set search_path = central as $$
begin
  if tg_op <> 'DELETE' then new.nome := trim(new.nome); new.login := lower(trim(new.login)); end if;
  if tg_op <> 'INSERT' and auth.uid() = old.id then
    if tg_op = 'DELETE' then raise exception 'Você não pode excluir a si mesmo.'; end if;
    if old.gestor and not (new.gestor and new.ativo) then
      raise exception 'Você não pode tirar o seu próprio acesso de gestor. Peça a outro gestor.';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger proteger before insert or update or delete on central.pessoas for each row execute function central.proteger_pessoa();

create function central.preparar_obra() returns trigger
language plpgsql set search_path = central as $$
begin
  new.nome := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  new.cidade := nullif(trim(new.cidade), ''); new.centro_custo := nullif(trim(new.centro_custo), '');
  new.spe := nullif(trim(new.spe), ''); new.cnpj := nullif(trim(new.cnpj), '');
  if central.normalizar(new.nome) = 'GERAL' then
    raise exception '"Geral" não é uma obra. No Bora Instal, é a demanda sem obra.';
  end if;
  return new;
end $$;
create trigger preparar before insert or update on central.obras for each row execute function central.preparar_obra();

-- -----------------------------------------------------------------------------
-- Cadastro de pessoas. O login é um e-mail interno no Auth, que ninguém vê nem recebe mensagem.
-- -----------------------------------------------------------------------------
create function central.email_do_login(p_login text) returns text
language sql immutable set search_path = central as $$ select lower(trim(p_login)) || '@atarefando.app' $$;

-- p_acessos: { "orcai": 5, "bora": null } → perfil em cada sistema; null tira o acesso. Sistema que não vem não muda.
create function central.gravar_acessos(p_pessoa uuid, p_acessos jsonb) returns void
language plpgsql security definer set search_path = central as $$
begin
  if not eh_gestor() then raise exception 'Só um gestor muda os acessos.'; end if;
  delete from acessos a using jsonb_each(coalesce(p_acessos, '{}')) x
   where a.pessoa_id = p_pessoa and a.sistema_id = x.key and x.value = 'null'::jsonb;
  insert into acessos (pessoa_id, sistema_id, perfil_id)
  select p_pessoa, x.key, (x.value #>> '{}')::smallint from jsonb_each(coalesce(p_acessos, '{}')) x where x.value <> 'null'::jsonb
  on conflict (pessoa_id, sistema_id) do update set perfil_id = excluded.perfil_id where acessos.perfil_id <> excluded.perfil_id;
end $$;

create function central.conferir_senha(p_senha text) returns void
language plpgsql immutable set search_path = central as $$
begin
  if length(coalesce(p_senha, '')) < 6 or p_senha !~ '[[:alpha:]]' or p_senha !~ '[0-9]' then
    raise exception 'A senha precisa ter pelo menos 6 caracteres, com uma letra e um número.';
  end if;
end $$;

-- a conta já foi criada no Auth pelo site; aqui ela ganha nome e acessos, tudo ou nada
create function central.criar_pessoa(p_id uuid, p_nome text, p_login text, p_gestor boolean default false, p_acessos jsonb default '{}')
returns void
language plpgsql security definer set search_path = central as $$
begin
  if not eh_gestor() then raise exception 'Só um gestor cadastra pessoas.'; end if;
  if not exists (select 1 from auth.users where id = p_id and email = email_do_login(p_login)) then
    raise exception 'A conta de acesso de "%" não foi criada.', p_login;
  end if;
  insert into pessoas (id, nome, login, gestor) values (p_id, p_nome, p_login, coalesce(p_gestor, false));
  perform gravar_acessos(p_id, p_acessos);
end $$;

-- gestor troca o usuário ou dá uma senha provisória
create function central.alterar_acesso(p_pessoa uuid, p_login text default null, p_senha text default null) returns void
language plpgsql security definer set search_path = central, extensions as $$
declare
  v_login text := nullif(lower(trim(p_login)), '');
begin
  if not eh_gestor() then raise exception 'Só um gestor altera o acesso de outra pessoa.'; end if;
  if not exists (select 1 from pessoas where id = p_pessoa) then raise exception 'Pessoa não encontrada.'; end if;
  if v_login is not null then
    if v_login !~ '^[a-z0-9._-]{3,}$' then
      raise exception 'Usuário: só letras minúsculas sem acento, números, ponto ou traço (mínimo 3).';
    end if;
    if exists (select 1 from auth.users where email = email_do_login(v_login) and id <> p_pessoa) then
      raise exception 'Já existe o usuário "%".', v_login;
    end if;
    update pessoas set login = v_login where id = p_pessoa;
    update auth.users set email = email_do_login(v_login), updated_at = now() where id = p_pessoa;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', email_do_login(v_login)), updated_at = now()
     where user_id = p_pessoa and provider = 'email';
  end if;
  if coalesce(p_senha, '') <> '' then
    if p_pessoa = auth.uid() then raise exception 'Para a sua própria senha, use Configurações.'; end if;
    perform conferir_senha(p_senha);
    update auth.users set encrypted_password = crypt(p_senha, gen_salt('bf')), updated_at = now() where id = p_pessoa;
    update pessoas set senha_provisoria = true where id = p_pessoa;
  end if;
end $$;

-- cada um cria a própria senha (obrigatório no primeiro acesso)
create function central.trocar_minha_senha(p_nova text) returns void
language plpgsql security definer set search_path = central, extensions as $$
declare
  v_atual text;
begin
  if not exists (select 1 from pessoas where id = auth.uid() and ativo) then raise exception 'Acesso não liberado.'; end if;
  perform conferir_senha(p_nova);
  select encrypted_password into v_atual from auth.users where id = auth.uid();
  if v_atual = crypt(p_nova, v_atual) then raise exception 'Escolha uma senha diferente da atual.'; end if;
  update auth.users set encrypted_password = crypt(p_nova, gen_salt('bf')), updated_at = now() where id = auth.uid();
  update pessoas set senha_provisoria = false where id = auth.uid();
end $$;

-- espaço usado no plano gratuito (500 MB)
create function central.espaco() returns table (usado bigint, limite bigint)
language plpgsql stable security definer set search_path = central as $$
begin
  if not eh_gestor() then raise exception 'Só um gestor vê o espaço usado.'; end if;
  return query select pg_database_size(current_database()), 500::bigint * 1024 * 1024;
end $$;

-- -----------------------------------------------------------------------------
-- Feedbacks de todos os sistemas
-- -----------------------------------------------------------------------------
create table central.feedbacks (
  id             bigserial primary key,
  pessoa_id      uuid not null default auth.uid() references central.pessoas on delete cascade,
  sistema_id     text references central.sistemas,      -- vazio = o site principal
  tipo           text not null check (tipo in ('problema', 'ideia')),
  texto          text not null check (length(trim(texto)) between 1 and 4000),
  tela           text,
  versao         text,
  dispositivo    text,
  anexo          text,              -- caminho no bucket "central-feedback": <pessoa>/<arquivo>
  status         text not null default 'novo' check (status in ('novo', 'em_analise', 'feito', 'nao_vai_ser_feito')),
  resposta       text,
  respondido_por uuid references central.pessoas on delete set null,
  respondido_em  timestamptz,
  criado_em      timestamptz not null default now()
);
create index on central.feedbacks (status, criado_em desc);

create function central.preparar_feedback() returns trigger
language plpgsql security definer set search_path = central as $$
begin
  if tg_op = 'INSERT' then
    new.pessoa_id := auth.uid(); new.status := 'novo'; new.criado_em := now();
    new.resposta := null; new.respondido_por := null; new.respondido_em := null;
  elsif auth.uid() is not null then
    new.pessoa_id := old.pessoa_id; new.sistema_id := old.sistema_id; new.tela := old.tela; new.versao := old.versao;
    new.dispositivo := old.dispositivo; new.anexo := old.anexo; new.criado_em := old.criado_em;
    if new.status is distinct from old.status or new.resposta is distinct from old.resposta then
      new.respondido_por := auth.uid(); new.respondido_em := now();
    end if;
  end if;
  return new;
end $$;
create trigger preparar before insert or update on central.feedbacks for each row execute function central.preparar_feedback();

-- -----------------------------------------------------------------------------
-- Acesso às linhas
-- -----------------------------------------------------------------------------
alter table central.sistemas  enable row level security;
alter table central.perfis    enable row level security;
alter table central.pessoas   enable row level security;
alter table central.acessos   enable row level security;
alter table central.obras     enable row level security;
alter table central.historico enable row level security;
alter table central.feedbacks enable row level security;

create policy ler     on central.sistemas  for select to authenticated using ((select central.eh_pessoa()));
create policy editar  on central.sistemas  for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy ler     on central.perfis    for select to authenticated using ((select central.eh_pessoa()));
create policy ler     on central.pessoas   for select to authenticated using (id = (select auth.uid()) or (select central.eh_pessoa()));
create policy editar  on central.pessoas   for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy ler     on central.acessos   for select to authenticated using (pessoa_id = (select auth.uid()) or (select central.eh_gestor()));
create policy ler     on central.obras     for select to authenticated using ((select central.eh_pessoa()));
create policy criar   on central.obras     for insert to authenticated with check ((select central.eh_gestor()));
create policy editar  on central.obras     for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy excluir on central.obras     for delete to authenticated using ((select central.eh_gestor()));
create policy ler     on central.historico for select to authenticated using ((select central.eh_gestor()));
create policy ler       on central.feedbacks for select to authenticated using (pessoa_id = (select auth.uid()) or (select central.eh_gestor()));
create policy enviar    on central.feedbacks for insert to authenticated with check ((select central.eh_pessoa()));
create policy responder on central.feedbacks for update to authenticated using ((select central.eh_gestor())) with check ((select central.eh_gestor()));
create policy excluir   on central.feedbacks for delete to authenticated using ((select central.eh_gestor()));

-- só o que cada tela usa; visitante sem login não tem nada
grant select on all tables in schema central to authenticated;
grant update (endereco, integrado, ativo) on central.sistemas to authenticated;
grant update (nome, gestor, ativo) on central.pessoas to authenticated;      -- login e senha só pelas funções
grant insert, update, delete on central.obras, central.feedbacks to authenticated;
grant usage, select on sequence central.obras_id_seq, central.feedbacks_id_seq to authenticated;
revoke execute on all functions in schema central from public;
grant execute on function central.eh_pessoa(), central.eh_gestor(), central.normalizar(text), central.gravar_acessos(uuid, jsonb),
  central.criar_pessoa(uuid, text, text, boolean, jsonb), central.alterar_acesso(uuid, text, text), central.trocar_minha_senha(text),
  central.espaco() to authenticated;

-- -----------------------------------------------------------------------------
-- Supabase: imagens dos feedbacks e publicação da área na API
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('central-feedback', 'central-feedback', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$ create policy "central: enviar na própria pasta" on storage.objects for insert to authenticated
      with check (bucket_id = 'central-feedback' and (storage.foldername(name))[1] = auth.uid()::text and central.eh_pessoa()) $p$;
    execute $p$ create policy "central: ver o próprio ou gestor" on storage.objects for select to authenticated
      using (bucket_id = 'central-feedback' and ((storage.foldername(name))[1] = auth.uid()::text or central.eh_gestor())) $p$;
    execute $p$ create policy "central: gestor exclui anexo" on storage.objects for delete to authenticated
      using (bucket_id = 'central-feedback' and central.eh_gestor()) $p$;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
