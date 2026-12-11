-- Tablas de Harvey (Fase 3): ajustes, resúmenes diarios y avisos al celular.
create table if not exists ajustes (
  clave text primary key,
  valor text not null,
  actualizado timestamptz not null default now()
);

create table if not exists resumenes (
  fecha date primary key,
  texto text not null,
  creado timestamptz not null default now()
);

create table if not exists push_suscripciones (
  endpoint text primary key,
  datos jsonb not null,
  creado timestamptz not null default now()
);

alter table ajustes enable row level security;
alter table resumenes enable row level security;
alter table push_suscripciones enable row level security;

-- Reloj del resumen de las 7:30 (hora de Chile). Corre a las 10:30 y 11:30 UTC;
-- Harvey solo actúa en la que cae a las 7:30 en Chile (sirve con y sin horario de verano).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.unschedule(jobname) from cron.job where jobname like 'harvey-resumen%';

select cron.schedule('harvey-resumen-1030', '30 10 * * *', $$ select net.http_post(url := 'https://tu-harvey.vercel.app/api/cron/resumen', body := '{}'::jsonb, timeout_milliseconds := 60000); $$);

select cron.schedule('harvey-resumen-1130', '30 11 * * *', $$ select net.http_post(url := 'https://tu-harvey.vercel.app/api/cron/resumen', body := '{}'::jsonb, timeout_milliseconds := 60000); $$);
