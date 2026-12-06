/* 오늘에셋 사이트 설정
   ─ 비어 있는 값은 화면에 나오지 않아요. 확인된 실제 수치만 채워 주세요. */
window.APP_CONFIG = {
  // Supabase (Project Settings > API). 비워 두면 '미리보기 모드'로 동작하고 응답은 저장되지 않아요.
  supabaseUrl: 'https://tytspkgphykuvmuurqqd.supabase.co',
  supabaseKey: 'sb_publishable_wsRieozStJQZSygro2I4pg_G_cvp-fa',

  // 카카오톡 채널 (심사 통과 후 채널 URL 입력, 예: https://pf.kakao.com/_xxxxx)
  kakaoChannelUrl: 'https://pf.kakao.com/_mzIxmX',

  // 화면 하단 티커에 쓰는 실제 수치 (모르면 null)
  plannerCount: 30,          // 오늘에셋 설계사 활동 인원
  noSalesExpRatio: null,     // 영업 경험 없이 시작한 설계사 비율(%) — 4번 '아니요' 화면 문구
  nonFinanceRatio: null,     // 비금융권 출신 비율(%) — 10번 반박 카드

  // 운영 정보 (개인정보처리방침·하단 표기)
  operator: '스키퍼제이 주식회사',
  bizNo: '426-88-02625',
  affiliation: '에즈금융서비스 로드지점',
  privacyOfficer: '정상균',
  contact: 'support@oneulasset.com',               // 문의 연락처 (이메일 또는 카카오톡 채널)
  retention: '수집일로부터 1년'  // 개인정보 보관 기간 — 회사 정책에 맞게 확인
};
