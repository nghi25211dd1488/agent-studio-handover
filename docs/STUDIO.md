# AGENT STUDIO — Điều lệ vận hành

Không gian sản xuất chuyên nghiệp của Tun bee, do Muse điều phối.
Mọi việc chạy qua 4 vai trò cố định (thư mục `roles/`), mỗi vai có model
và đường chạy riêng đã kiểm chứng sống. Trạng thái việc nằm ở
`board/BOARD.md` — tắt chat hay thay máy ảo cũng không mất việc.

## Luồng việc chuẩn
1. Anh ra đề bài trong chat → Muse ghi vào BOARD (hàng "Tiếp nhận").
2. Muse phân vai: nghiên cứu → biên kịch → sản xuất → kiểm chứng.
3. Mỗi vai chạy bằng runner trong `bin/`, kết quả ghi file + log tiến độ.
4. Kiểm chứng đạt mới báo anh. Số liệu phải đếm/đo thật, không báo miệng.
5. Cổng cuối: tai anh chấm giọng, mắt anh chấm hình — không ai thay được.

## Quyền điều phối (anh ủy quyền 06:27 JST 29/11/2026)
- Anh chỉ phê duyệt **ý tưởng ban đầu** (chủ đề/kế hoạch từng đợt video).
- Mọi chuyển giao giữa các ghế, sắp xếp thứ tự, duyệt bàn giao
  (approveAndHandoff), yêu cầu sửa (requestRevision) và nghiệm thu trong
  pipeline đều do **Muse tự quyết và tự thực hiện**, chạy thẳng đến khi
  video hoàn thiện và lên Drive mới báo anh.
- Kế hoạch 30 video Boring History (tập 1–3 đã/đang làm + 27 tập trong
  `~/workspace/your_files/ke-hoach-27-video-boring-history.md`) đã được anh
  phê duyệt 29/11/2026 — Muse tự sản xuất lần lượt đủ 30 video.
- **ĐỔI HƯỚNG 06:36 29/11/2026:** các video đã làm (tập 1 EN, tập 1–3 VI)
  chỉ là BẢN NHÁP. Kênh chính thức tập trung vào TIẾNG ANH. Tuyến tiếng Việt
  đã dừng hẳn (TTS tập 3 dừng ở chương 11/20, mọi việc VI đóng băng ở
  paused_for_input).
- **KẾ HOẠCH CHÍNH THỨC — PACK 100 TẬP TIẾNG ANH (anh chốt 06:53 29/11/2026,**
  thay cả kế hoạch 30 video Muse tự soạn — bản đó bị loại bỏ): tài liệu
  "100 Sleep History Video Ideas" (Drive id `1gilxGKyBJBDgW0WOjkgRXAQyvQYAKhSC`,
  bản sao `~/workspace/sleep-history-100/PLAN-100-EPISODES.md`) + bộ JSON
  100 tập 002–101 tại `~/workspace/sleep-history-100/` (manifest
  `000_manifest.json`, 10 trụ cột × 10 tập, nhịp phát hành gợi ý 3 video/tuần).
  Mỗi tập: 12 chương theo blueprint sẵn (llm_chapter_prompt + visual_prompt +
  SFX prompt), Biên kịch Sol viết narration_text ~4.500–4.800 từ theo prompt
  từng chương (kèm 2 câu cuối chương trước), giọng George eleven_v4, video
  ~45 phút. Tập 001 (Roman Baker) làm lại theo chuẩn mở đầu mới. Sản xuất
  chạy liên tục theo quyền điều phối đã ủy quyền; bảng đã có việc cho
  001–011, bộ gác bảng chạy theo thân mới (chỉ việc "Ep … EN").
  **Quy trình khép kín bắt buộc (anh chốt 07:00 29/11/2026):** Biên kịch =
  Sol (xc/gpt-6.1-sol, xhigh) viết theo llm_chapter_prompt; **DeepSeek V4.1
  Flash kiểm lại nội dung** (an toàn ru ngủ, bám notes/thuật ngữ, liền mạch,
  độ dài) — bị gắn cờ thì Sol viết lại chương đó, kiểm lại tối đa 1 vòng.
  Driver có sẵn: `scripts/pack/write_pack_episode.py`,
  `review_pack_episode.py`, `produce_pack_episode.py`, `build_pack_xl.py`.
  Tiến độ cập nhật 100% lên bảng Agent Studio (anh kiểm soát tại đó, không
  báo chat liên tục); chat chỉ nhận tin khi một video lên Drive hoặc nghẽn.
