use std::io::Cursor;

use calamine::{Data, Error, Reader, Sheets, XlsxError, open_workbook_auto_from_rs};

use crate::{Block, Section};

pub fn read(bytes: &[u8]) -> Result<Vec<Section>, String> {
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes))
        .map_err(|_| "This spreadsheet is damaged or has a password")?;

    let mut sections = Vec::new();
    for name in workbook.sheet_names() {
        let cells = cells(&mut workbook, &name)
            .map_err(|_| format!("The sheet \"{name}\" couldn't be read"))?;
        let rows = rows(cells);
        let blocks = if rows.is_empty() {
            Vec::new()
        } else {
            vec![
                Block::Heading { level: 1, text: name },
                Block::Text { text: rows.join("\n") },
            ]
        };
        sections.push(Section { label: String::new(), blocks });
    }
    Ok(sections)
}

fn cells(
    workbook: &mut Sheets<Cursor<&[u8]>>,
    name: &str,
) -> Result<Vec<(usize, usize, String)>, Error> {
    let Sheets::Xlsx(workbook) = workbook else {
        let range = workbook.worksheet_range(name)?;
        return Ok(range.used_cells().map(|(row, column, data)| (row, column, cell(data))).collect());
    };
    let mut reader = match workbook.worksheet_cells_reader(name) {
        Err(XlsxError::NotAWorksheet(_)) => return Ok(Vec::new()),
        reader => reader?,
    };
    let mut cells = Vec::new();
    while let Some(next) = reader.next_cell()? {
        let (row, column) = next.get_position();
        cells.push((row as usize, column as usize, cell(&next.get_value().clone().into())));
    }
    Ok(cells)
}

fn rows(mut cells: Vec<(usize, usize, String)>) -> Vec<String> {
    cells.retain(|(_, _, text)| !text.is_empty());
    let first = cells.iter().map(|(_, column, _)| *column).min().unwrap_or(0);
    let mut rows: Vec<String> = Vec::new();
    let mut last = (usize::MAX, 0);
    for (row, column, text) in cells {
        if row != last.0 {
            rows.push(String::new());
            last = (row, first);
        }
        if let Some(line) = rows.last_mut() {
            line.push_str(&"\t".repeat(column.saturating_sub(last.1)));
            line.push_str(&text);
        }
        last.1 = column;
    }
    rows
}

fn cell(data: &Data) -> String {
    match data {
        Data::Float(number) => number_text(*number),
        Data::Bool(value) => value.to_string().to_uppercase(),
        Data::DateTime(date) if date.is_datetime() => match date.as_datetime() {
            Some(date) => date_text(&date.to_string()),
            None => data.to_string(),
        },
        Data::DateTime(time) => duration_text(time.as_f64()),
        _ => data.to_string().split_whitespace().collect::<Vec<_>>().join(" "),
    }
}

fn duration_text(days: f64) -> String {
    let seconds = (days.abs() * 86_400.0).round() as u64;
    let sign = if days < 0.0 { "-" } else { "" };
    format!("{sign}{}:{:02}:{:02}", seconds / 3600, seconds / 60 % 60, seconds % 60)
}

fn date_text(date: &str) -> String {
    let date = date.split('.').next().unwrap_or(date);
    match date.split_once(' ') {
        Some((day, "00:00:00")) => day.to_string(),
        Some((day, time)) if day.starts_with("1899-12") => time.to_string(),
        _ => date.to_string(),
    }
}

fn number_text(number: f64) -> String {
    format!("{number:.14e}").parse::<f64>().unwrap_or(number).to_string()
}
