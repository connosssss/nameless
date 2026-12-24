use crate::sources::{clean_folder, full_path};

#[test]
fn folders_are_tidied() {
    for (typed, kept) in [
        ("", ""),
        (" / ", ""),
        ("Exams", "Exams"),
        ("/Exams//2024/", "Exams/2024"),
        ("Exams\\2024", "Exams/2024"),
        (" Past\n exams / 2024 ", "Past exams/2024"),
    ] {
        assert_eq!(clean_folder(typed).unwrap(), kept, "{typed:?}");
    }
    assert!(clean_folder("Exams/../Notes").is_err());
    assert!(clean_folder(&"é".repeat(500)).is_ok());
    assert!(clean_folder(&"é".repeat(501)).is_err());
}

#[test]
fn paths_read_like_files_with_or_without_folders() {
    let pdf = "application/pdf";
    assert_eq!(full_path("Exams/2024", "Midterm", pdf), "Exams/2024/Midterm.pdf");
    assert_eq!(full_path("", "Midterm", pdf), "Midterm.pdf");
    assert_eq!(full_path("", "Midterm.PDF", pdf), "Midterm.PDF");
    assert_eq!(full_path("Notes", "Week 1.5", "text/markdown"), "Notes/Week 1.5.md");
    assert_eq!(full_path("Notes", "Old", "unknown/type"), "Notes/Old");
}
