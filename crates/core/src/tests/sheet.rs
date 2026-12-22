use super::package;
use crate::{Block, sheet::read};

fn book(rows: &str) -> Vec<u8> {
    let main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    let office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    let packages = "http://schemas.openxmlformats.org/package/2006/relationships";
    let parts = [
        ("_rels/.rels", format!(
            r#"<Relationships xmlns="{packages}"><Relationship Id="r1" Type="{office}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
        )),
        ("xl/workbook.xml", format!(
            r#"<workbook xmlns="{main}" xmlns:r="{office}"><sheets><sheet name="Grades" sheetId="1" r:id="r1"/></sheets></workbook>"#
        )),
        ("xl/_rels/workbook.xml.rels", format!(
            r#"<Relationships xmlns="{packages}"><Relationship Id="r1" Type="{office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="{office}/styles" Target="styles.xml"/></Relationships>"#
        )),
        ("xl/styles.xml", format!(
            r#"<styleSheet xmlns="{main}"><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="46"/></cellXfs></styleSheet>"#
        )),
        ("xl/worksheets/sheet1.xml", format!(
            r#"<worksheet xmlns="{main}"><sheetData>{rows}</sheetData></worksheet>"#
        )),
    ];
    package(&parts)
}

fn text(rows: &str) -> Block {
    read(&book(rows)).unwrap().remove(0).blocks.remove(1)
}

#[test]
fn sheets_become_rows_of_cells() {
    let sections = read(&book(
        r#"<row r="1"><c r="A1" t="inlineStr"><is><t>Quiz</t></is></c><c r="B1" t="inlineStr"><is><t>Score</t></is></c></row>
        <row r="3"><c r="A3" s="1"><v>46011</v></c><c r="B3"><v>0.30000000000000004</v></c><c r="C3" t="b"><v>1</v></c></row>"#,
    ))
    .unwrap();

    assert_eq!(sections.len(), 1);
    assert_eq!(
        sections[0].blocks,
        [
            Block::Heading { level: 1, text: "Grades".into() },
            Block::Text { text: "Quiz\tScore\n2025-12-20\t0.3\tTRUE".into() },
        ]
    );
}

#[test]
fn far_apart_cells_and_durations_are_read() {
    let far = r#"<row r="1"><c r="B1"><v>1</v></c></row><row r="1048576"><c r="A1048576"><v>2</v></c><c r="CZ1048576"><v>3</v></c></row>"#;
    assert_eq!(text(far), Block::Text { text: format!("\t1\n2{}3", "\t".repeat(103)) });
    let long = r#"<row r="1"><c r="A1" s="2"><v>1.5</v></c><c r="C1" t="e"><v>#DIV/0!</v></c></row>"#;
    assert_eq!(text(long), Block::Text { text: "36:00:00\t\t#DIV/0!".into() });
}

#[test]
fn dates_drop_the_parts_nobody_typed() {
    let dates = r#"<row r="1"><c r="A1" s="1"><v>46011</v></c><c r="B1" s="1"><v>46011.395833333336</v></c><c r="C1" s="1"><v>0.59375</v></c></row>"#;
    assert_eq!(text(dates), Block::Text { text: "2025-12-20\t2025-12-20 09:30:00\t14:15:00".into() });
}

#[test]
fn broken_spreadsheets_explain_themselves() {
    assert!(read(b"nope").is_err());
    let odd = book(r#"<row r="1"><c r="A1" t="wat"><v>1</v></c></row>"#);
    assert!(read(&odd).unwrap_err().contains("Grades"));
}
