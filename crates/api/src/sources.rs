use axum::{extract::Path, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tokio_postgres::{Client, Row};
use uuid::Uuid;

use crate::{auth::User, courses::clean, db::Db, error::ApiError, storage::Storage};

const KINDS: [&str; 4] = ["notes", "slides", "textbook", "exam_example"];
const MAX_BYTES: i64 = 100 * 1024 * 1024;

#[derive(Serialize)]
pub struct Source {
    id: Uuid,
    kind: String,
    title: String,
    bytes: i64,
    status: String,
    error: Option<String>,
}

impl From<Row> for Source {
    fn from(row: Row) -> Self {
        Self {
            id: row.get("id"),
            kind: row.get("kind"),
            title: row.get("title"),
            bytes: row.get("bytes"),
            status: row.get("status"),
            error: row.get("error"),
        }
    }
}

#[derive(Deserialize)]
pub struct NewSource {
    kind: String,
    title: String,
    mime: String,
    bytes: i64,
    sha256: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Upload {
    id: Uuid,
    upload_url: String,
}

#[derive(Serialize)]
pub struct Link {
    url: String,
}

pub async fn list(
    user: User,
    Db(db): Db,
    Path(course_id): Path<String>,
) -> Result<Json<Vec<Source>>, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let rows = db
        .query(
            "select id, kind, title, bytes, status, error from sources
             where course_id = $1 order by created_at desc",
            &[&course_id],
        )
        .await?;
    Ok(Json(rows.into_iter().map(Source::from).collect()))
}

pub async fn register(
    user: User,
    Db(db): Db,
    storage: Storage,
    Path(course_id): Path<String>,
    Json(new): Json<NewSource>,
) -> Result<(StatusCode, Json<Upload>), ApiError> {
    
    let title = clean(Some(new.title))?.ok_or(ApiError::Invalid("A file needs a title"))?;
    
    if !KINDS.contains(&new.kind.as_str()) {
        return Err(ApiError::Invalid("Choose what kind of file this is"));
    }
    if new.mime != "application/pdf" {
        return Err(ApiError::Invalid("Only PDF files work for now"));
    }
    if new.bytes < 1 {
        return Err(ApiError::Invalid("That file is empty"));
    }
    if new.bytes > MAX_BYTES {
        return Err(ApiError::Invalid("Files can be up to 100 MB"));
    }

    let course_id = own_course(&db, &user, &course_id).await?;
    let row = db
        .query_opt(
            "insert into sources (course_id, kind, title, storage_key, mime, bytes, sha256)
             values ($1, $2, $3, 'sources/' || gen_random_uuid(), $4, $5, $6)
             on conflict (course_id, sha256) do update
               set kind = excluded.kind, title = excluded.title,
                   mime = excluded.mime, bytes = excluded.bytes
               where sources.status = 'uploading'
             returning id, storage_key",
            &[&course_id, &new.kind, &title, &new.mime, &new.bytes, &new.sha256],
        )
        .await?
        .ok_or(ApiError::Conflict("This file is already in the course"))?;

    let upload = Upload {
        id: row.get("id"),
        upload_url: storage.upload_link(row.get("storage_key"), &new.mime, new.bytes),
    };
    Ok((StatusCode::CREATED, Json(upload)))
}

pub async fn uploaded(
    user: User,
    Db(db): Db,
    storage: Storage,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    if source.status != "uploading" {
        return Ok(StatusCode::NO_CONTENT);
    }
    if storage.size(&source.storage_key).await? != Some(source.bytes) {
        return Err(ApiError::Conflict("The file didn't arrive. Try uploading it again"));
    }

    db.execute(
        "update sources set status = 'processing' where id = $1 and status = 'uploading'",
        &[&source.id],
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn view(
    user: User,
    Db(db): Db,
    storage: Storage,
    Path(id): Path<String>,
) -> Result<Json<Link>, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    if source.status == "uploading" {
        return Err(ApiError::Conflict("This file hasn't finished uploading"));
    }
    Ok(Json(Link {
        url: storage.view_link(&source.storage_key),
    }))
}

pub async fn delete(
    user: User,
    Db(db): Db,
    storage: Storage,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    storage.delete(&source.storage_key).await?;
    db.execute("delete from sources where id = $1", &[&source.id])
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

struct StoredSource {
    id: Uuid,
    storage_key: String,
    bytes: i64,
    status: String,
}

async fn own_course(db: &Client, user: &User, id: &str) -> Result<Uuid, ApiError> {
    let id = Uuid::parse_str(id).map_err(|_| ApiError::NotFound)?;
    db.query_opt(
        "select id from courses where id = $1 and owner_id = $2",
        &[&id, &user.id],
    )
    .await?
    .map(|row| row.get("id"))
    .ok_or(ApiError::NotFound)
}

async fn own_source(db: &Client, user: &User, id: &str) -> Result<StoredSource, ApiError> {
    let id = Uuid::parse_str(id).map_err(|_| ApiError::NotFound)?;
    let row = db
        .query_opt(
            "select s.id, s.storage_key, s.bytes, s.status
             from sources s join courses c on c.id = s.course_id
             where s.id = $1 and c.owner_id = $2",
            &[&id, &user.id],
        )
        .await?
        .ok_or(ApiError::NotFound)?;

    Ok(StoredSource {
        id: row.get("id"),
        storage_key: row.get("storage_key"),
        bytes: row.get("bytes"),
        status: row.get("status"),
    })
}
