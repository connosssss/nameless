pub mod chunk;
mod join;
#[cfg(test)]
mod tests;

use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Block {
    Heading { level: u8, text: String },
    Text { text: String },
    Image { name: String },
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Section {
    pub label: String,
    pub blocks: Vec<Block>,
}

pub fn plain(text: &str) -> Vec<Block> {
    let words = join::words(text.lines());
    let mut blocks = Vec::new();
    let mut paragraph = String::new();

    for line in text.lines().chain([""]) {
        let line = line.trim_end();
        let heading = heading(line);

        if line.trim().is_empty() || heading.is_some() {
            if !paragraph.is_empty() {
                blocks.push(Block::Text { text: std::mem::take(&mut paragraph) });
            }
            blocks.extend(heading);
        } else {
            join::push(&mut paragraph, line, '\n', &words);
        }
    }
    blocks
}

fn heading(line: &str) -> Option<Block> {
    let text = line.trim_start_matches('#');
    let level = line.len() - text.len();
    let text = text.strip_prefix(' ')?.trim();
    ((1..=6).contains(&level) && !text.is_empty()).then(|| Block::Heading {
        level: level as u8,
        text: text.to_string(),
    })
}
