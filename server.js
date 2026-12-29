const express = require('express'), multer = require('multer'), sql = require('mssql');
const fs = require('fs'), crypto = require('crypto');
try { process.loadEnvFile(); } catch {}
fs.mkdirSync('uploads', { recursive: true });
const env = process.env;
let pool;
async function q(text, params = {}) {
  const r = pool.request();
  for (const [k, v] of Object.entries(params)) r.input(k, v ?? null);
  return (await r.query(text)).recordset || [];
}
const one = async (text, p) => (await q(text, p))[0];
const id = () => crypto.randomUUID();
const hash = (p, s = crypto.randomBytes(16).toString('hex')) => s + ':' + crypto.scryptSync(p, s, 64).toString('hex');
const check = (p, h) => crypto.timingSafeEqual(Buffer.from(hash(p, h.split(':')[0])), Buffer.from(h));
const sessions = new Map();
const pub = u => ({ id: u.id, username: u.username, role: u.role, locked: u.locked,
  profile: u.name ? { name: u.name, dob: u.dob.toISOString().slice(0, 10), residence: u.residence } : null });
const userBy = (col, v) => one(`SELECT * FROM Users WHERE ${col} = @v`, { v });
const app = express();
app.use(express.json(), express.static('public'), express.static('uploads'));
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });
const auth = (...roles) => async (req, res, next) => {
  const ses = sessions.get(req.headers.authorization), u = ses && await userBy('id', ses.uid);
  if (!u || u.locked) return fail(res, 'Vui lòng đăng nhập', 401);
  if (u.role !== 'admin') u.role = ses.role;
  if (roles.length && !roles.includes(u.role)) return fail(res, 'Bạn không có quyền', 403);
  req.user = u; next();
};
const verified = (req, res, next) => req.user.name ? next() : fail(res, 'Bạn cần xác minh danh tính trước', 403);
const strong = v => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])[!-~]{8,30}$/.test(v);
const login = (res, u) => { const token = id(); sessions.set(token, { uid: u.id, role: u.role }); res.json({ token, user: pub(u) }); };

app.post('/api/register', async (req, res) => {
  const { username = '', password = '', method, name, dob, residence } = req.body;
  if (!['nfc', 'vneid'].includes(method) || !name || !dob || !residence) return fail(res, 'Hãy chọn NFC hoặc VNeID và nhập đủ thông tin');
  if (!strong(String(username)) || !strong(String(password))) return fail(res, 'Tên đăng nhập và mật khẩu phải đủ 8-30 ký tự, có chữ hoa, chữ thường, số, ký tự đặc biệt');
  if (await userBy('username', username)) return fail(res, 'Tên đăng nhập đã tồn tại');
  const u = { id: id(), username, role: 'renter' };
  await q('INSERT Users(id,username,pass,role,name,dob,residence) VALUES(@id,@username,@pass,@role,@name,@dob,@residence)', { ...u, pass: hash(String(password)), name, dob, residence });
  res.json({});
});
app.post('/api/login', async (req, res) => {
  const u = await userBy('username', String(req.body.username));
  if (!u || u.locked || !check(String(req.body.password), u.pass)) return fail(res, 'Sai tài khoản, mật khẩu hoặc tài khoản bị khóa');
  const role = u.role === 'admin' ? 'admin' : req.body.role;
  if (!['admin', 'renter', 'landlord'].includes(role) || (role === 'admin' && u.role !== 'admin')) return fail(res, 'Hãy chọn người thuê hoặc người cho thuê');
  login(res, { ...u, role });
});
app.post('/api/password', auth(), async (req, res) => {
  const { old = '', next = '' } = req.body;
  if (!check(String(old), req.user.pass) || !strong(String(next))) return fail(res, 'Mật khẩu cũ sai hoặc mật khẩu mới chưa đúng định dạng');
  await q('UPDATE Users SET pass=@pass WHERE id=@id', { pass: hash(String(next)), id: req.user.id });
  for (const [t, x] of sessions) if (x.uid === req.user.id && t !== req.headers.authorization) sessions.delete(t);
  res.json({});
});
app.get('/api/me', auth(), (req, res) => res.json(pub(req.user)));
// DEMO: dữ liệu tự nhập, chưa phải xác minh CCCD/VNeID thật
app.post('/api/verify', auth('renter', 'landlord'), async (req, res) => {
  const { name, dob, residence } = req.body;
  if (!name || !dob || !residence) return fail(res, 'Nhập đủ 3 thông tin');
  await q('UPDATE Users SET name=@name, dob=@dob, residence=@residence WHERE id=@id', { name, dob, residence, id: req.user.id });
  res.json(pub(await userBy('id', req.user.id)));
});

