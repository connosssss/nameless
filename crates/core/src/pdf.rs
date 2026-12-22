use std::collections::{HashMap, HashSet};

use serde::Deserialize;

use crate::{Block, Section, drop_repeated_headings, join};

const MARGIN: f32 = 0.12;
const SAME_HEIGHT: f32 = 0.02;
const HEADING_SCALE: f32 = 1.15;
const NUMBERED_WORDS: [&str; 14] = [
    "question", "problem", "exercise", "q", "part", "section", "chapter", "lecture", "week",
    "unit", "module", "example", "figure", "table",
];

#[derive(Clone, Debug, Deserialize)]
pub struct Item {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub size: f32,
    pub angle: f32,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Page {
    pub height: f32,
    pub items: Vec<Item>,
}

#[derive(Clone, Debug)]
struct Line {
    text: String,
    x: f32,
    right: f32,
    y: f32,
    size: f32,
    angle: i32,
    longest: usize,
}

pub fn read(pages: &[Page]) -> Vec<Section> {
    let mut lines: Vec<Vec<Line>> = pages.iter().map(page_lines).collect();
    let body = body_size(&lines);

    let repeated = repeated_lines(pages, &lines, body);
    for (page, lines) in lines.iter_mut().enumerate() {
        let mut index = 0;
        lines.retain(|_| {
            index += 1;
            !repeated.contains(&(page, index - 1))
        });
    }

    let words = join::words(lines.iter().flatten().map(|line| line.text.as_str()));
    let levels = heading_sizes(&lines, body);

    let mut sections: Vec<Section> = lines
        .iter()
        .enumerate()
        .map(|(page, lines)| Section {
            label: format!("Page {}", page + 1),
            blocks: blocks(lines, body, &levels, &words),
        })
        .collect();
    drop_repeated_headings(&mut sections);
    sections
}

fn turn(item: &Item) -> i32 {
    let degrees = item.angle.to_degrees();
    let nearest = (degrees / 90.0).round() * 90.0;
    let turn = if (degrees - nearest).abs() <= 5.0 { nearest } else { degrees.round() };
    (turn as i32).rem_euclid(360)
}

fn page_lines(page: &Page) -> Vec<Line> {
    let mut angles = vec![0];
    for item in &page.items {
        if !angles.contains(&turn(item)) {
            angles.push(turn(item));
        }
    }

    let mut lines = Vec::new();
    for current in angles {
        let items = page.items.iter().filter(|item| turn(item) == current);
        lines.extend(angle_lines(items, current));
    }
    lines
}

fn angle_lines<'a>(items: impl Iterator<Item = &'a Item>, angle: i32) -> Vec<Line> {
    let mut lines: Vec<Line> = Vec::new();
    let mut space = false;

    for item in items {
        let text = item.text.replace('\0', "");
        if text.trim().is_empty() {
            space |= !text.is_empty();
            continue;
        }

        let (sin, cos) = item.angle.sin_cos();
        let x = item.x * cos + item.y * sin;
        let y = item.y * cos - item.x * sin;
        let count = text.trim().chars().count();
        let spaced = std::mem::take(&mut space) || text.starts_with(char::is_whitespace);

        if let Some(line) = lines.last_mut() {
            let size = line.size.max(item.size);
            let gap = x - line.right;
            if (y - line.y).abs() <= size * 0.5 && gap > -size * 0.5 {
                let marker = is_marker(&line.text);
                if gap > size * 2.0 && !marker {
                    line.text.push('\t');
                } else if spaced || gap > size * 0.2 {
                    line.text.push(' ');
                }
                line.text.push_str(text.trim());
                space = text.ends_with(char::is_whitespace);
                line.right = line.right.max(x + item.width);
                if count > line.longest || item.size > line.size * 1.2 {
                    line.longest = count.max(line.longest);
                    line.size = item.size;
                    line.y = y;
                }
                continue;
            }
        }

        space = text.ends_with(char::is_whitespace);
        lines.push(Line {
            text: text.trim().to_string(),
            x,
            right: x + item.width,
            y,
            size: item.size,
            angle,
            longest: count,
        });
    }
    lines
}

fn rounded(size: f32) -> i32 {
    (size * 2.0).round() as i32
}

fn body_size(pages: &[Vec<Line>]) -> f32 {
    let mut counts: HashMap<i32, usize> = HashMap::new();
    for line in pages.iter().flatten() {
        *counts.entry(rounded(line.size)).or_default() += line.text.chars().count();
    }
    counts
        .into_iter()
        .max_by_key(|&(size, count)| (count, -size))
        .map_or(0.0, |(size, _)| size as f32 / 2.0)
}

