-- Harvey (Fase 7): trabajos de video y almacén privado de archivos.
create table if not exists videos (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  tipo text not null check (tipo in ('camara', 'fotos')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'procesando', 'listo', 'error')),
  archivos text[] not null default '{}',
  opciones jsonb not null default '{}'::jsonb,
  salida text,
  detalle text,
  error text,
  terminado timestamptz
);
create index if not exists videos_creado_idx on videos (creado desc);
alter table videos enable row level security;

-- Almacén privado (50 MB por archivo, el máximo del plan gratis).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
