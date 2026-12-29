const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => n.toLocaleString('vi-VN') + ' đ/tháng';
let me, rooms = [], timer, token = localStorage.token || '';
async function api(url, body, method = body ? 'POST' : 'GET') {
  const form = body instanceof FormData;
  const r = await fetch('/api/' + url, { method, body: form ? body : body && JSON.stringify(body),
    headers: { Authorization: token, ...(body && !form && { 'Content-Type': 'application/json' }) } });
  const data = await r.json();
  if (!r.ok) { alert(data.error); throw Error(data.error); }
  return data;
}
const data = f => Object.fromEntries(new FormData(f));
const btn = (label, js) => `<button type="button" onclick="${js}">${label}</button> `;

async function home() {
  if (!me) { $('#nav').innerHTML = ''; return authView(); }
  rooms = await api('rooms');
  $('#nav').innerHTML = btn('Phòng', 'home()') + (me?.role === 'landlord' && me.profile ? btn('＋ Đăng tin', 'compose()') : '') + btn('Cài đặt', 'settings()') + (!me ? btn('Đăng nhập', 'authView()') :
    (me.role === 'admin' ? btn('Quản trị', 'admin()') : btn('Tin nhắn', 'inbox()')) + btn('Thoát', 'logout()'));
  let top = '';
  if (me && me.role !== 'admin' && !me.profile) top = `<form onsubmit="verify(event)"><h3>Xác minh danh tính (bản demo)</h3>
    <p>Chưa kết nối NFC/VNeID thật. Chỉ lưu 3 thông tin dưới đây.</p>
    <button type="button" class="nfc" onclick="scanNFC(this)">📶 Quét NFC căn cước (mô phỏng)</button>
    <input name="name" placeholder="Họ tên" required><input name="dob" type="date" required>
    <input name="residence" placeholder="Thông tin cư trú" required><button>Lưu thông tin</button></form>`;
  if (me?.role === 'landlord' && me.profile) top = `<details><summary>＋ Đăng phòng mới</summary><form onsubmit="post(event)">
    <input name="title" placeholder="Tên phòng" required><input name="price" type="number" min="1" placeholder="Giá thuê (đ/tháng)" required>
    <input name="address" placeholder="Địa chỉ" required><input name="phone" type="tel" placeholder="Số điện thoại liên hệ" required>
    <select required onchange="wards(this.value,'pward')">${provinceOptions('Chọn tỉnh, thành phố')}</select>
    <select id="pward" required onchange="this.form.area.value=this.value+'|'+this.form.querySelector('select').value"><option value="">Chọn phường, xã</option></select>
    <input name="area" type="hidden"><input name="lane" placeholder="Ngõ, hẻm (nếu có)"><input name="size" type="number" min="1" placeholder="Diện tích (m²)">
    <button type="button" onclick="locate(this)">📍 Lấy vị trí hiện tại (đứng tại phòng trọ)</button><input name="lat" type="hidden"><input name="lng" type="hidden">
    <textarea name="description" placeholder="Mô tả"></textarea>
    <input name="media" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"><button>Đăng phòng</button></form></details>`;
  $('#main').innerHTML = `<section class="hero"><div class="intro"><h1>Tối nay về đâu cũng được, miễn là nhà</h1>
    <p>Xem ảnh thật, đọc đánh giá và nhắn thẳng với chủ phòng.</p></div>
    <div class="house" aria-hidden="true">${'<b></b>'.repeat(12)}</div>
    <div class="search"><input id="q" placeholder="Tên phòng hoặc địa chỉ" oninput="filter()"><input id="max" type="number" placeholder="Giá tối đa (đ)" oninput="filter()"><button onclick="filter()">Tìm phòng</button></div></section>
    <div class="chips">${[['Tất cả', ''], ['Dưới 2 triệu', 2e6], ['Dưới 3 triệu', 3e6], ['Dưới 5 triệu', 5e6]].map(([t, v], i) =>
      `<button class="${i ? '' : 'on'}" onclick="chip(this,'${v}')">${t}</button>`).join('')}</div>` +
    top + `<div class="tools"><select id="sort" onchange="sortRooms()"><option value="">Mới nhất</option><option value="1">Giá thấp đến cao</option><option value="-1">Giá cao đến thấp</option></select>
    <button id="only" onclick="this.classList.toggle('on');filter()">♥ Đã lưu</button></div><div class="tools"><select id="prov" onchange="wards(this.value,'fward')">${provinceOptions('Mọi tỉnh, thành')}</select>
    <select id="fward"><option value="">Mọi phường, xã</option></select></div><div class="tools"><input id="lane" placeholder="Ngõ, hẻm, đường" onkeydown="if(event.key==='Enter')filter()"><button class="find" onclick="filter()">🔍 Tìm</button></div><div class="tools">
    <select id="stars" onchange="filter()"><option value="0">Mọi đánh giá</option><option value="3">Từ 3 ★</option><option value="4">Từ 4 ★</option></select>
    <select id="size" onchange="filter()"><option value="0">Mọi diện tích</option><option value="15">Từ 15 m²</option><option value="25">Từ 25 m²</option><option value="40">Từ 40 m²</option></select></div><div class="grid">${rooms.map(card).join('') || '<p>Chưa có phòng nào.</p>'}</div>`;
}
function card(r) {
  const v = r.reviews, id = `'${r.id}'`;
  const talk = me?.role === 'renter' ? btn('💬 Nhắn tin', `chat(${id},'${me.id}')`) : !me ? btn('💬 Nhắn tin', 'authView()') : '';
  return `<article class="room" data-id="${r.id}" data-area="${esc(r.area)}" data-size="${r.size || 0}" data-stars="${v.length ? v.reduce((t, x) => t + x.stars, 0) / v.length : 0}" data-price="${r.price}" data-text="${esc((r.title + ' ' + r.address).toLowerCase())}">
    <div class="who"><span class="ava">${esc((r.landlord || '?').trim()[0])}</span><div><b>${esc(r.landlord)}</b><small>📍 ${esc([r.address, ...(r.area || '').split('|')].filter(Boolean).join(', '))}${r.size ? `, ${r.size} m²` : ''}</small></div></div>
    <h3>${esc(r.title)}</h3><div class="price">${money(r.price)}</div>
    <div class="pic" onclick="show(${id})">${r.media[0] ? media(r.media[0]) : '🏠'}</div>
    <div class="stat">${v.length ? '★ ' + (v.reduce((t, x) => t + x.stars, 0) / v.length).toFixed(1) + `, ${v.length} đánh giá` : 'Chưa có đánh giá'}</div>
    <div class="acts">${btn('👁 Chi tiết', `show(${id})`)}${talk}<a href="tel:${esc(r.phone)}">📞 Gọi</a></div>
    <div class="acts"><button class="save ${saved().includes(r.id) ? 'on' : ''}" onclick="keep(this,${id})">♥ Lưu</button>
    <a href="https://zalo.me/${esc(r.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">Zalo</a>
    <a href="https://www.google.com/maps/search/?api=1&query=${r.lat != null ? r.lat + ',' + r.lng : encodeURIComponent(r.address)}" target="_blank" rel="noopener">🗺 Bản đồ</a></div></article>`;
}
const media = f => /\.(mp4|webm)$/.test(f) ? `<video src="${f}" controls></video>` : `<img src="${f}" alt="Ảnh phòng">`;
function open_(html) { clearInterval(timer); $('#box').innerHTML = `<button class="x" aria-label="Đóng" onclick="$('#box').close()">×</button>` + html; $('#box').open || $('#box').showModal(); }
$('#box').onclose = () => clearInterval(timer);
function show(rid) {
  const r = rooms.find(r => r.id === rid), v = r.reviews;
  open_(`<h2>${esc(r.title)}</h2>${r.media.map(media).join('')}<div class="price">${money(r.price)}</div>
    <p>${esc(r.address)}</p><p>${esc(r.description)}</p><p>Chủ phòng: ${esc(r.landlord)}, <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></p>
    <h3>Đánh giá ${v.length ? (v.reduce((a, x) => a + x.stars, 0) / v.length).toFixed(1) + ' ★' : '(chưa có)'}</h3>
    ${v.map(x => `<p>${esc(x.name)} ${'★'.repeat(x.stars)}: ${esc(x.text)}</p>`).join('')}
    ${me?.role === 'renter' ? btn('Trò chuyện', `chat('${r.id}','${me.id}')`) + `<form onsubmit="review(event,'${r.id}')">
      <select name="stars"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select>
      <input name="text" placeholder="Nhận xét"><button>Gửi đánh giá</button></form>` : ''}
    ${me && (me.role === 'admin' || me.id === r.owner) ? btn('Xóa phòng', `del('${r.id}')`) : ''}`);
}
function chat(room, renter) {
  open_(`<div id="msgs"></div><form onsubmit="send(event,'${room}','${renter}')"><input name="text" placeholder="Nhập tin nhắn" required><button>Gửi</button></form>`);
  load(room, renter); timer = setInterval(() => load(room, renter), 3000);
}
async function load(room, renter) {
  const list = await api(`chat/${room}/${renter}`);
  $('#msgs').innerHTML = list.map(m => `<p class="${m.from === me.id ? 'me' : ''}">${esc(m.text)}</p>`).join('');
}
async function send(e, room, renter) { e.preventDefault(); const f = e.target; await api(`chat/${room}/${renter}`, data(f)); f.reset(); load(room, renter); }
async function inbox() {
  const list = await api('inbox');
  open_('<h3>Tin nhắn</h3>' + (list.map(t => `<div class="card">${esc(t.title)}, ${esc(t.name)}<p>${esc(t.last)}</p>${btn('Mở', `chat('${t.room}','${t.renter}')`)}</div>`).join('') || 'Chưa có tin nhắn.'));
}
async function admin() {
  const users = await api('users');
  open_('<h3>Người dùng</h3>' + users.map(u => `<p>${esc(u.username)} (${u.role}) ${esc(u.profile?.name)} ${u.role !== 'admin' ? btn(u.locked ? 'Mở khóa' : 'Khóa', `lock('${u.id}')`) : ''}</p>`).join(''));
}
async function lock(uid) { await api(`users/${uid}/lock`, {}); admin(); }
async function del(rid) { if (confirm('Xóa phòng này?')) { await api('rooms/' + rid, null, 'DELETE'); $('#box').close(); home(); } }
async function review(e, rid) { e.preventDefault(); await api(`rooms/${rid}/reviews`, data(e.target)); await home(); show(rid); }
async function verify(e) { e.preventDefault(); me = await api('verify', data(e.target)); home(); }
async function post(e) { e.preventDefault(); const fd = new FormData(e.target), lane = fd.get('lane').trim();
  if (lane) fd.set('address', lane + ', ' + fd.get('address'));
  await api('rooms', fd); home(); }
