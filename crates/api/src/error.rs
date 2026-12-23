use axum::{
    http::{header::RETRY_AFTER, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

#[derive(Debug)]
pub enum ApiError {
    Invalid(&'static str),
    NotFound,
    Conflict(&'static str),
    Busy(u32),
    LimitReached,
    OutOfCredits,
    Internal,
}

impl From<tokio_postgres::Error> for ApiError {
    fn from(e: tokio_postgres::Error) -> Self {
        worker::console_error!("database error: {e:?}");
        Self::Internal
    }
}

impl From<worker::Error> for ApiError {
    fn from(e: worker::Error) -> Self {
        worker::console_error!("worker error: {e}");
        Self::Internal
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let wait = match self {
            Self::Busy(seconds) => Some([(RETRY_AFTER, seconds.to_string())]),
            _ => None,
        };
        let (status, error) = match self {
            Self::Invalid(error) => (StatusCode::BAD_REQUEST, error),
            Self::NotFound => (StatusCode::NOT_FOUND, "Not found"),
            Self::Conflict(error) => (StatusCode::CONFLICT, error),
            Self::Busy(_) => (StatusCode::TOO_MANY_REQUESTS, "The LLM is busy. Try again in a minute"),
            Self::LimitReached => (
                StatusCode::TOO_MANY_REQUESTS,
                "The LLM's daily limit is reached. It resets at midnight Pacific time",
            ),
            Self::OutOfCredits => (
                StatusCode::TOO_MANY_REQUESTS,
                "The LLM's paid credits have run out. Add more in Google AI Studio",
            ),
            Self::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "Something went wrong"),
        };
        (status, wait, Json(serde_json::json!({ "error": error }))).into_response()
    }
}
