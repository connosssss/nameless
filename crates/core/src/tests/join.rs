use crate::join::{push, words};

fn join(first: &str, second: &str, seen: &str) -> String {
    let mut text = first.to_string();
    push(&mut text, second, ' ', &words([seen].into_iter()));
    text
}

#[test]
fn hyphenated_words_are_rejoined() {
    assert_eq!(join("the photo-", "synthesis rate", ""), "the photosynthesis rate");
    assert_eq!(join("the photo\u{ad}", "synthesis rate", ""), "the photosynthesis rate");
    assert_eq!(join("plain", "line", ""), "plain line");
}

#[test]
fn real_hyphens_are_kept() {
    assert_eq!(join("a well-", "known fact", "well-known"), "a well-known fact");
    assert_eq!(join("state-of-the-", "art", ""), "state-of-the-art");
    assert_eq!(join("COVID-", "19 cases", ""), "COVID-19 cases");
    assert_eq!(join("Hardy-", "Weinberg", ""), "Hardy-Weinberg");
    assert_eq!(join("a pause -", "then more", ""), "a pause - then more");
    assert_eq!(join("pre-", "and postsynaptic", ""), "pre- and postsynaptic");
    assert_eq!(join("a thous-", "and cells", "one thousand"), "a thousand cells");
}
