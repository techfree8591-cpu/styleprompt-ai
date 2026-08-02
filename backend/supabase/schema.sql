-- ============================================================
-- StylePrompt AI — Supabase schema (run in SQL Editor)
-- Tables: users, analyses, saved_styles, subscriptions, collections,
--         collection_styles, comparisons
-- RLS: users can only access their own rows
-- Storage: private `uploaded-images` bucket (signed URLs only)
-- ============================================================

-- ---------- Tables ----------

create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  email text,
  avatar_url text,
  display_name text,
  username text,
  country text,
  language text,
  age integer,
  gender text,
  bio text,
  created_at timestamptz not null default now()
);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  image_path text not null,
  style_name text not null,
  style_summary text not null default '',
  style_category text not null default 'Other',
  style_dna jsonb not null default '{}'::jsonb,
  generated_prompt text not null default '',
  negative_prompt text not null default '',
  ai_provider text not null default 'openai',
  confidence_score numeric not null default 0.5,
  created_at timestamptz not null default now()
);

create table if not exists public.saved_styles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  analysis_id uuid not null references public.analyses (id) on delete cascade,
  favorite boolean not null default true,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, analysis_id)
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan text not null default 'free',
  status text not null default 'active',
  renewal_date timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id)
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.collection_styles (
  collection_id uuid not null references public.collections (id) on delete cascade,
  analysis_id uuid not null references public.analyses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, analysis_id)
);

create table if not exists public.comparisons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  image_path_a text not null default '',
  image_path_b text not null default '',
  style_a jsonb not null default '{}'::jsonb,
  style_b jsonb not null default '{}'::jsonb,
  similarity_score double precision not null default 0,
  dimensions jsonb not null default '[]'::jsonb,
  ai_summary text not null default '',
  merged_prompt text not null default '',
  negative_prompt text not null default '',
  ai_provider text not null default 'openai',
  created_at timestamptz not null default now()
);

-- ---------- Indexes ----------

create index if not exists analyses_user_created_idx
  on public.analyses (user_id, created_at desc);
create index if not exists saved_styles_user_idx
  on public.saved_styles (user_id);
create index if not exists collections_user_idx
  on public.collections (user_id);
create index if not exists collection_styles_coll_idx
  on public.collection_styles (collection_id);
create index if not exists comparisons_user_created_idx
  on public.comparisons (user_id, created_at desc);

-- ---------- Profile trigger (auto-create users row on signup) ----------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    new.email,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security ----------

alter table public.users enable row level security;
alter table public.analyses enable row level security;
alter table public.saved_styles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.collections enable row level security;
alter table public.collection_styles enable row level security;
alter table public.comparisons enable row level security;

drop policy if exists "users_select_own" on public.users;
create policy "users_select_own" on public.users
  for select using (auth.uid() = id);

drop policy if exists "users_update_own" on public.users;
create policy "users_update_own" on public.users
  for update using (auth.uid() = id);

drop policy if exists "analyses_select_own" on public.analyses;
create policy "analyses_select_own" on public.analyses
  for select using (auth.uid() = user_id);

drop policy if exists "analyses_insert_own" on public.analyses;
create policy "analyses_insert_own" on public.analyses
  for insert with check (auth.uid() = user_id);

drop policy if exists "analyses_delete_own" on public.analyses;
create policy "analyses_delete_own" on public.analyses
  for delete using (auth.uid() = user_id);

drop policy if exists "saved_styles_select_own" on public.saved_styles;
create policy "saved_styles_select_own" on public.saved_styles
  for select using (auth.uid() = user_id);

drop policy if exists "saved_styles_insert_own" on public.saved_styles;
create policy "saved_styles_insert_own" on public.saved_styles
  for insert with check (auth.uid() = user_id);

drop policy if exists "saved_styles_delete_own" on public.saved_styles;
create policy "saved_styles_delete_own" on public.saved_styles
  for delete using (auth.uid() = user_id);

drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "collections_select_own" on public.collections;
create policy "collections_select_own" on public.collections
  for select using (auth.uid() = user_id);

drop policy if exists "collections_insert_own" on public.collections;
create policy "collections_insert_own" on public.collections
  for insert with check (auth.uid() = user_id);

drop policy if exists "collections_update_own" on public.collections;
create policy "collections_update_own" on public.collections
  for update using (auth.uid() = user_id);

drop policy if exists "collections_delete_own" on public.collections;
create policy "collections_delete_own" on public.collections
  for delete using (auth.uid() = user_id);

drop policy if exists "collection_styles_select_own" on public.collection_styles;
create policy "collection_styles_select_own" on public.collection_styles
  for select using (
    auth.uid() = (select user_id from public.collections where id = collection_id)
  );

drop policy if exists "collection_styles_insert_own" on public.collection_styles;
create policy "collection_styles_insert_own" on public.collection_styles
  for insert with check (
    auth.uid() = (select user_id from public.collections where id = collection_id)
  );

drop policy if exists "collection_styles_delete_own" on public.collection_styles;
create policy "collection_styles_delete_own" on public.collection_styles
  for delete using (
    auth.uid() = (select user_id from public.collections where id = collection_id)
  );

drop policy if exists "comparisons_select_own" on public.comparisons;
create policy "comparisons_select_own" on public.comparisons
  for select using (auth.uid() = user_id);

drop policy if exists "comparisons_insert_own" on public.comparisons;
create policy "comparisons_insert_own" on public.comparisons
  for insert with check (auth.uid() = user_id);

drop policy if exists "comparisons_delete_own" on public.comparisons;
create policy "comparisons_delete_own" on public.comparisons
  for delete using (auth.uid() = user_id);

-- ---------- Storage ----------

-- Private bucket: uploaded-images
insert into storage.buckets (id, name, public)
values ('uploaded-images', 'uploaded-images', false)
on conflict (id) do nothing;

-- Backend writes via service role (bypasses RLS). Users never read objects
-- directly; they receive short-lived signed URLs from the API. These policies
-- are defense-in-depth so a leaked anon key cannot list or read files.
drop policy if exists "uploaded_images_select" on storage.objects;
create policy "uploaded_images_select" on storage.objects
  for select using (bucket_id = 'uploaded-images' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "uploaded_images_insert" on storage.objects;
create policy "uploaded_images_insert" on storage.objects
  for insert with check (bucket_id = 'uploaded-images' and auth.uid()::text = (storage.foldername(name))[1]);