- **ĐỔI GHẾ 07:29 29/11/2026 (lệnh anh):** ghế Nghiên cứu/Hydrogen → **KIỂM
  DUYỆT** (DeepSeek V4.1 Flash, soát nội dung sau khi Sol viết — chuỗi ghế
  chính thức: Biên kịch → Kiểm duyệt → Sản xuất → Kiểm chứng). Ghế Neon →
  **NGƯỜI PHÁN XỬ** chạy Jev của Typesafe: quyết thay anh các thắc mắc chưa có lệnh đứng
  bao phủ (driver `scripts/pack/judge_jev.py`, POST /v1/systemone, model
  `jev-latest`; anh chỉ định Jev thay Clef lúc 07:34 29/11; từ 07:37 chạy THẲNG TypeSafe chính thức (key qua connector custom.typesafe, đã kiểm chứng sống), và 07:45 anh KÍCH HOẠT: Jev phán quyết tại MỌI cổng chuyển giao — mỗi ghế làm xong phải gửi yêu cầu quyết định cho Jev (đi tiếp / sửa 1 vòng / escalate), phán quyết ghi lên luồng việc kèm xác suất + độ tin cậy); phán quyết phải ghi lên luồng việc kèm độ tin cậy; lệnh đứng
  của anh nằm ngoài thẩm quyền Phán Xử. Bảng tự làm mới mỗi 5 giây.
  **Đã gỡ nghẽn 07:37–07:45 29/11:** Phán Xử chạy THẲNG TypeSafe chính
  thức bằng key của anh (connector custom.typesafe; kiểm chứng sống:
  GET /v1/models 200, phán quyết thử 0,92) — không qua Experiential nữa.
- **GHẾ BIÊN TẬP (anh lập 07:54 29/11/2026):** GPT-6 Luna (reasoning high,
  Experiential, pool free chung với Kiểm duyệt) — chạy song song với Sản
  xuất sau khi kịch bản được duyệt: gói phát hành từng tập (tiêu đề
  YouTube, mô tả, tags, danh sách chương) + tóm tắt vào sổ tay series
  (`scripts/pack/series_bible.json`) + canh trùng lặp giữa các tập.
  Driver: `scripts/pack/edit_pack_episode.py`; hồ sơ: `roles/bien-tap.md`.
  Đã chạy thật cho Ep 002 (package.json xong, 0 cờ trùng lặp).
- **MỞ RỘNG TỐC ĐỘ (anh chốt 08:13–08:16 29/11/2026, thay cơ chế 2 làn
  vừa đặt trước đó vài phút):** Sản xuất thành **3 GHẾ SONG SONG**
  (san-xuat, san-xuat-2, san-xuat-3 — mỗi ghế tối đa 1 tập, bàn 3D riêng);
  thêm **ghế Biên kịch 2** (bien-kich-2) với cấu hình khoá cứng giống hệt
  ghế gốc: **chỉ Sol 6.1 Xhigh** qua write_pack_episode.py, cấm model khác
  viết narration; hàng việc pack chia sẵn theo ghế (job queued số tập chẵn
  ≥6 chuyển sang bien-kich-2). **Docker XL: anh cho dùng THOẢI MÁI — tạo
  bao nhiêu sandbox tuỳ nhu cầu tác vụ, không cần tiết kiệm**; mỗi tập một
  sandbox riêng epNNN-render, dựng xong thì stop. Thân bộ gác đã cập nhật
  theo đội hình mới (tối đa 5 việc/lượt: 3 sản xuất + 2 khâu trước).
