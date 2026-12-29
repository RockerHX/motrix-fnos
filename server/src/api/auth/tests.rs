use super::*;
use crate::app::{
    bootstrap_http_app_state, HttpAppState, ServerRuntimeConfig, DEFAULT_HTTP_ADDR,
    DEFAULT_JSONRPC_ADDR,
};
use axum::body::{to_bytes, Body};
use axum::http::{Request, StatusCode};
use axum::middleware;
use axum::response::Response;
use axum::routing::get;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tower::ServiceExt;

static TEMP_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

#[tokio::test]
async fn web_initialization_is_removed_and_unconfigured_management_is_protected() {
    let state = test_state("anonymous-setup").await;
    let router = public_routes().with_state(state.clone());
    for body in [
        json!({"password": "correct horse battery"}),
        json!({"bootstrapToken": "A".repeat(43), "password": "correct horse battery"}),
    ] {
        let response = send(&router, "POST", "/auth/setup", Some(body), None).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert!(state.auth.service.state().await.unwrap().setup_required);
    }
    let status = json_body(send(&router, "GET", "/auth/status", None, None).await).await;
    assert_eq!(status["setupRequired"], true);
    assert!(status.get("bootstrapToken").is_none());
    let protected = Router::new()
        .route("/protected", get(get_probe))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            management_auth,
        ))
        .with_state(state);
    assert_eq!(
        send(&protected, "GET", "/protected", None, None)
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn installation_then_login_returns_bearer_tokens_without_cookies() {
    let state = test_state("login").await;
    let router = public_routes().with_state(state.clone());

    let setup = initialize_and_login(&state, &router, "correct horse battery").await;
    assert_eq!(setup.status(), StatusCode::OK);
    assert!(setup.headers().get("set-cookie").is_none());
    let setup_body = json_body(setup).await;
    let setup_token = setup_body["accessToken"].as_str().expect("setup token");
    assert!(!setup_token.is_empty());
    assert_eq!(setup_body["authenticated"], true);

    let status = send(&router, "GET", "/auth/status", None, Some(setup_token)).await;
    let status_body = json_body(status).await;
    assert_eq!(status_body["authenticated"], true);
    assert!(status_body.get("accessToken").is_none());

    let login = send(
        &router,
        "POST",
        "/auth/login",
        Some(json!({"password": "correct horse battery"})),
        None,
    )
    .await;
    assert_eq!(login.status(), StatusCode::OK);
    assert!(login.headers().get("set-cookie").is_none());
    assert!(json_body(login).await["accessToken"].is_string());
}

#[tokio::test]
async fn session_duration_requires_admin_token_and_changes_future_login_lifetime() {
    let state = test_state("session-duration").await;
    let router = crate::api::management_router(state.clone());
    state
        .auth
        .service
        .initialize_password("correct horse battery")
        .await
        .expect("password should initialize");
    let auth_state = state.auth.service.state().await.unwrap();
    let token = state
        .auth
        .service
        .issue_admin_token(&auth_state)
        .await
        .unwrap();

    let unauthorized = send(
        &router,
        "PUT",
        "/api/auth/session-duration",
        Some(json!({"sessionDurationSeconds": 8 * 24 * 60 * 60})),
        None,
    )
    .await;
    assert_eq!(unauthorized.status(), StatusCode::UNAUTHORIZED);

    let updated = send(
        &router,
        "PUT",
        "/api/auth/session-duration",
        Some(json!({"sessionDurationSeconds": 8 * 24 * 60 * 60})),
        Some(&token),
    )
    .await;
    assert_eq!(updated.status(), StatusCode::OK);
    assert_eq!(
        json_body(updated).await["sessionDurationSeconds"],
        8 * 24 * 60 * 60
    );

    let login = send(
        &router,
        "POST",
        "/api/auth/login",
        Some(json!({"password": "correct horse battery"})),
        None,
    )
    .await;
    let login_body = json_body(login).await;
    assert_eq!(login_body["sessionDurationSeconds"], 8 * 24 * 60 * 60);
    let next_token = login_body["accessToken"].as_str().unwrap();
    let claims = state
        .auth
        .service
        .validate_admin_token(next_token, auth_state.auth_version)
        .await
        .unwrap();
    assert_eq!(claims.exp - claims.iat, 8 * 24 * 60 * 60);
}

#[tokio::test]
async fn protected_management_requests_report_bearer_failure_codes() {
    let state = test_state("codes").await;
    let public = public_routes().with_state(state.clone());
    let setup = initialize_and_login(&state, &public, "correct horse battery").await;
    let token = json_body(setup).await["accessToken"]
        .as_str()
        .unwrap()
        .to_string();
    let protected = Router::new()
        .route("/protected", get(get_probe))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            management_auth,
        ))
        .with_state(state.clone());

    let missing = protected
        .clone()
        .oneshot(Request::get("/protected").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(missing.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(json_body(missing).await["code"], "jwt_missing");

    let malformed = protected
        .clone()
        .oneshot(
            Request::get("/protected")
                .header("authorization", "Basic x")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(json_body(malformed).await["code"], "jwt_malformed");

    let valid = protected
        .clone()
        .oneshot(
            Request::get("/protected")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(valid.status(), StatusCode::OK);

    let invalid = protected
        .clone()
        .oneshot(
            Request::get("/protected")
                .header("authorization", format!("Bearer {}", tamper_token(&token)))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(json_body(invalid).await["code"], "jwt_invalid");

    state
        .auth
        .service
        .change_password("correct horse battery", "replacement password")
        .await
        .expect("password should change");
    let version_mismatch = protected
        .oneshot(
            Request::get("/protected")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(
        json_body(version_mismatch).await["code"],
        "jwt_auth_version_mismatch"
    );
}

#[tokio::test]
async fn password_changes_accept_current_password_without_a_bearer_token() {
    let state = test_state("invalidate").await;
    let public = public_routes().with_state(state.clone());
    let setup = initialize_and_login(&state, &public, "correct horse battery").await;
    let old_token = json_body(setup).await["accessToken"]
        .as_str()
        .unwrap()
        .to_string();
    let changed = send(&public, "PUT", "/auth/password", Some(json!({"currentPassword": "correct horse battery", "newPassword": "replacement password"})), None).await;
    assert_eq!(changed.status(), StatusCode::OK);

    let old_status = send(&public, "GET", "/auth/status", None, Some(&old_token)).await;
    assert_eq!(json_body(old_status).await["authenticated"], false);
    let new_token = json_body(changed).await["accessToken"]
        .as_str()
        .unwrap()
        .to_string();
    let new_status = send(&public, "GET", "/auth/status", None, Some(&new_token)).await;
    assert_eq!(json_body(new_status).await["authenticated"], true);

    let protection = send(
        &public,
        "PUT",
        "/auth/protection",
        Some(json!({"enabled": false, "currentPassword": "replacement password"})),
        None,
    )
    .await;
    assert_eq!(protection.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn password_change_rejects_an_incorrect_current_password() {
    let state = test_state("configuration-password").await;
    let public = public_routes().with_state(state.clone());
    let setup = initialize_and_login(&state, &public, "correct horse battery").await;
    assert_eq!(setup.status(), StatusCode::OK);

    let response = send(
        &public,
        "PUT",
        "/auth/password",
        Some(json!({"currentPassword": "wrong password", "newPassword": "replacement password"})),
        None,
    )
    .await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(json_body(response).await["code"], "invalid_credentials");
}

#[tokio::test]
async fn password_change_uses_login_failure_limit() {
    let state = test_state("password-rate-limit").await;
    let public = public_routes().with_state(state.clone());
    let setup = initialize_and_login(&state, &public, "correct horse battery").await;
    assert_eq!(setup.status(), StatusCode::OK);

    for attempt in 1..=5 {
        let response = send(
            &public,
            "PUT",
            "/auth/password",
            Some(json!({
                "currentPassword": "wrong password",
                "newPassword": "short"
            })),
            None,
        )
        .await;
        if attempt < 5 {
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
            assert_eq!(json_body(response).await["code"], "invalid_credentials");
        } else {
            assert_eq!(response.status(), StatusCode::TOO_MANY_REQUESTS);
            assert_eq!(response.headers()["retry-after"], "30");
            assert_eq!(json_body(response).await["code"], "login_rate_limited");
        }
    }

    let blocked = send(
        &public,
        "PUT",
        "/auth/password",
        Some(json!({
            "currentPassword": "correct horse battery",
            "newPassword": "replacement password"
        })),
        None,
    )
    .await;
    assert_eq!(blocked.status(), StatusCode::TOO_MANY_REQUESTS);
}

#[test]
fn jwt_failure_reasons_have_stable_error_codes() {
    for (failure, expected) in [
        (JwtValidationFailure::Malformed, "jwt_malformed"),
        (JwtValidationFailure::Invalid, "jwt_invalid"),
        (JwtValidationFailure::Expired, "jwt_expired"),
        (
            JwtValidationFailure::AuthVersionMismatch,
            "jwt_auth_version_mismatch",
        ),
        (
            JwtValidationFailure::InsufficientPrivileges,
            "jwt_insufficient_privileges",
        ),
    ] {
        assert_eq!(JwtFailureReason::from(failure).code(), expected);
    }
}

#[test]
fn password_hash_busy_maps_to_retryable_http_error() {
    let error = classify_auth_error(AuthError::PasswordHashBusy);
    let response = error.into_response();
    assert_eq!(response.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(response.headers()["retry-after"], "1");
}

async fn get_probe() -> StatusCode {
    StatusCode::OK
}

fn tamper_token(token: &str) -> String {
    let (prefix, signature) = token
        .rsplit_once('.')
        .expect("JWT should contain a signature");
    let mut signature = signature.as_bytes().to_vec();
    signature[0] = if signature[0] == b'a' { b'b' } else { b'a' };
    format!(
        "{prefix}.{}",
        String::from_utf8(signature).expect("JWT should be UTF-8")
    )
}

async fn send(
    router: &Router,
    method: &str,
    uri: &str,
    body: Option<Value>,
    token: Option<&str>,
) -> Response {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header("content-type", "application/json");
    }
    if let Some(token) = token {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    router
        .clone()
        .oneshot(
            builder
                .body(Body::from(
                    body.map(|value| value.to_string()).unwrap_or_default(),
                ))
                .unwrap(),
        )
        .await
        .unwrap()
}

async fn initialize_and_login(
    state: &Arc<HttpAppState>,
    router: &Router,
    password: &str,
) -> Response {
    state
        .auth
        .service
        .initialize_password(password)
        .await
        .expect("installation should initialize");
    send(
        router,
        "POST",
        "/auth/login",
        Some(json!({"password": password})),
        None,
    )
    .await
}

async fn json_body(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn test_state(label: &str) -> Arc<HttpAppState> {
    let app_data_dir = temp_dir(label);
    let runtime = ServerRuntimeConfig {
        database_path: app_data_dir.join("motrix-fnos.sqlite"),
        accessible_paths_path: app_data_dir.join("accessible-paths.json"),
        app_data_dir,
        http_addr: DEFAULT_HTTP_ADDR.parse().unwrap(),
        jsonrpc_addr: DEFAULT_JSONRPC_ADDR.parse().unwrap(),
        lan_jsonrpc_addr: "127.0.0.1:0".parse().unwrap(),
        aria2_path: None,
        trusted_proxy_ips: Vec::new(),
    };
    bootstrap_http_app_state(&runtime).await.unwrap()
}

fn temp_dir(label: &str) -> PathBuf {
    let index = TEMP_DIR_COUNTER.fetch_add(1, Ordering::Relaxed);
    std::env::temp_dir().join(format!(
        "motrix-fnos-auth-api-{label}-{}-{index}",
        std::process::id()
    ))
}
