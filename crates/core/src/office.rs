use std::{
    collections::{HashMap, HashSet},
    io::{Cursor, Read},
};

use roxmltree::{Document, Node};
use serde::Serialize;
use zip::ZipArchive;

use crate::{Block, Section, drop_repeated_headings};

pub(crate) const DAMAGED: &str = "This file is damaged or isn't the type its name says";
const PICTURES: [&str; 6] = [".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp"];
const LIST_DEPTH: usize = 9;

#[derive(Debug, Serialize)]
pub struct Office {
    pub sections: Vec<Section>,
    pub images: Vec<Image>,
}

#[derive(Debug, Serialize)]
pub struct Image {
    pub name: String,
    #[serde(with = "serde_bytes")]
    pub data: Vec<u8>,
}

struct Package<'a>(ZipArchive<Cursor<&'a [u8]>>);

struct Link {
    kind: String,
    target: String,
    text: Option<String>,
}

type Links = HashMap<String, Link>;

impl<'a> Package<'a> {
    fn open(bytes: &'a [u8]) -> Result<Self, String> {
        ZipArchive::new(Cursor::new(bytes)).map(Self).map_err(|_| {
            if bytes.starts_with(&[0xd0, 0xcf, 0x11, 0xe0]) {
                "This file has a password or is in an old Office format".into()
            } else {
                DAMAGED.into()
            }
        })
    }

    fn bytes(&mut self, name: &str) -> Option<Vec<u8>> {
        let mut data = Vec::new();
        self.0.by_name(name).ok()?.read_to_end(&mut data).ok()?;
        Some(data)
    }

    fn text(&mut self, name: &str) -> Option<String> {
        String::from_utf8(self.bytes(name)?).ok()
    }

    fn links(&mut self, part: &str) -> Links {
        let (folder, file) = part.rsplit_once('/').unwrap_or(("", part));
        let name = if folder.is_empty() {
            format!("_rels/{file}.rels")
        } else {
            format!("{folder}/_rels/{file}.rels")
        };
        let Some(xml) = self.text(&name) else { return Links::new() };
        let Ok(document) = Document::parse(&xml) else { return Links::new() };

        let mut links: Links = document
            .descendants()
            .filter(|node| node.tag_name().name() == "Relationship")
            .filter(|node| node.attribute("TargetMode") != Some("External"))
            .filter_map(|node| {
                let link = Link {
                    kind: node.attribute("Type")?.rsplit('/').next()?.to_string(),
                    target: resolve(folder, node.attribute("Target")?),
                    text: None,
                };
                Some((node.attribute("Id")?.to_string(), link))
            })
            .collect();
        for link in links.values_mut() {
            if matches!(link.kind.as_str(), "diagramData" | "chart") {
                link.text = self.text(&link.target).and_then(|xml| drawn_text(&xml));
            }
        }
        links
    }

    fn main_part(&mut self) -> Result<String, String> {
        self.links("")
            .into_values()
            .find(|link| link.kind == "officeDocument")
            .map(|link| link.target)
            .ok_or_else(|| DAMAGED.into())
    }

    fn images(&mut self, sections: &[Section]) -> Vec<Image> {
        let names: HashSet<&String> = sections
            .iter()
            .flat_map(|section| &section.blocks)
            .filter_map(|block| match block {
                Block::Image { name } => Some(name),
                _ => None,
            })
            .collect();
        names
            .into_iter()
            .filter_map(|name| Some(Image { name: name.clone(), data: self.bytes(name)? }))
            .collect()
    }
}

fn resolve(folder: &str, target: &str) -> String {
    let path = match target.strip_prefix('/') {
        Some(absolute) => absolute.to_string(),
        None => format!("{folder}/{target}"),
    };
    let mut parts = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    parts.join("/")
}

fn child<'a, 'i>(node: Node<'a, 'i>, name: &str) -> Option<Node<'a, 'i>> {
    node.children().find(|child| child.tag_name().name() == name)
}

