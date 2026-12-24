use std::io::{Cursor, Write};

use serde::Deserialize;
use zip::{ZipWriter, write::SimpleFileOptions};

#[derive(Deserialize)]
pub struct Note {
    pub path: String,
    pub text: String,
}

pub fn zip(notes: &[Note]) -> Result<Vec<u8>, String> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for Note { path, text } in notes {
        zip.start_file(path.as_str(), SimpleFileOptions::default()).map_err(|e| e.to_string())?;
        zip.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    }
    Ok(zip.finish().map_err(|e| e.to_string())?.into_inner())
}
