mod auth;
mod courses;
mod db;
mod error;

use auth::User;
use axum::{
    http::StatusCode,
    routing::{delete, get},
    Json, Router,
};
use db::Db;
use error::ApiError;
use tower_service::Service;
use worker::*;

fn router(env: Env) -> Router {
    Router::new()
        .route("/api/courses", get(courses::list).post(courses::create))
        .route("/api/courses/{id}", delete(courses::delete))
        .route("/api/health", get(health))
        .route("/api/me", get(me))
        .with_state(env)
}

#[event(fetch)]
async fn fetch(
    req: HttpRequest,
    env: Env,
    _ctx: Context,
) -> Result<axum::http::Response<axum::body::Body>> {
    Ok(router(env).call(req).await?)
}

async fn me(user: User) -> Json<User> {
    Json(user)
}

/// Confirms the Worker can reach the database.
async fn health(Db(db): Db) -> Result<StatusCode, ApiError> {
    db.query_one("select 1", &[]).await?;
    Ok(StatusCode::NO_CONTENT)
}