function authView(username = '', note = '') {
  page(`<h2>Bạn đăng nhập với vai trò nào?</h2><p>${note}</p><div class="tools">${btn('🔎 Người thuê', `loginForm('renter','${esc(username)}')`)}${btn('🏠 Người cho thuê', `loginForm('landlord','${esc(username)}')`)}</div>
    <p>Chưa có tài khoản? ${btn('Tạo tài khoản', 'registerView()')}</p>`);
}
function loginForm(role, username) {
  page(`<h2>Đăng nhập: ${role === 'renter' ? 'Người thuê' : 'Người cho thuê'}</h2><form onsubmit="signin(event)"><input type="hidden" name="role" value="${role}">
    <input name="username" placeholder="Tên đăng nhập" value="${esc(username)}" required><input name="password" type="password" placeholder="Mật khẩu" required>
    <button>Đăng nhập</button></form>${btn('Đổi vai trò', 'authView()')}`);
}
function registerView() {
  page(`<h2>Tạo tài khoản</h2><form onsubmit="register(event)">
    <input name="username" placeholder="Tên đăng nhập" maxlength="30" oninput="rules(this)" required><ul class="rules"></ul>
    <input name="password" type="password" placeholder="Mật khẩu" maxlength="30" oninput="rules(this)" required><ul class="rules"></ul>
        <p>Chọn 1 cách lấy thông tin:</p><p class="muted">${nfcSupport() || '✅ Trình duyệt hỗ trợ quét NFC.'}</p><input name="method" type="hidden">
    <div class="tools">${btn('📶 Quét NFC', "pick(this,'nfc')")}${btn('🪪 Liên kết VNeID', "pick(this,'vneid')")}</div>
    <p id="status" role="status"></p><fieldset id="info" hidden disabled><input name="name" placeholder="Họ tên" required>
    <input name="dob" type="date" required><input name="residence" placeholder="Thông tin cư trú" required></fieldset>
    <button>Tạo tài khoản</button></form>${btn('Quay lại đăng nhập', 'authView()')}`);
  document.querySelectorAll('#main [oninput]').forEach(rules);
}
let nfcStop;
const nfcSupport = () => !window.isSecureContext ? 'Cần mở web bằng HTTPS hoặc localhost để dùng NFC.'
  : !('NDEFReader' in window) ? 'Máy hoặc trình duyệt này không quét được NFC trên web (chỉ Chrome trên Android). Hãy chọn VNeID.' : '';
