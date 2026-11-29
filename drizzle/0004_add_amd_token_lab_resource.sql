INSERT OR IGNORE INTO resources (
  id, name, category, quota_summary, health_status,
  last_verified_at, expires_at, warning_note,
  commercial_allowed, allowed_for_final_output, vault_secret_ref, neon_quota
) VALUES (
  'res-11-amd-tokenlab',
  'AMD Token Lab',
  'text',
  '10 điểm API miễn phí · 20 req/min · có DeepSeek-V4-Flash',
  'warning',
  1795824000000,
  1796860800000,
  'Hết hạn 10/12/2026',
  1,
  0,
  'AMD_TOKENLAB_API_KEY',
  NULL
);
