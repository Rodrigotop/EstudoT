-- Atlas Study: armazenamento do snapshot JSON atual do aplicativo.
-- Execute uma vez no banco MySQL do Railway.
CREATE TABLE IF NOT EXISTS atlas_study_state (
  singleton_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  payload JSON NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO atlas_study_state (singleton_id, payload, revision)
VALUES (1, NULL, 0);
