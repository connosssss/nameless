use uuid::Uuid;

use crate::pick::{pick_prompt, picked_files, CourseFile};

fn files() -> Vec<CourseFile> {
    [("Exams/Spring.pdf", "Answer all questions"), ("scan.jpg", "Midterm, 100 points")]
        .iter()
        .enumerate()
        .map(|(index, (path, opening))| CourseFile {
            id: Uuid::from_u128(index as u128 + 1),
            path: path.to_string(),
            opening: opening.to_string(),
        })
        .collect()
}

#[test]
fn every_file_is_listed_with_its_path_and_beginning() {
    let list = "Files:\n[1] Exams/Spring.pdf\nBegins: Answer all questions\n\
                [2] scan.jpg\nBegins: Midterm, 100 points\n";
    assert_eq!(pick_prompt(&files(), "", "Why?"), format!("{list}\nQuestion: Why?"));
    assert_eq!(
        pick_prompt(&files(), "What is on the exam?", "Why?"),
        format!("{list}\nEarlier question: What is on the exam?\n\nQuestion: Why?")
    );
}

#[test]
fn only_real_files_are_picked_once() {
    let picked = |reply| picked_files(reply, &files()).iter().map(|id| id.as_u128()).collect::<Vec<_>>();
    assert_eq!(picked(r#"{"files":[2,0,9,2,1]}"#), [2, 1]);
    assert!(picked(r#"{"files":[]}"#).is_empty());
    for unusable in ["", "[]", r#"{"files":"1"}"#, r#"{"files":[-1]}"#] {
        assert!(picked(unusable).is_empty(), "{unusable}");
    }
}