fn find<'a, 'i>(node: Node<'a, 'i>, name: &str) -> Option<Node<'a, 'i>> {
    node.descendants().find(|child| child.tag_name().name() == name)
}

fn attribute<'a>(node: Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attributes().find(|a| a.name() == name).map(|a| a.value())
}

fn link_id<'a>(node: Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attributes()
        .find(|a| a.name() == name && a.namespace().is_some())
        .map(|a| a.value())
}

fn picture(node: Node, links: &Links) -> Option<Block> {
    let id = match node.tag_name().name() {
        "blip" => link_id(node, "embed"),
        "relIds" => link_id(node, "dm"),
        "imagedata" | "chart" => link_id(node, "id"),
        _ => None,
    }?;
    let link = links.get(id)?;
    if let Some(text) = &link.text {
        return Some(Block::Text { text: text.clone() });
    }
    let name = link.target.clone();
    let lower = name.to_lowercase();
    PICTURES
        .iter()
        .any(|ending| lower.ends_with(ending))
        .then_some(Block::Image { name })
}

fn drawn_text(xml: &str) -> Option<String> {
    let document = Document::parse(xml).ok()?;
    let mut lines: Vec<String> = document
        .descendants()
        .filter(|node| matches!(node.tag_name().name(), "t" | "rich"))
        .map(|body| shape_text(body, &Links::new()))
        .filter(|text| !text.is_empty())
        .collect();

    for (index, series) in document
        .descendants()
        .filter(|node| node.tag_name().name() == "ser")
        .enumerate()
    {
        if index == 0 {
            push_row(&mut lines, [vec![String::new()], values(series, &["cat", "xVal"])].concat());
        }
        let name = values(series, &["tx"]).join(" ");
        push_row(&mut lines, [vec![name], values(series, &["val", "yVal"])].concat());
    }
    (!lines.is_empty()).then(|| lines.join("\n"))
}

fn values(series: Node, names: &[&str]) -> Vec<String> {
    series
        .children()
        .filter(|node| names.contains(&node.tag_name().name()))
        .flat_map(|node| node.descendants())
        .filter(|node| node.tag_name().name() == "v")
        .map(|node| node.text().unwrap_or("").to_string())
        .collect()
}

fn symbol(font: &str, code: u32) -> Option<char> {
    let table: &[(u32, &str)] = match font {
        "Symbol" => &[
            (0x41, "ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ"),
            (0x61, "αβχδεφγηιϕκλμνοπθρστυϖωξψζ"),
            (0xa2, "′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…"),
            (0xc4, "⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓"),
            (0xe5, "∑"),
            (0xf2, "∫"),
        ],
        "Wingdings" => &[(0xdf, "←→↑↓↖↗↙↘←➔↑↓↖↗↙↘⇦⇨⇧⇩↔"), (0xfb, "✗✓☒☑")],
        _ => &[],
    };
    let code = code & 0xff;
    table
        .iter()
        .find_map(|(first, symbols)| symbols.chars().nth(code.checked_sub(*first)? as usize))
}

fn word_symbol(node: Node) -> Option<char> {
    let code = u32::from_str_radix(attribute(node, "char")?, 16).ok()?;
    symbol(attribute(node, "font")?, code)
}

fn slide_symbols(node: Node, text: &str) -> Option<String> {
    let run = child(node.parent()?, "rPr")?;
    let font = attribute(child(run, "sym")?, "typeface")?;
    let word = |word: &str| match word.parse::<char>() {
        Ok(letter) if !letter.is_ascii() => symbol(font, letter.into()).unwrap_or(letter).to_string(),
        _ => word.to_string(),
    };
    Some(text.split(' ').map(word).collect::<Vec<_>>().join(" "))
}

