use sqlx::SqlitePool;

type WebAuthColumns = (i64, Option<String>, Option<i64>, i64, Option<String>, i64);

#[derive(Debug, Clone)]
pub(crate) struct WebAuthRow {
    pub enabled: i64,
    pub password_hash: Option<String>,
    pub password_updated_at: Option<i64>,
    pub auth_version: i64,
    pub jwt_secret: Option<String>,
    pub session_duration_seconds: i64,
}

pub(crate) async fn load(pool: &SqlitePool) -> Result<Option<WebAuthRow>, String> {
    sqlx::query_as::<_, WebAuthColumns>(
        "SELECT enabled, password_hash, password_updated_at, auth_version, jwt_secret, session_duration_seconds FROM web_auth_config WHERE id = 1",
    )
    .fetch_optional(pool)
    .await
    .map(|row| row.map(web_auth_row))
    .map_err(|error| format!("读取 Web 鉴权配置失败：{error}"))
}

fn web_auth_row(row: WebAuthColumns) -> WebAuthRow {
    WebAuthRow {
        enabled: row.0,
        password_hash: row.1,
        password_updated_at: row.2,
        auth_version: row.3,
        jwt_secret: row.4,
        session_duration_seconds: row.5,
    }
}

pub(crate) async fn update_session_duration(
    pool: &SqlitePool,
    session_duration_seconds: i64,
) -> Result<(), String> {
    sqlx::query("UPDATE web_auth_config SET session_duration_seconds = ? WHERE id = 1")
        .bind(session_duration_seconds)
        .execute(pool)
        .await
        .map_err(|error| format!("保存 Web 管理会话有效期失败：{error}"))?;
    Ok(())
}

pub(crate) async fn initialize_password(
    pool: &SqlitePool,
    password_hash: &str,
    updated_at: i64,
    jwt_secret: &str,
) -> Result<Option<i64>, String> {
    sqlx::query_scalar(
        "INSERT INTO web_auth_config (id, enabled, password_hash, password_updated_at, auth_version, jwt_secret) VALUES (1, 1, ?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET enabled = 1, password_hash = excluded.password_hash, password_updated_at = excluded.password_updated_at, auth_version = web_auth_config.auth_version + 1, bootstrap_token_hash = NULL, bootstrap_token_expires_at = NULL WHERE web_auth_config.password_hash IS NULL AND web_auth_config.password_updated_at IS NULL AND web_auth_config.auth_version < 9223372036854775807 RETURNING auth_version",
    )
    .bind(password_hash)
    .bind(updated_at)
    .bind(jwt_secret)
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("初始化 Web 管理密码失败：{error}"))
}

pub(crate) async fn update_password(
    pool: &SqlitePool,
    password_hash: &str,
    updated_at: i64,
    expected_auth_version: i64,
    expected_password_hash: &str,
) -> Result<bool, String> {
    let result = sqlx::query(
        "UPDATE web_auth_config SET enabled = 1, password_hash = ?, password_updated_at = ?, auth_version = auth_version + 1, bootstrap_token_hash = NULL, bootstrap_token_expires_at = NULL WHERE id = 1 AND auth_version = ? AND password_hash = ?",
    )
    .bind(password_hash)
    .bind(updated_at)
    .bind(expected_auth_version)
    .bind(expected_password_hash)
    .execute(pool)
    .await
    .map_err(|error| format!("修改 Web 管理密码失败：{error}"))?;
    Ok(result.rows_affected() == 1)
}

pub(crate) async fn reset(
    pool: &SqlitePool,
    jwt_secret: &str,
    password_hash: &str,
    updated_at: i64,
) -> Result<Option<i64>, String> {
    sqlx::query_scalar(
        "INSERT INTO web_auth_config (id, enabled, password_hash, password_updated_at, auth_version, jwt_secret) VALUES (1, 1, ?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET enabled = 1, password_hash = excluded.password_hash, password_updated_at = excluded.password_updated_at, auth_version = web_auth_config.auth_version + 1, jwt_secret = COALESCE(NULLIF(web_auth_config.jwt_secret, ''), excluded.jwt_secret), bootstrap_token_hash = NULL, bootstrap_token_expires_at = NULL WHERE web_auth_config.auth_version > 0 AND web_auth_config.auth_version < 9223372036854775807 RETURNING auth_version",
    )
    .bind(password_hash)
    .bind(updated_at)
    .bind(jwt_secret)
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("重置 Web 鉴权配置失败：{error}"))
}
