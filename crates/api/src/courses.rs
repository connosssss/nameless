use axum::{extract::Path, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tokio_postgres::Row;
use uuid::Uuid;

use crate::{auth::User, db::Db, error::ApiError};

#[derive(Serialize)]
pub struct Course {
    id: Uuid,
    name: String,
    code: Option<String>,
    term: Option<String>,
}

impl From<Row> for Course {
    fn from(row: Row) -> Self {
        Self {
            id: row.get("id"),
            name: row.get("name"),
            code: row.get("code"),
            term: row.get("term"),
        }
    }
}

#[derive(Deserialize)]
pub struct NewCourse {
    name: String,
    code: Option<String>,
    term: Option<String>,
}

#[derive(Deserialize)]
pub struct CourseChange {
    name: String,
}

pub async fn list(user: User, Db(db): Db) -> Result<Json<Vec<Course>>, ApiError> {
    let rows = db
        .query(
            "select id, name, code, term from courses
             where owner_id = $1 order by created_at desc",
            &[&user.id],
        )
        .await?;
    Ok(Json(rows.into_iter().map(Course::from).collect()))
}

pub async fn create(
    user: User,
    Db(db): Db,
    Json(new): Json<NewCourse>,) -> Result<(StatusCode, Json<Course>), ApiError> {
    let name = clean(Some(new.name))?.ok_or(ApiError::Invalid("A course needs a name"))?;
    let code = clean(new.code)?;
    let term = clean(new.term)?;

    let row = db
        .query_one(
            "insert into courses (owner_id, name, code, term) values ($1, $2, $3, $4)
             returning id, name, code, term",
            &[&user.id, &name, &code, &term],
        )
        .await?;
    Ok((StatusCode::CREATED, Json(row.into())))
}

pub async fn update(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
    Json(change): Json<CourseChange>,
) -> Result<Json<Course>, ApiError> {
    let id = Uuid::parse_str(&id).map_err(|_| ApiError::NotFound)?;
    let name = clean(Some(change.name))?.ok_or(ApiError::Invalid("A course needs a name"))?;

    let row = db
        .query_opt(
            "update courses set name = $3 where id = $1 and owner_id = $2
             returning id, name, code, term",
            &[&id, &user.id, &name],
        )
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(row.into()))
}

pub async fn delete(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let id = Uuid::parse_str(&id).map_err(|_| ApiError::NotFound)?;
    let deleted = db
        .execute(
            "with gone as (
               delete from sources s using courses c
               where c.id = s.course_id and c.id = $1 and c.owner_id = $2
               returning s.storage_key, s.bytes
             ),
             queued as (
               insert into deleted_files (storage_key, bytes) select storage_key, bytes from gone
             )
             delete from courses where id = $1 and owner_id = $2",
            &[&id, &user.id],
        )
        .await?;

    if deleted == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub fn clean(text: Option<String>) -> Result<Option<String>, ApiError> {
    let Some(text) = text else { return Ok(None) };
    let text = text.trim();
    if text.chars().count() > 200 {
        return Err(ApiError::Invalid("Use 200 characters or fewer"));
    }
    if text.contains('\0') {
        return Err(ApiError::Invalid("That text has characters that can't be saved"));
    }
    Ok((!text.is_empty()).then(|| text.to_string()))
}