fn math(node: Node, inner: String) -> String {
    let name = node.tag_name().name();
    if inner.is_empty() {
        return inner;
    }
    let setting = |properties: &str, name: &str| {
        let value = child(node, properties).and_then(|properties| child(properties, name));
        value.and_then(|value| attribute(value, "val"))
    };
    let after = node.prev_siblings().skip(1).find(Node::is_element);
    let after = after.map_or("", |node| node.tag_name().name());
    let group = if inner.chars().count() > 1 { format!("({inner})") } else { inner.clone() };

    match name {
        "num" => format!("{group}/"),
        "den" => group,
        "sup" => format!("^{group}"),
        "sub" | "lim" => format!("_{group}"),
        "deg" => format!("[{inner}]"),
        "rad" => format!("√{inner}"),
        "e" if after == "deg" => group,
        "e" if matches!(after, "e" | "sub" | "sup") => format!(" {inner}"),
        "mr" => format!("{inner}; "),
        "nary" => format!("{}{inner}", setting("naryPr", "chr").unwrap_or("∫")),
        "d" => {
            let (open, close) = (setting("dPr", "begChr"), setting("dPr", "endChr"));
            format!("{}{inner}{}", open.unwrap_or("("), close.unwrap_or(")"))
        }
        _ => inner,
    }
}

fn run_text<'a, 'i>(
    node: Node<'a, 'i>,
    links: &Links,
    text: &mut String,
    boxes: &mut Vec<Node<'a, 'i>>,
    images: &mut Vec<Block>,
) {
    for node in node.children().filter(Node::is_element) {
        match node.tag_name().name() {
            "t" => {
                let plain = node.text().unwrap_or("");
                text.push_str(&slide_symbols(node, plain).unwrap_or_else(|| plain.to_string()));
            }
            "sym" => text.extend(word_symbol(node)),
            "tab" => text.push('\t'),
            "br" | "cr" => text.push('\n'),
            "noBreakHyphen" => text.push('-'),
            "txbxContent" => boxes.push(node),
            "pPr" | "rPr" | "del" | "moveFrom" | "instrText" => {}
            "AlternateContent" => {
                let before = (text.len(), boxes.len(), images.len());
                for choice in node.children().filter(Node::is_element) {
                    run_text(choice, links, text, boxes, images);
                    if (text.len(), boxes.len(), images.len()) != before {
                        break;
                    }
                }
            }
            _ => {
                images.extend(picture(node, links));
                let mut inner = String::new();
                run_text(node, links, &mut inner, boxes, images);
                text.push_str(&math(node, inner));
            }
        }
    }
}

#[derive(Clone, Copy)]
enum Style {
    Heading(u8),
    Contents,
}

type List = (String, usize);

struct Level {
    counter: String,
    start: u32,
    restarts: bool,
    format: String,
    label: String,
}

struct Word {
    styles: HashMap<String, Style>,
    style_lists: HashMap<String, List>,
    levels: HashMap<List, Level>,
    counts: HashMap<String, [Option<u32>; LIST_DEPTH]>,
    restarted: HashSet<List>,
    links: Links,
}

pub fn docx(bytes: &[u8]) -> Result<Office, String> {
    let mut package = Package::open(bytes)?;
    let part = package.main_part()?;
    let links = package.links(&part);
    let linked = |kind: &str| {
        links.values().find(|link| link.kind == kind).map(|link| link.target.clone())
    };
    let (styles, lists) = (linked("styles"), linked("numbering"));
    let notes = [linked("footnotes"), linked("endnotes")];

    let styles = styles.and_then(|part| package.text(&part)).unwrap_or_default();
    let lists = lists.and_then(|part| package.text(&part)).unwrap_or_default();
    let xml = package.text(&part).ok_or(DAMAGED)?;
    let document = Document::parse(&xml).map_err(|_| DAMAGED)?;
    let body = find(document.root(), "body").ok_or(DAMAGED)?;

    let mut word = Word {
        styles: word_styles(&styles, own_style),
        style_lists: word_styles(&styles, |style| own_list(child(style, "pPr")?)),
        levels: list_levels(&lists),
        counts: HashMap::new(),
        restarted: HashSet::new(),
        links,
    };
    let mut blocks = Vec::new();
    word.blocks(body, &mut blocks);

    for part in notes.into_iter().flatten() {
        let Some(xml) = package.text(&part) else { continue };
        let Ok(document) = Document::parse(&xml) else { continue };
        for note in document.root_element().children().filter(Node::is_element) {
            if attribute(note, "type").is_none() {
                word.blocks(note, &mut blocks);
            }
        }
    }

    let mut sections = [Section { label: String::new(), blocks }];
    drop_repeated_images(&mut sections);
    let images = package.images(&sections);
    Ok(Office { sections: sections.into(), images })
}

