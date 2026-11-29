# ĐẶC TẢ BACKEND SCHEMA & HỢP ĐỒNG API — AGENT STUDIO v2

- **Hệ thống:** Agent Studio trên nền Muse Space (fullstack, dữ liệu bền)
- **Mục tiêu:** Nâng cấp từ bảng theo dõi thủ công (6 action) sang nền tảng điều phối AI theo sự kiện (duyệt giao thi công 1 chạm, hỏi–đáp tức thì với chủ studio, đồng bộ phòng 3D thời gian thực, cổng kiểm chứng 4 luật cứng tự động và quản lý 10 nguồn AI an toàn).
- **Nguyên tắc bắt buộc:** Tương thích ngược 100% với 6 action đang chạy thật và 7 job hiện hữu; không phá vỡ dữ liệu đang lưu.

## 1. Kiến trúc tổng quan & Vòng đời trạng thái

Mọi công việc (`Job`) đi qua một máy trạng thái thống nhất để backend tự điều phối giữa 5 ghế (`bien-kich`, `nghien-cuu`, `san-xuat`, `kiem-chung`, `neon`) và Chủ studio (`tun-bee`):

| Trạng thái (`status`) | Ý nghĩa vận hành | Ai kích hoạt chuyển tiếp |
|---|---|---|
| `running` | Ghế phụ trách đang xử lý trực tiếp | `promoteDispatch`, `approveAndHandoff`, `requestRevision`, `answerQuestion` |
| `paused_for_input` | Tạm treo vì đội thi công đang có câu hỏi chờ chủ chốt (tương thích ngược hiển thị trong nhóm `waiting_user` nếu client cũ) | `raiseQuestion` (từ worker) |
| `waiting_user` | Đã hoàn tất bước hiện tại hoặc cần chủ studio duyệt / bổ sung key | `submitForApproval`, `updateJobStatus` |
| `done` | Đã nghiệm thu hoặc đã bàn giao xong sang trạm kế tiếp | `approveAndHandoff`, `updateJobStatus` |

## 2. Đặc tả Schema Dữ liệu (Core Models)

### 2.1. `Job` (Mở rộng tương thích ngược)

Giữ nguyên 100% các trường hiện có (`id`, `slug`, `title`, `detail`, `roleKey`, `status`, `progressDone`, `progressTotal`, `progressLabel`, `updatedAt`), bổ sung các trường tùy chọn cho v2:

```json
{
  "id": "job-2",
  "slug": "tap-1-vi-tho-lam-banh",
  "title": "Tập 1 VI — Thợ làm bánh: đọc giọng E + dựng lại video + nhạc nền → Drive",
  "detail": "Đang xử lý giọng đọc Dũng Anda (eleven_v4) và ghép nhạc nền.",
  "roleKey": "san-xuat",
  "status": "running",
  "progressDone": 2,
  "progressTotal": 5,
  "progressLabel": "bước",
  "updatedAt": "2026-11-28T15:20:00Z",

  "episodeNumber": 1,
  "language": "vi",
  "parentJobId": "job-4",
  "revisionCount": 0,
  "activeQuestionId": "qa-1",
  "artifacts": [
    {
      "id": "art-101",
      "type": "audio_preview",
      "label": "Bản nghe thử giọng Dũng Anda (15s)",
      "url": "https://drive.google.com/file/d/...",
      "version": 1,
      "createdAt": "2026-11-28T15:18:00Z"
    }
  ],
  "qaReport": {
    "passed": true,
    "checkedBy": "kiem-chung",
    "violations": []
  }
}
```

### 2.2. `ApprovalRequest` (Báo cáo chờ Chủ studio duyệt & chuyển đội thi công)

```json
{
  "id": "apr-1",
  "sourceJobId": "job-1",
  "fromRoleKey": "bien-kich",
  "suggestedNextRoleKey": "san-xuat",
  "title": "Tập 2 VI — Người giặt đồ ở Pompeii (20/20 chương)",
  "summary": "Đã hoàn tất 20 chương kịch bản tiếng Việt. Chờ duyệt để chuyển Sản xuất đọc giọng Dũng Anda (eleven_v4) + nhạc nền từ đầu.",
  "suggestedNextBrief": "Tập 2 VI — Người giặt đồ ở Pompeii: đọc giọng Dũng Anda (eleven_v4) + nhạc nền ngay từ đầu + dựng video → Drive",
  "artifactIds": ["art-201"],
  "status": "pending",
  "revisionNote": null,
  "createdAt": "2026-11-28T15:25:00Z",
  "resolvedAt": null
}
```

