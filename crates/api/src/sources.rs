use axum::{extract::Path, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tokio_postgres::{Client, Row};
use uuid::Uuid;
use worker::Env;

use crate::{
    auth::User,
    courses::clean,
    db::{connect, Db},
    error::ApiError,
    storage::Storage,
};

const KINDS: [&str; 4] = ["general", "reading", "notes", "exam_example"];
const MIMES: [&str; 11] = [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "image/png",
    "image/jpeg",
    "image/webp",
    "text/plain",
    "text/markdown",
    "text/csv",
];
const MAX_BYTES: i64 = 100 * 1024 * 1024;
const MAX_TOTAL_BYTES: i64 = 9_700_000_000;
const PURGE_BATCH: i64 = 40;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    id: Uuid,
    kind: String,
    title: String,
    bytes: i64,
    status: String,
    error: Option<String>,
    without_meaning: i64,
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
            without_meaning: row.get("without_meaning"),
        }
    }
}

#[derive(Deserialize)]
pub struct NewSource {
    title: String,
    mime: String,
    bytes: i64,
    sha256: String,
}

#[derive(Deserialize)]
pub struct SourceChange {
    kind: Option<String>,
    title: Option<String>,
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
            "select s.id, s.kind, s.title, s.bytes, s.status, s.error,
                    (select count(*) from chunks c
                     where c.source_id = s.id and c.embedding is null) as without_meaning
             from sources s where s.course_id = $1 order by s.created_at desc",
            &[&course_id],
        )
        .await?;
    Ok(Json(rows.into_iter().map(Source::from).collect()))
}

pub async fn register(
    user: User,
    Db(mut db): Db,
    storage: Storage,
    Path(course_id): Path<String>,
    Json(new): Json<NewSource>,
) -> Result<(StatusCode, Json<Upload>), ApiError> {
    let title = clean(Some(new.title))?.ok_or(ApiError::Invalid("A file needs a title"))?;
    if !MIMES.contains(&new.mime.as_str()) {
        return Err(ApiError::Invalid("That type of file doesn't work yet"));
    }
    if new.bytes < 1 {
        return Err(ApiError::Invalid("That file is empty"));
    }
    if new.bytes > MAX_BYTES {
        return Err(ApiError::Invalid("Files can be up to 100 MB"));
    }
    if new.sha256.len() != 64 || !new.sha256.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return Err(ApiError::Invalid("The file's hash is not valid"));
    }

    let course_id = own_course(&db, &user, &course_id).await?;
    let tx = db.transaction().await?;
    tx.batch_execute("lock table sources in share row exclusive mode").await?;
    
    let row = tx
        .query_opt(
            "insert into sources (course_id, title, storage_key, mime, bytes, sha256)
             values ($1, $2, 'sources/' || gen_random_uuid(), $3, $4, $5)
             on conflict (course_id, sha256) do update
               set title = excluded.title, mime = excluded.mime,
                   status = 'uploading', error = null, page_count = null
               where sources.status in ('uploading', 'failed')
                 and sources.bytes = excluded.bytes
             returning id, storage_key,
               (select coalesce(sum(bytes), 0)::bigint from sources
                where (course_id, sha256) <> ($1, $5))
               + (select coalesce(sum(bytes), 0)::bigint from deleted_files) as other_bytes",
            &[&course_id, &title, &new.mime, &new.bytes, &new.sha256],
        )
        .await?
        .ok_or(ApiError::Conflict("This file is already in the course"))?;

    if row.get::<_, i64>("other_bytes") + new.bytes > MAX_TOTAL_BYTES {
        tx.rollback().await?;
        return Err(ApiError::Conflict("Storage is full. Deleting files makes room within about two hours"));
    }
    tx.commit().await?;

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

pub async fn update(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
    Json(change): Json<SourceChange>,
) -> Result<StatusCode, ApiError> {
    
    if change.kind.as_deref().is_some_and(|kind| !KINDS.contains(&kind)) {
        return Err(ApiError::Invalid("That isn't a file type"));
    }
    let renamed = change.title.is_some();
    let title = clean(change.title)?;
    if renamed && title.is_none() {
        return Err(ApiError::Invalid("A file needs a title"));
    }

    let source = own_source(&db, &user, &id).await?;
    db.execute(
        "with changed as (
           update sources set kind = coalesce($2, kind), title = coalesce($3, title) where id = $1
         )
         update chunks set embedding = null
         where source_id = $1 and $3 <> (select title from sources where id = $1)",
        &[&source.id, &change.kind, &title],
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete(
    user: User,
    Db(db): Db,
    storage: Storage,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    db.execute(
        "with gone as (delete from sources where id = $1 returning storage_key, bytes)
         insert into deleted_files (storage_key, bytes) select storage_key, bytes from gone",
        &[&source.id],
    )
    .await?;
    storage.delete(&source.storage_key).await.ok();
    Ok(StatusCode::NO_CONTENT)
}

pub async fn purge_deleted(env: &Env) -> Result<(), ApiError> {
    let db = connect(env).await?;
    let storage = Storage::from_env(env)?;
    let rows = db
        .query(
            "select storage_key from deleted_files
             where delete_after < now() order by delete_after limit $1",
            &[&PURGE_BATCH],
        )
        .await?;

    for row in rows {
        let key: String = row.get("storage_key");
        if storage.delete(&key).await.is_ok() {
            db.execute("delete from deleted_files where storage_key = $1", &[&key])
                .await?;
        }
    }
    Ok(())
}

pub struct StoredSource {
    pub id: Uuid,
    storage_key: String,
    bytes: i64,
    pub status: String,
}

pub async fn own_course(db: &Client, user: &User, id: &str) -> Result<Uuid, ApiError> {
    let id = Uuid::parse_str(id).map_err(|_| ApiError::NotFound)?;
    db.query_opt(
        "select id from courses where id = $1 and owner_id = $2",
        &[&id, &user.id],
    )
    .await?
    .map(|row| row.get("id"))
    .ok_or(ApiError::NotFound)
}

pub async fn own_source(db: &Client, user: &User, id: &str) -> Result<StoredSource, ApiError> {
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
