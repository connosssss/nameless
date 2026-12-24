mod blocks;
mod chunk;
mod join;
mod office;
mod pdf;
mod sheet;
mod vault;

use std::io::{Cursor, Write};

use zip::{ZipWriter, write::SimpleFileOptions};

use crate::Block;

fn text(text: &str) -> Block {
    Block::Text { text: text.into() }
}

fn title(level: u8, text: &str) -> Block {
    Block::Heading { level, text: text.into() }
}

fn package(parts: &[(&str, String)]) -> Vec<u8> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in parts {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(content.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}