fn word_styles<T>(xml: &str, own: fn(Node) -> Option<T>) -> HashMap<String, T> {
    let Ok(document) = Document::parse(xml) else { return HashMap::new() };
    let styles: HashMap<&str, Node> = document
        .descendants()
        .filter(|node| node.tag_name().name() == "style")
        .filter_map(|node| Some((attribute(node, "styleId")?, node)))
        .collect();

    styles
        .iter()
        .filter_map(|(&id, &style)| {
            let mut current = Some(style);
            for _ in 0..10 {
                let node = current?;
                if let Some(found) = own(node) {
                    return Some((id.to_string(), found));
                }
                current = child(node, "basedOn")
                    .and_then(|parent| attribute(parent, "val"))
                    .and_then(|parent| styles.get(parent).copied());
            }
            None
        })
        .collect()
}

fn own_style(style: Node) -> Option<Style> {
    let name = attribute(child(style, "name")?, "val")?.to_lowercase();
    if name.starts_with("toc ") {
        return Some(Style::Contents);
    }
    if name == "title" {
        return Some(Style::Heading(1));
    }
    if let Some(level) = name.strip_prefix("heading ").and_then(|level| level.parse().ok()) {
        return Some(Style::Heading(level));
    }
    child(style, "pPr").and_then(outline_level).map(Style::Heading)
}

fn outline_level(properties: Node) -> Option<u8> {
    let level: u8 = attribute(child(properties, "outlineLvl")?, "val")?.parse().ok()?;
    (level < 9).then_some(level + 1)
}

fn own_list(properties: Node) -> Option<List> {
    let list = child(properties, "numPr")?;
    let depth = child(list, "ilvl").and_then(|depth| attribute(depth, "val")?.parse().ok());
    let id = attribute(child(list, "numId")?, "val")?;
    Some((id.to_string(), depth.unwrap_or(0)))
}

fn list_levels(xml: &str) -> HashMap<List, Level> {
    let Ok(document) = Document::parse(xml) else { return HashMap::new() };
    let root = document.root_element();
    let named = |name| root.children().filter(move |node| node.tag_name().name() == name);
    let depth = |node| attribute(node, "ilvl")?.parse().ok().filter(|depth| *depth < LIST_DEPTH);
    let value = |node, name| attribute(child(node, name)?, "val");

    let mut levels = HashMap::new();
    for number in named("num") {
        let (Some(id), Some(counter)) = (attribute(number, "numId"), value(number, "abstractNumId"))
        else {
            continue;
        };
        let list = named("abstractNum").find(|list| attribute(*list, "abstractNumId") == Some(counter));
        for level in list.iter().flat_map(|list| list.children()) {
            let Some(depth) = depth(level) else { continue };
            let start = number
                .children()
                .find(|node| attribute(*node, "ilvl") == attribute(level, "ilvl"))
                .and_then(|changed| value(changed, "startOverride"));
            levels.insert(
                (id.to_string(), depth),
                Level {
                    counter: counter.to_string(),
                    start: start.or(value(level, "start")).and_then(|start| start.parse().ok()).unwrap_or(1),
                    restarts: start.is_some(),
                    format: value(level, "numFmt").unwrap_or("decimal").to_string(),
                    label: value(level, "lvlText").unwrap_or("").to_string(),
                },
            );
        }
    }
    levels
}

