use std::io::{Cursor, read_to_string};

use zip::ZipArchive;

use crate::vault::{Note, zip};

#[test]
fn notes_come_back_out_of_the_zip() {
    let note = |path: &str, text: &str| Note { path: path.into(), text: text.into() };
    let long = "Énergie cinétique\n".repeat(1000);
    let notes = [note("Physique 🚀.md", "[[Énergie]]"), note("Concepts/Énergie.md", &long)];

    let bytes = zip(&notes).unwrap();
    assert!(bytes.len() < long.len());
    let mut archive = ZipArchive::new(Cursor::new(bytes)).unwrap();
    assert_eq!(archive.len(), 2);
    for Note { path, text } in &notes {
        assert_eq!(&read_to_string(archive.by_name(path).unwrap()).unwrap(), text);
    }

    assert!(zip(&[note("a.md", ""), note("a.md", "")]).is_err());
}
