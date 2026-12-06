-- 오늘에셋 진단 설문 데이터베이스
-- 다른 서비스 표와 섞이지 않도록 모든 이름 앞에 oneul_ 을 붙였어요.

create extension if not exists pgcrypto;

-- 1) 응답 표
create table if not exists public.oneul_responses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  token uuid not null,                         -- 응답자가 결과 화면에서 수신 설정을 바꿀 때 쓰는 비밀값
  name text not null check (char_length(name) between 1 and 20),
  phone text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  age_band text check (age_band in ('20대','30대','40대','50대','60대 이상')),
  answers jsonb not null,
  type text not null check (type in ('A','B','C')),   -- A 채용 후보 / B 재무상담 고객 후보 / C 관계 유지
  score_a int not null default 0,
  score_b int not null default 0,
  q1 text, q7 text, q10 text, q11 text,
  recruit_ok boolean not null default false,   -- 채용 안내 수신
  consult_ok boolean not null default false,   -- 재무 상담 안내 수신
  marketing_ok boolean not null default false, -- 마케팅 수신 동의(선택)
  consent_at timestamptz not null default now(),
  source text,
  status text not null default 'new' check (status in ('new','contacted','scheduled','met','hired','consulted','closed')),
  memo text
);
create index if not exists oneul_responses_created_idx on public.oneul_responses (created_at desc);
create index if not exists oneul_responses_phone_idx on public.oneul_responses (phone);

-- 2) 관리자 명단 (Authentication에서 만든 계정의 이메일)
create table if not exists public.oneul_admins (email text primary key);

create or replace function public.oneul_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from oneul_admins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

alter table public.oneul_responses enable row level security;
alter table public.oneul_admins enable row level security;

drop policy if exists oneul_admin_select on public.oneul_responses;
create policy oneul_admin_select on public.oneul_responses for select to authenticated using (oneul_is_admin());
drop policy if exists oneul_admin_update on public.oneul_responses;
create policy oneul_admin_update on public.oneul_responses for update to authenticated using (oneul_is_admin()) with check (oneul_is_admin());
drop policy if exists oneul_admins_self on public.oneul_admins;
create policy oneul_admins_self on public.oneul_admins for select to authenticated using (oneul_is_admin());

-- 3) 응답 저장 (방문자는 이 함수로만 저장할 수 있어요)
create or replace function public.oneul_submit(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_phone text := regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g');
begin
  -- 같은 번호로 10분 안에 다시 들어오면 새로 만들지 않고 최신 응답으로 덮어써요
  select id into v_id from oneul_responses where phone = v_phone and created_at > now() - interval '10 minutes' order by created_at desc limit 1;
  if v_id is not null then
    update oneul_responses set token = (p->>'token')::uuid, name = left(p->>'name', 20), age_band = p->>'age_band',
      answers = p->'answers', type = p->>'type', score_a = coalesce((p->>'score_a')::int, 0), score_b = coalesce((p->>'score_b')::int, 0),
      q1 = left(p->>'q1', 100), q7 = left(p->>'q7', 100), q10 = left(p->>'q10', 100), q11 = left(p->>'q11', 100),
      recruit_ok = coalesce((p->>'recruit_ok')::boolean, false), consult_ok = coalesce((p->>'consult_ok')::boolean, false),
      marketing_ok = coalesce((p->>'marketing_ok')::boolean, false), source = left(p->>'source', 60), updated_at = now()
    where id = v_id;
    return v_id;
  end if;
  insert into oneul_responses (token, name, phone, age_band, answers, type, score_a, score_b, q1, q7, q10, q11,
    recruit_ok, consult_ok, marketing_ok, source)
  values ((p->>'token')::uuid, left(p->>'name', 20), v_phone, p->>'age_band', p->'answers', p->>'type',
    coalesce((p->>'score_a')::int, 0), coalesce((p->>'score_b')::int, 0),
    left(p->>'q1', 100), left(p->>'q7', 100), left(p->>'q10', 100), left(p->>'q11', 100),
    coalesce((p->>'recruit_ok')::boolean, false), coalesce((p->>'consult_ok')::boolean, false),
    coalesce((p->>'marketing_ok')::boolean, false), left(p->>'source', 60))
  returning id into v_id;
  return v_id;
end $$;

-- 4) 결과 화면에서 안내 수신 켜고 끄기
create or replace function public.oneul_set_prefs(p_id uuid, p_token uuid, p_recruit boolean, p_consult boolean) returns void
language sql security definer set search_path = public as $$
  update oneul_responses set recruit_ok = p_recruit, consult_ok = p_consult, updated_at = now()
  where id = p_id and token = p_token;
$$;

-- 5) 하단 티커용 실제 집계 (이번 달 진단 완료 수, 한국 시간 기준)
create or replace function public.oneul_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('month_count', count(*)) from oneul_responses
  where created_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
$$;

revoke all on function public.oneul_submit(jsonb), public.oneul_set_prefs(uuid, uuid, boolean, boolean), public.oneul_stats() from public;
grant execute on function public.oneul_submit(jsonb), public.oneul_set_prefs(uuid, uuid, boolean, boolean), public.oneul_stats() to anon, authenticated;
grant execute on function public.oneul_is_admin() to authenticated;

-- 6) 관리자 등록: 아래 이메일을 대장님 관리자 계정 이메일로 바꿔서 실행
-- insert into public.oneul_admins (email) values ('관리자이메일@example.com') on conflict do nothing;
