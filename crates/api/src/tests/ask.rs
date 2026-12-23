use uuid::Uuid;

use crate::ask::{passage_text, prompt, Exchange, Passage};

#[test]
fn passages_are_numbered_and_marked_when_unsure() {
    let passage = Passage {
        number: 2,
        id: Uuid::nil(),
        title: "Midterm".into(),
        mime: "application/pdf".into(),
        page: 3,
        ord: 0,
    };
    assert_eq!(passage_text(&passage, None, "ATP", "file"), "[2] Midterm\nATP\n\n");
    assert_eq!(
        passage_text(&passage, Some("Cells"), "ATP", "rough"),
        "[2] Midterm, Cells (may be misread)\nATP\n\n"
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