### 2.3. `AgentQuestion` (Kênh Hỏi–Đáp tức thì từ đội thi công)

```json
{
  "id": "qa-1",
  "jobId": "job-2",
  "fromRoleKey": "san-xuat",
  "question": "Đoạn mở đầu Tập 1 VI cho nhạc nền êm vào ngay 00:00 hay để giọng Dũng Anda đọc trước 3 giây rồi mới fade nhạc?",
  "quickOptions": [
    "Nhạc nền vào ngay từ đầu (-22dB)",
    "Giọng vào trước 3 giây rồi fade nhạc",
    "Để Muse QA nghe thử cả 2 bản"
  ],
  "status": "open",
  "bossReply": null,
  "resumeContext": {
    "stepKey": "audio_mix_intro",
    "checkpointId": "ckpt-8821"
  },
  "createdAt": "2026-11-28T15:26:00Z",
  "answeredAt": null
}
```

### 2.4. `AgentPresence` (Trạng thái sống cho Phòng làm việc 3D)

```json
{
  "roleKey": "san-xuat",
  "seatStatus": "working",
  "locked": false,
  "lockReason": null,
  "location": "desk",
  "activeJobId": "job-2",
  "bubbleText": "Đang dựng âm thanh Tập 1 VI",
  "updatedAt": "2026-11-28T15:26:10Z"
}
```

### 2.5. `ResourceProvider` (10 nguồn AI — Tách hoàn toàn khỏi API Key)

API Key lưu trong Secret Vault phía server (ví dụ `vaultSecretRef: "ELEVENLABS_API_KEY"`), **tuyệt đối không xuất ra JSON gửi về UI**.

```json
{
  "id": "res-flow",
  "name": "Flow (Google)",
  "category": "video_audio",
  "quotaSummary": "~25.000 credits (+ Flow Music 10.530 credits)",
  "healthStatus": "healthy",
  "lastVerifiedAt": "2026-11-28T08:00:00Z",
  "expiresAt": "2026-12-05T23:59:59Z",
  "warningNote": "Veo 3.1 ngừng 05/12/2026",
  "commercialAllowed": true,
  "allowedForFinalOutput": true,
  "vaultSecretRef": "FLOW_CREDENTIAL_REF"
}
```

## 3. Hợp đồng Action / API chi tiết

### 3.1. Nhóm 6 Action lõi (Giữ nguyên 100%)

| Action | Tham số đầu vào | Thay đổi tương thích ngược ở v2 |
|---|---|---|
| `getStudio` | — | Trả thêm `approvals[]`, `questions[]`, `presences[]`, `resources[]` bên cạnh `jobs[]` và `dispatches[]` cũ |
| `addDispatch` | `{ brief, roleKey }` | Giữ nguyên; phát thêm sự kiện `dispatch.created` |
| `deleteDispatch` | `{ id }` | Giữ nguyên; phát thêm sự kiện `dispatch.deleted` |
| `promoteDispatch` | `{ id }` | Giữ nguyên; phát thêm `job.created` và `agent.moved` (đưa nhân vật về bàn) |
| `updateJobStatus` | `{ id, status }` | Giữ nguyên; tự động đồng bộ `AgentPresence` của ghế tương ứng |
| `bumpJobProgress` | `{ id }` | Giữ nguyên giới hạn `progressDone <= progressTotal`; hỗ trợ thêm gọi tự động từ worker |

### 3.2. Nhóm 6 Action nâng cao mới cho Agent Studio v2

#### 1. `submitForApproval` (Worker / Muse gọi khi xong trạm)

- **Input:**
```json
{
  "jobId": "job-1",
  "fromRoleKey": "bien-kich",
  "suggestedNextRoleKey": "san-xuat",
  "summary": "Hoàn tất 20 chương kịch bản Tập 2 VI — Người giặt đồ ở Pompeii.",
  "suggestedNextBrief": "Tập 2 VI — Người giặt đồ ở Pompeii: đọc giọng Dũng Anda (eleven_v4) + nhạc nền từ đầu + dựng video → Drive",
  "artifactIds": ["art-201"]
}
```
- **Hành vi backend:** Đổi `job.status = "waiting_user"`, tạo bản ghi `ApprovalRequest`, phát sự kiện `approval.created` và gửi thông báo đẩy cho Tun bee.

