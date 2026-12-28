use super::{cli, commands, ssh};
use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::io::{Read, Write};

pub struct Console {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

pub type Reader = Box<dyn Read + Send>;

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols,
        rows,
        ..Default::default()
    }
}

impl Console {
    pub fn shell(host: &str, cols: u16, rows: u16) -> Result<(Self, Reader), String> {
        let mut cmd = CommandBuilder::new(ssh::executable()?);
        cmd.args(ssh::OPTIONS);
        cmd.args(["-tt", "--", host]);
        Self::spawn(cmd, cols, rows)
    }

    pub fn chat(name: &str, cols: u16, rows: u16) -> Result<(Self, Reader), String> {
        let mut cmd = CommandBuilder::new(cli::sbx_executable().map_err(|e| e.to_string())?);
        cmd.args(commands::attach_agent(name).arg_refs());
        Self::spawn(cmd, cols, rows)
    }

    pub fn installed_agent(
        host: &str,
        cols: u16,
        rows: u16,
    ) -> Result<(Self, Reader, String), String> {
        let agent = ssh::detect_agent(host)?;
        let mut cmd = CommandBuilder::new(ssh::executable()?);
        cmd.args(ssh::OPTIONS);
        cmd.args([
            "-tt",
            "--",
            host,
            &format!("{}; exec {agent}", ssh::AGENT_PATH),
        ]);
        let (console, reader) = Self::spawn(cmd, cols, rows)?;
        Ok((console, reader, agent.into()))
    }

    fn spawn(mut cmd: CommandBuilder, cols: u16, rows: u16) -> Result<(Self, Reader), String> {
        cmd.env("TERM", "xterm-256color");
        let pair = native_pty_system()
            .openpty(size(cols, rows))
            .map_err(|e| e.to_string())?;
        let reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
        Ok((
            Self {
                master: pair.master,
                writer,
                child,
            },
            reader,
        ))
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), String> {
        self.master
            .resize(size(cols, rows))
            .map_err(|e| e.to_string())
    }

    pub fn input(&mut self, data: &str) -> Result<(), String> {
        self.writer
            .write_all(data.as_bytes())
            .map_err(|e| e.to_string())
    }
}

impl Drop for Console {
    fn drop(&mut self) {
        if !matches!(self.child.try_wait(), Ok(Some(_))) {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}
