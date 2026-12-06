-- 신청 관리 화면 관리자 등록
insert into public.oneul_admins (email) values ('support@oneulasset.com') on conflict do nothing;
