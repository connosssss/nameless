use std::sync::Mutex;

use axum::{
    extract::FromRequestParts,
    http::{header::AUTHORIZATION, request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use jsonwebtoken::{decode, decode_header, jwk::JwkSet, Algorithm, DecodingKey, Validation};
use serde::{Deserialize, Serialize};
use worker::{send::SendFuture, Env, Fetch, Url};

static JWKS: Mutex<Option<JwkSet>> = Mutex::new(None);

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all(serialize = "camelCase", deserialize = "camelCase"))]
pub struct User {
    #[serde(rename(deserialize = "sub"))]
    pub id: String,
    pub email: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email_verified: bool,
}

#[derive(Debug, PartialEq)]
pub enum AuthError {
    Unauthorized,
    Unavailable,
}

impl IntoResponse for AuthError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::Unauthorized => (StatusCode::UNAUTHORIZED, "Not signed in"),
            Self::Unavailable => (StatusCode::BAD_GATEWAY, "Could not verify sign-in"),
        };
        (status, Json(serde_json::json!({ "error": error }))).into_response()
    }
}

impl FromRequestParts<Env> for User {
    type Rejection = AuthError;

    async fn from_request_parts(parts: &mut Parts, env: &Env) -> Result<Self, AuthError> {
        let token = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "))
            .ok_or(AuthError::Unauthorized)?;
        
        SendFuture::new(authenticate(token, env)).await
    }
}

async fn authenticate(token: &str, env: &Env) -> Result<User, AuthError> {
    let auth_url = env.var("NEON_AUTH_URL").map_err(|e| {
        worker::console_error!("NEON_AUTH_URL is not set: {e}");
        AuthError::Unavailable
    })?;
    
    let auth_url = auth_url.to_string();
    let auth_url = auth_url.trim_end_matches('/');
    let origin = Url::parse(auth_url)
        .map_err(|_| AuthError::Unavailable)?
        .origin()
        .ascii_serialization();

    let kid = key_id(token)?;
    let cached = JWKS.lock().unwrap().clone();
    let keys = match cached {
        Some(keys) if keys.find(&kid).is_some() => keys,
        _ => {
            let keys = fetch_jwks(auth_url).await.map_err(|e| {
                worker::console_error!("fetching JWKS failed: {e}");
                AuthError::Unavailable
            })?;
            *JWKS.lock().unwrap() = Some(keys.clone());
            keys
        }
    };
    verify(token, &kid, &keys, &origin)
}

async fn fetch_jwks(auth_url: &str) -> worker::Result<JwkSet> {
    let url = Url::parse(&format!("{auth_url}/.well-known/jwks.json"))?;
    let mut response = Fetch::Url(url).send().await?;
    
    if response.status_code() != 200 {
        return Err(format!("status {}", response.status_code()).into());
    }
    
    response.json().await
}

pub(crate) fn key_id(token: &str) -> Result<String, AuthError> {
    decode_header(token).ok().filter(|header| header.alg == Algorithm::EdDSA).and_then(|header| header.kid).ok_or(AuthError::Unauthorized)
}

pub(crate) fn verify(token: &str, kid: &str, keys: &JwkSet, origin: &str) -> Result<User, AuthError> {
    let jwk = keys.find(kid).ok_or(AuthError::Unauthorized)?;
    let key = DecodingKey::from_jwk(jwk).map_err(|_| AuthError::Unavailable)?;

    let mut validation = Validation::new(Algorithm::EdDSA);
    validation.set_issuer(&[origin]);
    validation.set_audience(&[origin]);
    validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);

    decode::<User>(token, &key, &validation).map(|data| data.claims).map_err(|_| AuthError::Unauthorized)
}
