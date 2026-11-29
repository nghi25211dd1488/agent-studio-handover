# KẾ HOẠCH BÀN GIAO — AGENT STUDIO

Tài liệu này đi kèm gói `agent-studio-source.zip` (mã nguồn đầy đủ + ảnh chụp dữ liệu thật tại `data/app.db`). Mục đích: đội phát triển mới tiếp quản toàn bộ phần **tính năng và giao diện của Space "Agent Studio"** mà không cần hỏi lại từ đầu.

---

## 1. Agent Studio là gì (đọc kỹ trước khi sửa)

Agent Studio là **bảng điều phối trực quan** cho một dây chuyền sản xuất video tự động ("Boring History for Sleep" — pack 100 tập tiếng Anh). Nó hiển thị 9 "ghế" AI như một văn phòng 3D + danh sách việc, luồng bàn giao, kho video thành phẩm.

**Ranh giới kiến trúc bắt buộc phải hiểu:**

- Space này **KHÔNG thực thi sản xuất**. Nó chỉ lưu trạng thái và hiển thị.
- Việc thực thi nằm ngoài Space: một fleet chương trình chạy nền (viết kịch bản bằng Sol 6.1 Xhigh, soát bằng DeepSeek, phán quyết bằng Jev/TypeSafe, đọc giọng ElevenLabs, dựng trên Docker XL) và một "bộ gác thu hoạch" chạy mỗi 10 phút. Cả hai **gọi vào Space qua các action** (xem mục 4) để cập nhật bảng.
- Hệ quả: **hợp đồng action là bất khả xâm phạm**. Đổi tên action, đổi tham số, đổi enum roleKey, đổi quy tắc kiểm duyệt (QA gate) sẽ làm gãy dây chuyền đang chạy thật. Muốn đổi phải giữ tương thích ngược.

**Trạng thái lúc bàn giao (29/11/2026):** hệ thống đang SỐNG — fleet đang sản xuất liên tục, bảng có ~104 job, Kho video đang được nạp dần. Mọi thay đổi phải coi như phẫu thuật trên hệ thống đang chạy.

## 2. Công nghệ và cách chạy

| Hạng mục | Chi tiết |
|---|---|
| Runtime | TypeScript trên nền tảng Hatch Space (platformVersion 31), quản lý gói bằng **Bun** (`bun.lock`) |
| Frontend | React + React DOM, Tailwind CSS 4, Three.js (cảnh văn phòng 3D), @tanstack/react-query, recharts, lucide-react |
| Backend | Server TypeScript + `@hatch/space-sdk`, ORM **drizzle-orm**, DB SQLite (`app.db`) |
| Cấu trúc | `client/` (src + index.html), `server/` (src + build.mjs), `drizzle/` (migration SQL 0001–0018), `space.json` (khai báo entry `client/dist/index.html`, widget "Studio hôm nay") |
| Lệnh | `bun install` → `bun run typecheck`, `bun run build` (build:server + build:client) |
| Tài liệu kèm theo trong zip | `docs/BACKEND-SPEC-V2.md` (đặc tả backend v2 — văn bản có thẩm quyền về state machine), `docs/STUDIO.md` (hiến chương vận hành + mọi quyết định đã chốt), `AGENTS.md`, `DATA-PLAN.md` ngay trong mã nguồn |

## 3. Mô hình dữ liệu

Các collection chính (chi tiết ở `drizzle/0001–0018`):

- **jobs** — việc theo tập: `episodeNumber`, `roleKey` (ghế phụ trách), `nextRoleKey`, trạng thái `queued → running → waiting_qa → waiting_user → done` (+ `paused_for_input`), `progress` theo thang 5 mốc sản xuất, preview (characterCount, previewContent), handoffMeta.
- **presences** — 9 ghế: trạng thái (idle/working), bong bóng thoại hiển thị trên cảnh 3D.
- **approvals** — phiếu duyệt bàn giao giữa các ghế.
- **job_messages** — luồng tin nhắn theo việc (sender: `boss` / `seat` / `coordinator`; phán quyết của Jev được ghi tại đây bởi sender `coordinator`).
- **questions** — câu hỏi chờ chủ studio quyết (raiseQuestion).
- **dispatches** — lệnh điều phối (hiện ít dùng).
- **resources** — 11 tài nguyên AI (quota, hạn dùng).
- **videos** — Kho video: `episodeNumber` (duy nhất), title, driveFileId, driveUrl, durationSec, sizeBytes, loudnessLufs, jobId.

