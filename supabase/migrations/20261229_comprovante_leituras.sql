-- Leitura de comprovante por foto: limite diário de leituras por usuário.
-- Run this in Supabase SQL Editor
--
-- O contador só muda pela função abaixo (RLS ligado e sem políticas), e cada usuário só mexe no próprio.
-- O dia vira à meia-noite de São Paulo. Não altera dados existentes.

begin;

create table if not exists public.comprovante_leituras (
  user_id uuid not null references auth.users(id) on delete cascade,
  dia     date not null,
  total   int  not null default 0,
  primary key (user_id, dia)
);

alter table public.comprovante_leituras enable row level security;

-- Conta mais uma leitura de hoje; devolve false (sem contar) se o limite já foi atingido.
create or replace function public.consumir_leitura_comprovante(p_limite int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contou int;
begin
  if auth.uid() is null or p_limite < 1 then return false; end if;

  insert into public.comprovante_leituras as c (user_id, dia, total)
  values (auth.uid(), (now() at time zone 'America/Sao_Paulo')::date, 1)
  on conflict (user_id, dia) do update set total = c.total + 1 where c.total < p_limite
  returning total into v_contou;

  return v_contou is not null;
end $$;

revoke all on function public.consumir_leitura_comprovante(int) from public, anon;
grant execute on function public.consumir_leitura_comprovante(int) to authenticated;

commit;