fn number(format: &str, number: u32) -> String {
    let letter = |first: u8| {
        let index = number.saturating_sub(1);
        char::from(first + (index % 26) as u8).to_string().repeat(index as usize / 26 + 1)
    };
    match format {
        "lowerLetter" => letter(b'a'),
        "upperLetter" => letter(b'A'),
        "lowerRoman" => roman(number).to_lowercase(),
        "upperRoman" => roman(number),
        _ => number.to_string(),
    }
}

fn roman(mut number: u32) -> String {
    let mut text = String::new();
    for (value, letters) in [
        (1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"),
        (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I"),
    ] {
        text.push_str(&letters.repeat((number / value) as usize));
        number %= value;
    }
    text
}

fn table_parts<'a, 'i>(parent: Node<'a, 'i>, name: &str) -> Vec<Node<'a, 'i>> {
    parent
        .children()
        .flat_map(|node| match node.tag_name().name() {
            "sdt" | "sdtContent" | "customXml" => table_parts(node, name),
            other if other == name => vec![node],
            _ => Vec::new(),
        })
        .collect()
}

impl Word {
    fn label(&mut self, list: &List) -> Option<String> {
        let level = self.levels.get(list)?;
        let depth = list.1;
        let restart = level.restarts && self.restarted.insert(list.clone());
        let counts = self.counts.entry(level.counter.clone()).or_default();
        counts[depth] = match counts[depth] {
            Some(count) if !restart => Some(count + 1),
            _ => Some(level.start),
        };
        counts[depth + 1..].fill(None);

        if matches!(level.format.as_str(), "bullet" | "none") {
            return None;
        }
        let mut label = level.label.clone();
        for (index, count) in counts[..=depth].iter().enumerate() {
            if let Some(level) = self.levels.get(&(list.0.clone(), index)) {
                let count = number(&level.format, count.unwrap_or(level.start));
                label = label.replace(&format!("%{}", index + 1), &count);
            }
        }
        (!label.is_empty()).then_some(label)
    }

    fn blocks(&mut self, parent: Node, blocks: &mut Vec<Block>) {
        for node in parent.children().filter(Node::is_element) {
            match node.tag_name().name() {
                "p" => self.paragraph(node, blocks),
                "tbl" => self.table(node, blocks),
                "del" | "moveFrom" | "Fallback" | "sectPr" | "tcPr" | "sdtPr" => {}
                _ => self.blocks(node, blocks),
            }
        }
    }

    fn paragraph(&mut self, node: Node, blocks: &mut Vec<Block>) {
        let properties = child(node, "pPr");
        let style = properties
            .and_then(|properties| child(properties, "pStyle"))
            .and_then(|style| attribute(style, "val"));
        let level = match style.and_then(|id| self.styles.get(id)) {
            Some(Style::Contents) => return,
            Some(Style::Heading(level)) => Some(*level),
            None => properties.and_then(outline_level),
        };
        let list = properties
            .and_then(own_list)
            .or_else(|| self.style_lists.get(style?).cloned());
        let label = list.and_then(|list| self.label(&list));

        let (mut text, mut boxes, mut images) = (String::new(), Vec::new(), Vec::new());
        run_text(node, &self.links, &mut text, &mut boxes, &mut images);
        let text = text.trim();

        if !text.is_empty() {
            let text = match label {
                Some(label) => format!("{label} {text}"),
                None => text.to_string(),
            };
            blocks.push(match level {
                Some(level) => Block::Heading {
                    level: level.clamp(1, 6),
                    text: text.split_whitespace().collect::<Vec<_>>().join(" "),
                },
                None => Block::Text { text },
            });
        }
        blocks.extend(images);
        for text_box in boxes {
            self.blocks(text_box, blocks);
        }
    }

    fn table(&mut self, table: Node, blocks: &mut Vec<Block>) {
        let mut rows = Vec::new();
        for row in table_parts(table, "tr") {
            let mut cells: Vec<Vec<Block>> = Vec::new();
            for cell in table_parts(row, "tc") {
                let mut cell_blocks = Vec::new();
                self.blocks(cell, &mut cell_blocks);
                cells.push(cell_blocks);
            }

            if cells.len() == 1 {
                push_rows(&mut rows, blocks);
                blocks.append(&mut cells[0]);
                continue;
            }
            let mut images = Vec::new();
            let texts: Vec<String> = cells
                .into_iter()
                .map(|cell| {
                    let mut texts = Vec::new();
                    for block in cell {
                        match block {
                            Block::Heading { text, .. } | Block::Text { text } => {
                                texts.extend(text.split_whitespace().map(str::to_string));
                            }
                            image => images.push(image),
                        }
                    }
                    texts.join(" ")
                })
                .collect();
            push_row(&mut rows, texts);
            if !images.is_empty() {
                push_rows(&mut rows, blocks);
                blocks.append(&mut images);
            }
        }
        push_rows(&mut rows, blocks);
    }
}

fn push_row(rows: &mut Vec<String>, cells: Vec<String>) {
    let row = cells.join("\t").trim_end().to_string();
    if !row.is_empty() {
        rows.push(row);
    }
}

fn push_rows(rows: &mut Vec<String>, blocks: &mut Vec<Block>) {
    if !rows.is_empty() {
        blocks.push(Block::Text { text: std::mem::take(rows).join("\n") });
    }
}

pub fn pptx(bytes: &[u8]) -> Result<Office, String> {
    let mut package = Package::open(bytes)?;
    let part = package.main_part()?;
    let links = package.links(&part);
    let xml = package.text(&part).ok_or(DAMAGED)?;
    let document = Document::parse(&xml).map_err(|_| DAMAGED)?;

    if document.root_element().tag_name().name() != "presentation" {
        return Err(DAMAGED.into());
    }

    let slides: Vec<String> = document
        .descendants()
        .filter(|node| node.tag_name().name() == "sldId")
        .filter_map(|node| Some(links.get(link_id(node, "id")?)?.target.clone()))
        .collect();

    let mut sections = Vec::new();
    for (index, part) in slides.iter().enumerate() {
        let links = package.links(part);
        let xml = package.text(part).ok_or(DAMAGED)?;
        let slide = Document::parse(&xml).map_err(|_| DAMAGED)?;

        let mut blocks = Vec::new();
        if let Some(shapes) = find(slide.root(), "spTree") {
            slide_shapes(shapes, &links, &mut blocks);
        }
        blocks.sort_by_key(|block| !matches!(block, Block::Heading { .. }));
        if let Some(link) = links.values().find(|link| link.kind == "notesSlide") {
            let notes = package.text(&link.target).and_then(|xml| speaker_notes(&xml));
            blocks.extend(notes.map(|notes| Block::Text { text: format!("Speaker notes: {notes}") }));
        }
        sections.push(Section { label: format!("Slide {}", index + 1), blocks });
    }

    drop_repeated_images(&mut sections);
    drop_repeated_headings(&mut sections);
    let images = package.images(&sections);
    Ok(Office { sections, images })
}

fn placeholder<'a>(shape: Node<'a, '_>) -> Option<&'a str> {
    let properties = shape.children().find(|node| node.tag_name().name().starts_with("nv"))?;
    let node = find(properties, "ph")?;
    Some(attribute(node, "type").unwrap_or("body"))
}

fn slide_shapes(parent: Node, links: &Links, blocks: &mut Vec<Block>) {
    for node in parent.children().filter(Node::is_element) {
        match node.tag_name().name() {
            "sp" => {
                let kind = placeholder(node);
                if matches!(kind, Some("sldNum" | "dt" | "ftr" | "hdr")) {
                    continue;
                }
                if let Some(body) = child(node, "txBody") {
                    let text = shape_text(body, links);
                    if matches!(kind, Some("title" | "ctrTitle")) && !text.is_empty() {
                        blocks.push(Block::Heading {
                            level: 1,
                            text: text.split_whitespace().collect::<Vec<_>>().join(" "),
                        });
                    } else if !text.is_empty() {
                        blocks.push(Block::Text { text });
                    }
                }
                blocks.extend(node.descendants().filter_map(|node| picture(node, links)));
            }
            "pic" => blocks.extend(node.descendants().filter_map(|node| picture(node, links))),
            "tbl" => {
                let mut rows = Vec::new();
                for row in node.children().filter(|node| node.tag_name().name() == "tr") {
                    let cells = row
                        .children()
                        .filter(|node| node.tag_name().name() == "tc")
                        .map(|cell| {
                            let text = child(cell, "txBody").map(|body| shape_text(body, links));
                            text.unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ")
                        })
                        .collect();
                    push_row(&mut rows, cells);
                }
                push_rows(&mut rows, blocks);
            }
            "AlternateContent" => {
                let before = blocks.len();
                for choice in node.children().filter(Node::is_element) {
                    slide_shapes(choice, links, blocks);
                    if blocks.len() > before {
                        break;
                    }
                }
            }
            _ => {
                blocks.extend(picture(node, links));
                slide_shapes(node, links, blocks);
            }
        }
    }
}

fn shape_text(body: Node, links: &Links) -> String {
    let mut lines = Vec::new();
    let mut counts = [0; LIST_DEPTH];
    for paragraph in body.children().filter(|node| node.tag_name().name() == "p") {
        let mut text = String::new();
        run_text(paragraph, links, &mut text, &mut Vec::new(), &mut Vec::new());
        let text = text.trim();
        if text.is_empty() {
            continue;
        }
        let label = slide_label(child(paragraph, "pPr"), &mut counts);
        lines.push(format!("{label}{text}"));
    }
    lines.join("\n")
}

fn slide_label(properties: Option<Node>, counts: &mut [u32; LIST_DEPTH]) -> String {
    let depth = properties.and_then(|node| attribute(node, "lvl")?.parse().ok()).unwrap_or(0);
    let depth = LIST_DEPTH.saturating_sub(1).min(depth);
    counts[depth + 1..].fill(0);
    let Some(list) = properties.and_then(|node| child(node, "buAutoNum")) else {
        counts[depth] = 0;
        return String::new();
    };

    let start = attribute(list, "startAt").and_then(|start| start.parse().ok()).unwrap_or(1);
    counts[depth] = if counts[depth] == 0 { start } else { counts[depth] + 1 };
    let kind = attribute(list, "type").unwrap_or("");
    let format = match kind {
        _ if kind.starts_with("alphaLc") => "lowerLetter",
        _ if kind.starts_with("alphaUc") => "upperLetter",
        _ if kind.starts_with("romanLc") => "lowerRoman",
        _ if kind.starts_with("romanUc") => "upperRoman",
        _ => "decimal",
    };
    let number = number(format, counts[depth]);
    match kind {
        _ if kind.ends_with("ParenBoth") => format!("({number}) "),
        _ if kind.ends_with("ParenR") => format!("{number}) "),
        _ => format!("{number}. "),
    }
}

fn speaker_notes(xml: &str) -> Option<String> {
    let document = Document::parse(xml).ok()?;
    let notes = document
        .descendants()
        .filter(|node| node.tag_name().name() == "sp" && placeholder(*node) == Some("body"))
        .filter_map(|shape| child(shape, "txBody"))
        .map(|body| shape_text(body, &Links::new()))
        .find(|text| !text.is_empty());
    notes
}

fn drop_repeated_images(sections: &mut [Section]) {
    let mut seen = HashSet::new();
    for section in sections {
        section.blocks.retain(|block| match block {
            Block::Image { name } => seen.insert(name.clone()),
            _ => true,
        });
    }
}
