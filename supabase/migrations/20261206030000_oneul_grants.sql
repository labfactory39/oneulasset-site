-- 관리자 화면에서 응답 목록을 읽고 상태·메모를 고칠 수 있도록 표 권한을 줘요.
-- 실제로 누가 볼 수 있는지는 RLS 정책(oneul_is_admin)이 막아 줘요.
grant usage on schema public to authenticated;
grant select, update on public.oneul_responses to authenticated;