- **NÂNG CẤP NHẮM 100 VIDEO / 10 TIẾNG (anh duyệt 08:20 29/11/2026):**
  động cơ chuyển từ "bộ gác dắt tay từng khâu" sang **FLEET tự chạy**:
  `scripts/pack/run_episode_e2e.py` chạy trọn gói 1 tập (viết → soát →
  cổng Jev → gói Luna bản nhẹ → audio → chờ ảnh → dựng XL → QA → cổng
  Jev → Drive), `fleet_manager.py` chạy thường trực bằng systemd service
  `agent-studio-fleet` (tối đa 6 tập song song, semaphore audio 3),
  nhận nuôi runner qua runner.pid nên khởi động lại không sinh trùng.
  Bộ gác đổi vai thành **harvester**: giữ fleet sống (gồm làm mới
  `fleet_env.json` — HOME + proxy egress — mỗi lượt), sinh ảnh cho tập
  chờ, đồng bộ bảng + Kho video. Bài học môi trường: service systemd có
  HOME=/root và không có proxy → driver pack + sbx lỗi hàng loạt; runner
  đọc fleet_env.json để lấy đúng. Thử nghiệm 08:28: 5 tập 002–006 chạy
  đồng thời; Ep 004 soát pass 0 cờ + Jev 0,82 proceed trong ~1 phút;
  Ep 002 đang dựng trên sandbox ep002-render của riêng nó.
- Chỉ dừng hỏi anh khi: chủ đề mới ngoài kế hoạch đã duyệt, hoặc điểm nghẽn
  cứng (hết quota/key, lỗi không qua được sau 2 lần thử lại).

## Luật cứng của studio
- Tiếng Việt chỉ đọc bằng eleven_v4, giọng E (Dũng Anda) cho mọi video.
- Video từ tập 2 trở đi: nhạc nền ngay từ đầu (music bed −34 LUFS).
- **Chuẩn mở đầu (anh chốt 29/11/2026 sau khi nghe bản nháp):** ~25 giây
  nhạc nhẹ mở đầu KHÔNG lời → lời chào + giới thiệu theo mẫu cố định →
  nghỉ nhạc ~3 giây → vào chương 1. Đuôi ru ngủ 3 phút cuối video.
- **Chuẩn lưu trữ tiếng Anh:** thư mục Drive "Agent Studio"
  (id `1JbvN8bI_1RdlUhtWF5JKMjTqKSxry0nv`), tên file đánh số
  `001 - <Title>.mp4` … `030 - <Title>.mp4` theo thứ tự sản xuất.
- Nghiên cứu: DeepSeek V4.1 Flash qua Experiential Labs (từ 29/11/2026,
  thay Hydrogen — vướng quota 429 và quá tải 503). Gemini: việc thật dùng
  Argon/Neon khi có quota (anh đã cấm Hydrogen cho việc chốt từ 16/11/2026).
- Chuẩn JSON của tập (schema 1.0.0, mẫu ep01): Nghiên cứu nạp chi tiết vào
  research_details + khung chapters; Biên kịch ghi narration_text vào đúng
  chapters[]. Không làm sản phẩm rời ngoài JSON của tập.
- Xingchi là reseller bên thứ ba — nhãn model không tự kiểm chứng được;
  sản phẩm của nó luôn qua kiểm chứng của Muse trước khi giao.
- Retry API tối đa 2 lần mỗi khâu; lỗi thì log và dừng, không vòng lặp đốt quota.
- Không bao giờ in/log giá trị API key. Key đi qua Secure Vault/surrogate.

## Đường model đã kiểm chứng (28/11/2026)
| Vai | Model | Đường chạy | Trạng thái |
|---|---|---|---|
| Biên kịch | xc/gpt-6.1-sol (xhigh) | `bin/run-xc.sh` (codex9) | ✅ sống, đã viết ep1+ep2 |
| Nghiên cứu | DeepSeek V4.1 Flash | Experiential Labs API trực tiếp (max_tokens ≥16000) | ✅ sống, free 1M token/ngày (từ 29/11/2026) |
| Sản xuất | ElevenLabs v4 + giọng E | elevenlabs-video-studio | ✅ sống, ep1 EN đã lên Drive |
| Kiểm chứng | Muse (điều phối) | trong chat | ✅ |
| (Ghế trống) | Gemini 4 Neon | `gemini-neon` | ⏳ chờ key project có billing (Free quota = 0) |
