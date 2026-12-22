use super::{text, title};
use crate::{Block, pdf::{Item, Page, read}};

fn item(text: &str, x: f32, y: f32, size: f32) -> Item {
    let width = text.chars().count() as f32 * size * 0.5;
    Item { text: text.into(), x, y, width, size, angle: 0.0 }
}

fn page(items: Vec<Item>) -> Page {
    Page { height: 800.0, items }
}

#[test]
fn lines_become_headings_and_paragraphs() {
    let sections = read(&[page(vec![
        item("Cell Biology", 50.0, 150.0, 20.0),
        item("Energy in", 50.0, 190.0, 15.0),
        item("plant cells", 50.0, 208.0, 15.0),
        item("Plants store light energy using photo-", 50.0, 240.0, 10.0),
        item("synthesis in their green leaves daily", 50.0, 252.0, 10.0),
        item("and at night.", 50.0, 264.0, 10.0),
        item("Animals eat plants to get that energy.", 50.0, 290.0, 10.0),
    ])]);
    assert_eq!(sections[0].label, "Page 1");
    assert_eq!(
        sections[0].blocks,
        [
            title(1, "Cell Biology"),
            title(2, "Energy in plant cells"),
            text("Plants store light energy using photosynthesis in their green leaves daily and at night."),
            text("Animals eat plants to get that energy."),
        ]
    );
}

#[test]
fn pieces_of_a_line_are_spaced_by_their_gaps() {
    let sections = read(&[page(vec![
        item("Hel", 50.0, 200.0, 10.0),
        item("lo", 65.0, 200.0, 10.0),
        item("there", 79.0, 200.0, 10.0),
        item("Phase", 50.0, 300.0, 10.0),
        item("Result", 150.0, 300.0, 10.0),
        item("G1", 50.0, 312.0, 10.0),
        item("Growth", 150.0, 312.0, 10.0),
    ])]);
    assert_eq!(sections[0].blocks, [text("Hello there"), text("Phase\tResult\nG1\tGrowth")]);
}

#[test]
fn list_items_stay_apart() {
    let sections = read(&[page(vec![
        item("1.", 50.0, 200.0, 10.0),
        item("Name the organelle that makes most ATP", 80.0, 200.0, 10.0),
        item("in animal cells", 80.0, 212.0, 10.0),
        item("(a) nucleus", 80.0, 224.0, 10.0),
        item("(b) mitochondrion", 80.0, 236.0, 10.0),
    ])]);
    assert_eq!(
        sections[0].blocks,
        [
            text("1. Name the organelle that makes most ATP in animal cells"),
            text("(a) nucleus"),
            text("(b) mitochondrion"),
        ]
    );
}

#[test]
fn uneven_line_ends_do_not_split_a_sentence() {
    let sections = read(&[page(vec![
        item("The light water transport nucleus membrane energy", 50.0, 200.0, 10.0),
        item("membrane protein cell enzyme oxygen gradient transport.", 50.0, 212.0, 10.0),
    ])]);
    assert_eq!(sections[0].blocks.len(), 1);
}

#[test]
fn short_lines_without_bullets_stay_apart() {
    let sections = read(&[page(vec![
        item("A full line of text that shows how wide this page really is.", 50.0, 200.0, 10.0),
        item("Photosystem II splits water", 65.0, 230.0, 10.0),
        item("Photosystem I makes NADPH", 65.0, 242.0, 10.0),
    ])]);
    assert_eq!(sections[0].blocks.len(), 3);
}

#[test]
fn a_sentence_continues_in_the_next_column() {
    let sections = read(&[page(vec![
        item("The first column ends in the", 50.0, 600.0, 10.0),
        item("middle of a sentence.", 300.0, 200.0, 10.0),
    ])]);
    assert_eq!(sections[0].blocks, [text("The first column ends in the middle of a sentence.")]);
}

#[test]
fn running_headers_and_page_numbers_are_dropped() {
    let pages: Vec<Page> = (1..=4)
        .map(|n| {
            page(vec![
                item("BIO 101 Reader", 50.0, 30.0, 8.0),
                item(&format!("Unique body text on sheet {n}."), 50.0, 400.0, 10.0),
                item(&format!("Page {n} of 4"), 50.0, 780.0, 8.0),
            ])
        })
        .collect();
    for (index, section) in read(&pages).iter().enumerate() {
        assert_eq!(section.blocks, [text(&format!("Unique body text on sheet {}.", index + 1))]);
    }
}

