use axum::{extract::Path, http::StatusCode, response::IntoResponse};
use uuid::Uuid;

use crate::{auth::User, chunks::json, db::Db, error::ApiError, sources::own_course};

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
