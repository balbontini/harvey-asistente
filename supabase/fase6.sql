-- Tabla de Harvey (Fase 6): borradores de contenido para redes.
create table if not exists borradores (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  marca text not null,
  red text not null default 'instagram',
  texto text not null,
  idea_imagen text not null default '',
  hashtags text not null default '',
  horario text not null default '',
  estado text not null default 'borrador' check (estado in ('borrador', 'publicado', 'descartado')),
  publicado_id text,
  publicado_en timestamptz
);
create index if not exists borradores_creado_idx on borradores (creado desc);
alter table borradores enable row level security;