#[test]
fn numbered_questions_at_the_top_of_pages_are_kept() {
    let pages: Vec<Page> = (1..=4)
        .map(|n| {
            page(vec![
                item(&format!("Question {n}"), 50.0, 40.0, 10.0),
                item("Explain your answer in full sentences.", 50.0, 400.0, 10.0),
            ])
        })
        .collect();
    for (index, section) in read(&pages).iter().enumerate() {
        assert_eq!(section.blocks[0], text(&format!("Question {}", index + 1)));
    }
}

fn deck(count: usize, top: impl Fn(usize) -> Item) -> Vec<Page> {
    (1..=count)
        .map(|n| {
            let body = format!("Unique body text on sheet {n} that is long enough to count.");
            page(vec![top(n), item(&body, 50.0, 400.0, 10.0)])
        })
        .collect()
}

#[test]
fn numbered_titles_are_not_page_numbers() {
    for (name, size) in [("Lesson", 24.0), ("Practice question", 10.0)] {
        let pages = deck(4, |n| item(&format!("{name} {n}"), 50.0, 60.0, size));
        assert!(read(&pages).iter().all(|section| section.blocks.len() == 2));
    }
}

#[test]
fn repeats_on_a_few_pages_are_not_all_dropped() {
    let pages = deck(12, |n| match n % 4 {
        0 => item("Learning objectives", 50.0, 60.0, 24.0),
        1 => item("Oxygen is the final electron acceptor", 50.0, 60.0, 10.0),
        _ => item(&"Topic ".repeat(n), 50.0, 60.0, 24.0),
    });
    let blocks: Vec<Block> = read(&pages).into_iter().flat_map(|section| section.blocks).collect();
    let count = |wanted: &Block| blocks.iter().filter(|block| *block == wanted).count();
    assert_eq!(count(&title(1, "Learning objectives")), 3);
    assert_eq!(count(&text("Oxygen is the final electron acceptor")), 1);
}

#[test]
fn slightly_tilted_lines_stay_in_order() {
    let line = |text: &str, y: f32, degrees: f32| Item {
        angle: degrees.to_radians(),
        ..item(text, 50.0, y, 10.0)
    };
    let sections = read(&[page(vec![
        line("The first line of a scan", 200.0, -0.3),
        line("then the second line of", 212.0, -0.7),
        line("it and last the third one", 224.0, 0.8),
    ])]);
    assert_eq!(
        sections[0].blocks,
        [text("The first line of a scan then the second line of it and last the third one")]
    );
}

#[test]
fn strange_numbers_do_not_panic() {
    let values = [f32::NAN, 0.0, -5.0, f32::INFINITY, 1e30];
    for height in values {
        for value in values {
            let odd = |text: &str, y: f32| Item {
                text: text.into(),
                x: value,
                y,
                width: value,
                size: value,
                angle: value,
            };
            let items = vec![odd("Head", 10.0), odd("a-", value), odd("b", 40.0), odd("3", 50.0)];
            read(&vec![Page { height, items }; 3]);
        }
    }
}

#[test]
fn a_large_repeated_header_is_kept_once() {
    let pages: Vec<Page> = (1..=3)
        .map(|n| {
            page(vec![
                item("Biology Midterm", 50.0, 50.0, 20.0),
                item(&format!("Part {n}"), 50.0, 200.0, 16.0),
                item("Long body text so the body size is clear.", 50.0, 400.0, 10.0),
            ])
        })
        .collect();
    let sections = read(&pages);
    assert_eq!(sections[0].blocks[..2], [title(1, "Biology Midterm"), title(2, "Part 1")]);
    assert_eq!(sections[1].blocks[0], title(2, "Part 2"));
    assert_eq!(sections[2].blocks[0], title(2, "Part 3"));
}

#[test]
fn sideways_text_is_kept() {
    let mut first = item("Sideways", 100.0, 700.0, 10.0);
    first.angle = -std::f32::consts::FRAC_PI_2;
    let mut second = item("label", 100.0, 657.0, 10.0);
    second.angle = first.angle;
    let sections = read(&[page(vec![first, second, item("Upright", 200.0, 300.0, 10.0)])]);
    assert_eq!(sections[0].blocks, [text("Upright"), text("Sideways label")]);
}

#[test]
fn empty_pages_are_fine() {
    assert!(read(&[page(vec![])])[0].blocks.is_empty());
    assert!(read(&[]).is_empty());
}
