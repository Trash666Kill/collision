-- Collision — schema do Supabase.
-- Rode uma vez em: Supabase → SQL Editor → New query → cole tudo → Run.
-- Pode rodar de novo sem perder dados (usa IF NOT EXISTS / OR REPLACE).

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.hosts (
  ip           text primary key check (ip ~ '^10\.64\.\d{1,3}\.\d{1,3}$'),
  hostname     text not null check (hostname ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' and length(hostname) <= 63),
  funcao       text not null default '' check (length(funcao) <= 80),
  mac          text not null default '' check (mac = '' or mac ~ '^([0-9a-f]{2}:){5}[0-9a-f]{2}$'),
  so           text not null default '' check (length(so) <= 60),
  responsavel  text not null default '' check (length(responsavel) <= 60),
  status       text not null default 'ativo' check (status in ('ativo', 'reservado', 'desativado')),
  notas        text not null default '' check (length(notas) <= 500),
  vinculo      text not null default '',          -- IP do serviço, quando este host é a gerência dele
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

create table if not exists public.stacks (
  vlan         integer primary key check (vlan between 1200 and 4031 and vlan % 100 <= 31),
  nome         text not null check (length(nome) between 1 and 60),
  responsavel  text not null default '' check (length(responsavel) <= 60),
  notas        text not null default '' check (length(notas) <= 500),
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

-- Ajustes da ferramenta: 'titulo' (subtítulo do topo), 'cores' (mapa), 'papeis' (nomes das posições).
create table if not exists public.config (
  chave        text primary key check (chave in ('titulo', 'cores', 'papeis')),
  valor        jsonb not null,
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

create table if not exists public.log (
  id           bigint generated always as identity primary key,
  em           timestamptz not null default now(),
  por          text not null default '',
  acao         text not null,
  alvo         text not null default '',
  antes        jsonb,
  depois       jsonb
);
create index if not exists log_em_idx on public.log (em desc);

-- ---------------------------------------------------------------------------
-- Quem está fazendo a alteração: nome do usuário (metadata "nome") ou e-mail.
-- ---------------------------------------------------------------------------
create or replace function public.quem() returns text
language sql stable as $$
  select coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'nome', ''), auth.jwt() ->> 'email', 'anônimo')
$$;

-- ---------------------------------------------------------------------------
-- aplicar(ops): grava um lote de alterações numa transação só.
-- ops = { hosts_delete: [ip], hosts_upsert: [host], stacks_delete: [vlan], stacks_upsert: [stack],
--         config_upsert: { chave: valor }, log: [{ acao, alvo, antes, depois }] }
-- security invoker: as políticas RLS abaixo continuam valendo.
-- ---------------------------------------------------------------------------
create or replace function public.aplicar(ops jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  eu text := public.quem();
begin
  delete from hosts  where ip   in (select jsonb_array_elements_text(coalesce(ops -> 'hosts_delete', '[]')));
  delete from stacks where vlan in (select (jsonb_array_elements_text(coalesce(ops -> 'stacks_delete', '[]')))::int);

  insert into hosts (ip, hostname, funcao, mac, so, responsavel, status, notas, vinculo, atualizado, por)
  select r.ip, r.hostname, coalesce(r.funcao, ''), coalesce(r.mac, ''), coalesce(r.so, ''), coalesce(r.responsavel, ''),
         coalesce(r.status, 'ativo'), coalesce(r.notas, ''), coalesce(r.vinculo, ''), now(), eu
  from jsonb_populate_recordset(null::hosts, coalesce(ops -> 'hosts_upsert', '[]')) r
  on conflict (ip) do update set
    hostname = excluded.hostname, funcao = excluded.funcao, mac = excluded.mac, so = excluded.so,
    responsavel = excluded.responsavel, status = excluded.status, notas = excluded.notas,
    vinculo = excluded.vinculo, atualizado = now(), por = eu;

  insert into stacks (vlan, nome, responsavel, notas, atualizado, por)
  select r.vlan, r.nome, coalesce(r.responsavel, ''), coalesce(r.notas, ''), now(), eu
  from jsonb_populate_recordset(null::stacks, coalesce(ops -> 'stacks_upsert', '[]')) r
  on conflict (vlan) do update set
    nome = excluded.nome, responsavel = excluded.responsavel, notas = excluded.notas, atualizado = now(), por = eu;

  insert into config (chave, valor, atualizado, por)
  select c.key, c.value, now(), eu from jsonb_each(coalesce(ops -> 'config_upsert', '{}')) c
  on conflict (chave) do update set valor = excluded.valor, atualizado = now(), por = eu;

  insert into log (por, acao, alvo, antes, depois)
  select eu, l.acao, coalesce(l.alvo, ''), l.antes, l.depois
  from jsonb_to_recordset(coalesce(ops -> 'log', '[]')) as l(acao text, alvo text, antes jsonb, depois jsonb);

  -- Mantém só as 2000 entradas mais recentes do histórico.
  delete from log where id < (select min(id) from (select id from log order by id desc limit 2000) t);
end $$;

-- ---------------------------------------------------------------------------
-- Segurança: só usuários logados leem e escrevem. Cadastre-os em Authentication → Users.
-- ---------------------------------------------------------------------------
alter table public.hosts  enable row level security;
alter table public.stacks enable row level security;
alter table public.config enable row level security;
alter table public.log    enable row level security;

do $$
declare t text;
begin
  foreach t in array array['hosts', 'stacks', 'config'] loop
    execute format('drop policy if exists "logados leem" on public.%I', t);
    execute format('drop policy if exists "logados escrevem" on public.%I', t);
    execute format('create policy "logados leem" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "logados escrevem" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
-- O histórico só recebe inserções (pela função aplicar) e é lido; ninguém edita entradas antigas.
drop policy if exists "logados leem" on public.log;
drop policy if exists "logados registram" on public.log;
drop policy if exists "limpeza do histórico" on public.log;
create policy "logados leem" on public.log for select to authenticated using (true);
create policy "logados registram" on public.log for insert to authenticated with check (true);
create policy "limpeza do histórico" on public.log for delete to authenticated using (true);

revoke all on public.hosts, public.stacks, public.config, public.log from anon;
revoke execute on function public.aplicar(jsonb) from public, anon;
grant execute on function public.aplicar(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Tempo real: avisa as páginas abertas quando algo muda.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hosts', 'stacks', 'config'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