fn is_heading(line: &Line, body: f32) -> bool {
    line.size >= body * HEADING_SCALE
        && line.text.chars().any(char::is_alphabetic)
        && !line.text.contains('\t')
        && !starts_with_bullet(&line.text)
}

fn heading_sizes(pages: &[Vec<Line>], body: f32) -> Vec<i32> {
    let mut sizes: Vec<i32> = pages
        .iter()
        .flatten()
        .filter(|line| is_heading(line, body))
        .map(|line| rounded(line.size))
        .collect();
    sizes.sort_unstable_by(|a, b| b.cmp(a));
    sizes.dedup();
    sizes
}

fn repeated_lines(pages: &[Page], lines: &[Vec<Line>], body: f32) -> HashSet<(usize, usize)> {
    let mut groups: HashMap<(String, Option<i64>), Vec<(usize, usize, f32)>> = HashMap::new();

    for (page, page_lines) in lines.iter().enumerate() {
        for (index, line) in page_lines.iter().enumerate() {
            let height = line.y / pages[page].height;
            if line.angle != 0 || (MARGIN..=1.0 - MARGIN).contains(&height) {
                continue;
            }
            let text = line.text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
            if let Some((rest, number)) = page_number(&text) {
                let key = (rest, Some(number - page as i64));
                groups.entry(key).or_default().push((page, index, height));
            }
            groups.entry((text, None)).or_default().push((page, index, height));
        }
    }

    let needed = pages.len().clamp(2, 3);
    let mut repeated = HashSet::new();

    for ((_, number), group) in groups {
        let mut kept = false;
        for &(page, index, height) in &group {
            let mut same: Vec<usize> = group
                .iter()
                .filter(|other| (other.2 - height).abs() < SAME_HEIGHT)
                .map(|other| other.0)
                .collect();
            same.dedup();
            if same.len() < needed {
                continue;
            }

            let on_most_pages = same.len() * 2 >= pages.len();
            let heading = is_heading(&lines[page][index], body);
            let keep = match (number, on_most_pages) {
                (Some(_), _) => heading,
                (None, true) => heading && !kept,
                (None, false) => heading || !kept,
            };
            if keep {
                kept = true;
            } else {
                repeated.insert((page, index));
            }
        }
    }
    repeated
}

fn page_number(text: &str) -> Option<(String, i64)> {
    let text = text.replace('/', " / ");
    let mut words: Vec<&str> = text
        .split_whitespace()
        .filter(|word| !matches!(*word, "-" | "–" | "—" | "|" | "·" | "•"))
        .collect();

    if let [.., current, "of" | "/", total] = words[..] {
        if current.parse::<u32>().is_ok() && total.parse::<u32>().is_ok() {
            words.truncate(words.len() - 2);
        }
    }

    let number = if let Some(number) = words.last().and_then(|word| word.parse::<u32>().ok()) {
        words.pop();
        number
    } else {
        let number = words.first()?.parse::<u32>().ok()?;
        words.remove(0);
        number
    };

    match words[..] {
        [.., word] if NUMBERED_WORDS.contains(&word) => None,
        _ => Some((words.join(" "), i64::from(number))),
    }
}

fn starts_with_bullet(text: &str) -> bool {
    let mut chars = text.chars();
    let bullet = matches!(
        chars.next(),
        Some('•' | '◦' | '▪' | '■' | '●' | '○' | '‣' | '⁃' | '➢' | '❖' | '✓' | '\u{f0a7}' | '\u{f0b7}' | '\u{f0d8}')
    );
    bullet || (text.starts_with(['-', '–', '*']) && matches!(chars.next(), Some(' ') | None))
}

fn is_marker(text: &str) -> bool {
    let text = text.trim();
    if starts_with_bullet(text) && text.chars().count() == 1 {
        return true;
    }
    let Some(label) = text.strip_suffix(['.', ')', ':']) else { return false };
    let label = label.trim_start_matches('(');
    let number = !label.is_empty()
        && label.len() <= 6
        && label.chars().all(|c| c.is_ascii_digit() || c == '.');
    let roman = !label.is_empty()
        && label.len() <= 4
        && label.chars().all(|c| matches!(c.to_ascii_lowercase(), 'i' | 'v' | 'x'));
    let letter = label.len() == 1 && label.chars().all(|c| c.is_ascii_alphabetic());
    number || roman || letter
}

fn starts_list_item(text: &str) -> bool {
    starts_with_bullet(text) || text.split_whitespace().next().is_some_and(is_marker)
}

