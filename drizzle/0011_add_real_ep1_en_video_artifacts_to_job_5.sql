UPDATE jobs
SET artifacts = '[{"id":"art-ep1-en-video-original","type":"video","label":"Tập 1 EN — Roman Baker (bản gốc)","url":"https://drive.google.com/file/d/1xfTYQ2TNGb0qoRBCYB8_FAXSsJC8ugrp/view","version":1,"createdAt":"2026-11-28T05:43:00.000Z","previewDurationSec":1958,"voiceMeta":"George · eleven_v4 · 1920×1080 · lời dẫn −16 LUFS"},{"id":"art-ep1-en-video-music","type":"video","label":"Tập 1 EN — Roman Baker (bản có nhạc nền)","url":"https://drive.google.com/file/d/1_lkZDqWeNQ0dAVqkCOxsiQvv1SI8Fe5N/view","version":1,"createdAt":"2026-11-28T05:43:00.000Z","previewDurationSec":1958,"voiceMeta":"George · eleven_v4 · music bed −34 LUFS"}]'
WHERE id = 5
  AND slug = 'ep1-en-drive-done'
  AND role_key = 'san-xuat'
  AND episode_number = 1
  AND language = 'en'
  AND artifacts = '[]';
