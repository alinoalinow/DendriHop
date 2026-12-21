use super::*;

fn sample() -> Profile {
    serde_json::from_value(serde_json::json!({
        "id":null,"name":"Fixture","folder":"Lab","favorite":true,
        "host":"localhost","port":2222,"user":"fixture","keyPath":"",
        "timeout":15,"authTimeout":45,"keepalive":20,"retries":3,"ip":"auto",
        "nodelay":true,"tcpKeepalive":true,"compression":false,"term":"xterm",
        "pty":true,"scrollback":2500,"cursor":"bar","blink":false,
        "backspace":true,"convertEol":false,"fontSize":14,"palette":"Paper",
        "kex":"","cipher":"aes256-ctr","hostAlgorithm":"","rekey":45,"pin":""
    }))
    .unwrap()
}
#[test]
fn profile_and_vault_persist_and_reject_login_changes() {
    let root = std::env::temp_dir().join(format!("dendrihop-vault-test-{}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    let main = root.join("preferences.db");
    let vault = root.join("vault.db");
    let secret = "synthetic-secret-2026";
    let p = {
        let mut db = Connection::open(&main).unwrap();
        let mut appearance = crate::preferences(&db, None).unwrap();
        appearance.size = 22;
        crate::preferences(&db, Some(appearance)).unwrap();
        init(&mut db, vault.to_str().unwrap()).unwrap();
        let saved = save(&mut db, sample(), Zeroizing::new(secret.into()), true).unwrap();
        trust(&db, &saved.profile, "original").unwrap();
        saved.profile
    };
    for file in [&main, &vault] {
        let bytes = std::fs::read(file).unwrap();
        assert!(!bytes.windows(secret.len()).any(|s| s == secret.as_bytes()));
    }
    {
        let mut db = Connection::open(&main).unwrap();
        init(&mut db, vault.to_str().unwrap()).unwrap();
        assert_eq!(crate::preferences(&db, None).unwrap().size, 22);
        let mut loaded = lookup(&db, p.id.unwrap()).unwrap();
        assert_eq!(loaded.folder, "Lab");
        assert_eq!(loaded.scrollback, 2500);
        assert_eq!(unlock(&db, &loaded).unwrap().as_str(), secret);
        assert!(trust(&db, &loaded, "changed").is_err());
        assert_eq!(known(&db, &loaded).unwrap().unwrap(), "original");
        loaded.host = "example.org".into();
        assert!(unlock(&db, &loaded).is_err());
        assert!(save(&mut db, loaded.clone(), Zeroizing::default(), true).is_err());
        assert!(unlock(&db, &p).is_ok());
        save(&mut db, loaded, Zeroizing::default(), false).unwrap();
        assert!(unlock(&db, &p).is_err());
    }
    std::fs::remove_file(main).unwrap();
    std::fs::remove_file(vault).unwrap();
    std::fs::remove_dir(root).unwrap();
}
#[test]
fn credential_integrity() {
    let mut blob = dpapi(b"test", "a", true).unwrap();
    assert!(dpapi(&blob, "b", false).is_err());
    let last = blob.len() - 1;
    blob[last] ^= 1;
    assert!(dpapi(&blob, "a", false).is_err());
}
#[test]
fn preferences_and_validation() {
    let mut p = sample();
    p.rekey_mib = 256;
    let cfg = crate::ssh::config(&p).unwrap();
    assert_eq!(cfg.limits.rekey_read_limit, 256 * 1024 * 1024);
    assert_eq!(cfg.preferred.cipher[0].as_ref(), "aes256-ctr");
    assert_eq!(cfg.limits.rekey_time_limit.as_secs(), 2700);
    assert_eq!(cfg.keepalive_interval.unwrap().as_secs(), 20);
    assert!(!crate::ssh::algorithms().2.iter().any(|a| a == "ssh-rsa"));
    p.cipher = "unknown".into();
    assert!(p.validate().is_err());
    p = sample();
    p.host = "host:22".into();
    assert!(p.validate().is_err());
    p.host = "::1".into();
    assert!(p.validate().is_ok());
    p.port = 0;
    assert!(p.validate().is_err());
}
