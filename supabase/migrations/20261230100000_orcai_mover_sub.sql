-- Mover uma subapropriação inteira (com os itens) para outra apropriação da mesma obra.
-- Antes, a troca de apropriação era ignorada em silêncio. A permissão continua nas regras
-- de edição: a pessoa precisa poder editar a apropriação de origem e a de destino.
set search_path = orcai;

create or replace function preparar_sub() returns trigger
language plpgsql set search_path = orcai as $$
begin
  new.revisao_id := (select revisao_id from apropriacoes where id = new.apropriacao_id);
  if tg_op = 'UPDATE' and new.revisao_id is distinct from old.revisao_id then
    raise exception 'A subapropriação só pode ir para outra apropriação da mesma obra.';
  end if;
  new.nome := upper(regexp_replace(trim(new.nome), '\s+', ' ', 'g'));
  new.mult_texto := nullif(trim(new.mult_texto), '');
  new.mult := calcular(new.mult_texto);
  if new.mult < 0 then raise exception 'O multiplicador não pode ser negativo.'; end if;
  perform conferir_parametro(new.mult_param_id, new.revisao_id);
  return new;
end $$;