function reveal(b, method, note) {
  b.form.elements.method.value = method;
  b.form.querySelectorAll('.tools button').forEach(x => x.classList.toggle('on', x === b));
  $('#info').hidden = $('#info').disabled = false; $('#status').textContent = note;
}
async function pick(b, method) {
  const status = t => $('#status').textContent = t;
  nfcStop?.abort(); b.form.elements.method.value = ''; $('#info').hidden = $('#info').disabled = true;
  b.form.querySelectorAll('.tools button').forEach(x => x.classList.remove('on'));
  lockFields(b.form, null);
  if (method === 'vneid') {
    if (!confirm('Cho phép Thuê Phòng mở VNeID và lấy: họ tên, ngày sinh, thông tin cư trú?\n(Bản thử nghiệm: chỉ điền dữ liệu mẫu, không lấy dữ liệu thật.)')) return status('Bạn chưa cấp quyền.');
    const web = 'https://vneid.gov.vn';
    if (/Android/.test(navigator.userAgent)) window.open(`intent://#Intent;package=com.vnid;S.browser_fallback_url=${encodeURIComponent(web)};end`, '_blank');
    else window.open(web, '_blank', 'noopener');
    lockFields(b.form, { name: 'Nguyễn Văn Mẫu', dob: '2000-01-01', residence: 'Dữ liệu mẫu, chưa xác minh' });
    return reveal(b, method, '⚠️ Đã tự điền DỮ LIỆU MẪU. Đây không phải thông tin từ VNeID.');
  }
  if (nfcSupport()) return status('❌ ' + nfcSupport());
  try {
    nfcStop = new AbortController();
    const reader = new NDEFReader();
    await reader.scan({ signal: nfcStop.signal });
    status('📡 Đang quét… áp căn cước vào mặt lưng điện thoại.');
    reader.onreading = reader.onreadingerror = () => {
      nfcStop.abort();
      reveal(b, 'nfc', '✅ Phát hiện thẻ. Web không đọc được dữ liệu trong chip, hãy tự nhập.');
    };
  } catch (err) {
    status('❌ ' + ({ NotAllowedError: 'Bạn chưa cho phép dùng NFC.', NotSupportedError: 'Máy không có NFC.', NotReadableError: 'Hãy bật NFC trong cài đặt điện thoại.' }[err.name] || 'Không quét được NFC.'));
  }
}
async function register(e) {
  e.preventDefault(); const d = data(e.target);
  if (!d.method) return alert('Hãy chọn Quét NFC hoặc Liên kết VNeID');
  await api('register', d); authView(d.username, '✅ Đã tạo tài khoản, mời bạn đăng nhập.');
}
async function signin(e) {
  e.preventDefault(); const r = await api('login', data(e.target));
  token = localStorage.token = r.token; me = r.user; $('#box').close(); home();
}
function logout() { delete localStorage.token; location.reload(); }
(async () => { if (token) try { const r = await fetch('/api/me', { headers: { Authorization: token } }); if (r.ok) me = await r.json(); } catch {} home(); })();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

