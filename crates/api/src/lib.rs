mod auth;

use auth::User;
use axum::{routing::get, Json, Router};
use tower_service::Service;
use worker::*;

fn router(env: Env) -> Router {
    Router::new().route("/api/me", get(me)).with_state(env)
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
