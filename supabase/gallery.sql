-- Private lookbook Gallery for Lees Jewellers. Safe to run more than once.
-- Content is not open to the public key. The website reads it with the service key
-- only after the visitor enters the 6-digit access code.

-- One row: the shared gallery code. The hash is used to check visitors.
-- The readable code is kept so Lee can always see it in admin.
create table if not exists public.gallery_settings (
  id integer primary key default 1 check (id = 1),
  access_code_hash text,
  access_code text,
  updated_at timestamptz not null default now()
);

alter table public.gallery_settings add column if not exists access_code text;

insert into public.gallery_settings (id, access_code_hash)
values (1, null)
on conflict (id) do nothing;

-- Brands / groups under a main shop line (e.g. Watches → Cartier)
create table if not exists public.gallery_subcategories (
  id uuid primary key default gen_random_uuid(),
  main_category text not null,
  name text not null,
  slug text not null,
  created_at timestamptz not null default now(),
  constraint gallery_subcategories_main_slug unique (main_category, slug)
);

create index if not exists gallery_subcategories_main_idx
  on public.gallery_subcategories (main_category);

-- A lookbook piece (not linked to shop inventory)
create table if not exists public.gallery_pieces (
  id uuid primary key default gen_random_uuid(),
  subcategory_id uuid not null references public.gallery_subcategories(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  is_published boolean not null default true,
  view_count integer not null default 0,
  share_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gallery_pieces_sub_slug unique (subcategory_id, slug)
);

create index if not exists gallery_pieces_sub_idx
  on public.gallery_pieces (subcategory_id);

create index if not exists gallery_pieces_created_idx
  on public.gallery_pieces (created_at desc);

-- Color / variant videos for one piece
create table if not exists public.gallery_videos (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.gallery_pieces(id) on delete cascade,
  label text not null default '',
  video_key text not null,
  poster_key text,
  sort_order integer not null default 0,
  view_count integer not null default 0,
  share_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists gallery_videos_piece_idx
  on public.gallery_videos (piece_id, sort_order);

alter table public.gallery_settings enable row level security;
alter table public.gallery_subcategories enable row level security;
alter table public.gallery_pieces enable row level security;
alter table public.gallery_videos enable row level security;

-- Public (anon) cannot read gallery tables. Staff who are signed in can manage them.
-- The website server uses the service key after the access code is checked.

drop policy if exists "Signed-in staff can manage gallery settings" on public.gallery_settings;
drop policy if exists "Signed-in staff can manage gallery subcategories" on public.gallery_subcategories;
drop policy if exists "Signed-in staff can manage gallery pieces" on public.gallery_pieces;
drop policy if exists "Signed-in staff can manage gallery videos" on public.gallery_videos;

create policy "Signed-in staff can manage gallery settings"
  on public.gallery_settings for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Signed-in staff can manage gallery subcategories"
  on public.gallery_subcategories for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Signed-in staff can manage gallery pieces"
  on public.gallery_pieces for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Signed-in staff can manage gallery videos"
  on public.gallery_videos for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

grant select, insert, update, delete on public.gallery_settings to authenticated;
grant select, insert, update, delete on public.gallery_subcategories to authenticated;
grant select, insert, update, delete on public.gallery_pieces to authenticated;
grant select, insert, update, delete on public.gallery_videos to authenticated;
