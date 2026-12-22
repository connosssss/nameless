use axum::{extract::FromRequestParts, http::request::Parts};
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};
use worker::{js_sys, send::SendFuture, Env, Fetch, Method, Request, Response};

use crate::error::ApiError;

const LINK_SECONDS: u32 = 600;

pub struct Storage {
    endpoint: String,
    bucket_path: String,
    region: String,
    access_key: String,
    secret_key: String,
}

impl FromRequestParts<Env> for Storage {
    type Rejection = ApiError;

    async fn from_request_parts(_: &mut Parts, env: &Env) -> Result<Self, ApiError> {
        Self::from_env(env)
    }
}

impl Storage {
    pub fn from_env(env: &Env) -> Result<Self, ApiError> {
        let var = |name: &str| env.var(name).map(|value| value.to_string());
        Ok(Self {
            endpoint: var("R2_ENDPOINT")?.trim_end_matches('/').to_string(),
            bucket_path: format!("/{}", var("R2_BUCKET")?),
            region: var("R2_REGION")?,
            access_key: var("R2_ACCESS_KEY_ID")?,
            secret_key: var("R2_SECRET_ACCESS_KEY")?,
        })
    }

    pub fn upload_link(&self, key: &str, mime: &str, bytes: i64) -> String {
        let bytes = bytes.to_string();
        let headers = [("content-length", bytes.as_str()), ("content-type", mime)];
        self.link("PUT", key, &headers, &now())
    }

    pub fn view_link(&self, key: &str) -> String {
        self.link("GET", key, &[], &now())
    }

    pub async fn size(&self, key: &str) -> Result<Option<i64>, ApiError> {
        let response = self.send(Method::Head, "HEAD", key).await?;
        
        match response.status_code() {
            200 => {
                let length = response.headers().get("content-length")?;
                Ok(length.and_then(|length| length.parse().ok()))
            }
            404 => Ok(None),
            status => Err(unexpected("HEAD", status)),
        }
    }

    pub async fn delete(&self, key: &str) -> Result<(), ApiError> {
        let response = self.send(Method::Delete, "DELETE", key).await?;
        
        match response.status_code() {
            200 | 204 | 404 => Ok(()),
            status => Err(unexpected("DELETE", status)),
        }
    }

    async fn send(&self, method: Method, name: &str, key: &str) -> Result<Response, ApiError> {
        let link = self.link(name, key, &[], &now());
        
        SendFuture::new(async move {
            let request = Request::new(&link, method)?;
            Ok(Fetch::Request(request).send().await?)
        })
        .await
    }

    fn link(&self, method: &str, key: &str, headers: &[(&str, &str)], now: &str) -> String {
        let day = &now[..8];
        let path = format!("{}/{key}", self.bucket_path);
        let host = self
            .endpoint
            .split_once("://")
            .map_or(self.endpoint.as_str(), |(_, host)| host);

        let mut header_lines = String::new();
        let mut header_names = String::new();
        
        for (name, value) in headers {
            header_lines += &format!("{name}:{value}\n");
            header_names += &format!("{name};");
        }
        header_lines += &format!("host:{host}\n");
        header_names += "host";

        let scope = format!("{day}/{}/s3/aws4_request", self.region);
        let query = format!(
            "X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential={}%2F{}&X-Amz-Date={now}\
             &X-Amz-Expires={LINK_SECONDS}&X-Amz-SignedHeaders={}",
            self.access_key,
            scope.replace('/', "%2F"),
            header_names.replace(';', "%3B"),
        );

        let request = format!("{method}\n{path}\n{query}\n{header_lines}\n{header_names}\nUNSIGNED-PAYLOAD");
        let to_sign = format!(
            "AWS4-HMAC-SHA256\n{now}\n{scope}\n{}",
            hex(&Sha256::digest(request))
        );

        let secret = format!("AWS4{}", self.secret_key);
        let signing_key = [day, &self.region, "s3", "aws4_request"]
            .iter()
            .fold(secret.into_bytes(), |key, part| hmac(&key, part));
        let signature = hex(&hmac(&signing_key, &to_sign));

        format!("{}{path}?{query}&X-Amz-Signature={signature}", self.endpoint)
    }
}

fn now() -> String {
    let now = String::from(js_sys::Date::new_0().to_iso_string());
    format!("{}Z", now[..19].replace(['-', ':'], ""))
}

fn hmac(key: &[u8], text: &str) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("any key length works");
    mac.update(text.as_bytes());
    mac.finalize().into_bytes().to_vec()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn unexpected(method: &str, status: u16) -> ApiError {
    worker::console_error!("R2 answered {status} to {method}");
    ApiError::Internal
}