fn blocks(lines: &[Line], body: f32, levels: &[i32], words: &HashSet<String>) -> Vec<Block> {
    let limit = line_spacing(lines) * 1.25;
    let mut blocks: Vec<Block> = Vec::new();
    let mut start = 0;

    while start < lines.len() {
        let mut end = start + 1;
        while end < lines.len()
            && follows(&lines[end - 1], &lines[end], limit)
            && is_heading(&lines[end - 1], body) == is_heading(&lines[end], body)
        {
            end += 1;
        }
        let run = &lines[start..end];

        if run.len() <= 3 && is_heading(&run[0], body) {
            let mut text = String::new();
            for line in run {
                join::push(&mut text, &line.text, ' ', words);
            }
            if text.chars().count() <= 200 {
                let size = rounded(run[0].size);
                let level = levels.iter().position(|&other| other == size).unwrap_or(0) + 1;
                blocks.push(Block::Heading { level: level.min(6) as u8, text });
                start = end;
                continue;
            }
        }

        let mut paragraphs = paragraphs(run, column_edge(lines, &run[0]), words);
        if start > 0 && continues_above(&lines[start - 1], &run[0]) {
            if let Some(Block::Text { text }) = blocks.last_mut() {
                join::push(text, &paragraphs.remove(0), ' ', words);
            }
        }
        blocks.extend(paragraphs.into_iter().map(|text| Block::Text { text }));
        start = end;
    }
    blocks
}

fn line_spacing(lines: &[Line]) -> f32 {
    let mut gaps: Vec<f32> = lines
        .windows(2)
        .filter(|pair| same_size(&pair[0], &pair[1]))
        .map(|pair| (pair[1].y - pair[0].y) / pair[1].size)
        .filter(|gap| (0.8..3.0).contains(gap))
        .collect();
    gaps.sort_unstable_by(f32::total_cmp);
    gaps.get(gaps.len() / 2).copied().unwrap_or(1.3).max(1.1)
}

fn same_size(a: &Line, b: &Line) -> bool {
    a.angle == b.angle && (a.size - b.size).abs() <= a.size.max(b.size) * 0.1
}

fn follows(above: &Line, below: &Line, limit: f32) -> bool {
    let gap = below.y - above.y;
    same_size(above, below)
        && gap > 0.0
        && gap <= below.size * limit
        && below.x < above.right
        && above.x < below.right
}

fn continues_above(above: &Line, below: &Line) -> bool {
    same_size(above, below)
        && below.y < above.y
        && !above.text.contains('\t')
        && !above.text.ends_with(['.', '?', '!', ':'])
        && below.text.starts_with(char::is_lowercase)
        && !starts_list_item(&below.text)
}

fn column_edge(lines: &[Line], first: &Line) -> f32 {
    lines
        .iter()
        .filter(|line| same_size(line, first) && (line.x - first.x).abs() < first.size * 4.0)
        .map(|line| line.right)
        .fold(first.right, f32::max)
}

fn paragraphs(run: &[Line], column: f32, words: &HashSet<String>) -> Vec<String> {
    let edge = run.iter().map(|line| line.right).fold(f32::MIN, f32::max);
    let mut paragraphs = vec![run[0].text.clone()];
    let mut in_list = starts_list_item(&run[0].text);

    for pair in run.windows(2) {
        let (above, below) = (&pair[0], &pair[1]);
        let current = paragraphs.last_mut().expect("starts with one paragraph");

        if above.text.contains('\t') && below.text.contains('\t') {
            current.push('\n');
            current.push_str(&below.text);
            continue;
        }

        let first_word = below.text.split_whitespace().next().unwrap_or("").chars().count() + 1;
        let letter = (below.right - below.x) / below.text.chars().count().max(1) as f32;
        let mid_sentence = below.text.starts_with(char::is_lowercase)
            && !above.text.ends_with(['.', '?', '!', ':', ';']);
        let slack = below.size * if mid_sentence { 4.0 } else { 0.5 };
        let needed = above.right + first_word as f32 * letter + slack;
        let ended_early = needed < edge
            || (needed < column && below.text.starts_with(char::is_uppercase));
        let indented = below.x > above.x + below.size * 0.8 && !in_list;
        let new_item = starts_list_item(&below.text);
        let table_edge = above.text.contains('\t') != below.text.contains('\t');

        if new_item || ended_early || indented || table_edge {
            paragraphs.push(below.text.clone());
            in_list = new_item;
        } else {
            join::push(current, &below.text, ' ', words);
        }
    }
    paragraphs
}