const types = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm' };
const upload = multer({
  storage: multer.diskStorage({ destination: 'uploads', filename: (r, f, cb) => cb(null, id() + types[f.mimetype]) }),
  limits: { fileSize: 50e6, files: 8 }, fileFilter: (r, f, cb) => cb(null, !!types[f.mimetype])
});
app.get('/api/rooms', async (req, res) => {
  const rooms = await q('SELECT r.*, u.name AS landlord FROM Rooms r JOIN Users u ON u.id=r.owner ORDER BY r.created DESC');
  const reviews = await q('SELECT v.room, v.stars, v.text, u.name FROM Reviews v JOIN Users u ON u.id=v.userId');
  res.json(rooms.map(r => ({ ...r, media: JSON.parse(r.media), reviews: reviews.filter(v => v.room === r.id) })));
});
app.post('/api/rooms', auth('landlord'), verified, upload.array('media'), async (req, res) => {
  const { title, price, address, phone, description, area, size, lat, lng } = req.body;
  const geo = lat && lng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!title || !(price > 0 && price < 2e9) || !address || !phone) return fail(res, 'Thiếu hoặc sai thông tin phòng');
  await q('INSERT Rooms(id,owner,title,price,address,phone,description,media,area,size,lat,lng) VALUES(@id,@owner,@title,@price,@address,@phone,@description,@media,@area,@size,@lat,@lng)',
    { id: id(), owner: req.user.id, title, price: Math.round(price), address, phone, description, media: JSON.stringify((req.files || []).map(f => f.filename)),
      area: String(area || '').trim().slice(0, 100), size: size > 0 && size < 10000 ? Math.round(size) : null, lat: geo ? +lat : null, lng: geo ? +lng : null });
  res.json({});
});
app.delete('/api/rooms/:id', auth('landlord', 'admin'), async (req, res) => {
  const room = await one('SELECT * FROM Rooms WHERE id=@id', { id: req.params.id });
  if (!room || (req.user.role !== 'admin' && room.owner !== req.user.id)) return fail(res, 'Không tìm thấy phòng', 404);
  await q('DELETE Rooms WHERE id=@id', { id: room.id });
  JSON.parse(room.media).forEach(f => fs.rmSync('uploads/' + f, { force: true })); res.json({});
});
app.post('/api/rooms/:id/reviews', auth('renter'), verified, async (req, res) => {
  const stars = +req.body.stars, p = { room: req.params.id, userId: req.user.id };
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return fail(res, 'Đánh giá từ 1 đến 5 sao');
  if (await one('SELECT id FROM Rooms WHERE id=@room AND owner=@userId', p)) return fail(res, 'Không thể tự đánh giá phòng của mình');
  await q('DELETE Reviews WHERE room=@room AND userId=@userId', p);
  await q('INSERT Reviews VALUES(@room,@userId,@stars,@text)', { ...p, stars, text: String(req.body.text || '').slice(0, 1000) });
  res.json({});
});
const thread = async (req, res, next) => {
  const room = await one('SELECT owner FROM Rooms WHERE id=@id', { id: req.params.room });
  if (!room || (req.user.id !== req.params.renter && req.user.id !== room.owner)) return fail(res, 'Không có quyền', 403);
  next();
};
app.get('/api/chat/:room/:renter', auth(), thread, async (req, res) =>
  res.json(await q('SELECT sender AS [from], text FROM Messages WHERE room=@room AND renter=@renter ORDER BY id', { ...req.params })));
app.post('/api/chat/:room/:renter', auth('renter', 'landlord'), verified, thread, async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (text) await q('INSERT Messages(room,renter,sender,text) VALUES(@room,@renter,@sender,@text)', { ...req.params, sender: req.user.id, text });
  res.json({});
});
app.get('/api/inbox', auth('landlord', 'renter'), async (req, res) =>
  res.json(await q(`SELECT m.room, m.renter, r.title, u.name, m.text AS last FROM Messages m
    JOIN Rooms r ON r.id=m.room JOIN Users u ON u.id=m.renter
    WHERE m.id IN (SELECT MAX(id) FROM Messages GROUP BY room, renter) AND (m.renter=@me OR r.owner=@me)
    ORDER BY m.id DESC`, { me: req.user.id })));
app.get('/api/users', auth('admin'), async (req, res) => res.json((await q('SELECT * FROM Users')).map(pub)));
app.post('/api/users/:id/lock', auth('admin'), async (req, res) => {
  await q("UPDATE Users SET locked = 1 - locked WHERE id=@id AND role <> 'admin'", { id: req.params.id }); res.json({});
});
app.use((err, req, res, next) => { console.error(err); fail(res, 'Lỗi máy chủ, xem terminal', 500); });

(async () => {
  pool = await sql.connect({ server: env.DB_SERVER || 'localhost', port: +env.DB_PORT || 1433, database: 'ThuePhong',
    user: env.DB_USER, password: env.DB_PASSWORD, options: { trustServerCertificate: true } });
  if (!await one("SELECT id FROM Users WHERE role='admin'"))
    await q("INSERT Users(id,username,pass,role) VALUES(@id,'admin',@pass,'admin')", { id: id(), pass: hash(env.ADMIN_PASSWORD || 'Admin@123') });
  const port = env.PORT || 3000;
  app.listen(port, () => console.log('Thuê Phòng (SQL Server): http://localhost:' + port));
})().catch(e => { console.error('Không kết nối được SQL Server:', e.message); process.exit(1); });
