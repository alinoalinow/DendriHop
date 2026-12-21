use super::*;
use client::KeyboardInteractiveAuthResponse as Response;
use russh::keys::agent::client::AgentClient;

pub(super) async fn agent(handle: &mut client::Handle<Verify>, p: &Profile) -> Outcome<()> {
    let mut agent = if p.auth == "pageant" {
        AgentClient::connect_pageant()
            .await
            .map_err(|_| "Pageant unavailable.")?
            .dynamic()
    } else {
        let pipe = if crate::smoke_mode() {
            format!(r"\\.\pipe\dendrihop-test-{}", std::process::id())
        } else {
            r"\\.\pipe\openssh-ssh-agent".to_string()
        };
        AgentClient::connect_named_pipe(pipe)
            .await
            .map_err(|_| "Windows OpenSSH agent unavailable.")?
            .dynamic()
    };
    let keys = agent
        .request_identities()
        .await
        .map_err(|_| "Could not list agent identities.")?;
    let mut attempts = 0;
    for identity in keys {
        let key = identity.public_key().into_owned();
        if !p.agent_pin.is_empty() && p.agent_pin != key.fingerprint(HashAlg::Sha256).to_string() {
            continue;
        }
        let hash = if key.algorithm().is_rsa() {
            Some(
                handle
                    .best_supported_rsa_hash()
                    .await
                    .map_err(|_| "RSA negotiation failed.")?
                    .flatten()
                    .unwrap_or(HashAlg::Sha256),
            )
        } else {
            None
        };
        let result = handle
            .authenticate_publickey_with(&p.user, key, hash, &mut agent)
            .await
            .map_err(|_| "Agent declined signing or disconnected.")?;
        if result.success() {
            return Ok(());
        }
        attempts += 1;
        if attempts >= 4 {
            break;
        }
    }
    Err("No matching agent identity accepted. Check loaded keys and fingerprint.".into())
}

#[derive(Clone, Serialize)]
pub struct Question {
    round: u32,
    instructions: String,
    prompts: Vec<String>,
}
type Reply = oneshot::Sender<Vec<String>>;
#[derive(Default)]
pub struct Questions(Mutex<Option<(Question, Reply)>>);
#[tauri::command]
pub fn challenge(state: tauri::State<Questions>) -> Option<Question> {
    state.0.lock().unwrap().as_ref().map(|(q, _)| q.clone())
}
#[tauri::command]
pub fn respond(state: tauri::State<Questions>, round: u32, answers: Vec<String>) -> Outcome<()> {
    let mut slot = state.0.lock().unwrap();
    if !slot
        .as_ref()
        .is_some_and(|(q, _)| q.round == round && q.prompts.len() == answers.len())
        || answers.iter().any(|a| a.len() > 8192)
    {
        return Err("Invalid or expired challenge.".into());
    }
    let (_, reply) = slot.take().unwrap();
    reply.send(answers).map_err(|_| "Challenge expired.".into())
}
struct Clear<'a>(&'a Questions);
impl Drop for Clear<'_> {
    fn drop(&mut self) {
        self.0 .0.lock().unwrap().take();
    }
}
pub(super) async fn interactive(
    handle: &mut client::Handle<Verify>,
    p: &Profile,
    state: &Questions,
) -> Outcome<()> {
    use std::sync::atomic::{AtomicU32, Ordering};
    static NEXT: AtomicU32 = AtomicU32::new(1);
    let mut result = handle
        .authenticate_keyboard_interactive_start(&p.user, None)
        .await;
    for _ in 0..12 {
        match result.map_err(|_| "Keyboard-interactive authentication interrupted.")? {
            Response::Success => return Ok(()),
            Response::Failure { .. } => {
                return Err("Keyboard-interactive authentication denied.".into())
            }
            Response::InfoRequest {
                instructions,
                prompts,
                ..
            } => {
                if prompts.len() > 8 {
                    return Err("Too many authentication prompts.".into());
                }
                let answers = if prompts.is_empty() {
                    vec![]
                } else {
                    let (send, receive) = oneshot::channel();
                    let q = Question {
                        round: NEXT.fetch_add(1, Ordering::Relaxed),
                        instructions: instructions.chars().take(512).collect(),
                        prompts: prompts
                            .iter()
                            .map(|p| p.prompt.chars().take(256).collect())
                            .collect(),
                    };
                    *state.0.lock().unwrap() = Some((q, send));
                    let _clear = Clear(state);
                    receive.await.map_err(|_| "Challenge cancelled.")?
                };
                result = handle
                    .authenticate_keyboard_interactive_respond(answers)
                    .await;
            }
        }
    }
    Err("Authentication round limit reached.".into())
}