#### 2. `approveAndHandoff` (Chủ studio bấm "Duyệt & Chuyển đội thi công làm luôn")

- **Input:**
```json
{
  "approvalId": "apr-1",
  "targetRoleKey": "san-xuat",
  "overrideBrief": null,
  "autoStart": true
}
```
- **Hành vi backend (atomic transaction):**
  1. Đánh dấu `ApprovalRequest.status = "approved"`.
  2. Cập nhật `sourceJob.status = "done"`.
  3. Chạy kiểm tra sơ bộ qua QA Policy Gate (nếu giao sang `san-xuat`, tự gắn metadata bắt buộc: `voice = "Dũng Anda"`, `ttsModel = "eleven_v4"`, `bgmFromStart = episodeNumber >= 2`).
  4. Tạo `Job` mới cho `targetRoleKey` với `parentJobId = sourceJobId`, `status = autoStart ? "running" : "waiting_user"`, kế thừa `artifacts[]` đầu vào.
  5. Đẩy gói việc vào hàng đợi worker của `targetRoleKey` và phát sự kiện `handoff.triggered` để phòng 3D diễn hoạt gói bàn giao bay sang bàn nhận việc.
- **Response:**
```json
{
  "ok": true,
  "closedJobId": "job-1",
  "createdJob": { "id": "job-8", "roleKey": "san-xuat", "status": "running" }
}
```

#### 3. `requestRevision` (Chủ studio bấm "Yêu cầu sửa")

- **Input:**
```json
{
  "approvalId": "apr-1",
  "feedback": "Rút gọn lời mở đầu chương 1 cho êm hơn, giữ nhịp kể chậm."
}
```
- **Hành vi backend:** Đánh dấu `ApprovalRequest.status = "revision"`, tăng `job.revisionCount += 1`, trả `job.status = "running"`, đẩy `feedback` vào ngữ cảnh chạy lại của worker `fromRoleKey`, phát sự kiện `job.revision_requested`.

#### 4. `raiseQuestion` (Đội thi công hỏi nóng chủ studio)

- **Input:**
```json
{
  "jobId": "job-2",
  "fromRoleKey": "san-xuat",
  "question": "Đoạn mở đầu Tập 1 VI cho nhạc nền vào ngay 00:00 hay sau 3 giây?",
  "quickOptions": ["Nhạc nền vào ngay từ đầu (-22dB)", "Giọng vào trước 3 giây"],
  "checkpointId": "ckpt-8821"
}
```
- **Hành vi backend:** Lưu `AgentQuestion` trạng thái `open`, tạm treo worker tại `checkpointId`, gắn `job.activeQuestionId`, phát sự kiện `question.created` (bật chấm `?` màu hổ phách trên đầu nhân vật 3D) và gửi Push Alert lên iPhone.

#### 5. `answerQuestion` (Chủ studio chốt lệnh trả lời)

- **Input:**
```json
{
  "questionId": "qa-1",
  "reply": "Nhạc nền vào ngay từ đầu (-22dB)"
}
```
- **Hành vi backend:** Đóng `AgentQuestion.status = "answered"`, lưu `bossReply`, xoá `job.activeQuestionId`, tự động **resume** worker tại `checkpointId` kèm chỉ đạo mới của chủ, phát sự kiện `question.answered` và `agent.moved` về lại bàn làm việc.

#### 6. `checkResourceHealth` (Cron định kỳ + nút kiểm tra thủ công)

- **Input:** `{ "providerIds": ["all"] }`
- **Hành vi backend:** Ping nhẹ các nguồn AI từ server, cập nhật `healthStatus` và cảnh báo `expiresAt < 14 ngày`. Đặc biệt, nếu kiểm tra thấy key Gemini project có billing đã hoạt động cho model Neon (`quota > 0`), tự động mở khoá `AgentPresence(neon).locked = false` và báo lên Bàn Chủ Studio.

## 4. Hợp đồng Sự kiện Thời gian thực (SSE / WebSocket)

