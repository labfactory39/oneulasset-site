/* 오늘에셋 '일하는 이유' 진단 설문 */
(function () {
  const C = window.APP_CONFIG || {};
  const sb = (window.supabase && C.supabaseUrl && C.supabaseKey)
    ? supabase.createClient(C.supabaseUrl, C.supabaseKey) : null;
  const app = document.getElementById('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 태그 → 점수: 태그만 있으면 1점, + 하나마다 1점 추가 (A=1, A+=2, A++=3)
  const tg = str => {
    const out = { A: 0, B: 0 };
    (str || '').split('·').map(s => s.trim()).filter(Boolean).forEach(t => {
      const k = t[0]; if (out[k] === undefined) return;
      out[k] += 1 + (t.match(/\+/g) || []).length;
    });
    return out;
  };
  // 받침에 따라 조사 고르기 (을/를, 과/와)
  const josa = (w, a, b) => { const c = (w || '').charCodeAt((w || '').length - 1); return (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28) ? a : b; };
  const o = (t, tag, extra) => Object.assign({ t, tag: tg(tag) }, extra || {});

  const Q = [
    { n: 1, label: '원하는 것', title: '앞으로 일을 통해 가장 얻고 싶은 건 뭔가요?', sub: '지금 가장 원하는 것 하나만 골라주세요.', options: [
      o('돈 걱정 없는 경제적 여유', 'A·B'), o('부모님과 가족을 책임질 수 있는 힘', 'A·B'), o('빠르게 성장하는 커리어', 'A'),
      o('시간을 내 마음대로 쓰는 자유', 'A'), o('사람들에게 인정받는 영향력', 'A')] },
    { n: 2, label: '내가 가진 것', title: '돌아보면 "이건 나도 꽤 잘했다" 싶은 경험이 있나요?', sub: '해당하는 것을 모두 골라주세요. 고른 경험은 진단표에 담아드릴게요.', multi: true, options: [
      o('아르바이트나 일에서 판매·실적이 좋았다', 'A+'), o('친구들이 고민이 있으면 나를 찾아왔다', 'A+'), o('동아리·모임·팀을 이끌었다', 'A+'),
      o('힘든 일을 끝까지 버텨냈다', 'A+'), o('큰 경험은 아니어도 성실함만큼은 자신 있다', ''), o('잘 모르겠어요', '', { s: '괜찮아요, 다음으로 넘어가요', only: true })] },
    { n: 3, label: '관계 자산', title: '내 이야기를 믿고 들어줄 사람이 주변에 몇 명쯤 있나요?', sub: '가족, 친구, 동료를 모두 떠올려 보세요.', options: [
      o('10명 미만', ''), o('10~30명', 'A+'), o('30~100명', 'A++'), o('100명 이상', 'A++')] },
    { n: 4, label: '경험', title: '판매·상담·고객 응대 일을 해본 적이 있나요?', sub: '아르바이트도 괜찮아요.', options: [
      o('네, 있어요', ''), o('아니요, 처음이에요', '', { skip5: true })] },
    { n: 5, label: '경험', title: '그 일에서 어떤 위치였나요?', sub: '가장 오래 한 일을 기준으로 골라주세요.', options: [
      o('아르바이트·단기', 'A'), o('정규직 영업사원', 'A+'), o('팀장·관리자', 'A++'), o('내 가게·사업 운영', 'A++·B')] },
    { n: 6, label: '내 돈', title: '내 돈(보험·저축·대출)은 지금 어떻게 관리하고 있나요?', sub: '솔직하게 골라주세요. 정답은 없어요.', options: [
      o('직접 꼼꼼히 관리하고 있어요', ''), o('부모님이 대신 관리해 주세요', 'B'), o('그때그때 대충 하고 있어요', 'B'), o('사실 잘 몰라요', 'B+')] },
    { n: 7, label: '내 돈', title: '내 돈 문제에서 지금 가장 신경 쓰이는 건 뭔가요?', sub: '하나만 골라주세요.', options: [
      o('매달 나가는 보험료가 부담돼요', 'B+'), o('대출·카드값이 줄지 않아요', 'B+'), o('부모님 노후가 걱정돼요', 'A+·B'),
      o('내 집 마련이 막막해요', 'B'), o('특별히 없어요', '')] },
    { n: 8, label: '실행 자원', title: '새로운 일에 지금 바로 쓸 수 있는 시간은 일주일에 얼마나 되나요?', sub: '', options: [
      o('주 10시간 미만', '', { s: '지금 일과 병행' }), o('주 10~30시간', 'A'), o('주 30시간 이상', 'A++', { s: '전업으로 가능해요' })] },
    { n: 9, label: '첫 고객층', title: '어떤 사람들과라면 돈 이야기를 편하게 나눌 수 있나요?', sub: '해당하는 것을 모두 골라주세요.', multi: true, options: [
      o('가족·친척', 'A'), o('오래된 친구', 'A'), o('직장·학교 동료', 'A'), o('온라인·SNS에서 만난 사람', 'A'), o('아직은 누구와도 어려워요', '', { only: true })] },
    { n: 10, label: '걸리는 것', title: '그런데, 이 일을 떠올리면 가장 걸리는 건 뭔가요?', sub: '가장 걸리는 것 하나만 골라주세요.', options: [
      o('아는 사람에게 영업하는 게 부담돼요', ''), o('수입이 들쭉날쭉할까 봐 걱정돼요', ''), o('금융 지식이 하나도 없어요', ''),
      o('그만두는 사람이 많다던데요', ''), o('가족이 반대할 것 같아요', ''), o('지금 하는 일을 그만둘 수 없어요', ''), o('보험 영업이라는 이미지가 신경 쓰여요', '')] },
    { n: 11, label: '마지막', title: '이 정도라면 한번 이야기 들어볼 만한가요?', sub: '', options: [
      o('네, 직접 설명을 들어보고 싶어요', '', { type: 'A', s: '채용 설명회·1:1 커피챗 예약' }),
      o('일보다 먼저 내 돈 점검부터 받아볼래요', '', { type: 'B', s: '무료 재무 점검 예약' }),
      o('아직은 결과만 볼게요', '', { type: 'C', s: '진단표만 받기' })] }
  ];

  // 10번 반박별 맞춤 답변 카드 (확인된 사실만)
  const CARDS = [
    '지인에게 상품을 권하는 일이 아니라, 지인의 돈 문제를 계산해 주는 일부터 시작해요. 첫 3개월은 선배와 함께 상담해요.',
    '입사 후 정착지원비 300만원 제도가 있어요. 지급 조건과 1년 차 설계사의 실제 월 소득 분포는 설명회에서 숨기지 않고 보여드려요.',
    (C.nonFinanceRatio ? `지금 설계사의 ${C.nonFinanceRatio}%가 비금융권 출신이에요. ` : '') + '지점·연수원·본부 교육으로 한 달 동안, 자격시험부터 상담 실습까지 가르쳐요.',
    '맞아요, 쉬운 일은 아니에요. 그래서 1년 정착률과 남는 사람의 공통점을 숨기지 않고 보여드려요.',
    '가족과 함께 오는 설명회가 있어요. 회사 구조와 소득 구조를 가족이 직접 듣고 판단할 수 있어요.',
    '바로 그만두지 않아도 돼요. 퇴근 후 설명회와 주말 교육으로 먼저 확인해 보세요.',
    '한 회사 상품만 파는 게 아니라, 여러 보험사 상품을 비교해 고객에게 맞는 걸 고르는 일이에요.'
  ];

  const state = { step: 'start', i: 0, ans: {}, consent: false, marketing: false, contact: {}, result: null };
  const params = new URLSearchParams(location.search);
  const source = (params.get('utm') || params.get('src') || params.get('utm_source') || document.referrer.replace(/^https?:\/\//, '').split('/')[0] || 'direct').slice(0, 60);

  const flow = () => Q.filter(q => !(q.n === 5 && state.ans[4] === 1));
  const cur = () => flow()[state.i];

  function score() {
    let A = 0, B = 0;
    Q.forEach(q => {
      const a = state.ans[q.n]; if (a == null) return;
      if (q.n === 5 && state.ans[4] === 1) return;
      (Array.isArray(a) ? a : [a]).forEach(k => { A += q.options[k].tag.A; B += q.options[k].tag.B; });
    });
    return { A, B };
  }
  const pick = n => { const a = state.ans[n]; const q = Q[n - 1]; if (a == null) return ''; return Array.isArray(a) ? a.map(k => q.options[k].t) : q.options[a].t; };

  // ── 화면들 ───────────────────────────
  function renderStart() {
    app.innerHTML = `
      <div class="card start">
        <p class="kicker">오늘에셋 기초 진단</p>
        <h1>나의 '일하는 이유' 진단<br><span>3분이면 끝나요</span></h1>
        <p class="lead">11개 질문에 답하면, 지금 내 상황에서 돈과 일을 어떻게 설계하면 좋을지 <b>기초 진단표</b>를 보내드려요.</p>
        <div class="notice">이 설문은 오늘에셋이 운영합니다. 응답 내용에 따라 오늘에셋 영업직(재무설계사) 채용 안내, 또는 무료 재무 점검 상담 안내를 연락드릴 수 있어요. 원하지 않는 안내는 결과 화면에서 언제든 끌 수 있어요.</div>
        <label class="agree"><input type="checkbox" id="c1"> <span><b>[필수]</b> 개인정보 수집·이용에 동의합니다</span></label>
        <details class="terms"><summary>내용 보기</summary>
          <ul>
            <li>수집 항목: 이름, 연락처, 나이대, 설문 응답</li>
            <li>이용 목적: 진단표 발송, 채용 안내, 재무 상담 안내</li>
            <li>보관 기간: ${esc(C.retention || '수집일로부터 1년')} 후 파기</li>
            <li>동의를 거부할 수 있으며, 거부하면 진단표를 받을 수 없어요.</li>
          </ul>
          <a href="privacy.html" target="_blank">개인정보처리방침 전문</a>
        </details>
        <label class="agree"><input type="checkbox" id="c2"> <span><b>[선택]</b> 마케팅 정보 수신에 동의합니다 <small>(보험·금융 상품 관련 안내)</small></span></label>
        <button class="btn btn-primary wide" id="go" disabled>진단 시작하기</button>
      </div>`;
    const c1 = app.querySelector('#c1'), go = app.querySelector('#go');
    c1.onchange = () => { go.disabled = !c1.checked; };
    go.onclick = () => { state.consent = true; state.marketing = app.querySelector('#c2').checked; state.step = 'q'; state.i = 0; render(); };
  }

  function renderQ() {
    const q = cur(), list = flow(), total = list.length;
    const sel = state.ans[q.n];
    const isSel = k => q.multi ? (sel || []).includes(k) : sel === k;
    let note = '';
    if (q.n === 4 && sel === 1 && C.noSalesExpRatio) note = `<div class="hint">오늘에셋 설계사의 ${esc(C.noSalesExpRatio)}%가 영업 경험 없이 시작했어요.</div>`;
    let card = '';
    if (q.n === 11 && state.ans[10] != null) card = `<div class="answer"><p class="a-q">"${esc(Q[9].options[state.ans[10]].t)}"</p><p>${esc(CARDS[state.ans[10]])}</p></div>`;
    const ok = q.multi ? (sel || []).length > 0 : sel != null;
    app.innerHTML = `
      <div class="card">
        <div class="qhead"><span class="brand-mini">오늘<b>에셋</b></span><span class="count">질문 ${state.i + 1} / ${total}</span></div>
        <div class="bar">${list.map((_, k) => `<i class="${k <= state.i ? 'on' : ''}"></i>`).join('')}</div>
        ${card}
        <p class="qlabel">${esc(q.label)}</p>
        <h2>${esc(q.title)}</h2>
        ${q.sub ? `<p class="qsub">${esc(q.sub)}</p>` : ''}
        <div class="opts" role="${q.multi ? 'group' : 'radiogroup'}">
          ${q.options.map((op, k) => `<button type="button" class="opt ${isSel(k) ? 'sel' : ''}" data-k="${k}" role="${q.multi ? 'checkbox' : 'radio'}" aria-checked="${isSel(k)}">
            <span class="mark ${q.multi ? 'sq' : ''}"></span><span><b>${esc(op.t)}</b>${op.s ? `<small>${esc(op.s)}</small>` : ''}</span></button>`).join('')}
        </div>
        ${note}
        <div class="navrow">
          <button class="btn btn-ghost" id="prev">이전</button>
          <button class="btn btn-dark" id="next" ${ok ? '' : 'disabled'}>${q.n === 11 ? '진단표 받으러 가기' : '다음'}</button>
        </div>
        <p class="must">설문을 끝까지 완료하셔야 기초 진단표를 받으실 수 있어요.</p>
      </div>`;
    app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const k = +b.dataset.k;
      if (q.multi) {
        let a = (state.ans[q.n] || []).slice();
        if (q.options[k].only) a = a.includes(k) ? [] : [k];
        else { a = a.filter(x => !q.options[x].only); a = a.includes(k) ? a.filter(x => x !== k) : a.concat(k); }
        state.ans[q.n] = a;
      } else state.ans[q.n] = k;
      if (q.n === 4 && state.ans[4] === 1) delete state.ans[5];
      renderQ();
    });
    app.querySelector('#prev').onclick = () => { if (state.i === 0) { state.step = 'start'; } else state.i--; render(); };
    app.querySelector('#next').onclick = () => {
      if (state.i < total - 1) { state.i++; render(); } else { state.step = 'contact'; render(); }
    };
  }

  function renderContact() {
    const t = Q[10].options[state.ans[11]].type;
    const msg = { A: '설문 응답을 바탕으로 커피챗 일정을 안내해 드려요.', B: '설문 응답을 바탕으로 무료 재무 점검 일정을 안내해 드려요.', C: '진단표는 신청 후 바로 확인하실 수 있어요.' }[t];
    const c = state.contact;
    app.innerHTML = `
      <div class="card">
        <div class="qhead"><span class="brand-mini">오늘<b>에셋</b></span><span class="count">신청하기</span></div>
        <div class="bar">${flow().map(() => '<i class="on"></i>').join('')}</div>
        <p class="qlabel">신청하기</p>
        <h2>기초 진단표를 받을 정보를 알려주세요</h2>
        <p class="qsub">${esc(msg)}</p>
        <label class="field">이름<input id="nm" autocomplete="name" maxlength="20" value="${esc(c.name || '')}" placeholder="이름을 입력해 주세요"></label>
        <label class="field">휴대전화 번호<input id="ph" inputmode="numeric" autocomplete="tel" maxlength="16" value="${esc(c.phone || '')}" placeholder="숫자만 입력 (예: 01012345678)"></label>
        <label class="field">나이대<select id="ag">${['', '20대', '30대', '40대', '50대', '60대 이상'].map(v => `<option value="${v}" ${c.age === v ? 'selected' : ''}>${v || '선택해 주세요'}</option>`).join('')}</select></label>
        <p class="err" id="err" aria-live="polite"></p>
        <div class="navrow">
          <button class="btn btn-ghost" id="prev">이전</button>
          <button class="btn btn-primary" id="send">신청하고 진단표 보기</button>
        </div>
      </div>`;
    app.querySelector('#prev').onclick = () => { state.step = 'q'; state.i = flow().length - 1; render(); };
    app.querySelector('#send').onclick = submit;
  }

  async function submit() {
    const name = app.querySelector('#nm').value.trim();
    const phone = app.querySelector('#ph').value.replace(/\D/g, '').replace(/^82(?=1)/, '0'); // 자동완성 +82 10… 형식도 받아요
    const age = app.querySelector('#ag').value;
    state.contact = { name, phone, age };
    const err = app.querySelector('#err');
    if (!name) return err.textContent = '이름을 입력해 주세요.';
    if (!/^01[016789]\d{7,8}$/.test(phone)) return err.textContent = '휴대전화 번호를 확인해 주세요.';
    if (!age) return err.textContent = '나이대를 선택해 주세요.';
    const btn = app.querySelector('#send'); btn.disabled = true; btn.textContent = '진단표 만드는 중…';
    const sc = score();
    const type = Q[10].options[state.ans[11]].type;
    const answers = {}; Q.forEach(q => { if (state.ans[q.n] != null && !(q.n === 5 && state.ans[4] === 1)) answers[q.n] = pick(q.n); });
    const token = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    const prefs = { recruit: type !== 'C', consult: type !== 'C' };
    state.result = { type, sc, token, id: null, prefs, saved: false };
    if (sb) {
      const { data, error } = await sb.rpc('oneul_submit', { p: {
        token, name, phone, age_band: age, answers, type, score_a: sc.A, score_b: sc.B,
        q1: pick(1), q7: pick(7), q10: pick(10), q11: pick(11), recruit_ok: prefs.recruit, consult_ok: prefs.consult,
        marketing_ok: state.marketing, source } });
      if (error) { btn.disabled = false; btn.textContent = '신청하고 진단표 보기'; return err.textContent = '저장 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'; }
      state.result.id = data; state.result.saved = true;
    }
    state.step = 'result'; render();
  }

  function renderResult() {
    const r = state.result, t = r.type;
    const q1 = pick(1), q7 = pick(7), q10 = pick(10);
    const q7txt = q7 && q7 !== '특별히 없어요' ? q7 : '';
    const title = {
      A: `당신이 원하는 '${q1}'${josa(q1, '을', '를')} 위한 일하는 방식 설계`,
      B: q7txt ? `'${q7txt}' 해결을 위한 기초 재무 점검표` : '내 돈의 흐름을 한 장에 정리하는 기초 재무 점검표',
      C: q7txt ? `'${q1}'${josa(q1, '과', '와')} 지금의 걱정 사이, 나의 위치` : `'${q1}'${josa(q1, '을', '를')} 향한 지금 나의 위치`
    }[t];
    const strengths = (pick(2) || []).filter(s => s !== '잘 모르겠어요');
    const talk = (pick(9) || []).filter(s => s !== '아직은 누구와도 어려워요');
    const next = {
      A: '48시간 안에 커피챗 일정을 안내해 드릴게요. 설문에 답한 내용(원하는 것, 걱정, 걸리는 것)을 먼저 여쭤보는 것으로 시작해요.',
      B: '무료 재무 점검 일정을 안내해 드릴게요. 지금 가진 보험·저축·대출을 한 장에 정리하는 데서 시작해요. 해지나 새 가입을 권하는 자리가 아니에요.',
      C: '이 화면을 저장해 두세요. 결과를 다시 받고 싶을 때는 언제든 진단을 다시 할 수 있어요.'
    }[t];
    const rows = [];
    rows.push(sec('01', '내가 원하는 것', `<p class="big">${esc(q1)}</p><p>앞으로의 모든 선택은 이 하나를 기준으로 보면 단순해져요.</p>`));
    if (t !== 'B') {
      const have = [];
      if (strengths.length) have.push(`<li><b>잘해 온 것</b> ${esc(strengths.join(', '))}</li>`);
      if (pick(3)) have.push(`<li><b>나를 믿어 주는 사람</b> ${esc(pick(3))}</li>`);
      if (pick(8)) have.push(`<li><b>쓸 수 있는 시간</b> ${esc(pick(8))}</li>`);
      if (talk.length) have.push(`<li><b>돈 이야기를 나눌 수 있는 사람</b> ${esc(talk.join(', '))}</li>`);
      rows.push(sec('02', '내가 이미 가진 것', have.length ? `<ul class="have">${have.join('')}</ul><p>시작할 재료는 이미 있어요. 필요한 건 재료를 쓰는 순서예요.</p>` : '<p>아직 내세울 게 없다고 느껴도 괜찮아요. 모두가 처음에는 그랬어요.</p>'));
    } else {
      rows.push(sec('02', '지금 내 돈의 상태', `<ul class="have"><li><b>관리 방식</b> ${esc(pick(6))}</li><li><b>가장 신경 쓰이는 것</b> ${esc(q7)}</li></ul><p>점검의 첫걸음은 들어오고 나가는 돈을 한 장에 적어 보는 거예요.</p>`));
    }
    rows.push(sec('03', '숫자로 보는 인생', `<p>한국인은 평균 <b>28세</b>에 버는 돈이 쓰는 돈보다 많아지고, <b>61세</b>부터 다시 쓰는 돈이 더 많아져요. 흑자로 사는 기간은 약 33년이에요.</p><p class="src">출처: 국가데이터처, 2024년 국민이전계정 (1인당 생애주기적자)</p>`));
    if (t !== 'B' && q10) rows.push(sec('04', '가장 걸리는 것', `<p class="big">"${esc(q10)}"</p><p>${esc(CARDS[state.ans[10]])}</p>`));
    rows.push(sec(t !== 'B' && q10 ? '05' : '04', '다음 단계', `<p>${esc(next)}</p>`));

    app.innerHTML = `
      <div class="card report" id="report">
        <div class="qhead"><span class="brand-mini">오늘<b>에셋</b></span><span class="count">기초 진단표</span></div>
        <p class="kicker">설문응답 기반 · 기초 진단표</p>
        <h1 class="rtitle">${esc(title)}</h1>
        <p class="who">${esc(state.contact.name)}님의 답변을 바탕으로 정리했어요.</p>
        ${rows.join('')}
        ${!r.saved ? '<p class="preview">미리보기 모드: 응답이 저장되지 않았어요. (Supabase 연결 전)</p>' : ''}
        <div class="prefs no-print">
          <p class="ptitle">받고 싶은 안내만 켜 두세요</p>
          <label class="tg"><input type="checkbox" id="pr" ${r.prefs.recruit ? 'checked' : ''}> 오늘에셋 채용 안내</label>
          <label class="tg"><input type="checkbox" id="pc" ${r.prefs.consult ? 'checked' : ''}> 무료 재무 상담 안내</label>
          <p class="psave" id="ps" aria-live="polite"></p>
        </div>
        <div class="actions no-print">
          ${C.kakaoChannelUrl ? `<a class="btn btn-kakao wide" href="${esc(C.kakaoChannelUrl)}" target="_blank" rel="noopener">카카오톡 채널 추가하고 PDF 받기</a>` : ''}
          <button class="btn btn-ghost wide" id="print">진단표 저장하기 (PDF)</button>
          <a class="btn btn-ghost wide" href="./">오늘에셋 알아보기</a>
        </div>
      </div>`;
    const savePrefs = async () => {
      r.prefs = { recruit: app.querySelector('#pr').checked, consult: app.querySelector('#pc').checked };
      const ps = app.querySelector('#ps');
      if (!sb || !r.id) { ps.textContent = '설정이 반영됐어요.'; return; }
      const { error } = await sb.rpc('oneul_set_prefs', { p_id: r.id, p_token: r.token, p_recruit: r.prefs.recruit, p_consult: r.prefs.consult });
      ps.textContent = error ? '저장하지 못했어요. 다시 시도해 주세요.' : '설정이 저장됐어요.';
    };
    app.querySelector('#pr').onchange = savePrefs;
    app.querySelector('#pc').onchange = savePrefs;
    app.querySelector('#print').onclick = () => window.print();
    window.scrollTo(0, 0);
  }
  const sec = (n, h, body) => `<section class="rsec"><h3><span>${n}</span>${esc(h)}</h3>${body}</section>`;

  function render() {
    if (state.step === 'start') renderStart();
    else if (state.step === 'q') renderQ();
    else if (state.step === 'contact') renderContact();
    else renderResult();
    if (state.step !== 'result') document.getElementById('app').scrollIntoView({ block: 'start' });
  }

  // 하단 티커: 실제 수치만
  async function ticker() {
    const items = [];
    if (sb) { const { data } = await sb.rpc('oneul_stats'); if (data && data.month_count > 0) items.push(`이번 달 진단 완료 ${Number(data.month_count).toLocaleString()}명`); }
    if (C.plannerCount) items.push(`오늘에셋 설계사 ${C.plannerCount}명 활동 중`);
    const el = document.getElementById('ticker');
    if (items.length) { el.textContent = items.join('   ·   '); el.hidden = false; }
  }

  render(); ticker();
})();
