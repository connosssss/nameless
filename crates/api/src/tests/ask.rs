use crate::ask::{passage_text, prompt, Exchange};

#[test]
fn passages_are_numbered_and_marked_when_unsure() {
    assert_eq!(passage_text(2, "Midterm.pdf", None, "ATP", "file"), "[2] Midterm.pdf\nATP\n\n");
    assert_eq!(
        passage_text(2, "Exams/2024/Midterm.pdf", Some("Cells"), "ATP", "rough"),
        "[2] Exams/2024/Midterm.pdf, Cells (may be misread)\nATP\n\n"
    );
}

#[test]
fn the_new_question_comes_last_with_its_passages() {
    let history = [Exchange { question: "What is ATP?".into(), answer: "Energy".into() }];
    let prompt = prompt(&history, "[1] Notes\nATP\n\n", "Why?");
    let turns: Vec<_> = prompt["contents"]
        .as_array()
        .unwrap()
        .iter()
        .map(|turn| (turn["role"].as_str().unwrap(), turn["parts"][0]["text"].as_str().unwrap()))
        .collect();
    assert_eq!(
        turns,
        [
            ("user", "What is ATP?"),
            ("model", "Energy"),
            ("user", "Passages:\n\n[1] Notes\nATP\n\nQuestion: Why?"),
        ]
    );
}