Kết nối 1 luồng duy nhất `GET /api/studio/events` (SSE) hoặc `wss://.../studio` để đồng bộ toàn bộ giao diện (đặc biệt mượt trên iPhone Safari):

| Tên sự kiện (`event`) | Payload chính | Hiệu ứng trên giao diện |
|---|---|---|
| `job.progress` | `{ jobId, progressDone, progressTotal, progressLabel }` | Cập nhật thanh tiến độ Khu A & Khu C không cần reload |
| `agent.moved` | `{ roleKey, location, x, y, bubbleText }` | Di chuyển nhân vật 3D mượt trên sàn Khu B |
| `handoff.triggered` | `{ fromRoleKey, toRoleKey, jobId, label }` | Hiệu ứng gói bàn giao bay từ bàn giao → Bàn Chủ → bàn nhận |
| `approval.created` | `{ approval }` | Đẩy thẻ chờ duyệt mới lên Bàn Chủ Studio + tăng số badge |
| `question.created` | `{ question }` | Hiện thẻ câu hỏi nóng + bật dấu `?` hổ phách trên nhân vật 3D |
| `question.answered` | `{ questionId, fromRoleKey, reply }` | Chuyển thẻ câu hỏi sang đã chốt + nhân vật quay lại làm việc |
| `resource.alert` | `{ providerId, daysLeft, message }` | Gắn cảnh báo hạn dùng trên Khu E (vd mốc 04/12, 05/12, 10/12/2026) |

## 5. Đặc tả Cổng Kiểm chứng Tự động (4 Luật cứng Studio)

Mọi lệnh tạo sản phẩm ở trạm `san-xuat` hoặc nghiệm thu ở `kiem-chung` đều phải đi qua hàm `validateStudioPolicy(job, payload)` phía backend trước khi thực thi:

| Mã luật | Luật cứng | Điều kiện kiểm tra phía Backend | Hành động khi vi phạm |
|---|---|---|---|
| `RULE_VI_TTS_MODEL` | Tiếng Việt chỉ dùng `eleven_v4` | `job.language === "vi"` và `payload.ttsModel !== "eleven_v4"` | Chặn lệnh gọi API, trả lỗi `422 POLICY_VIOLATION` |
| `RULE_VOICE_FIXED` | Giọng đọc cố định Dũng Anda | `payload.voiceName !== "Dũng Anda"` | Chặn lệnh gọi API, tự gợi ý chuyển về giọng Dũng Anda |
| `RULE_EP2_BGM` | Từ tập 2 phải có nhạc nền từ đầu | `job.episodeNumber >= 2` và `payload.bgmStartSec !== 0` | Chặn bước xuất video cuối, gửi cảnh báo sang `kiem-chung` |
| `RULE_NO_HYDROGEN_FINAL` | Không dùng Hydrogen cho sản phẩm cuối | `payload.isFinalOutput === true` và `payload.model.includes("hydrogen")` | Chặn xuất xưởng, yêu cầu chuyển sang model được phép |

## 6. Bảo mật & Lộ trình triển khai 3 pha (Zero Downtime)

1. **Pha 1 — Nền tảng Duyệt & Hỏi–Đáp (1–2 ngày):** Thêm 2 bảng `ApprovalRequest` và `AgentQuestion`; triển khai 4 action `submitForApproval`, `approveAndHandoff`, `requestRevision`, `raiseQuestion`, `answerQuestion`; giữ nguyên toàn bộ 6 action cũ và 7 job hiện tại.
2. **Pha 2 — Đồng bộ 3D & Luật cứng (2–3 ngày):** Mở luồng SSE `/api/studio/events` cập nhật tiến độ và di chuyển 3D trực tiếp; bật `validateStudioPolicy` cho 4 luật cứng; gắn `artifacts[]` (nghe thử audio / link Drive) vào thẻ duyệt.
3. **Pha 3 — Secret Vault & Smart Router 10 nguồn AI (3–5 ngày):** Chuyển toàn bộ API key vào Secret Vault (tuyệt đối không để key hay email đăng nhập trong payload trả về client); bật cron `checkResourceHealth` để tự mở khoá ghế `neon` khi có billing và điều phối hạn mức tối ưu giữa 10 nguồn AI.
