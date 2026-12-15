-- 입장문 Q&A 방명록
-- 누구나 별명으로 질문·자료 요청·응원을 남기고, 관리자(oneul_admins)가 답글과 자료를 붙여요.
-- 방문자는 표를 직접 읽거나 쓰지 못하고, 아래 함수로만 읽고 써요.

create table if not exists public.oneul_qna (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nickname text not null check (char_length(nickname) between 1 and 20),
  kind text not null default 'question' check (kind in ('question','request','cheer')),
  body text not null check (char_length(body) between 1 and 1000),
  pw_hash text,                              -- 작성자가 직접 지울 때 쓰는 비밀번호(암호화 저장)
  ip_hash text,                              -- 도배 방지용(원래 IP는 저장하지 않아요)
  answer text check (answer is null or char_length(answer) <= 5000),
  answer_files jsonb not null default '[]'::jsonb,   -- [{name, url, type}]
  answered_at timestamptz,
  hidden boolean not null default false
);
create index if not exists oneul_qna_created_idx on public.oneul_qna (created_at desc);
create index if not exists oneul_qna_ip_idx on public.oneul_qna (ip_hash, created_at desc);
comment on table public.oneul_qna is '입장문 Q&A (공개 방명록)';

alter table public.oneul_qna enable row level security;

drop policy if exists oneul_qna_admin_select on public.oneul_qna;
create policy oneul_qna_admin_select on public.oneul_qna for select to authenticated using (oneul_is_admin());
drop policy if exists oneul_qna_admin_update on public.oneul_qna;
create policy oneul_qna_admin_update on public.oneul_qna for update to authenticated using (oneul_is_admin()) with check (oneul_is_admin());
drop policy if exists oneul_qna_admin_delete on public.oneul_qna;
create policy oneul_qna_admin_delete on public.oneul_qna for delete to authenticated using (oneul_is_admin());

revoke all on public.oneul_qna from anon, authenticated;
grant select (id, created_at, nickname, kind, body, answer, answer_files, answered_at, hidden) on public.oneul_qna to authenticated;
grant update (answer, answer_files, answered_at, hidden) on public.oneul_qna to authenticated;
grant delete on public.oneul_qna to authenticated;

-- 공개 목록 (숨긴 글 제외)
create or replace function public.oneul_qna_list()
returns table (id uuid, created_at timestamptz, nickname text, kind text, body text,
               answer text, answer_files jsonb, answered_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, created_at, nickname, kind, body, answer, answer_files, answered_at
  from oneul_qna where not hidden order by created_at desc limit 500;
$$;

-- 글 남기기 (같은 접속지에서 10분에 3개, 전체 1시간에 120개까지)
create or replace function public.oneul_qna_add(p_nickname text, p_kind text, p_body text, p_pw text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_hdr json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := coalesce(v_hdr->>'cf-connecting-ip', split_part(coalesce(v_hdr->>'x-forwarded-for', ''), ',', 1), '');
  v_ip_hash text := encode(extensions.digest('oneul-qna:' || v_ip, 'sha256'), 'hex');
  v_nick text := btrim(coalesce(p_nickname, ''));
  v_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(v_nick) < 1 or char_length(v_nick) > 20 then raise exception '별명은 1~20자로 적어 주세요'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then raise exception '내용은 1~1000자로 적어 주세요'; end if;
  if p_kind not in ('question','request','cheer') then raise exception '글 종류가 올바르지 않아요'; end if;
  if (select count(*) from oneul_qna where ip_hash = v_ip_hash and created_at > now() - interval '10 minutes') >= 3 then
    raise exception '잠시 후 다시 남겨 주세요 (10분에 3개까지)';
  end if;
  if (select count(*) from oneul_qna where created_at > now() - interval '1 hour') >= 120 then
    raise exception '지금 글이 많이 몰려 잠시 막아 두었어요. 조금 뒤에 다시 남겨 주세요';
  end if;
  insert into oneul_qna (nickname, kind, body, pw_hash, ip_hash)
  values (v_nick, p_kind, v_body,
          case when coalesce(p_pw, '') <> '' then extensions.crypt(p_pw, extensions.gen_salt('bf')) end,
          v_ip_hash)
  returning id into v_id;
  return v_id;
end $$;

-- 작성자가 비밀번호로 자기 글 지우기 (답글이 달린 글은 숨김 처리)
create or replace function public.oneul_qna_remove(p_id uuid, p_pw text)
returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_answered boolean;
begin
  select pw_hash, answer is not null into v_hash, v_answered from oneul_qna where id = p_id;
  if v_hash is null or coalesce(p_pw, '') = '' or extensions.crypt(p_pw, v_hash) <> v_hash then return false; end if;
  if v_answered then update oneul_qna set hidden = true where id = p_id;
  else delete from oneul_qna where id = p_id; end if;
  return true;
end $$;

revoke all on function public.oneul_qna_list() from public;
revoke all on function public.oneul_qna_add(text, text, text, text) from public;
revoke all on function public.oneul_qna_remove(uuid, text) from public;
grant execute on function public.oneul_qna_list() to anon, authenticated;
grant execute on function public.oneul_qna_add(text, text, text, text) to anon, authenticated;
grant execute on function public.oneul_qna_remove(uuid, text) to anon, authenticated;

-- 답글에 붙이는 자료(사진·PDF) 보관함: 누구나 볼 수 있고, 관리자만 올리고 지울 수 있어요.
insert into storage.buckets (id, name, public, file_size_limit)
values ('oneul-qna', 'oneul-qna', true, 20971520)
on conflict (id) do update set public = true, file_size_limit = 20971520;

drop policy if exists oneul_qna_files_admin_insert on storage.objects;
create policy oneul_qna_files_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'oneul-qna' and public.oneul_is_admin());
drop policy if exists oneul_qna_files_admin_update on storage.objects;
create policy oneul_qna_files_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'oneul-qna' and public.oneul_is_admin());
drop policy if exists oneul_qna_files_admin_delete on storage.objects;
create policy oneul_qna_files_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'oneul-qna' and public.oneul_is_admin());
