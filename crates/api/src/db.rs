use axum::{
    extract::FromRequestParts,
    http::{request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use tokio_postgres::{Client, Config, NoTls};
use worker::{send::SendFuture, wasm_bindgen_futures::spawn_local, Env};

pub struct Db(pub Client);

#[derive(Debug)]
pub struct DbError;

impl From<tokio_postgres::Error> for DbError {
    fn from(e: tokio_postgres::Error) -> Self {
        worker::console_error!("database error: {e:?}");
        Self
    }
}

impl From<worker::Error> for DbError {
    fn from(e: worker::Error) -> Self {
        worker::console_error!("database connection failed: {e}");
        Self
    }
}

impl IntoResponse for DbError {
    fn into_response(self) -> Response {
        let body = Json(serde_json::json!({ "error": "Something went wrong" }));
        (StatusCode::INTERNAL_SERVER_ERROR, body).into_response()
    }
}

impl FromRequestParts<Env> for Db {
    type Rejection = DbError;

    async fn from_request_parts(_: &mut Parts, env: &Env) -> Result<Self, DbError> {
        SendFuture::new(connect(env)).await.map(Self)
    }
}

async fn connect(env: &Env) -> Result<Client, DbError> {
    let hyperdrive = env.hyperdrive("DB")?;

    let (client, connection) = Config::new()
        .user(hyperdrive.user())
        .password(hyperdrive.password())
        .dbname(hyperdrive.database())
        .connect_raw(hyperdrive.connect()?, NoTls)
        .await?;

    spawn_local(async move {
        if let Err(e) = connection.await {
            worker::console_error!("database connection lost: {e:?}");
        }
    });

    Ok(client)
}
