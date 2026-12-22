use super::{text, title};
use crate::plain;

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
