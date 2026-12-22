use super::{text, title};
use crate::{Section, drop_repeated_headings, plain};

#[test]
fn plain_text_becomes_headings_and_paragraphs() {
    let blocks = plain("# Midterm\n1. Define osmo-\nsis.\na) water\n\n## Part B\n#hashtag");
    assert_eq!(
        blocks,
        [
            title(1, "Midterm"),
            text("1. Define osmosis.\na) water"),
            title(2, "Part B"),
            text("#hashtag"),
        ]
    );
    assert_eq!(plain("Essay: A-\nQuiz: B+"), [text("Essay: A-\nQuiz: B+")]);
}

#[test]
fn only_headings_that_change_nothing_are_dropped() {
    let section = |blocks| Section { label: String::new(), blocks };
    let mut sections = [
        section(vec![title(1, "Cells"), text("one")]),
        section(vec![title(1, "Cells (cont.)"), text("two")]),
        section(vec![title(1, "Energy"), title(2, "Light"), title(2, "Dark"), title(2, "Light")]),
        section(vec![title(1, "Energy"), text("three")]),
        section(vec![title(1, "Cells")]),
    ];
    drop_repeated_headings(&mut sections);
    assert_eq!(sections[1].blocks, [text("two")]);
    assert_eq!(sections[2].blocks.len(), 4);
    assert_eq!(sections[3].blocks, [text("three")]);
    assert_eq!(sections[4].blocks, [title(1, "Cells")]);
}
