use notebook_core::{chunk, office, pdf, plain, sheet, vault};
use serde_wasm_bindgen::{from_value, to_value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn read_pdf(pages: JsValue) -> Result<JsValue, JsError> {
    let pages: Vec<pdf::Page> = from_value(pages)?;
    Ok(to_value(&pdf::read(&pages))?)
}

#[wasm_bindgen]
pub fn read_docx(bytes: &[u8]) -> Result<JsValue, JsError> {
    Ok(to_value(&office::docx(bytes).map_err(|e| JsError::new(&e))?)?)
}

#[wasm_bindgen]
pub fn read_pptx(bytes: &[u8]) -> Result<JsValue, JsError> {
    Ok(to_value(&office::pptx(bytes).map_err(|e| JsError::new(&e))?)?)
}

#[wasm_bindgen]
pub fn read_sheet(bytes: &[u8]) -> Result<JsValue, JsError> {
    Ok(to_value(&sheet::read(bytes).map_err(|e| JsError::new(&e))?)?)
}

#[wasm_bindgen]
pub fn chunk_sections(sections: JsValue) -> Result<JsValue, JsError> {
    let sections: Vec<Vec<chunk::Piece>> = from_value(sections)?;
    Ok(to_value(&chunk::chunk(&sections))?)
}

#[wasm_bindgen]
pub fn read_plain(text: &str) -> Result<JsValue, JsError> {
    Ok(to_value(&plain(text))?)
}

#[wasm_bindgen]
pub fn zip_notes(notes: JsValue) -> Result<Vec<u8>, JsError> {
    let notes: Vec<vault::Note> = from_value(notes)?;
    vault::zip(&notes).map_err(|e| JsError::new(&e))
}
