use axum::{extract::FromRequestParts, http::request::Parts};
use tokio_postgres::{Client, Config, NoTls};
use worker::{send::SendFuture, wasm_bindgen_futures::spawn_local, Env};

use crate::error::ApiError;

pub struct Db(pub Client);

impl FromRequestParts<Env> for Db {
    type Rejection = ApiError;

    async fn from_request_parts(_: &mut Parts, env: &Env) -> Result<Self, ApiError> {
        SendFuture::new(connect(env)).await.map(Self)
    }
}

pub async fn connect(env: &Env) -> Result<Client, ApiError> {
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
