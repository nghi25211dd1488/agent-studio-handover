# Agent Studio — gói bàn giao mã nguồn

Toàn bộ mã nguồn của Space **Agent Studio** (bảng điều phối dây chuyền sản xuất video "Boring History for Sleep"), bàn giao ngày 29/11/2026 để đội phát triển mới tiếp quản phần tính năng và giao diện.

**Đọc trước:** [KE-HOACH-BAN-GIAO.md](KE-HOACH-BAN-GIAO.md) — kiến trúc, hợp đồng action không được phá, mô hình dữ liệu, danh sách điểm yếu cần làm tiếp và quy tắc làm việc bắt buộc. Đặc tả backend: [docs/BACKEND-SPEC-V2.md](docs/BACKEND-SPEC-V2.md). Hiến chương vận hành: [docs/STUDIO.md](docs/STUDIO.md).

Chạy thử: `bun install` rồi `bun run build` (xem `package.json`).

## Chưa có trong repo này (giới hạn công cụ đẩy file)

Các file nhị phân sau không đẩy được qua đường API hiện tại — chúng có trong gói ZIP bàn giao, hoặc kéo-thả trực tiếp qua giao diện web của GitHub (nút Add file → Upload files):

- `icon.webp`
- `client/src/assets/images/portrait_anda_producer_1795871364853.jpg`
- `client/src/assets/images/portrait_hydro_researcher_1795871363202.jpg`
- `client/src/assets/images/portrait_muse_qa_1795871365528.jpg`
- `client/src/assets/images/portrait_neon_standby_1795871366137.jpg`
- `client/src/assets/images/portrait_sol_scriptwriter_1795871362262.jpg`
- `client/src/assets/images/portrait_luna_editor.jpg`
- `client/src/assets/images/portrait_san_xuat_2.jpg`
- `client/src/assets/images/portrait_san_xuat_3.jpg`
- `client/src/assets/images/portrait_bien_kich_2.jpg`

Ảnh chụp cơ sở dữ liệu (`app.db`) cũng không đưa lên repo công khai vì chứa dữ liệu vận hành thật; bản sao nằm trong gói ZIP bàn giao.
