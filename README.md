# Thuê Phòng
## Chạy (cần Node.js 20.12 trở lên)
    npm install
    npm start
Mở http://localhost:3000. Admin: `admin` / `Admin@123`.
Muốn đổi mật khẩu admin: chép `.env.example` thành `.env` và sửa TRƯỚC lần chạy đầu.

## Đẩy lên GitHub
Tạo repo trống trên github.com, rồi:

    git init
    git add .
    git commit -m "Thue Phong"
    git branch -M main
    git remote add origin https://github.com/TEN-BAN/thue-phong.git
    git push -u origin main

## App điện thoại (PWA)
Đưa lên máy chủ chạy Node có HTTPS, mở bằng điện thoại, chọn "Thêm vào màn hình chính".
GitHub Pages không chạy được máy chủ này.

## Trước khi dùng thật
- Xác minh danh tính hiện chỉ là DEMO (người dùng tự nhập).
- Dữ liệu lưu ở data/db.json và uploads/; cần ổ đĩa bền, nên chuyển sang cơ sở dữ liệu.
- Cần thêm giới hạn số lần đăng nhập và chính sách bảo vệ dữ liệu cá nhân.
