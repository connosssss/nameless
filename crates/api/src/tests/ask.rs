use crate::{
    ask::{passage_text, prompt, Exchange},
    pick::Plan,
};

#[test]
fn passages_are_numbered_and_marked_when_unsure() {
    assert_eq!(passage_text(2, "Midterm.pdf", None, "ATP", "file"), "[2] Midterm.pdf\nATP\n\n");
    assert_eq!(
        passage_text(2, "Exams/2024/Midterm.pdf", Some("Cells"), "ATP", "rough"),
        "[2] Exams/2024/Midterm.pdf, Cells (may be misread)\nATP\n\n"
    );
}

fn plan(request: &str, wants_problem: bool) -> Plan {
    Plan { request: request.into(), searches: vec![request.into()], wants_problem, files: Vec::new() }
}

fn turns(prompt: &serde_json::Value) -> Vec<(&str, &str)> {
    prompt["contents"]
        .as_array()
        .unwrap()
        .iter()
        .map(|turn| (turn["role"].as_str().unwrap(), turn["parts"][0]["text"].as_str().unwrap()))
        .collect()
}

#[test]
fn the_new_question_comes_last_with_its_passages() {
    let history = [Exchange { question: "What is ATP?".into(), answer: "Energy".into() }];
    let prompt = prompt(&history, "[1] Notes\nATP\n\n", "Why?", &plan("Why?", false));
    assert_eq!(
        turns(&prompt),
        [
            ("user", "What is ATP?"),
            ("model", "Energy"),
            ("user", "Passages:\n\n[1] Notes\nATP\n\nQuestion: Why?"),
        ]
    );
}

#[test]
fn a_question_that_leans_on_the_conversation_is_spelled_out() {
    let prompt = prompt(&[], "", "Why?", &plan("Why does ATP hold energy?", false));
    assert_eq!(
        turns(&prompt),
        [("user", "Passages:\n\nNone were found.\n\nQuestion: Why?\nIn full: Why does ATP hold energy?")]
    );
}

#[test]
fn a_problem_comes_with_the_rules_for_writing_one() {
    let prompt = prompt(&[], "", "Quiz me", &plan("Quiz me", true));
    let (_, asked) = turns(&prompt)[0];
    assert!(asked.contains("Question: Quiz me\n\nThe student wants a problem"), "{asked}");
}
