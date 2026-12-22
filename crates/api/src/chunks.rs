use axum::{
    extract::Path,
    http::{header::CONTENT_TYPE, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;

use crate::{
    auth::User,
    db::Db,
    error::ApiError,
    sources::own_source,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    page_count: i32,
    chunk_count: i64,
}

fn json(text: String) -> impl IntoResponse {
    ([(CONTENT_TYPE, "application/json")], text)
}

pub async fn read(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    let row = db
        .query_one(
            r#"select json_build_object(
                 'title', s.title, 'mime', s.mime, 'status', s.status, 'pageCount', s.page_count,
                 'chunks', coalesce((
                   select json_agg(json_build_object(
                     'page', c.page, 'ord', c.ord, 'heading', c.heading,
                     'content', c.content, 'by', c.read_by
                   ) order by c.page, c.ord)
                   from chunks c where c.source_id = s.id
                 ), '[]'))::text
               from sources s where s.id = $1"#,
            &[&source.id],
        )
        .await?;
    Ok(json(row.get(0)))
}

pub async fn save(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
    body: String,
) -> Result<StatusCode, ApiError> {
    let source = own_source(&db, &user, &id).await?;
    if source.status == "uploading" {
        return Err(ApiError::Conflict("This file hasn't finished uploading"));
    }

    db.execute(
        r#"with body as materialized (select $2::text::jsonb as body),
           new as materialized (
             select c.* from body, jsonb_to_recordset(body -> 'chunks')
               as c(page int, ord int, heading text, content text, "by" text)
           ),
           reopened as (
             update sources set status = 'processing' where id = $1 and status = 'ready'
           ),
           gone as (
             delete from chunks c
             where c.source_id = $1
               and c.page in (select value::int from body, jsonb_array_elements_text(body -> 'clear'))
               and not exists (select 1 from new where new.page = c.page and new.ord = c.ord)
           )
           insert into chunks (source_id, page, ord, heading, content, read_by)
           select $1, page, ord, heading, content, "by" from new
           on conflict (source_id, page, ord) do update
             set heading = excluded.heading, content = excluded.content, read_by = excluded.read_by"#,
        &[&source.id, &body],
    )
    .await
    .map_err(|e| match e.code().map(|code| code.code()) {
        Some("23503") => ApiError::NotFound,
        Some(code) if matches!(&code[..2], "21" | "22" | "23" | "54") => {
            worker::console_error!("text was refused: {e:?}");
            ApiError::Invalid("That text can't be saved")
        }
        _ => e.into(),
    })?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn finish(
    user: User,
    Db(db): Db,
    Path(id): Path<String>,
    Json(finished): Json<Finished>,
) -> Result<StatusCode, ApiError> {
    if finished.page_count < 1 {
        return Err(ApiError::Invalid("A file needs at least one page"));
    }
    let source = own_source(&db, &user, &id).await?;
    let updated = db
        .execute(
            "update sources set status = 'ready', error = null, page_count = $2
             where id = $1 and status <> 'uploading'
               and (select count(*) from chunks where source_id = $1) = $3
               and not exists (select 1 from chunks where source_id = $1 and page > $2)",
            &[&source.id, &finished.page_count, &finished.chunk_count],
        )
        .await?;
    if updated == 0 {
        return Err(ApiError::Conflict("Some of the text wasn't saved. Reload to try again"));
    }
    Ok(StatusCode::NO_CONTENT)
}
