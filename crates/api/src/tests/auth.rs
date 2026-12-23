use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use jsonwebtoken::{encode, jwk::JwkSet, Algorithm, EncodingKey, Header};
use serde_json::{json, Value};

use crate::auth::{key_id, verify, AuthError, User};

const ORIGIN: &str = "https://auth.example.com";
const EXAMPLE_PRIVATE_KEY: &str = "nWGxne_9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A";
const EXAMPLE_PUBLIC_KEY: &str = "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo";

fn signing_key(private_key: &[u8]) -> EncodingKey {
    let header = [48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32];
    EncodingKey::from_ed_der(&[&header, private_key].concat())
}

fn example_key() -> EncodingKey {
    signing_key(&URL_SAFE_NO_PAD.decode(EXAMPLE_PRIVATE_KEY).unwrap())
}

fn header(alg: Algorithm) -> Header {
    let mut header = Header::new(alg);
    header.kid = Some("key-1".into());
    header
}

fn claims() -> Value {
    json!({
        "sub": "user-1",
        "email": "student@example.com",
        "emailVerified": true,
        "iss": ORIGIN,
        "aud": ORIGIN,
        "exp": 4_000_000_000_u64,
    })
}

fn sign_in(token: &str) -> Result<User, AuthError> {
    let keys: JwkSet = serde_json::from_value(json!({
        "keys": [{ "kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "kid": "key-1", "x": EXAMPLE_PUBLIC_KEY }]
    }))
    .unwrap();
    verify(token, &key_id(token)?, &keys, ORIGIN)
}

fn sign_in_with(claims: &Value) -> Result<User, AuthError> {
    sign_in(&encode(&header(Algorithm::EdDSA), claims, &example_key()).unwrap())
}

#[test]
fn a_real_sign_in_is_accepted() {
    let user = sign_in_with(&claims()).unwrap();
    assert_eq!(user.id, "user-1");
    assert_eq!(user.email, "student@example.com");
    assert!(user.email_verified);
}

#[test]
fn wrong_or_missing_claims_are_refused() {
    for (name, wrong) in [
        ("aud", json!("https://other.example.com")),
        ("iss", json!("https://other.example.com")),
        ("exp", json!(1_000_000_000)),
    ] {
        let mut changed = claims();
        changed[name] = wrong;
        assert_eq!(sign_in_with(&changed).unwrap_err(), AuthError::Unauthorized, "wrong {name}");
    }

    for name in ["aud", "iss", "exp", "sub"] {
        let mut changed = claims();
        changed.as_object_mut().unwrap().remove(name);
        assert_eq!(sign_in_with(&changed).unwrap_err(), AuthError::Unauthorized, "no {name}");
    }
}

#[test]
fn forged_sign_ins_are_refused() {
    let refused = |token: &str| assert_eq!(sign_in(token).unwrap_err(), AuthError::Unauthorized, "{token}");
    let real = encode(&header(Algorithm::EdDSA), &claims(), &example_key()).unwrap();
    let parts: Vec<&str> = real.split('.').collect();

    refused(&encode(&header(Algorithm::EdDSA), &claims(), &signing_key(&[7; 32])).unwrap());

    let mut someone_else = claims();
    someone_else["sub"] = json!("user-2");
    let changed = URL_SAFE_NO_PAD.encode(someone_else.to_string());
    refused(&format!("{}.{changed}.{}", parts[0], parts[2]));

    let public_key = URL_SAFE_NO_PAD.decode(EXAMPLE_PUBLIC_KEY).unwrap();
    refused(&encode(&header(Algorithm::HS256), &claims(), &EncodingKey::from_secret(&public_key).unwrap()).unwrap());

    let unsigned = URL_SAFE_NO_PAD.encode(r#"{"alg":"none","kid":"key-1"}"#);
    refused(&format!("{unsigned}.{}.", parts[1]));

    let mut unknown_key = header(Algorithm::EdDSA);
    unknown_key.kid = Some("key-2".into());
    refused(&encode(&unknown_key, &claims(), &example_key()).unwrap());

    refused(&encode(&Header::new(Algorithm::EdDSA), &claims(), &example_key()).unwrap());
    refused("");
    refused("not.a.token");
}
