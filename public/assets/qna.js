/* 입장문 페이지: 읽기 막대, 공유, 댓글·비밀댓글, 관리자 답글(댓글의 댓글)과 자료 첨부 */
(function () {
  var C = window.APP_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var linkify = function (s) { return esc(s).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener nofollow">' + u + '</a>'; }); };
  var KIND = { question: '궁금한 점', request: '자료 요청', cheer: '응원' };
  var BUCKET = 'oneul-qna', PAGE = 20, MAX_MB = 50;
  var AUDIO = /\.(m4a|mp3|wav|aac|ogg|oga|amr|3gp|caf|webm)$/i, VIDEO = /\.(mp4|mov|m4v)$/i, IMG = /\.(jpe?g|png|gif|webp|heic)$/i;

  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2400); }
  function copy(u, msg) { (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast(msg); }, function () { toast(u); }); }
  function when(iso) {
    var d = new Date(iso), m = Math.floor((Date.now() - d) / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    if (m < 60 * 24) return Math.floor(m / 60) + '시간 전';
    var g = {}; new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).forEach(function (x) { g[x.type] = x.value; });
    return g.month + '월 ' + g.day + '일 ' + g.hour + ':' + g.minute;
  }
  function uid() { return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
  function ftype(f) {
    var t = f.type || '', n = f.name || '';
    if (/^image\//.test(t) || IMG.test(n)) return 'img';
    if (/^audio\//.test(t) || AUDIO.test(n)) return 'audio';
    if (/^video\//.test(t) || VIDEO.test(n)) return 'video';
    return 'doc';
  }

  /* ── 읽기 막대 · 떠 있는 버튼 · 읽는 시간 · 공유 ── */
  var article = $('#body'), qa = $('#qa'), bar = $('#bar'), fab = $('#fab');
  $('#rt').textContent = '읽는 데 약 ' + Math.max(1, Math.round((article.textContent || '').replace(/\s/g, '').length / 500)) + '분';
  function onScroll() {
    var top = article.offsetTop, h = qa.offsetTop - top - innerHeight * 0.5;
    bar.style.width = (Math.min(1, Math.max(0, (scrollY - top + innerHeight * 0.3) / Math.max(1, h))) * 100) + '%';
    fab.classList.toggle('off', scrollY < 400 || qa.getBoundingClientRect().top < innerHeight);
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $('#share').onclick = function (e) {
    e.preventDefault();
    var data = { title: document.title, url: location.origin + location.pathname };
    if (navigator.share) navigator.share(data).catch(function () {}); else copy(data.url, '링크를 복사했어요');
  };

  /* ── 상태 ── */
  var sb = (window.supabase && C.supabaseUrl && C.supabaseKey) ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey) : null;
  var items = [], filter = 'all', shown = PAGE, isAdmin = false;
  var opened = {};    // 비밀번호로 연 비밀댓글: id → {body, replies, pw}
  var drafts = {};    // 관리자 작성 중: 'new:<댓글id>' 또는 'edit:<답글id>' → {body, files}
  var editing = {};   // 수정 중인 답글 id

  /* ── 글쓰기 ── */
  var kind = 'question';
  var PH = { question: '궁금한 점을 적어 주세요.', request: '확인하고 싶은 자료를 적어 주세요. (예: 시행사 납입현황, 대출 약정서 등)', cheer: '응원의 한마디를 남겨 주세요.' };
  $$('#kinds button').forEach(function (b) {
    b.onclick = function () { kind = b.dataset.k; $$('#kinds button').forEach(function (x) { x.classList.toggle('on', x === b); }); $('#msg').placeholder = PH[kind]; };
  });
  function syncSecret() { $('#pw').placeholder = $('#secret').checked ? '비밀번호(필수, 4자 이상)' : '비밀번호(선택)'; }
  $('#secret').onchange = syncSecret;
  try { var savedNick = localStorage.getItem('oneul_qna_nick'); if (savedNick) $('#nick').value = savedNick; } catch (e) {}
  $('#msg').addEventListener('input', function () { $('#cnt').textContent = this.value.length; });

  $('#f').onsubmit = async function (e) {
    e.preventDefault();
    var nick = $('#nick').value.trim(), text = $('#msg').value.trim(), pw = $('#pw').value, secret = $('#secret').checked, err = $('#ferr');
    err.textContent = '';
    if (!nick) { err.textContent = '별명을 적어 주세요.'; $('#nick').focus(); return; }
    if (secret && pw.length < 4) { err.textContent = '비밀댓글은 비밀번호를 4자 이상 적어 주세요. 나중에 답글을 볼 때 필요해요.'; $('#pw').focus(); return; }
    if (!text) { err.textContent = '내용을 적어 주세요.'; $('#msg').focus(); return; }
    if (!sb) { err.textContent = '지금은 글을 저장할 수 없어요. 잠시 후 다시 시도해 주세요.'; return; }
    var btn = $('#send'); btn.disabled = true; btn.textContent = '남기는 중…';
    var r = await sb.rpc('oneul_qna_add', { p_nickname: nick, p_kind: kind, p_body: text, p_pw: pw, p_secret: secret });
    btn.disabled = false; btn.textContent = '남기기';
    if (r.error) { err.textContent = r.error.message || '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'; return; }
    try { localStorage.setItem('oneul_qna_nick', nick); } catch (e2) {}
    if (secret) opened[r.data] = { body: text, replies: [], pw: pw };
    $('#msg').value = ''; $('#pw').value = ''; $('#cnt').textContent = '0'; $('#secret').checked = false; syncSecret();
    filter = 'all'; setTab();
    toast(secret ? '비밀댓글을 남겼어요. 비밀번호를 꼭 기억해 주세요.' : '남겨 주셔서 감사합니다. 답글로 답하겠습니다.');
    await load();
    var el = document.getElementById('q-' + r.data); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /* ── 목록 ── */
  async function load() {
    if (!sb) { $('#list').innerHTML = '<p class="empty">목록을 불러오지 못했어요.</p>'; return; }
    var r;
    if (isAdmin) {
      r = await sb.from('oneul_qna').select('id,created_at,nickname,kind,secret,body,hidden,oneul_qna_reply(id,created_at,updated_at,body,files)').order('created_at', { ascending: false }).limit(1000);
      if (!r.error) r.data = (r.data || []).map(function (q) {
        q.replies = (q.oneul_qna_reply || []).sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; });
        q.reply_count = q.replies.length; delete q.oneul_qna_reply; return q;
      });
    } else {
      r = await sb.rpc('oneul_qna_list');
    }
    if (r.error) { $('#list').innerHTML = '<p class="empty">목록을 불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
    items = r.data || [];
    // 이미 연 비밀댓글은 새 답글을 다시 받아 와요
    for (var id in opened) {
      if (!items.some(function (q) { return q.id === id; })) { delete opened[id]; continue; }
      if (!isAdmin) {
        var o = await sb.rpc('oneul_qna_open', { p_id: id, p_pw: opened[id].pw });
        if (o.data && o.data[0]) { opened[id].body = o.data[0].body; opened[id].replies = o.data[0].replies || []; }
      }
    }
    render();
  }
  function pass(q) {
    if (filter === 'done') return q.reply_count > 0;
    if (filter === 'wait') return !q.reply_count && q.kind !== 'cheer';
    if (filter === 'cheer') return q.kind === 'cheer';
    return true;
  }
  function setTab() { $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.f === filter); }); }
  $$('#tabs button').forEach(function (b) { b.onclick = function () { filter = b.dataset.f; shown = PAGE; setTab(); render(); }; });
  $('#more').onclick = function () { shown += PAGE; render(); };

  function filesHtml(files) {
    if (!files || !files.length) return '';
    return '<div class="files">' + files.map(function (f) {
      var u = esc(f.url), n = esc(f.name || '자료'), t = ftype(f);
      if (t === 'img') return '<a class="img" href="' + u + '" target="_blank" rel="noopener"><img src="' + u + '" alt="' + n + '" loading="lazy"></a>';
      if (t === 'audio') return '<div class="media"><span>🎙 ' + n + '</span><audio controls preload="metadata" src="' + u + '"></audio></div>';
      if (t === 'video') return '<div class="media"><span>🎬 ' + n + '</span><video controls playsinline preload="metadata" src="' + u + '"></video></div>';
      return '<a class="doc" href="' + u + '" target="_blank" rel="noopener">📎 <span>' + n + '</span></a>';
    }).join('') + '</div>';
  }

  function replyHtml(r) {
    if (isAdmin && editing[r.id]) return '<div class="ans">' + composer('edit:' + r.id, r, true) + '</div>';
    return '<div class="ans" id="r-' + r.id + '"><div class="who">정상균<em>작성자</em><span>' + when(r.created_at) + (r.updated_at ? ' · 수정됨' : '') + '</span></div>' +
      (r.body ? '<div class="txt">' + linkify(r.body) + '</div>' : '') + filesHtml(r.files) +
      (isAdmin ? '<div class="rt"><button data-ra="edit" data-id="' + r.id + '">수정</button><button data-ra="del" data-id="' + r.id + '">삭제</button></div>' : '') + '</div>';
  }

  function card(q) {
    var open = opened[q.id], locked = q.secret && !isAdmin && !open;
    var text = isAdmin || !q.secret ? q.body : (open && open.body);
    var replies = isAdmin || !q.secret ? (q.replies || []) : (open ? open.replies : []);
    var h = '<div class="q' + (q.hidden ? ' hid' : '') + '" id="q-' + q.id + '">' +
      '<div class="h"><span class="nick">' + esc(q.nickname) + '</span>' +
      (q.secret ? '<span class="k secret">🔒 비밀</span>' : '') + '<span class="k ' + esc(q.kind) + '">' + (KIND[q.kind] || '') + '</span>' +
      (q.hidden ? '<span class="k" style="background:#fee4e2;color:#b42318">숨김</span>' : '') +
      '<span class="d">' + when(q.created_at) + '</span></div>';
    if (locked) {
      h += '<div class="locked">🔒 비밀댓글입니다. 쓴 분과 정상균만 볼 수 있어요.' + (q.reply_count ? ' (답글 ' + q.reply_count + '개)' : '') +
        '<button data-act="unlock">내 글이에요 · 비밀번호로 열기</button><div class="delbox"></div></div>';
    } else {
      h += '<div class="b">' + esc(text) + '</div>';
      if (replies.length) h += '<div class="thread">' + replies.map(replyHtml).join('') + '</div>';
      else if (q.kind !== 'cheer' && !isAdmin) h += '<p class="wait">답글을 준비하고 있어요.</p>';
    }
    if (isAdmin) {
      h += composer('new:' + q.id, null, false) +
        '<div class="adm"><div class="ab"><button data-a="hide">' + (q.hidden ? '다시 보이기' : '댓글 숨기기') + '</button><button class="dan" data-a="drop">댓글 삭제</button>' +
        (q.secret ? '' : '<button data-act="link">링크 복사</button>') + '</div><p class="st"></p></div>';
    } else if (!locked) {
      h += '<div class="tools"><button data-act="del">삭제</button>' + (q.secret ? '' : '<button data-act="link">링크 복사</button>') + '</div><div class="delbox"></div>';
    }
    return h + '</div>';
  }

  function render() {
    var c = { all: items.length, done: 0, wait: 0, cheer: 0 };
    items.forEach(function (q) { if (q.reply_count > 0) c.done++; else if (q.kind !== 'cheer') c.wait++; if (q.kind === 'cheer') c.cheer++; });
    $$('#tabs button').forEach(function (b) { b.querySelector('span').textContent = c[b.dataset.f] || ''; });
    if (isAdmin) $('#pending').textContent = items.filter(function (q) { return !q.reply_count && q.kind !== 'cheer' && !q.hidden; }).length;
    var list = items.filter(pass);
    $('#list').innerHTML = list.length ? list.slice(0, shown).map(card).join('')
      : '<p class="empty">' + (items.length ? '해당하는 글이 없어요.' : '아직 남겨진 글이 없어요.<br>첫 댓글을 남겨 주세요.') + '</p>';
    $('#more').hidden = list.length <= shown;
    $$('#list .q').forEach(function (el) {
      var q = items.find(function (x) { return x.id === el.id.slice(2); });
      $$('[data-act]', el).forEach(function (b) { b.onclick = function () { ACT[b.dataset.act](q, el, b); }; });
      if (isAdmin) bindAdmin(q, el);
    });
  }

  /* ── 방문자: 비밀댓글 열기 · 삭제 · 링크 ── */
  function pwBox(el, label, cb) {
    var box = $('.delbox', el);
    if (box.innerHTML) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="del"><input type="password" placeholder="글 쓸 때 적은 비밀번호"><button>' + label + '</button></div>';
    var inp = $('input', box), go = function () { if (inp.value) cb(inp.value); };
    inp.focus(); $('button', box).onclick = go; inp.onkeydown = function (e) { if (e.key === 'Enter') go(); };
  }
  var ACT = {
    link: function (q) { copy(location.origin + location.pathname + '#q-' + q.id, '이 글의 링크를 복사했어요'); },
    unlock: function (q, el) {
      pwBox(el, '열기', async function (pw) {
        var r = await sb.rpc('oneul_qna_open', { p_id: q.id, p_pw: pw });
        var row = r.data && r.data[0];
        if (r.error || !row) { toast('비밀번호가 맞지 않아요'); return; }
        opened[q.id] = { body: row.body, replies: row.replies || [], pw: pw };
        render();
      });
    },
    del: function (q, el) {
      var known = opened[q.id] && opened[q.id].pw;
      var run = async function (pw) {
        if (!confirm('이 글을 지울까요?')) return;
        var r = await sb.rpc('oneul_qna_remove', { p_id: q.id, p_pw: pw });
        if (r.error || !r.data) { toast('비밀번호가 맞지 않아요'); return; }
        delete opened[q.id]; toast('삭제했어요'); load();
      };
      if (known) run(known); else pwBox(el, '삭제', run);
    }
  };

  /* ── 관리자: 답글 작성기 ── */
  function composer(key, src, inline) {
    var d = drafts[key] || (drafts[key] = { body: src ? (src.body || '') : '', files: src ? (src.files || []).slice() : [] });
    return '<div class="adm' + (inline ? ' inline' : '') + '" data-key="' + key + '">' +
      (inline ? '' : '<p class="lbl">↳ 답글 달기</p>') +
      '<textarea placeholder="답글을 적어 주세요">' + esc(d.body) + '</textarea>' +
      '<div class="fl">' + d.files.map(function (f, i) { return '<span>' + { img: '🖼', audio: '🎙', video: '🎬', doc: '📎' }[ftype(f)] + ' ' + esc(f.name) + '<button data-rm="' + i + '" title="빼기">×</button></span>'; }).join('') + '</div>' +
      '<label class="up">＋ 자료 첨부 (녹음·사진·영상·PDF, 파일당 ' + MAX_MB + 'MB)<input type="file" multiple accept="image/*,audio/*,video/*,.m4a,.mp3,.wav,.aac,.amr,.3gp,application/pdf,.xlsx,.xls,.docx,.hwp,.zip"></label>' +
      '<div class="ab"><button class="pri" data-c="save">' + (inline ? '수정 저장' : '답글 올리기') + '</button>' + (inline ? '<button data-c="cancel">취소</button>' : '') + '</div><p class="st"></p></div>';
  }

  async function upload(qid, f, st) {
    if (f.size > MAX_MB * 1024 * 1024) { toast(f.name + ': ' + MAX_MB + 'MB 이하만 올릴 수 있어요'); return null; }
    st.textContent = f.name + ' 올리는 중…';
    var ext = (f.name.match(/\.[A-Za-z0-9]{1,6}$/) || [''])[0].toLowerCase();
    var type = f.type || (AUDIO.test(f.name) ? 'audio/mp4' : VIDEO.test(f.name) ? 'video/mp4' : '');
    var path = qid + '/' + uid() + ext;
    var up = await sb.storage.from(BUCKET).upload(path, f, { contentType: type || undefined, upsert: false });
    if (up.error) { st.textContent = f.name + ' 실패: ' + up.error.message; return null; }
    st.textContent = '';
    return { name: f.name, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, type: type, path: path };
  }

  function bindAdmin(q, el) {
    $$('.adm[data-key]', el).forEach(function (box) {
      var key = box.dataset.key, d = drafts[key], st = $('.st', box), ta = $('textarea', box);
      ta.oninput = function () { d.body = ta.value; };
      $$('[data-rm]', box).forEach(function (b) { b.onclick = function () { d.files.splice(+b.dataset.rm, 1); render(); }; });
      $('input[type=file]', box).onchange = async function () {
        var fs = Array.prototype.slice.call(this.files || []), n = 0;
        for (var i = 0; i < fs.length; i++) { var f = await upload(q.id, fs[i], st); if (f) { d.files.push(f); n++; } }
        if (n) { render(); toast('첨부했어요. 올리기를 눌러야 공개돼요'); }
      };
      $$('[data-c]', box).forEach(function (b) {
        b.onclick = async function () {
          var rid = key.slice(5), isNew = key.indexOf('new:') === 0;
          if (b.dataset.c === 'cancel') { delete drafts[key]; delete editing[rid]; render(); return; }
          var body = d.body.trim() || null;
          if (!body && !d.files.length) { st.textContent = '글이나 자료를 넣어 주세요.'; return; }
          b.disabled = true;
          var r = isNew
            ? await sb.from('oneul_qna_reply').insert({ qna_id: q.id, body: body, files: d.files })
            : await sb.from('oneul_qna_reply').update({ body: body, files: d.files, updated_at: new Date().toISOString() }).eq('id', rid);
          b.disabled = false;
          if (r.error) { st.textContent = '실패: ' + r.error.message; return; }
          delete drafts[key]; delete editing[rid];
          toast(isNew ? '답글을 올렸어요' : '답글을 고쳤어요'); load();
        };
      });
    });
    $$('[data-ra]', el).forEach(function (b) {
      b.onclick = async function () {
        var r = (q.replies || []).find(function (x) { return x.id === b.dataset.id; });
        if (b.dataset.ra === 'edit') { editing[r.id] = true; delete drafts['edit:' + r.id]; render(); return; }
        if (!confirm('이 답글을 지울까요? 첨부 자료도 함께 지워져요.')) return;
        var paths = (r.files || []).map(function (f) { return f.path; }).filter(Boolean);
        if (paths.length) await sb.storage.from(BUCKET).remove(paths);
        var x = await sb.from('oneul_qna_reply').delete().eq('id', r.id);
        if (x.error) { toast('실패: ' + x.error.message); return; }
        toast('답글을 지웠어요'); load();
      };
    });
    $$('[data-a]', el).forEach(function (b) {
      b.onclick = async function () {
        var r;
        if (b.dataset.a === 'hide') r = await sb.from('oneul_qna').update({ hidden: !q.hidden }).eq('id', q.id);
        else {
          if (!confirm('이 댓글과 답글을 모두 지울까요? 되돌릴 수 없어요.')) return;
          var paths = []; (q.replies || []).forEach(function (x) { (x.files || []).forEach(function (f) { if (f.path) paths.push(f.path); }); });
          if (paths.length) await sb.storage.from(BUCKET).remove(paths);
          r = await sb.from('oneul_qna').delete().eq('id', q.id);
        }
        if (r.error) { toast('실패: ' + r.error.message); return; }
        toast(b.dataset.a === 'hide' ? (q.hidden ? '다시 보이게 했어요' : '숨겼어요') : '삭제했어요'); load();
      };
    });
  }

  /* ── 관리자 로그인 ── */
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
    e.preventDefault(); $('#lerr').textContent = '';
    var r = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#lpw').value });
    if (r.error) { $('#lerr').textContent = '이메일 또는 비밀번호를 확인해 주세요.'; return; }
    dlg.close(); await checkAdmin(); await load();
    if (isAdmin) { location.hash = 'qa'; toast('관리자 모드로 들어왔어요'); }
  };
  $('#logout').onclick = async function () { await sb.auth.signOut(); isAdmin = false; drafts = {}; editing = {}; $('#adminbar').hidden = true; load(); };

  (async function init() {
    await checkAdmin();
    if (/[?&]admin\b/.test(location.search) && !isAdmin) openLogin();
    await load();
    if (/^#q-/.test(location.hash)) { var el = document.querySelector(location.hash); if (el) el.scrollIntoView({ block: 'center' }); }
  })();
})();
