use serde::{Deserialize, Serialize};

pub(crate) const MAX_CHARS: usize = 2600;
const NEW_TOPIC_CHARS: usize = 1000;
const LEAD_IN_CHARS: usize = 200;
const HEADING_CHARS: usize = 300;

#[derive(Clone, Debug, Deserialize)]
pub struct Piece {
    pub level: Option<u8>,
    pub text: String,
    pub by: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Chunk {
    pub heading: Option<String>,
    pub content: String,
    pub by: String,
}

struct Open {
    heading: Option<String>,
    by: String,
    parts: Vec<(bool, String)>,
}

impl Open {
    fn chars(&self) -> usize {
        self.parts.iter().map(|(_, text)| text.chars().count() + 2).sum()
    }

    fn only_led_in(&self) -> bool {
        let lead_in = self.parts.iter().take_while(|(heading, _)| !heading);
        let (parts, chars) = lead_in.fold((0, 0), |(parts, chars), (_, text)| {
            (parts + 1, chars + text.chars().count())
        });
        chars < LEAD_IN_CHARS && self.parts[parts..].iter().all(|(heading, _)| *heading)
    }

    fn close(self) -> Option<Chunk> {
        let content: Vec<String> = self.parts.into_iter().map(|(_, text)| text).collect();
        (!content.is_empty()).then(|| Chunk {
            heading: self.heading,
            content: content.join("\n\n"),
            by: self.by,
        })
    }
}

pub fn chunk(sections: &[Vec<Piece>]) -> Vec<Vec<Chunk>> {
    let mut path = Vec::new();
    sections.iter().map(|pieces| section(pieces, &mut path)).collect()
}

fn section(pieces: &[Piece], path: &mut Vec<(u8, String)>) -> Vec<Chunk> {
    let mut chunks = Vec::new();
    let mut open: Option<Open> = None;

    for piece in pieces {
        let text = piece.text.replace('\0', "");
        if text.trim().is_empty() {
            continue;
        }
        if open.as_ref().is_some_and(|open| open.by != piece.by) {
            chunks.extend(open.take().and_then(Open::close));
        }

        if let Some(level) = piece.level.filter(|_| text.chars().count() <= HEADING_CHARS) {
            let level = level.clamp(1, 6);
            let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
            if open.as_ref().is_some_and(|open| open.chars() >= NEW_TOPIC_CHARS) {
                chunks.extend(open.take().and_then(Open::close));
            }
            path.retain(|(other, _)| *other < level);
            path.push((level, text.clone()));

            let open = open.get_or_insert_with(|| start(&piece.by));
            if open.only_led_in() {
                open.heading = path_text(path);
            }
            open.parts.push((true, format!("{} {text}", "#".repeat(level.into()))));
            continue;
        }

        for part in text.split("\n\n").flat_map(split) {
            let current = open.get_or_insert_with(|| Open {
                heading: path_text(path),
                ..start(&piece.by)
            });
            let full = current.chars() + part.chars().count() > MAX_CHARS;
            if full && current.parts.iter().any(|(heading, _)| !heading) {
                let mut next = Open { heading: path_text(path), ..start(&piece.by) };
                while current.parts.last().is_some_and(|(heading, _)| *heading) {
                    next.parts.extend(current.parts.pop());
                }
                next.parts.reverse();
                chunks.extend(open.replace(next).and_then(Open::close));
            }
            if let Some(open) = &mut open {
                open.parts.push((false, escape(part)));
            }
        }
    }

    chunks.extend(open.and_then(Open::close));
    chunks
}

fn start(by: &str) -> Open {
    Open { heading: None, by: by.to_string(), parts: Vec::new() }
}

fn path_text(path: &[(u8, String)]) -> Option<String> {
    let names: Vec<&str> = path.iter().map(|(_, name)| name.as_str()).collect();
    (!names.is_empty()).then(|| names.join(" > "))
}

fn escape(text: &str) -> String {
    let line = text.trim_start_matches('\\');
    let marks = line.len() - line.trim_start_matches('#').len();
    let looks_like_heading = (1..=6).contains(&marks) && line[marks..].starts_with(' ');
    format!("{}{text}", if looks_like_heading { "\\" } else { "" })
}

fn trim(text: &str) -> &str {
    let text = text.trim_end();
    let indent = text.len() - text.trim_start().len();
    &text[text[..indent].rfind('\n').map_or(0, |at| at + 1)..]
}

fn split(text: &str) -> Vec<&str> {
    let mut text = trim(text);
    let mut parts = Vec::new();
    while let Some((limit, _)) = text.char_indices().nth(MAX_CHARS) {
        let window = &text[..limit];
        let half = window.char_indices().nth(MAX_CHARS / 2).map_or(0, |(at, _)| at);
        let sentence = [". ", "? ", "! "].iter().filter_map(|end| window.rfind(end)).max();
        let end = [window.rfind('\n'), sentence.map(|at| at + 1), window.rfind(' ')]
            .into_iter()
            .flatten()
            .find(|&at| at > half)
            .unwrap_or(limit);

        parts.push(text[..end].trim_end());
        text = trim(text[end..].trim_start_matches(' '));
    }
    parts.push(text);
    parts.retain(|part| !part.is_empty());
    parts
}
