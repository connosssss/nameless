use axum::{extract::Path, http::StatusCode, response::IntoResponse};
use uuid::Uuid;

use crate::{
    auth::User, chunks::json, db::Db, error::ApiError, map::TEXT_HASH, sources::own_course,
};

pub async fn list(
    user: User,
    Db(db): Db,
    Path(course_id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let row = db
        .query_one(
            "select coalesce(json_agg(json_build_object(
               'id', id, 'kind', kind, 'title', title, 'createdAt', created_at
             ) order by created_at desc, id), '[]')::text
             from artifacts where course_id = $1",
            &[&course_id],
        )
        .await?;
    Ok(json(row.get(0)))
}

pub async fn read(
    user: User,
    Db(db): Db,
    Path((course_id, id)): Path<(String, Uuid)>,
) -> Result<impl IntoResponse, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let row = db
        .query_opt(
            &format!(
                "select json_build_object(
                   'title', a.title, 'createdAt', a.created_at, 'content', a.content,
                   'outdated', a.kind = 'map' and exists (
                     select 1
                     from (
                       select s.id::text as id,
                              (select {TEXT_HASH} from chunks c where c.source_id = s.id) as hash
                       from sources s where s.course_id = a.course_id and s.status = 'ready'
                     ) now
                       full join jsonb_to_recordset(a.content -> 'files')
                         as made(id text, hash text, ready boolean) using (id)
                     where now.hash is distinct from case when made.ready then made.hash end
                   )
                 )::text
                 from artifacts a where a.id = $1 and a.course_id = $2"
            ),
            &[&id, &course_id],
        )
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(json(row.get(0)))
}

pub async fn delete(
    user: User,
    Db(db): Db,
    Path((course_id, id)): Path<(String, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let deleted = db
        .execute(
            "delete from artifacts where id = $1 and course_id = $2",
            &[&id, &course_id],
        )
        .await?;
    if deleted == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}