Lịch sử migration đáng chú ý: 0012 thay toàn bộ bảng bằng 100 job của pack EN; 0014 đổi tên ghế Kiểm duyệt + Phán Xử; 0015 thêm Kho video; 0016 khẳng định trạng thái kích hoạt ghế Phán Xử; 0018 thêm 3 ghế song song (san-xuat-2, san-xuat-3, bien-kich-2) + chia lại hàng việc.

## 4. Hợp đồng action (KHÔNG được phá)

Các action server đang được hệ thống bên ngoài gọi mỗi ngày:

`getStudio`, `addDispatch`, `deleteDispatch`, `promoteDispatch`, `updateJobStatus`, `updateJobPreview`, `bumpJobProgress` (**chỉ tăng 1**), `submitForApproval` (tham số là `jobId`, kèm `fromRoleKey`), `approveAndHandoff`, `requestRevision`, `addJobMessage` (body ≤ 2000 ký tự; sender ∈ boss/seat/coordinator), `answerQuestion`, `raiseQuestion`, `checkResourceHealth`, `registerVideo` (**idempotent theo episodeNumber**; chấp nhận timestamp ISO có offset +09:00).

Quy tắc nghiệp vụ đã khoá cứng trong tầng kiểm duyệt (QA gate):

- **RULE_VOICE_FIXED theo ngôn ngữ**: job EN → giọng George + eleven_v4; job VI → giọng Dũng Anda + eleven_v4. Bàn giao sang sản xuất phải mang đúng handoffMeta này mới qua cổng.
- **roleKey hợp lệ (9 ghế)**: `bien-kich`, `bien-kich-2`, `kiem-duyet`, `san-xuat`, `san-xuat-2`, `san-xuat-3`, `kiem-chung`, `phan-xu`, `bien-tap`. Mọi enum/validator liên quan (presence, addJobMessage, submitForApproval, approveAndHandoff/suggestedNextRoleKey) phải chấp nhận đủ 9 giá trị này.
- **Không có action xoá job** — đây là chủ đích: dữ liệu bảng chỉ thay đổi bằng migration có kiểm chứng.
- Ghế `phan-xu` (Người Phán Xử) **không giữ job** — nó phán quyết tại mọi cổng chuyển giao và phán quyết được ghi vào luồng job_messages của job khác. Đừng "sửa" cho nó có hàng việc riêng.

## 5. Chín ghế và luồng pipeline

Chuỗi chính: **Biên kịch (Sol 6.1 Xhigh) → Kiểm duyệt (DeepSeek) → Sản xuất (George + dựng XL) → Kiểm chứng**. Song song: **Biên tập** (GPT-6 Luna — gói phát hành: tiêu đề/mô tả/tags + sổ tay series) chạy kèm khâu sản xuất; **Người Phán Xử** (Jev) đứng tại mọi cổng.

- Biên kịch có 2 ghế (`bien-kich`, `bien-kich-2`): hàng việc chia sẵn — job queued tập chẵn ≥ 6 thuộc `bien-kich-2`.
- Sản xuất có 3 ghế (`san-xuat`, `san-xuat-2`, `san-xuat-3`): mỗi ghế tối đa 1 tập tại một thời điểm; tập thuộc ghế nào xác định bằng roleKey của job.
- Giao diện tự làm mới mỗi **5 giây**; cảnh 3D có đủ 9 bàn, bảng tên và bong bóng thoại trực tiếp theo presence.

## 6. Điểm yếu đã biết — phần việc chính cho đội mới

Đây là các tồn tại đã được ghi nhận trung thực lúc bàn giao, xếp theo mức ưu tiên:

