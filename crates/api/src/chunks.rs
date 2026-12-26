use axum::{
    extract::{Path, Query, State},
    http::{header::CONTENT_TYPE, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use uuid::Uuid;
use worker::{send::SendFuture, Env};

use crate::{
    auth::User,
    db::Db,
    error::ApiError,
    llm,
    sources::{own_course, own_source},
};

const RESULTS: i64 = 20;
const CANDIDATES: i64 = 2000;
const EMBED_BATCH: i64 = 20;
const MEANING_CHARS: usize = 3;
const MAX_DISTANCE: f64 = 0.38;
const MAX_BEHIND_BEST: f64 = 0.05;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    page_count: i32,
    chunk_count: i64,
}

#[derive(Deserialize)]
pub struct Search {
    q: String,
    #[serde(default)]
    meaning: bool,
}

pub fn json(text: String) -> impl IntoResponse {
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
             set heading = excluded.heading, content = excluded.content, read_by = excluded.read_by,
                 embedding = case
                   when (chunks.heading, chunks.content) is distinct from (excluded.heading, excluded.content)
                   then null else chunks.embedding end"#,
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

pub async fn embed(
    user: User,
    Db(db): Db,
    State(env): State<Env>,
    Path(course_id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let rows = db
        .query(
            "select c.source_id, c.page, c.ord,
                    'title: ' || s.title || ' | text: ' || concat_ws(chr(10), c.heading, c.content) as text
             from chunks c join sources s on s.id = c.source_id
             where s.course_id = $1 and s.status = 'ready' and c.embedding is null
             order by c.source_id, c.page, c.ord limit $2",
            &[&course_id, &EMBED_BATCH],
        )
        .await?;

    if !rows.is_empty() {
        let ids: Vec<Uuid> = rows.iter().map(|row| row.get("source_id")).collect();
        let pages: Vec<i32> = rows.iter().map(|row| row.get("page")).collect();
        let ords: Vec<i32> = rows.iter().map(|row| row.get("ord")).collect();
        let texts: Vec<String> = rows.iter().map(|row| row.get("text")).collect();
        let reply = SendFuture::new(llm::embed(&env, &texts)).await?;
        db.execute(
            "update chunks c set embedding = (reply.value -> 'values')::text::vector
             from sources s,
                  unnest($1::uuid[], $2::int[], $3::int[], $4::text[])
                    with ordinality as sent(source_id, page, ord, text, place)
                  join jsonb_array_elements($5::text::jsonb -> 'embeddings')
                    with ordinality as reply(value, place) using (place)
             where c.source_id = sent.source_id and c.page = sent.page and c.ord = sent.ord
               and s.id = c.source_id
               and sent.text =
                 'title: ' || s.title || ' | text: ' || concat_ws(chr(10), c.heading, c.content)",
            &[&ids, &pages, &ords, &texts, &reply],
        )
        .await?;
    }

    let row = db
        .query_one(
            "select json_build_object('left', count(*))::text
             from chunks c join sources s on s.id = c.source_id
             where s.course_id = $1 and s.status = 'ready' and c.embedding is null",
            &[&course_id],
        )
        .await?;
    Ok(json(row.get(0)))
}

pub async fn search(
    user: User,
    Db(db): Db,
    State(env): State<Env>,
    Path(course_id): Path<String>,
    Query(Search { q, meaning }): Query<Search>,
) -> Result<impl IntoResponse, ApiError> {
    let course_id = own_course(&db, &user, &course_id).await?;
    let q = q.replace('\0', "");
    if q.chars().count() > 200 {
        return Err(ApiError::Invalid("Use 200 characters or fewer"));
    }
    let exact = q.contains('"') || q.split_whitespace().any(|word| word.starts_with('-'));
    let meaning = if meaning && !exact && q.trim().chars().count() >= MEANING_CHARS {
        SendFuture::new(llm::embed_searches(&env, &[q.trim().to_string()])).await
    } else {
        None
    };

    let row = db
        .query_one(
            r#"with typed as (select websearch_to_tsquery('english', $2) as words),
               started as (
                 select words, case when words::text like '%''' then (words::text || ':*')::tsquery
                                    else words end as every_word
                 from typed
               ),
               q as materialized (
                 select words, every_word, case when every_word::text like '%!%' then every_word
                        else replace(every_word::text, ' & ', ' | ')::tsquery end as any_word
                 from started
               ),
               pages as not materialized (
                 select s.id, s.folder, s.title, s.mime, c.page, c.ord, c.heading, c.content, c.search,
                        c.embedding
                 from chunks c join sources s on s.id = c.source_id
                 where s.course_id = $1
               ),
               exact as materialized (
                 select *, 1 as step, (select words from q) as query,
                        ts_rank(search, (select words from q)) as rank
                 from (select * from pages where search @@ (select words from q) limit $4) found
                 order by rank desc, id, page, ord limit $3
               ),
               started_word as materialized (
                 select *, 2 as step, (select every_word from q) as query,
                        ts_rank(search, (select every_word from q)) as rank
                 from (
                   select * from pages
                   where (select count(*) from exact) < $3
                     and search @@ (select every_word from q)
                     and not search @@ (select words from q)
                   limit $4
                 ) found
                 order by rank desc, id, page, ord limit $3
               ),
               meant as materialized (
                 select ($5::text::jsonb #>> '{embeddings,0,values}')::vector as meaning
               ),
               some_words as (
                 select *, 3 as step, (select any_word from q) as query,
                        ts_rank(search, (select any_word from q)) as rank
                 from (
                   select * from pages
                   where (select meaning from meant) is null
                     and not exists (select 1 from exact)
                     and not exists (select 1 from started_word)
                     and search @@ (select any_word from q)
                   limit $4
                 ) found
                 order by rank desc, id, page, ord limit $3
               ),
               by_words as (
                 select id, page, ord, query,
                        row_number() over (order by step, rank desc, id, page, ord) as place
                 from (
                   select * from exact union all select * from started_word
                   union all select * from some_words
                 ) found
                 order by place limit $3
               ),
               by_meaning as (
                 select id, page, ord, row_number() over (order by distance, id, page, ord) as place
                 from (
                   select *, min(distance) over () as nearest
                   from (
                     select id, page, ord, embedding <=> (select meaning from meant) as distance
                     from pages
                   ) measured
                 ) near
                 where distance < $6 and distance < nearest + $7
                 order by place limit $3
               ),
               ranked as (
                 select id, page, ord, coalesce(w.query, (select any_word from q)) as query,
                        coalesce(1.0 / (60 + w.place), 0) + coalesce(1.0 / (60 + m.place), 0) as rank
                 from by_words w full join by_meaning m using (id, page, ord)
                 order by rank desc, id, page, ord limit $3
               ),
               hits as (
                 select r.*, p.folder, p.title, p.mime, p.heading, p.content
                 from ranked r join pages p using (id, page, ord)
               )
               select coalesce(json_agg(json_build_object(
                 'id', id, 'folder', folder, 'title', title, 'mime', mime, 'page', page, 'ord', ord,
                 'heading', heading,
                 'snippet', ts_headline('english', content, query,
                   'MaxFragments=2, MaxWords=24, MinWords=10, FragmentDelimiter=" … ", StartSel='
                   || chr(2) || ', StopSel=' || chr(3))
               ) order by rank desc, id, page, ord), '[]')::text
               from hits"#,
            &[&course_id, &q, &RESULTS, &CANDIDATES, &meaning, &MAX_DISTANCE, &MAX_BEHIND_BEST],
        )
        .await?;
    Ok(json(row.get(0)))
}
