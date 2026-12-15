-- 입장문 Q&A 전체 삭제 (12-15 요청): 댓글·비밀댓글·답글 데이터와 함수, 첨부 보관함까지 지워요.
-- 앞의 두 Q&A 마이그레이션 파일은 기록 일치를 위해 남겨 두고, 여기서 모두 되돌려요.

drop function if exists public.oneul_qna_list();
drop function if exists public.oneul_qna_add(text, text, text, text, boolean);
drop function if exists public.oneul_qna_add(text, text, text, text);
drop function if exists public.oneul_qna_open(uuid, text);
drop function if exists public.oneul_qna_remove(uuid, text);
drop table if exists public.oneul_qna_reply;
drop table if exists public.oneul_qna;

drop policy if exists oneul_qna_files_admin_insert on storage.objects;
drop policy if exists oneul_qna_files_admin_update on storage.objects;
drop policy if exists oneul_qna_files_admin_delete on storage.objects;

-- 첨부 파일과 보관함 삭제 (Supabase가 SQL 직접 삭제를 막으면 대시보드에서 지워야 해요)
do $$
begin
  delete from storage.objects where bucket_id = 'oneul-qna';
  delete from storage.buckets where id = 'oneul-qna';
exception when others then
  raise notice 'oneul-qna 보관함은 Supabase 대시보드 Storage에서 직접 지워 주세요: %', sqlerrm;
end $$;
