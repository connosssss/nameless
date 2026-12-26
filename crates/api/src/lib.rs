mod artifacts;
mod ask;
mod auth;
mod chunks;
mod courses;
mod db;
mod error;
mod llm;
mod map;
mod pick;
mod sources;
mod storage;
#[cfg(test)]
mod tests;

use auth::User;
use axum::{
    http::StatusCode,
    routing::{delete, get, post},
    Json, Router,
};
use db::Db;
use error::ApiError;
use tower_service::Service;
use worker::*;

fn router(env: Env) -> Router {
    Router::new()
        .route("/api/courses", get(courses::list).post(courses::create))
        .route(
            "/api/courses/{id}",
            delete(courses::delete).patch(courses::update),
        )
        .route(
            "/api/courses/{id}/sources",
            get(sources::list).post(sources::register),
        )
        .route(
            "/api/sources/{id}",
            delete(sources::delete).patch(sources::update),
        )
        .route("/api/sources/{id}/file", get(sources::view))
        .route("/api/sources/{id}/uploaded", post(sources::uploaded))
        .route(
            "/api/sources/{id}/text",
            get(chunks::read).put(chunks::save),
        )
        .route("/api/sources/{id}/finish", post(chunks::finish))
        .route("/api/courses/{id}/search", get(chunks::search))
        .route("/api/courses/{id}/embed", post(chunks::embed))
        .route("/api/courses/{id}/ask", post(ask::ask))
        .route("/api/courses/{id}/conversations", get(ask::list))
        .route(
            "/api/courses/{id}/conversations/{conversation_id}",
            get(ask::read).post(ask::save).delete(ask::delete),
        )
        .route("/api/courses/{id}/artifacts", get(artifacts::list))
        .route(
            "/api/courses/{id}/artifacts/{artifact_id}",
            get(artifacts::read).delete(artifacts::delete),
        )
        .route("/api/courses/{id}/notes", post(ask::save_note))
        .route("/api/courses/{id}/map", get(map::read).post(map::save))
        .route("/api/courses/{id}/links", post(map::link_files))
        .route("/api/sources/{id}/concepts", post(map::find_concepts))
        .route("/api/read-images", post(llm::read_images))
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

#[event(scheduled)]
async fn scheduled(_event: ScheduledEvent, env: Env, _ctx: ScheduleContext) {
    if let Err(e) = sources::purge_deleted(&env).await {
        console_error!("purging deleted files failed: {e:?}");
    }
}

async fn me(user: User) -> Json<User> {
    Json(user)
}

/// Confirms the Worker can reach the database.
async fn health(Db(db): Db) -> Result<StatusCode, ApiError> {
    db.query_one("select 1", &[]).await?;
    Ok(StatusCode::NO_CONTENT)
}
