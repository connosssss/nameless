use serde_json::{json, Value};
use uuid::Uuid;

use crate::map::{checked_concepts, checked_links, course_prompt, Concept, CourseConcept, CourseLinks, Place};

fn places(count: i32) -> Vec<Place> {
    (1..=count).map(|page| Place { page, ord: 0 }).collect()
}

fn found(concepts: Value, links: Value) -> Vec<Concept> {
    let reply = json!({ "names": [], "missed": [], "concepts": concepts, "links": links }).to_string();
    checked_concepts(&reply, &places(3)).unwrap()
}

fn concept(name: &str, passages: &[i64]) -> Value {
    json!({ "name": name, "explanation": format!("About {name}"), "passages": passages })
}

fn link(from: &str, how: &str, to: &str) -> Value {
    json!({ "from": from, "how": how, "to": to })
}

fn sentences(concepts: &[Concept]) -> Vec<String> {
    concepts
        .iter()
        .flat_map(|c| c.related.iter().map(move |other| format!("{} {} {}", c.name, other.how, other.name)))
        .collect()
}

#[test]
fn made_up_passages_are_dropped() {
    let concepts = found(
        json!([concept("Work", &[2, 0, 9, 2, 1]), concept("Ghost", &[4]), concept("Empty", &[])]),
        json!([]),
    );
    assert_eq!(concepts.len(), 1);
    assert_eq!(concepts[0].places, [Place { page: 2, ord: 0 }, Place { page: 1, ord: 0 }]);
}

#[test]
fn unusable_names_are_dropped_and_the_rest_are_cleaned() {
    let names = [
        " Kinetic\u{0}\n energy ", "kinetic Energy", "", "Step 2: Create the module", "Chapter 6",
        "Step response", "Table lookup",
    ];
    let concepts = found(names.map(|name| concept(name, &[1])).into(), json!([]));
    let kept: Vec<&str> = concepts.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(kept, ["Kinetic energy", "Step response", "Table lookup"]);

    let long = found(json!([concept(&"é".repeat(300), &[1])]), json!([]));
    assert_eq!(long[0].name.chars().count(), 80);
}

#[test]
fn only_links_between_real_concepts_that_say_something_are_kept() {
    let concepts = found(
        json!([concept("Work", &[1]), concept("Power", &[2]), concept("Force", &[3])]),
        json!([
            link("power", "is the rate of", "WORK"),
            link("Work", "is measured by", "Power"),
            link("Work", "uses", "Work"),
            link("Work", "uses", "Energy"),
            link("Force", "is related to", "Work"),
            link("Force", " ", "Work"),
            link("Force", "does", "Work"),
        ]),
    );
    assert_eq!(sentences(&concepts), ["Power is the rate of Work", "Force does Work"]);
}

#[test]
fn replies_with_the_wrong_shape_are_refused() {
    for reply in ["", "[]", "{\"concepts\": []}", "{\"concepts\": [{\"name\": 1}], \"links\": []}"] {
        assert_eq!(checked_concepts(reply, &places(1)), None, "{reply}");
        assert_eq!(checked_links(reply, &[], &[]), None, "{reply}");
    }
}

fn course(names: &[(u128, &str)]) -> Vec<CourseConcept> {
    names
        .iter()
        .map(|(id, name)| CourseConcept {
            id: Uuid::from_u128(*id),
            title: format!("Chapter {id}"),
            name: name.to_string(),
            explanation: format!("About {name}"),
        })
        .collect()
}

fn judged(concepts: &[CourseConcept], pairs: &[(usize, usize)], verdicts: &[(i64, &str, &str)]) -> CourseLinks {
    let verdicts: Vec<Value> = verdicts
        .iter()
        .map(|(pair, verdict, how)| json!({ "pair": pair, "verdict": verdict, "how": how }))
        .collect();
    checked_links(&json!({ "pairs": verdicts }).to_string(), concepts, pairs).unwrap()
}

#[test]
fn verdicts_become_links_between_files() {
    let concepts = course(&[(6, "Work"), (6, "Kinetic energy"), (10, "Rotational kinetic energy")]);
    let verdicts = [
        (1, "linked", "has the special case"),
        (1, "linked", "is judged twice"),
        (2, "linked", "is related to"),
        (0, "linked", "uses"),
        (3, "same", ""),
    ];
    let CourseLinks { same, links } = judged(&concepts, &[(2, 3), (1, 3)], &verdicts);
    assert!(same.is_empty());
    let shown: Vec<_> = links.iter().map(|l| format!("{} {} {}", l.from.name, l.how, l.to.name)).collect();
    assert_eq!(shown, ["Kinetic energy has the special case Rotational kinetic energy"]);
}

#[test]
fn the_same_idea_is_grouped_with_one_concept_from_each_file() {
    let concepts = course(&[(1, "Energy"), (2, "energy"), (2, "Heat"), (3, "Energy (E)")]);
    let pairs = [(1, 2), (2, 4), (1, 3)];
    let all = judged(&concepts, &pairs, &[(1, "same", ""), (2, "same", ""), (3, "same", "")]);
    let names: Vec<Vec<&str>> =
        all.same.iter().map(|group| group.iter().map(|c| c.name.as_str()).collect()).collect();
    assert_eq!(names, [["Energy", "energy", "Energy (E)"]]);
}

#[test]
fn the_course_prompt_names_the_file_of_each_concept() {
    let concepts = course(&[(6, "Work"), (6, "Power"), (10, "Work")]);
    assert_eq!(
        course_prompt(&concepts, &[(1, 3), (2, 3)]),
        "\nFile 1: Chapter 6\nWork: About Work\nPower: About Power\n\
         \nFile 2: Chapter 10\nWork: About Work\n\
         \nPairs:\n[1] Work (file 1) - Work (file 2)\n[2] Power (file 1) - Work (file 2)\n"
    );
}
