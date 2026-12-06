# oneulasset.com


- `public/` : 실제 사이트 파일 (Cloudflare에 그대로 올라가요)
  - `index.html` 홈, `check.html` 일하는 이유 진단 설문, `admin.html` 신청 관리, `privacy.html` 개인정보처리방침
  - `assets/config.js` : Supabase 연결값, 카카오톡 채널 주소, 실제 수치(설계사 수 등)
- `supabase/migrations/` : 데이터베이스 변경 문구. main에 올라가면 Supabase가 자동으로 실행해요.

수치·문구 원칙: 확인된 실제 수치만 config.js에 넣어요. 비어 있으면 화면에 나오지 않아요.
