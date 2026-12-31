use crate::sbx;
use sandy_external::sbx::console::{Console, Reader};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::sync::{Arc, Mutex};

struct Session {
    console: Arc<Mutex<Console>>,
    reader: Arc<Mutex<Reader>>,
}

#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, Session>>);

#[derive(Serialize)]
pub struct Attachment {
    id: String,
    agent: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Control {
    Input(String),
    Resize { cols: u16, rows: u16 },
    Close,
}

impl Sessions {
    pub fn clear(&self) {
        if let Ok(mut sessions) = self.0.lock() {
            sessions.clear();
        }
    }

    pub fn open(&self, name: &str, chat: bool, cols: u16, rows: u16) -> Result<Attachment, String> {
        let sandbox = super::running(name)?;
        let host = sbx::connection_info(name)?.host;
        let (console, reader, agent) = if !chat {
            let (console, reader) = Console::shell(&host, cols, rows)?;
            (console, reader, None)
        } else if sandbox.agent.trim().is_empty() || sandbox.agent.eq_ignore_ascii_case("shell") {
            let (console, reader, agent) = Console::installed_agent(&host, cols, rows)?;
            (console, reader, Some(agent))
        } else {
            let (console, reader) = Console::chat(name, cols, rows)?;
            (console, reader, Some(sandbox.agent))
        };
        let id = uuid::Uuid::new_v4().to_string();
        self.0.lock().map_err(|_| "Session unavailable.")?.insert(
            id.clone(),
            Session {
                console: Arc::new(Mutex::new(console)),
                reader: Arc::new(Mutex::new(reader)),
            },
        );
        Ok(Attachment { id, agent })
    }

    // Pull one bounded chunk per render. An idle reader must never hold a lock needed to type or disconnect.
    pub fn read(&self, id: &str) -> Result<Vec<u8>, String> {
        let reader = self
            .0
            .lock()
            .map_err(|_| "Session unavailable.")?
            .get(id)
            .ok_or("Session closed.")?
            .reader
            .clone();
        let mut bytes = vec![0; 16384];
        let n = match reader
            .lock()
            .map_err(|_| "Session unavailable.")?
            .read(&mut bytes)
        {
            Ok(n) => n,
            // Linux returns EIO from a PTY master once the slave side closes instead of EOF.
            #[cfg(target_os = "linux")]
            Err(error) if error.raw_os_error() == Some(5) => 0,
            Err(error) => return Err(error.to_string()),
        };
        bytes.truncate(n);
        Ok(bytes)
    }

    pub fn control(&self, id: &str, action: Control) -> Result<(), String> {
        let mut sessions = self.0.lock().map_err(|_| "Session unavailable.")?;
        if matches!(action, Control::Close) {
            let removed = sessions.remove(id);
            drop(sessions);
            drop(removed);
            return Ok(());
        }
        let console = sessions.get(id).ok_or("Session closed.")?.console.clone();
        drop(sessions);
        let mut console = console.lock().map_err(|_| "Session unavailable.")?;
        match action {
            Control::Input(text) => console.input(&text),
            Control::Resize { cols, rows } => console.resize(cols, rows),
            Control::Close => Ok(()),
        }
    }
}
