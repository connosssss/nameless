use crate::chunk::{Chunk, MAX_CHARS, Piece, chunk};

fn text(text: &str) -> Piece {
    Piece { level: None, text: text.into(), by: "file".into() }
}

fn title(level: u8, name: &str) -> Piece {
    Piece { level: Some(level), ..text(name) }
}

fn words(chunks: &[Chunk]) -> Vec<String> {
    chunks
        .iter()
        .flat_map(|chunk| chunk.content.split_whitespace())
        .map(str::to_string)
        .collect()
}

#[test]
fn small_sections_stay_whole_and_headings_carry_over() {
    let chunks = chunk(&[
        vec![title(1, "Cells"), title(2, "Energy"), text("one"), text("two")],
        vec![text("three")],
        vec![],
        vec![title(1, "Exam"), text("four")],
    ]);
    assert_eq!(chunks[0].len(), 1);
    assert_eq!(chunks[0][0].heading.as_deref(), Some("Cells > Energy"));
    assert_eq!(chunks[0][0].content, "# Cells\n\n## Energy\n\none\n\ntwo");
    assert_eq!(chunks[1][0].heading.as_deref(), Some("Cells > Energy"));
    assert!(chunks[2].is_empty());
    assert_eq!(chunks[3][0].heading.as_deref(), Some("Exam"));
}

#[test]
fn long_text_is_split_without_losing_a_word() {
    let sentence = "Näive cells divide quickly. ".repeat(400);
    let table = "G1\t11 h\n".repeat(900);
    let solid = "é".repeat(7000);
    for long in [&sentence, &table] {
        let chunks = chunk(&[vec![text(long)]]).remove(0);
        assert!(chunks.len() > 2);
        assert!(chunks.iter().all(|chunk| chunk.content.chars().count() <= MAX_CHARS));
        let expected: Vec<String> = long.split_whitespace().map(str::to_string).collect();
        assert_eq!(words(&chunks), expected);
    }
    let chunks = chunk(&[vec![text(&solid)]]).remove(0);
    assert_eq!(chunks.iter().map(|chunk| chunk.content.as_str()).collect::<String>(), solid);
}

#[test]
fn a_heading_moves_with_the_text_below_it() {
    let chunks = chunk(&[vec![
        text(&"a ".repeat(400)),
        title(1, "Next"),
        text(&"b ".repeat(1200)),
    ]])
    .remove(0);
    assert_eq!(chunks.len(), 2);
    assert_eq!(chunks[0].heading, None);
    assert!(chunks[1].content.starts_with("# Next\n\nb"));
    assert_eq!(chunks[1].heading.as_deref(), Some("Next"));
}

#[test]
fn a_small_line_above_a_title_belongs_to_it() {
    let chunks = chunk(&[
        vec![title(1, "Energy"), text("one")],
        vec![text("BIO 101"), title(1, "Cells"), title(2, "Walls"), text("two"), title(1, "Exam")],
    ]);
    assert_eq!(chunks[0][0].heading.as_deref(), Some("Energy"));
    assert_eq!(chunks[1][0].heading.as_deref(), Some("Cells > Walls"));
    let long = chunk(&[vec![title(1, "A"), text("a")], vec![text(&"b ".repeat(150)), title(1, "B")]]);
    assert_eq!(long[1][0].heading.as_deref(), Some("A"));
}

#[test]
fn text_from_different_readers_is_kept_apart() {
    let scanned = Piece { by: "gemini".into(), ..text("scanned") };
    let chunks = chunk(&[vec![text("typed"), scanned, text("more")]]).remove(0);
    let by: Vec<&str> = chunks.iter().map(|chunk| chunk.by.as_str()).collect();
    assert_eq!(by, ["file", "gemini", "file"]);
}

#[test]
fn text_that_looks_like_a_heading_is_marked() {
    let chunks = chunk(&[vec![text("# comment\n\n#tag\n\n## more"), text("\0 ")]]).remove(0);
    assert_eq!(chunks.len(), 1);
    assert_eq!(chunks[0].content, "\\# comment\n\n#tag\n\n\\## more");
}

#[test]
fn blank_first_cells_and_blank_lines_survive() {
    let table = format!("\tMon\tTue\n{}", "\t8:00\tBiology lab\n".repeat(300));
    let chunks = chunk(&[vec![text(&table)]]).remove(0);
    assert!(chunks.len() > 1);
    assert!(chunks.iter().flat_map(|chunk| chunk.content.lines()).all(|row| row.starts_with('\t')));

    let chunks = chunk(&[vec![text("a \n\n\n# b\n\n \n\n\\# c")]]).remove(0);
    assert_eq!(chunks[0].content, "a\n\n\\# b\n\n\\\\# c");
}

#[test]
fn a_paragraph_styled_as_a_heading_is_text() {
    let chunks = chunk(&[vec![title(1, &"long ".repeat(1000)), text("body")]]).remove(0);
    assert!(chunks.iter().all(|chunk| chunk.heading.is_none() && chunk.content.len() <= MAX_CHARS));
}