1. **Khổ điện thoại: bong bóng tên ghế trên cảnh 3D chồng lấn nhau** (P2 — desktop đọc rõ, mobile thì rối). Cần làm lại cơ chế bố cục nhãn 3D cho màn hẹp: thu gọn, ẩn/hiện theo zoom, hoặc thay bằng danh sách ghế 2D khi viewport nhỏ.
2. **Dải tab ở header cuộn ngang nội bộ trên mobile** — trải nghiệm vụn; cân nhắc menu rút gọn.
3. **Danh sách job sẽ phình lớn**: hiện ~104 job, khi pipeline chạy hết pack + các job bàn giao phát sinh sẽ lên vài trăm. Chưa có phân trang/lọc/tìm kiếm đủ tốt — cần lọc theo ghế/trạng thái/số tập, tìm kiếm theo tiêu đề, và ảo hoá danh sách (virtual scroll) để giữ mượt.
4. **Hiệu năng cảnh 3D**: 9 bàn + nhân vật + bong bóng cập nhật 5 giây/lần; cần đo lại FPS trên điện thoại tầm trung và tối ưu (giảm draw call,暂停 render khi tab ẩn).
5. **Trang widget "Studio hôm nay"** còn sơ sài so với dữ liệu đang có (tiến độ pack, số video hoàn thành, ghế đang bận) — đáng nâng cấp thành tổng quan thật.
6. **Kho video** mới ở mức danh sách + link Drive: thiếu xem trước (thumbnail/player nhúng), lọc theo trụ cột nội dung, và thống kê (tổng thời lượng, dung lượng).
7. **Thiếu màn hình chi tiết một job** đủ sâu: xem toàn bộ luồng message, các phán quyết Jev, lịch sử bàn giao theo thời gian (dữ liệu đã có đủ trong job_messages + approvals — chủ yếu là việc trình bày).

## 7. Quy tắc làm việc bắt buộc (rút từ sự cố thật)

1. **TUYỆT ĐỐI không chạy probe/self-test trên dữ liệu thật.** Đã xảy ra 2 lần trong quá trình phát triển: build tự kiểm tra ghi thử lên store thật làm bẩn bảng. Mọi kiểm thử phải chạy trên bản sao sandbox của dữ liệu.
2. Thay đổi dữ liệu bền (đổi roleKey hàng loạt, seed, dọn trùng) phải làm bằng **migration đánh số tiếp nối (0019+)** trong `drizzle/`, có bước kiểm chứng lại trên bảng thật sau khi chạy (số job, số ghế, số video phải khớp tuyệt đối).
3. Giữ nguyên hợp đồng action ở mục 4. Nếu buộc phải mở rộng, thêm mới thay vì sửa chữ ký cũ.
4. Sau mỗi đợt sửa, đối chiếu trực tiếp bằng `getStudio`: presences = 9, tổng job không đổi (trừ khi migration chủ đích thay đổi), videos nguyên vẹn.
5. Không commit khoá bí mật vào mã nguồn — nền tảng giữ khoá ở Vault phía server; mã nguồn hiện tại sạch (không có `.env`).

## 8. Gói bàn giao gồm

- Toàn bộ mã nguồn `client/`, `server/`, `drizzle/`, cấu hình (`package.json`, `bun.lock`, `space.json`, tsconfig), tài liệu nội bộ (`AGENTS.md`, `DATA-PLAN.md`).
- `data/app.db` — ảnh chụp nhất quán của DB thật tại thời điểm bàn giao (để đội mới chạy thử với dữ liệu thật; **không** ghi ngược lên hệ thống đang sống).
- `docs/BACKEND-SPEC-V2.md`, `docs/STUDIO.md` — đặc tả và hiến chương vận hành.
- Không kèm: `node_modules` (chạy `bun install`), thư mục `audits/` của nền tảng, các bản build `dist/`.

---

*Bàn giao ngày 29/11/2026. Hệ thống sản xuất bên ngoài Space (fleet + bộ gác) vẫn do Muse vận hành và tiếp tục gọi các action theo hợp đồng ở mục 4 — đội mới cứ yên tâm sửa tính năng/giao diện trong khuôn khổ các quy tắc trên.*
