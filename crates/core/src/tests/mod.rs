mod blocks;
mod chunk;
mod join;

use crate::Block;

fn text(text: &str) -> Block {
    Block::Text { text: text.into() }
}

fn title(level: u8, text: &str) -> Block {
    Block::Heading { level, text: text.into() }
}