function filter() {
  const q = $('#q').value.toLowerCase(), max = +$('#max').value || Infinity;
  document.querySelectorAll('.room').forEach(c => c.hidden = ($('#prov').value && c.dataset.area.split('|')[1] !== $('#prov').value) || ($('#fward').value && c.dataset.area.split('|')[0] !== $('#fward').value) || !c.dataset.text.includes($('#lane').value.trim().toLowerCase()) || +c.dataset.stars < +$('#stars').value || +c.dataset.size < +$('#size').value || !c.dataset.text.includes(q) || +c.dataset.price > max || ($('#only').classList.contains('on') && !saved().includes(c.dataset.id)));
}
function scanNFC(b) {
  b.disabled = true; b.textContent = '📡 Đang mô phỏng quét…';
  setTimeout(() => { b.textContent = 'Mô phỏng xong. Chưa đọc thẻ thật, hãy tự nhập bên dưới'; }, 2000);
}
function setTheme(t) { localStorage.theme = document.documentElement.dataset.theme = t; }
function setSize(s) { localStorage.size = s; document.documentElement.style.fontSize = s; }
setTheme(localStorage.theme || 'light'); setSize(localStorage.size || '16px');
function settings() {
  const p = me?.profile;
  open_('<h3>Cài đặt</h3><p>' + btn('Sáng', "setTheme('light')") + btn('Tối', "setTheme('dark')") + '</p><p>' +
    btn('Chữ thường', "setSize('16px')") + btn('Chữ lớn', "setSize('19px')") + '</p>' +
    (p ? `<div class="card"><b>${esc(p.name)}</b><br>Ngày sinh: ${esc(p.dob)}<br>Cư trú: ${esc(p.residence)}</div>` : '') +
    (me ? `<form onsubmit="password(event)"><h3>Đổi mật khẩu</h3><input name="old" type="password" placeholder="Mật khẩu cũ" required>
      <input name="next" type="password" placeholder="Mật khẩu mới" maxlength="30" oninput="rules(this)" required><ul class="rules"></ul><button>Đổi mật khẩu</button></form>` + btn('Đăng xuất', 'logout()') : ''));
}
async function password(e) { e.preventDefault(); await api('password', data(e.target)); e.target.reset(); alert('Đã đổi mật khẩu'); }
function chip(b, v) {
  document.querySelectorAll('.chips button').forEach(x => x.classList.toggle('on', x === b));
  $('#max').value = v; filter();
}
function saved() { try { return JSON.parse(localStorage.saved || '[]'); } catch { return []; } }
function keep(b, id) {
  const list = saved(), on = !list.includes(id);
  localStorage.saved = JSON.stringify(on ? [...list, id] : list.filter(x => x !== id));
  b.classList.toggle('on', on); filter();
}
function sortRooms() {
  const d = +$('#sort').value, order = c => d ? d * c.dataset.price : rooms.findIndex(r => r.id === c.dataset.id);
  [...document.querySelectorAll('.room')].sort((a, b) => order(a) - order(b)).forEach(c => $('.grid').append(c));
}
function compose() { const d = $('details'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
function locate(b) {
  if (!navigator.geolocation) return alert('Trình duyệt không hỗ trợ định vị');
  b.textContent = 'Đang lấy vị trí…';
  navigator.geolocation.getCurrentPosition(p => {
    b.form.lat.value = p.coords.latitude; b.form.lng.value = p.coords.longitude;
    b.textContent = `✅ Đã lấy vị trí (sai số khoảng ${Math.round(p.coords.accuracy)} m)`;
  }, () => b.textContent = 'Không lấy được vị trí, hãy cho phép định vị rồi bấm lại');
}
const provinceOptions = first => `<option value="">${first}</option>` + Object.keys(VN).map(p => `<option>${esc(p)}</option>`).join('');
function wards(province, target) {
  $('#' + target).innerHTML = `<option value="">${target === 'fward' ? 'Mọi phường, xã' : 'Chọn phường, xã'}</option>` + (VN[province] || []).map(w => `<option>${esc(w)}</option>`).join('');
}
const RULES = [['Từ 8 đến 30 ký tự', /^.{8,30}$/], ['Có chữ hoa (A-Z)', /[A-Z]/], ['Có chữ thường (a-z)', /[a-z]/], ['Có số (0-9)', /\d/],
  ['Có ký tự đặc biệt (@ # ! ...)', /[^A-Za-z0-9\s]/], ['Không dấu tiếng Việt, không khoảng trắng', /^[!-~]+$/]];
function rules(input) {
  input.nextElementSibling.innerHTML = RULES.map(([t, re]) => `<li class="${re.test(input.value) ? 'ok' : ''}">${re.test(input.value) ? '✓' : '○'} ${t}</li>`).join('');
  input.setCustomValidity(RULES.every(([, re]) => re.test(input.value)) ? '' : 'Chưa đúng định dạng, xem ghi chú bên dưới');
}
function lockFields(form, values) {
  for (const k of ['name', 'dob', 'residence']) { const el = form.elements[k]; el.readOnly = !!values; el.value = values ? values[k] : ''; }
}
function page(html) {
  nfcStop?.abort(); $('#box').close();
  $('#main').innerHTML = `<div class="auth"><div class="auth-top"><i></i><b>Thuê Phòng</b><span>Tìm phòng ưng ý, cho thuê dễ dàng</span></div><div class="auth-body">${html}</div></div>`;
  scrollTo(0, 0);
}
