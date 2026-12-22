use notebook_core::{chunk, plain};
use serde_wasm_bindgen::{from_value, to_value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn chunk_sections(sections: JsValue) -> Result<JsValue, JsError> {
    let sections: Vec<Vec<chunk::Piece>> = from_value(sections)?;
    Ok(to_value(&chunk::chunk(&sections))?)
}

#[wasm_bindgen]
pub fn read_plain(text: &str) -> Result<JsValue, JsError> {
    Ok(to_value(&plain(text))?)
}
