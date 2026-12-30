-- Foto da obra no cartão do Orçaí: miniatura guardada no banco, com a mesma permissão da obra.
-- Quem vê a obra vê a foto; quem cadastra obras troca ou tira.
set search_path = orcai;

create table obras_fotos (
  obra_id      int primary key references obras_do_sistema on delete cascade,
  imagem       text not null check (imagem ~ '^data:image/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$' and length(imagem) <= 150000),
  alterado_em  timestamptz not null default now(),
  alterado_por uuid default auth.uid()
);
alter table obras_fotos enable row level security;
create policy ler     on obras_fotos for select to authenticated using (obra_id in (select minhas_obras()));
create policy criar   on obras_fotos for insert to authenticated with check ((select tem('cad_obras')) and obra_id in (select minhas_obras()));
create policy editar  on obras_fotos for update to authenticated using ((select tem('cad_obras')) and obra_id in (select minhas_obras()))
  with check ((select tem('cad_obras')) and obra_id in (select minhas_obras()));
create policy excluir on obras_fotos for delete to authenticated using ((select tem('cad_obras')) and obra_id in (select minhas_obras()));

revoke all on obras_fotos from public, anon, authenticated;
grant select, delete on obras_fotos to authenticated;
grant insert (obra_id, imagem), update (obra_id, imagem) on obras_fotos to authenticated;

reset search_path;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    notify pgrst, 'reload schema';
  end if;
end $$;
