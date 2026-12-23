use crate::{
    error::ApiError,
    llm::{refusal, split_images, split_texts},
};

fn framed(images: &[&[u8]]) -> Vec<u8> {
    let frame = |image: &&[u8]| [&(image.len() as u32).to_be_bytes()[..], *image].concat();
    images.iter().flat_map(frame).collect()
}

#[test]
fn images_are_split_by_their_sizes() {
    let (one, two): (&[u8], &[u8]) = (&[0xff, 0xd8, 0xff, 1], &[0xff, 0xd8, 0xff, 2, 3]);
    assert_eq!(split_images(&framed(&[one, two])), Some(vec![one, two]));
    assert!(split_images(&framed(&[one; 10])).is_some());

    assert_eq!(split_images(&framed(&[one; 11])), None);
    assert_eq!(split_images(&framed(&[one, b"png"])), None);
    assert_eq!(split_images(b""), None);
    assert_eq!(split_images(one), None);
    let cut = framed(&[one, two]);
    assert_eq!(split_images(&cut[..cut.len() - 1]), None);
}

#[test]
fn replies_are_matched_to_their_images() {
    let texts = |reply, count| split_texts(reply, count).map(|texts| texts.join("|"));
    let reply = "\n=== Image 1 ===\n# Cells\n\na\tb\n=== Image 2 ===\n[no text]\n=== Image 3 ===\nATP";
    
    assert_eq!(texts(reply, 3).as_deref(), Some("# Cells\n\na\tb\n||ATP\n"));
    assert_eq!(texts("=== Image 1 ===\nkept", 1).as_deref(), Some("=== Image 1 ===\nkept"));
    assert_eq!(texts("[no text]\n", 1).as_deref(), Some(""));

    assert_eq!(texts(reply, 4), None);
    assert_eq!(texts(reply, 2), None);
    assert_eq!(texts("=== Image 1 ===\na\n=== Image 3 ===\nc", 2), None);
    assert_eq!(texts("Here you go\n=== Image 1 ===\na\n=== Image 2 ===\nb", 2), None);
}

#[test]
fn refusals_say_what_ran_out() {
    let credits = r#"{"error":{"message":"Your prepayment credits are depleted."}}"#;
    assert!(matches!(refusal(429, credits), ApiError::OutOfCredits));
    assert!(matches!(refusal(402, credits), ApiError::OutOfCredits));

    let daily = r#"{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProject"}]}}"#;
    assert!(matches!(refusal(429, daily), ApiError::LimitReached));
    let minute = r#"{"error":{"details":[{"retryDelay":"12.5s"}]}}"#;
    assert!(matches!(refusal(429, minute), ApiError::Busy(14)));
    assert!(matches!(refusal(503, ""), ApiError::Busy(20)));
}
