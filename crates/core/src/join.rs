use std::collections::HashSet;

pub fn words<'a>(lines: impl Iterator<Item = &'a str>) -> HashSet<String> {
    lines
        .flat_map(|line| line.split(|c: char| !c.is_alphanumeric() && c != '-'))
        .map(|word| word.trim_matches('-').to_lowercase())
        .filter(|word| !word.is_empty())
        .collect()
}

pub fn push(text: &mut String, line: &str, separator: char, words: &HashSet<String>) {
    if text.is_empty() {
        text.push_str(line);
        return;
    }
    if text.ends_with('\u{ad}') {
        text.pop();
        text.push_str(line.trim_start());
        return;
    }

    let Some(before) = text.strip_suffix(['-', '\u{2010}']) else {
        text.push(separator);
        text.push_str(line);
        return;
    };

    let start = before
        .rfind(|c: char| !c.is_alphanumeric() && c != '-')
        .map_or(0, |at| at + before[at..].chars().next().map_or(0, char::len_utf8));
    let first = &before[start..];
    let line_start = line.trim_start();
    let second: String = line_start.chars().take_while(|c| c.is_alphanumeric()).collect();

    let (first, second_word) = (first.to_lowercase(), second.to_lowercase());
    let suspended = matches!(second.as_str(), "and" | "or" | "to")
        && !words.contains(&format!("{first}{second_word}"));

    if first.is_empty() || second.is_empty() || suspended {
        text.push(separator);
        text.push_str(line);
        return;
    }

    let one_word = second.chars().all(char::is_lowercase)
        && !first.contains('-')
        && first.chars().all(char::is_alphabetic)
        && (words.contains(&format!("{first}{second_word}"))
            || !words.contains(&format!("{first}-{second_word}")));

    if one_word {
        text.pop();
    } else if separator == '\n' {
        text.push(separator);
    }
    text.push_str(line_start);
}
