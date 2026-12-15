-- 입장문 Q&A 2단계: 비밀댓글 + 관리자 답글(댓글의 댓글) 여러 개 + 녹음·사진 첨부

-- 1) 비밀댓글 표시
alter table public.oneul_qna add column if not exists secret boolean not null default false;
grant select (secret) on public.oneul_qna to authenticated;

-- 2) 관리자 답글 표 (한 댓글에 여러 개)
create table if not exists public.oneul_qna_reply (
  id uuid primary key default gen_random_uuid(),
  qna_id uuid not null references public.oneul_qna(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  body text check (body is null or char_length(body) <= 5000),
  files jsonb not null default '[]'::jsonb,          -- [{name, url, type, path}]
  constraint oneul_qna_reply_not_empty check (body is not null or jsonb_array_length(files) > 0)
);
create index if not exists oneul_qna_reply_qna_idx on public.oneul_qna_reply (qna_id, created_at);
comment on table public.oneul_qna_reply is '입장문 Q&A 관리자 답글';

alter table public.oneul_qna_reply enable row level security;
drop policy if exists oneul_qna_reply_admin_all on public.oneul_qna_reply;
create policy oneul_qna_reply_admin_all on public.oneul_qna_reply for all to authenticated
  using (oneul_is_admin()) with check (oneul_is_admin());
revoke all on public.oneul_qna_reply from anon, authenticated;
grant select, insert, update, delete on public.oneul_qna_reply to authenticated;

-- 예전 방식(댓글 1개에 답변 1개)으로 달린 답변을 새 답글 표로 옮겨요
insert into public.oneul_qna_reply (qna_id, created_at, body, files)
select q.id, coalesce(q.answered_at, now()), q.answer, q.answer_files
from public.oneul_qna q
where (q.answer is not null or jsonb_array_length(q.answer_files) > 0)
  and not exists (select 1 from public.oneul_qna_reply r where r.qna_id = q.id);

-- 3) 공개 목록: 비밀댓글은 내용과 답글을 빼고 보내요
drop function if exists public.oneul_qna_list();
create function public.oneul_qna_list()
returns table (id uuid, created_at timestamptz, nickname text, kind text, secret boolean,
               body text, replies jsonb, reply_count int)
language sql stable security definer set search_path = public as $$
  select q.id, q.created_at, q.nickname, q.kind, q.secret,
         case when q.secret then null else q.body end,
         case when q.secret then '[]'::jsonb else coalesce((
           select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'updated_at', r.updated_at,
                                               'body', r.body, 'files', r.files) order by r.created_at)
           from oneul_qna_reply r where r.qna_id = q.id), '[]'::jsonb) end,
         (select count(*)::int from oneul_qna_reply r where r.qna_id = q.id)
  from oneul_qna q where not q.hidden order by q.created_at desc limit 500;
$$;

-- 4) 글 남기기 (비밀댓글은 비밀번호 4자 이상 필수)
drop function if exists public.oneul_qna_add(text, text, text, text);
create or replace function public.oneul_qna_add(p_nickname text, p_kind text, p_body text, p_pw text, p_secret boolean default false)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_hdr json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := coalesce(v_hdr->>'cf-connecting-ip', split_part(coalesce(v_hdr->>'x-forwarded-for', ''), ',', 1), '');
  v_ip_hash text := encode(extensions.digest('oneul-qna:' || v_ip, 'sha256'), 'hex');
  v_nick text := btrim(coalesce(p_nickname, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_secret boolean := coalesce(p_secret, false);
begin
  if char_length(v_nick) < 1 or char_length(v_nick) > 20 then raise exception '별명은 1~20자로 적어 주세요'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then raise exception '내용은 1~1000자로 적어 주세요'; end if;
  if p_kind not in ('question','request','cheer') then raise exception '글 종류가 올바르지 않아요'; end if;
  if v_secret and char_length(coalesce(p_pw, '')) < 4 then raise exception '비밀댓글은 비밀번호를 4자 이상 적어 주세요'; end if;
  if (select count(*) from oneul_qna where ip_hash = v_ip_hash and created_at > now() - interval '10 minutes') >= 3 then
    raise exception '잠시 후 다시 남겨 주세요 (10분에 3개까지)';
  end if;
  if (select count(*) from oneul_qna where created_at > now() - interval '1 hour') >= 120 then
    raise exception '지금 글이 많이 몰려 잠시 막아 두었어요. 조금 뒤에 다시 남겨 주세요';
  end if;
  insert into oneul_qna (nickname, kind, body, pw_hash, ip_hash, secret)
  values (v_nick, p_kind, v_body,
          case when coalesce(p_pw, '') <> '' then extensions.crypt(p_pw, extensions.gen_salt('bf')) end,
          v_ip_hash, v_secret)
  returning id into v_id;
  return v_id;
end $$;

-- 5) 비밀댓글 열어 보기 (작성자 비밀번호가 맞을 때만 내용과 답글을 돌려줘요)
create or replace function public.oneul_qna_open(p_id uuid, p_pw text)
returns table (body text, replies jsonb)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  select pw_hash into v_hash from oneul_qna where id = p_id and not hidden;
  if v_hash is null or coalesce(p_pw, '') = '' or extensions.crypt(p_pw, v_hash) <> v_hash then return; end if;
  return query
    select q.body, coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'updated_at', r.updated_at,
                                          'body', r.body, 'files', r.files) order by r.created_at)
      from oneul_qna_reply r where r.qna_id = q.id), '[]'::jsonb)
    from oneul_qna q where q.id = p_id;
end $$;

-- 6) 작성자 삭제: 답글이 달린 글은 숨김, 아니면 삭제
create or replace function public.oneul_qna_remove(p_id uuid, p_pw text)
returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  select pw_hash into v_hash from oneul_qna where id = p_id;
  if v_hash is null or coalesce(p_pw, '') = '' or extensions.crypt(p_pw, v_hash) <> v_hash then return false; end if;
  if exists (select 1 from oneul_qna_reply where qna_id = p_id) then update oneul_qna set hidden = true where id = p_id;
  else delete from oneul_qna where id = p_id; end if;
  return true;
end $$;

revoke all on function public.oneul_qna_list() from public;
revoke all on function public.oneul_qna_add(text, text, text, text, boolean) from public;
revoke all on function public.oneul_qna_open(uuid, text) from public;
grant execute on function public.oneul_qna_list() to anon, authenticated;
grant execute on function public.oneul_qna_add(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.oneul_qna_open(uuid, text) to anon, authenticated;

-- 7) 녹음·영상 첨부를 위해 파일 한 개 한도를 50MB로
update storage.buckets set file_size_limit = 52428800 where id = 'oneul-qna';
