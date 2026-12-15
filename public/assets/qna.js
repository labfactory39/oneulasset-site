/* 입장문 페이지: 읽기 진행 막대, 공유, 공개 Q&A(방명록), 관리자 답글 */
(function () {
  var C = window.APP_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var linkify = function (s) { return esc(s).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener nofollow">' + u + '</a>'; }); };
  var KIND = { question: '궁금한 점', request: '자료 요청', cheer: '응원' };
  var BUCKET = 'oneul-qna';
  var PAGE = 20;

  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function when(iso) {
    var d = new Date(iso), now = Date.now(), m = Math.floor((now - d) / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    if (m < 60 * 24) return Math.floor(m / 60) + '시간 전';
    var p = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
    var g = {}; p.forEach(function (x) { g[x.type] = x.value; });
    return g.month + '월 ' + g.day + '일 ' + g.hour + ':' + g.minute;
  }

  /* ── 읽기 막대 · 떠 있는 버튼 · 읽는 시간 ── */
  var body = $('#body'), qa = $('#qa'), bar = $('#bar'), fab = $('#fab');
  var chars = (body.textContent || '').replace(/\s/g, '').length;
  $('#rt').textContent = '읽는 데 약 ' + Math.max(1, Math.round(chars / 500)) + '분';
  function onScroll() {
    var top = body.offsetTop, h = qa.offsetTop - top - innerHeight * 0.5;
    var r = Math.min(1, Math.max(0, (scrollY - top + innerHeight * 0.3) / Math.max(1, h)));
    bar.style.width = (r * 100) + '%';
    var qaTop = qa.getBoundingClientRect().top;
    fab.classList.toggle('off', scrollY < 400 || qaTop < innerHeight);
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  $('#share').onclick = function (e) {
    e.preventDefault();
    var data = { title: document.title, url: location.origin + location.pathname };
    if (navigator.share) { navigator.share(data).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(data.url) : Promise.reject()).then(function () { toast('링크를 복사했어요'); }, function () { toast(data.url); });
  };

  /* ── Supabase ── */
  var sb = (window.supabase && C.supabaseUrl && C.supabaseKey) ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey) : null;
  var items = [], filter = 'all', shown = PAGE, isAdmin = false, drafts = {};

  /* ── 글쓰기 ── */
  var kind = 'question';
  $$('#kinds button').forEach(function (b) {
    b.onclick = function () {
      kind = b.dataset.k;
      $$('#kinds button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('#msg').placeholder = { question: '궁금한 점을 적어 주세요.', request: '보고 싶은 자료를 적어 주세요. (예: 시행사 납입현황, 대출 약정서 등)', cheer: '응원의 한마디를 남겨 주세요.' }[kind];
    };
  });
  try { var savedNick = localStorage.getItem('oneul_qna_nick'); if (savedNick) $('#nick').value = savedNick; } catch (e) {}
  $('#msg').addEventListener('input', function () { $('#cnt').textContent = this.value.length; });

  $('#f').onsubmit = async function (e) {
    e.preventDefault();
    var nick = $('#nick').value.trim(), text = $('#msg').value.trim(), pw = $('#pw').value, err = $('#ferr');
    err.textContent = '';
    if (!nick) { err.textContent = '별명을 적어 주세요.'; $('#nick').focus(); return; }
    if (!text) { err.textContent = '내용을 적어 주세요.'; $('#msg').focus(); return; }
    if (!sb) { err.textContent = '지금은 글을 저장할 수 없어요. 잠시 후 다시 시도해 주세요.'; return; }
    var btn = $('#send'); btn.disabled = true; btn.textContent = '남기는 중…';
    var r = await sb.rpc('oneul_qna_add', { p_nickname: nick, p_kind: kind, p_body: text, p_pw: pw });
    btn.disabled = false; btn.textContent = '남기기';
    if (r.error) { err.textContent = r.error.message || '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'; return; }
    try { localStorage.setItem('oneul_qna_nick', nick); } catch (e2) {}
    $('#msg').value = ''; $('#pw').value = ''; $('#cnt').textContent = '0';
    filter = 'all'; setTab();
    toast('남겨 주셔서 감사합니다. 답글로 답하겠습니다.');
    await load();
    var el = document.getElementById('q-' + r.data); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /* ── 목록 ── */
  async function load() {
    if (!sb) { $('#list').innerHTML = '<p class="empty">목록을 불러오지 못했어요.</p>'; return; }
    var r = isAdmin
      ? await sb.from('oneul_qna').select('id,created_at,nickname,kind,body,answer,answer_files,answered_at,hidden').order('created_at', { ascending: false }).limit(1000)
      : await sb.rpc('oneul_qna_list');
    if (r.error) { $('#list').innerHTML = '<p class="empty">목록을 불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
    items = r.data || [];
    render();
  }

  function pass(q) {
    if (filter === 'done') return !!q.answer;
    if (filter === 'wait') return !q.answer && q.kind !== 'cheer';
    if (filter === 'cheer') return q.kind === 'cheer';
    return true;
  }
  function setTab() { $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.f === filter); }); }
  $$('#tabs button').forEach(function (b) { b.onclick = function () { filter = b.dataset.f; shown = PAGE; setTab(); render(); }; });
  $('#more').onclick = function () { shown += PAGE; render(); };

  function filesHtml(files) {
    if (!files || !files.length) return '';
    return '<div class="files">' + files.map(function (f) {
      var u = esc(f.url), n = esc(f.name || '자료');
      if (/^image\//.test(f.type || '')) return '<a class="img" href="' + u + '" target="_blank" rel="noopener"><img src="' + u + '" alt="' + n + '" loading="lazy"></a>';
      return '<a class="doc" href="' + u + '" target="_blank" rel="noopener">📎 <span>' + n + '</span></a>';
    }).join('') + '</div>';
  }

  function card(q) {
    var h = '<div class="q' + (q.hidden ? ' hid' : '') + '" id="q-' + q.id + '">' +
      '<div class="h"><span class="nick">' + esc(q.nickname) + '</span><span class="k ' + esc(q.kind) + '">' + (KIND[q.kind] || '') + '</span>' +
      (q.hidden ? '<span class="k" style="background:#fee4e2;color:#b42318">숨김</span>' : '') +
      '<span class="d">' + when(q.created_at) + '</span></div>' +
      '<div class="b">' + esc(q.body) + '</div>';
    if (q.answer || (q.answer_files && q.answer_files.length)) {
      h += '<div class="ans"><div class="who">정상균의 답변<span>' + (q.answered_at ? when(q.answered_at) : '') + '</span></div>' +
        (q.answer ? '<div class="txt">' + linkify(q.answer) + '</div>' : '') + filesHtml(q.answer_files) + '</div>';
    } else if (q.kind !== 'cheer') {
      h += '<p class="wait">답변을 준비하고 있어요.</p>';
    }
    if (isAdmin) h += adminHtml(q);
    else h += '<div class="tools"><button data-act="del">삭제</button><button data-act="link">링크 복사</button></div><div class="delbox"></div>';
    return h + '</div>';
  }

  function render() {
    var counts = { all: items.length, done: 0, wait: 0, cheer: 0 };
    items.forEach(function (q) { if (q.answer) counts.done++; else if (q.kind !== 'cheer') counts.wait++; if (q.kind === 'cheer') counts.cheer++; });
    $$('#tabs button').forEach(function (b) { b.querySelector('span').textContent = counts[b.dataset.f] || ''; });
    if (isAdmin) $('#pending').textContent = items.filter(function (q) { return !q.answer && q.kind !== 'cheer' && !q.hidden; }).length;
    var list = items.filter(pass);
    $('#list').innerHTML = list.length ? list.slice(0, shown).map(card).join('')
      : '<p class="empty">' + (items.length ? '해당하는 글이 없어요.' : '아직 남겨진 글이 없어요.<br>첫 질문을 남겨 주세요.') + '</p>';
    $('#more').hidden = list.length <= shown;
    bind();
  }

  /* ── 작성자 삭제 · 링크 복사 ── */
  function bind() {
    $$('#list .q').forEach(function (el) {
      var id = el.id.slice(2), q = items.find(function (x) { return x.id === id; });
      $$('[data-act]', el).forEach(function (b) {
        b.onclick = function () { (ACT[b.dataset.act] || function () {})(q, el, b); };
      });
      if (isAdmin) bindAdmin(q, el);
    });
  }
  var ACT = {
    link: function (q) {
      var u = location.origin + location.pathname + '#q-' + q.id;
      (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast('이 글의 링크를 복사했어요'); }, function () { toast(u); });
    },
    del: function (q, el) {
      var box = $('.delbox', el);
      if (box.innerHTML) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="del"><input type="password" placeholder="글 쓸 때 적은 비밀번호"><button>삭제</button></div>';
      var inp = $('input', box); inp.focus();
      $('button', box).onclick = async function () {
        if (!inp.value) return;
        var r = await sb.rpc('oneul_qna_remove', { p_id: q.id, p_pw: inp.value });
        if (r.error || !r.data) { toast('비밀번호가 맞지 않아요'); return; }
        toast('삭제했어요'); load();
      };
    }
  };

  /* ── 관리자 ── */
  function adminHtml(q) {
    var d = drafts[q.id] || { answer: q.answer || '', files: (q.answer_files || []).slice() };
    drafts[q.id] = d;
    return '<div class="adm"><textarea placeholder="답글을 적어 주세요">' + esc(d.answer) + '</textarea>' +
      '<div class="fl">' + d.files.map(function (f, i) { return '<span>' + esc(f.name) + '<button data-rm="' + i + '" title="빼기">×</button></span>'; }).join('') + '</div>' +
      '<label class="up">＋ 자료 첨부 (사진·PDF)<input type="file" multiple accept="image/*,application/pdf,.xlsx,.xls,.docx,.hwp,.zip"></label>' +
      '<div class="ab"><button class="pri" data-a="save">' + (q.answer ? '답변 수정' : '답변 올리기') + '</button>' +
      '<button data-a="hide">' + (q.hidden ? '다시 보이기' : '숨기기') + '</button>' +
      '<button class="dan" data-a="drop">삭제</button></div><p class="st"></p></div>';
  }

  function bindAdmin(q, el) {
    var d = drafts[q.id], ta = $('.adm textarea', el), st = $('.adm .st', el);
    ta.oninput = function () { d.answer = ta.value; };
    $$('[data-rm]', el).forEach(function (b) { b.onclick = function () { d.files.splice(+b.dataset.rm, 1); render(); }; });
    $('.adm input[type=file]', el).onchange = async function () {
      var fs = Array.prototype.slice.call(this.files || []);
      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        if (f.size > 20 * 1024 * 1024) { toast(f.name + ': 20MB 이하만 올릴 수 있어요'); continue; }
        st.textContent = f.name + ' 올리는 중…';
        var ext = (f.name.match(/\.[A-Za-z0-9]{1,6}$/) || [''])[0].toLowerCase();
        var path = q.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
        var up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (up.error) { st.textContent = '올리지 못했어요: ' + up.error.message; continue; }
        var url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        d.files.push({ name: f.name, url: url, type: f.type || '', path: path });
      }
      st.textContent = '';
      render();
      toast('첨부했어요. ‘답변 올리기’를 눌러야 공개돼요');
    };
    $$('[data-a]', el).forEach(function (b) {
      b.onclick = async function () {
        var a = b.dataset.a, r;
        if (a === 'save') {
          var text = d.answer.trim();
          r = await sb.from('oneul_qna').update({ answer: text || null, answer_files: d.files, answered_at: (text || d.files.length) ? new Date().toISOString() : null }).eq('id', q.id);
        } else if (a === 'hide') {
          r = await sb.from('oneul_qna').update({ hidden: !q.hidden }).eq('id', q.id);
        } else if (a === 'drop') {
          if (!confirm('이 글을 완전히 지울까요? 되돌릴 수 없어요.')) return;
          var paths = (q.answer_files || []).map(function (f) { return f.path; }).filter(Boolean);
          if (paths.length) await sb.storage.from(BUCKET).remove(paths);
          r = await sb.from('oneul_qna').delete().eq('id', q.id);
        }
        if (r && r.error) { st.textContent = '실패: ' + r.error.message; return; }
        delete drafts[q.id];
        toast({ save: '답변을 올렸어요', hide: q.hidden ? '다시 보이게 했어요' : '숨겼어요', drop: '삭제했어요' }[a]);
        load();
      };
    });
  }

  async function checkAdmin() {
    if (!sb) return;
    var s = await sb.auth.getSession();
    if (!s.data || !s.data.session) { isAdmin = false; return; }
    var r = await sb.rpc('oneul_is_admin');
    isAdmin = !r.error && r.data === true;
    $('#adminbar').hidden = !isAdmin;
    if (!isAdmin) { await sb.auth.signOut(); toast('관리자 계정이 아니에요'); }
  }

  var dlg = $('#login');
  function openLogin() { if (!sb) return; if (isAdmin) { toast('이미 관리자 모드예요'); return; } $('#lerr').textContent = ''; dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', ''); }
  $('#adminlink').onclick = function (e) { e.preventDefault(); openLogin(); };
  $('#lf').onsubmit = async function (e) {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    $('#lerr').textContent = '';
    var r = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#lpw').value });
    if (r.error) { $('#lerr').textContent = '이메일 또는 비밀번호를 확인해 주세요.'; return; }
    dlg.close();
    await checkAdmin(); await load();
    if (isAdmin) { location.hash = 'qa'; toast('관리자 모드로 들어왔어요'); }
  };
  $('#logout').onclick = async function () { await sb.auth.signOut(); isAdmin = false; drafts = {}; $('#adminbar').hidden = true; load(); };

  (async function init() {
    await checkAdmin();
    if (/[?&]admin\b/.test(location.search) && !isAdmin) openLogin();
    await load();
    if (/^#q-/.test(location.hash)) { var el = document.querySelector(location.hash); if (el) el.scrollIntoView({ block: 'center' }); }
  })();
})();
