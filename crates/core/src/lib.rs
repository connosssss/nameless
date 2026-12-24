pub mod chunk;
mod join;
pub mod office;
pub mod pdf;
pub mod sheet;
pub mod vault;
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

fn drop_repeated_headings(sections: &mut [Section]) {
    let mut current: Vec<(u8, String)> = Vec::new();
    for section in sections {
        let mut first = true;
        section.blocks.retain(|block| {
            let starts_section = std::mem::take(&mut first);
            let Block::Heading { level, text } = block else { return true };
            let heading = (*level, heading_key(text));
            let repeated = current.last() == Some(&heading)
                || (starts_section && current.contains(&heading));
            if !repeated {
                current.retain(|(other, _)| other < level);
                current.push(heading);
            }
            !repeated
        });
    }
}

fn heading_key(text: &str) -> String {
    let text = text.to_lowercase();
    let text = text.trim();
    ["(cont.)", "(cont)", "(cont'd)", "(cont’d)", "(continued)"]
        .iter()
        .find_map(|ending| text.strip_suffix(ending))
        .unwrap_or(text)
        .trim()
        .to_string()
}
