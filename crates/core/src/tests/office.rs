use super::{package, text, title};
use crate::{Block, office::{DAMAGED, docx, pptx}};

const OFFICE: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

fn links(links: &[(&str, &str, &str)]) -> String {
    let links: String = links
        .iter()
        .map(|(id, kind, target)| {
            format!(r#"<Relationship Id="{id}" Type="{OFFICE}/{kind}" Target="{target}"/>"#)
        })
        .collect();
    format!("<Relationships>{links}</Relationships>")
}

#[test]
fn word_documents_keep_headings_tables_and_pictures() {
    let body = r#"
        <w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:t>Cells 1</w:t></w:r></w:p>
        <w:p><w:pPr><w:pStyle w:val="Fancy"/></w:pPr><w:r><w:t>Cells</w:t></w:r></w:p>
        <w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr>
          <w:r><w:t xml:space="preserve">The cell </w:t></w:r><w:r><w:t>wall</w:t></w:r>
          <w:del><w:r><w:t>gone</w:t></w:r></w:del>
          <w:r><w:drawing><a:blip r:embed="p1"/></w:drawing></w:r></w:p>
        <w:tbl>
          <w:tr><w:tc><w:p><w:r><w:t>Phase</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Length</w:t></w:r></w:p></w:tc></w:tr>
          <w:tr><w:tc><w:p><w:r><w:t>G1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>11 h</w:t></w:r></w:p></w:tc></w:tr>
        </w:tbl>"#;
    let styles = r#"<w:styles xmlns:w="w">
        <w:style w:styleId="H2"><w:name w:val="heading 2"/></w:style>
        <w:style w:styleId="Fancy"><w:name w:val="Fancy"/><w:basedOn w:val="H2"/></w:style>
        <w:style w:styleId="TOC1"><w:name w:val="toc 1"/></w:style></w:styles>"#;
    let notes = r#"<w:footnotes xmlns:w="w"><w:footnote w:type="separator"><w:p><w:r><w:t>x</w:t></w:r></w:p></w:footnote>
        <w:footnote w:id="1"><w:p><w:r><w:t>A note.</w:t></w:r></w:p></w:footnote></w:footnotes>"#;
    let office = docx(&package(&[
        ("_rels/.rels", links(&[("r1", "officeDocument", "word/document.xml")])),
        ("word/_rels/document.xml.rels", links(&[
            ("s", "styles", "styles.xml"),
            ("f", "footnotes", "/word/footnotes.xml"),
            ("p1", "image", "media/image1.png"),
        ])),
        ("word/document.xml", format!(
            r#"<w:document xmlns:w="w" xmlns:a="a" xmlns:r="{OFFICE}"><w:body>{body}</w:body></w:document>"#
        )),
        ("word/styles.xml", styles.into()),
        ("word/footnotes.xml", notes.into()),
        ("word/media/image1.png", "pixels".into()),
    ]))
    .unwrap();

    assert_eq!(
        office.sections[0].blocks,
        [
            title(2, "Cells"),
            text("The cell wall"),
            Block::Image { name: "word/media/image1.png".into() },
            text("Phase\tLength\nG1\t11 h"),
            text("A note."),
        ]
    );
    assert_eq!(office.images[0].data, b"pixels");
}

fn word(body: &str, parts: &[(&str, &str, &str)]) -> Vec<Block> {
    let targets: Vec<String> = parts.iter().map(|(_, name, _)| format!("/{name}")).collect();
    let related: Vec<(&str, &str, &str)> = parts
        .iter()
        .zip(&targets)
        .map(|((kind, _, _), target)| (*kind, *kind, target.as_str()))
        .collect();
    let mut files = vec![
        ("_rels/.rels", links(&[("r1", "officeDocument", "word/document.xml")])),
        ("word/_rels/document.xml.rels", links(&related)),
        ("word/document.xml", format!(
            r#"<w:document xmlns:w="w" xmlns:m="m" xmlns:a="a" xmlns:c="c" xmlns:mc="mc" xmlns:r="{OFFICE}"><w:body>{body}</w:body></w:document>"#
        )),
    ];
    files.extend(parts.iter().map(|(_, name, content)| (*name, content.to_string())));
    docx(&package(&files)).unwrap().sections.remove(0).blocks
}

fn paragraph(properties: &str, text: &str) -> String {
    format!("<w:p><w:pPr>{properties}</w:pPr><w:r><w:t>{text}</w:t></w:r></w:p>")
}

#[test]
fn equations_keep_their_meaning() {
    let run = |text: &str| format!("<m:r><m:t>{text}</m:t></m:r>");
    let equation = |inside: String| format!("<w:p><m:oMath>{inside}</m:oMath></w:p>");
    let body = [
        equation(format!("<m:f><m:num>{}</m:num><m:den>{}</m:den></m:f>", run("a+b"), run("2"))),
        equation(format!("<m:sSup><m:e>{}</m:e><m:sup>{}</m:sup></m:sSup>", run("x"), run("2"))),
        equation(format!("{}<m:d><m:e>{}</m:e></m:d>", run("f"), run("x"))),
        equation(format!("<m:rad><m:deg/><m:e>{}</m:e></m:rad>", run("b+1"))),
        equation(format!(
            r#"<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>{}</m:sub><m:sup>{}</m:sup><m:e>{}</m:e></m:nary>"#,
            run("i=1"), run("n"), run("i")
        )),
    ]
    .concat();
    assert_eq!(
        word(&body, &[]),
        ["(a+b)/2", "x^2", "f(x)", "√(b+1)", "∑_(i=1)^n i"].map(text)
    );
}

#[test]
fn numbered_questions_keep_their_numbers() {
    let numbering = r#"<w:numbering xmlns:w="w"><w:abstractNum w:abstractNumId="7">
        <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
        <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/></w:lvl></w:abstractNum>
        <w:abstractNum w:abstractNumId="8"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="x"/></w:lvl></w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>
        <w:num w:numId="3"><w:abstractNumId w:val="7"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num></w:numbering>"#;
    let item = |list: u8, depth: u8, text: &str| {
        paragraph(&format!(r#"<w:numPr><w:ilvl w:val="{depth}"/><w:numId w:val="{list}"/></w:numPr>"#), text)
    };
    let body = [
        item(1, 0, "Define"), item(1, 1, "osmosis"), item(1, 1, "diffusion"), paragraph("", "gap"),
        item(1, 0, "Explain"), item(1, 1, "why"), item(2, 0, "dot"), item(3, 0, "Again"), item(3, 0, "More"),
    ]
    .concat();
    assert_eq!(
        word(&body, &[("numbering", "word/numbering.xml", numbering)]),
        [
            "1. Define", "a) osmosis", "b) diffusion", "gap", "2. Explain", "a) why", "dot", "5. Again", "6. More",
        ]
        .map(text)
    );
}

#[test]
fn slide_lists_are_numbered() {
    let item = |kind: &str, depth: u8, text: &str| {
        format!(r#"<p><pPr lvl="{depth}"><buAutoNum type="{kind}"/></pPr><r><t>{text}</t></r></p>"#)
    };
    let body = [
        item("arabicPeriod", 0, "x"), item("alphaLcParenR", 1, "s"), item("alphaLcParenR", 1, "t"),
        item("arabicPeriod", 0, "y"),
    ]
    .concat();
    let deck = package(&[
        ("_rels/.rels", links(&[("r1", "officeDocument", "ppt/presentation.xml")])),
        ("ppt/_rels/presentation.xml.rels", links(&[("a", "slide", "slides/slide1.xml")])),
        ("ppt/presentation.xml", format!(
            r#"<presentation xmlns:r="{OFFICE}"><sldId r:id="a"/></presentation>"#
        )),
        ("ppt/slides/slide1.xml", format!("<sld><spTree><sp><txBody>{body}</txBody></sp></spTree></sld>")),
    ]);
    assert_eq!(pptx(&deck).unwrap().sections[0].blocks, [text("1. x\na) s\nb) t\n2. y")]);
}

#[test]
fn charts_symbols_and_fallback_pictures_are_read() {
    let chart = r#"<c:chartSpace xmlns:c="c" xmlns:a="a"><c:title><c:rich><a:p><a:r><a:t>Growth</a:t></a:r></a:p></c:rich></c:title>
        <c:ser><c:tx><c:v>Rate</c:v></c:tx><c:cat><c:v>2020</c:v><c:v>2021</c:v></c:cat><c:val><c:v>1.5</c:v><c:v>2</c:v></c:val></c:ser></c:chartSpace>"#;
    let body = r#"<w:p><w:r><w:drawing><c:chart r:id="chart"/></w:drawing></w:r></w:p>
        <w:p><w:r><w:t xml:space="preserve">A </w:t></w:r><w:r><w:sym w:font="Wingdings" w:char="F0E0"/></w:r><w:r><w:t xml:space="preserve"> B</w:t></w:r></w:p>
        <w:p><w:r><mc:AlternateContent><mc:Choice><w:ink/></mc:Choice><mc:Fallback><a:blip r:embed="image"/></mc:Fallback></mc:AlternateContent></w:r></w:p>"#;
    assert_eq!(
        word(body, &[("chart", "word/charts/c.xml", chart), ("image", "word/media/i.png", "x")]),
        [
            text("Growth\n\t2020\t2021\nRate\t1.5\t2"),
            text("A → B"),
            Block::Image { name: "word/media/i.png".into() },
        ]
    );
}

#[test]
fn wrapped_table_parts_and_repeated_headings_are_kept() {
    let cell = |text: &str| format!("<w:tc>{}</w:tc>", paragraph("", text));
    let heading = paragraph(r#"<w:outlineLvl w:val="1"/>"#, "Example");
    let body = format!(
        "{heading}<w:tbl><w:tr>{}{}</w:tr><w:sdt><w:sdtContent><w:tr>{}<w:customXml>{}</w:customXml></w:tr></w:sdtContent></w:sdt></w:tbl>{heading}{}",
        cell("a"), cell("b"), cell("c"), cell("d"), paragraph("", "two")
    );
    assert_eq!(
        word(&body, &[]),
        [title(2, "Example"), text("a\tb\nc\td"), title(2, "Example"), text("two")]
    );
}

#[test]
fn slides_follow_the_deck_order_and_drop_repeats() {
    let slide = |heading: &str, line: &str| {
        format!(
            r#"<p:sld xmlns:p="p" xmlns:a="a" xmlns:r="{OFFICE}"><p:cSld><p:spTree>
            <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
              <p:txBody><a:p><a:r><a:t>{heading}</a:t></a:r></a:p></p:txBody></p:sp>
            <p:grpSp><p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr>
              <p:txBody><a:p><a:r><a:t>{line}</a:t></a:r></a:p><a:p><a:r><a:t>more</a:t></a:r></a:p></p:txBody></p:sp></p:grpSp>
            <p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr>
              <p:txBody><a:p><a:fld><a:t>9</a:t></a:fld></a:p></p:txBody></p:sp>
            <p:pic><p:blipFill><a:blip r:embed="logo"/></p:blipFill></p:pic>
            </p:spTree></p:cSld></p:sld>"#
        )
    };
    let logo = ("logo", "image", "../media/logo.png");
    let notes = r#"<p:notes xmlns:p="p" xmlns:a="a"><p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>Say this.</a:t></a:r></a:p></p:txBody></p:sp></p:notes>"#;
    let office = pptx(&package(&[
        ("_rels/.rels", links(&[("r1", "officeDocument", "ppt/presentation.xml")])),
        ("ppt/_rels/presentation.xml.rels", links(&[
            ("a", "slide", "slides/slide1.xml"),
            ("b", "slide", "slides/slide2.xml"),
            ("c", "slide", "slides/slide3.xml"),
        ])),
        ("ppt/presentation.xml", format!(
            r#"<p:presentation xmlns:p="p" xmlns:r="{OFFICE}"><p:sldIdLst>
            <p:sldId id="1" r:id="b"/><p:sldId id="2" r:id="a"/><p:sldId id="3" r:id="c"/></p:sldIdLst></p:presentation>"#
        )),
        ("ppt/slides/slide1.xml", slide("Mitosis (cont.)", "second")),
        ("ppt/slides/slide2.xml", slide("Mitosis", "first")),
        ("ppt/slides/slide3.xml", slide("Meiosis", "third")),
        ("ppt/slides/_rels/slide1.xml.rels", links(&[logo])),
        ("ppt/slides/_rels/slide2.xml.rels", links(&[logo, ("n", "notesSlide", "../notesSlides/n1.xml")])),
        ("ppt/slides/_rels/slide3.xml.rels", links(&[logo])),
        ("ppt/notesSlides/n1.xml", notes.into()),
        ("ppt/media/logo.png", "pixels".into()),
    ]))
    .unwrap();

    assert_eq!(office.sections[0].label, "Slide 1");
    assert_eq!(
        office.sections[0].blocks,
        [
            title(1, "Mitosis"),
            text("first\nmore"),
            Block::Image { name: "ppt/media/logo.png".into() },
            text("Speaker notes: Say this."),
        ]
    );
    assert_eq!(office.sections[1].blocks, [text("second\nmore")]);
    assert_eq!(office.sections[2].blocks, [title(1, "Meiosis"), text("third\nmore")]);
    assert_eq!(office.images.len(), 1);
}

#[test]
fn broken_and_old_files_explain_themselves() {
    assert_eq!(docx(b"not a zip").unwrap_err(), DAMAGED);
    assert!(pptx(&[0xd0, 0xcf, 0x11, 0xe0, 0]).unwrap_err().contains("password"));
    assert_eq!(docx(&package(&[("a.txt", "x".into())])).unwrap_err(), DAMAGED);
}
