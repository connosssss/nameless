use uuid::Uuid;

use crate::{
    ask::Exchange,
    pick::{plan_prompt, read_plan, unplanned, CourseFile},
};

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

fn history() -> Vec<Exchange> {
    [("What is torque?", "A twist"), ("Give me a problem", &"é".repeat(1001))]
        .map(|(question, answer)| Exchange { question: question.into(), answer: answer.into() })
        .into()
}

#[test]
fn the_plan_sees_every_file_and_the_whole_conversation() {
    let list = "Files:\n[1] Exams/Spring.pdf\nBegins: Answer all questions\n\
                [2] scan.jpg\nBegins: Midterm, 100 points\n";
    assert_eq!(plan_prompt(&files(), &[], "Why?"), format!("{list}\nNew message: Why?"));
    assert_eq!(
        plan_prompt(&files(), &history(), "Not that"),
        format!(
            "{list}\nConversation so far:\nStudent: What is torque?\nAnswer: A twist\n\
             Student: Give me a problem\nAnswer: {} ...\n\nNew message: Not that",
            "é".repeat(1000)
        )
    );
}

#[test]
fn a_plan_searches_the_request_and_picks_only_real_files() {
    let picked = |numbers: &str| {
        let reply = format!(r#"{{"request":" A torque problem ","searches":["torque"," ","work","energy","mass"],"problems":["A wheel","","A door","A rod"],"named":"the exam","files":{numbers}}}"#);
        let plan = read_plan(&reply, &files()).unwrap();
        assert_eq!(plan.request, "A torque problem");
        assert_eq!(plan.searches, ["A torque problem", "torque", "work", "energy", "A wheel", "A door"]);
        assert!(plan.wants_problem);
        plan.files.iter().map(|id| id.as_u128()).collect::<Vec<_>>()
    };
    assert_eq!(picked("[2,0,9,2,1]"), [2, 1]);
    assert!(picked("[]").is_empty());
}

#[test]
fn files_are_picked_only_when_the_student_names_them() {
    let read = |named: &str| {
        let reply = format!(
            r#"{{"request":"Why?","searches":["torque"],"problems":[],"named":"{named}","files":[1]}}"#
        );
        read_plan(&reply, &files()).unwrap()
    };
    assert!(read(" ").files.is_empty());
    assert_eq!(read("the exam").files, [Uuid::from_u128(1)]);
    assert!(!read("").wants_problem);
}

#[test]
fn an_unusable_plan_is_refused() {
    for unusable in [
        "",
        "[]",
        r#"{"files":[1]}"#,
        r#"{"request":" ","searches":["a"],"files":[]}"#,
        r#"{"request":"a","searches":"a","files":[]}"#,
        r#"{"request":"a","searches":["a"],"files":[-1]}"#,
    ] {
        assert_eq!(read_plan(unusable, &files()), None, "{unusable}");
    }
}

#[test]
fn without_a_plan_the_whole_conversation_is_searched() {
    let plan = unplanned(&history(), "Not that");
    assert_eq!(plan.request, "Not that");
    assert_eq!(plan.searches, ["What is torque?\nGive me a problem\nNot that"]);
    assert!(plan.files.is_empty() && !plan.wants_problem);
}
