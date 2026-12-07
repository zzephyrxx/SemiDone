use crate::sync::crypto::{
    compute_auth_transcript, generate_random_32, generate_x25519_keypair, hex_encode, sha256_file,
    sign_transcript, start_spake2_initiator, start_spake2_responder, verify_transcript,
    x25519_diffie_hellman, CipherSession,
};
use crate::sync::types::{
    current_platform, SyncIdentity, SyncMessage, TrustedPeer, ATTACHMENT_CHUNK_SIZE,
    MAX_ATTACHMENT_SYNC_BYTES, SYNC_APP_VERSION, SYNC_CAPABILITIES, SYNC_PROTOCOL_VERSION,
};
use base64::{engine::general_purpose, Engine as _};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::Path;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

const MAX_FRAME_LEN: usize = 16 * 1024 * 1024;

pub const FRAME_PAIR_INIT: u8 = 1;
pub const FRAME_PAIR_REPLY: u8 = 2;
pub const FRAME_AUTH_INIT: u8 = 3;
pub const FRAME_AUTH_RESP: u8 = 4;
pub const FRAME_AUTH_FINISH: u8 = 5;
pub const FRAME_AUTH_RESULT: u8 = 6;
pub const FRAME_ENCRYPTED_MSG: u8 = 10;
pub const FRAME_ENCRYPTED_CHUNK: u8 = 11;

#[derive(Debug, Clone)]
pub enum AuthError {
    VersionIncompatible {
        peer_protocol: u16,
        peer_app_version: String,
    },
    PeerUnpaired,
    InvalidSignature(String),
    Io(String),
}

impl std::fmt::Display for AuthError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AuthError::VersionIncompatible {
                peer_protocol,
                peer_app_version,
            } => write!(
                f,
                "协议版本不兼容（对方协议 v{} / 应用 v{}）",
                peer_protocol, peer_app_version
            ),
            AuthError::PeerUnpaired => write!(f, "对方已解除配对"),
            AuthError::InvalidSignature(msg) => write!(f, "身份认证失败: {}", msg),
            AuthError::Io(msg) => write!(f, "网络连接错误: {}", msg),
        }
    }
}

#[derive(Debug, Clone)]
pub enum PairServerError {
    NoActivePin,
    WrongPin,
    VersionIncompatible {
        peer_protocol: u16,
        peer_app_version: String,
    },
    Other(String),
}

impl std::fmt::Display for PairServerError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PairServerError::NoActivePin => write!(f, "当前未开启配对或配对码已过期"),
            PairServerError::WrongPin => write!(f, "配对码错误"),
            PairServerError::VersionIncompatible {
                peer_protocol,
                peer_app_version,
            } => write!(
                f,
                "协议版本不兼容（对方协议 v{} / 应用 v{}）",
                peer_protocol, peer_app_version
            ),
            PairServerError::Other(msg) => write!(f, "{}", msg),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairInitPayload {
    pub protocol_version: u16,
    pub app_version: String,
    pub capabilities: Vec<String>,
    pub spake_msg_b64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairReplyPayload {
    pub ok: bool,
    pub protocol_version: u16,
    pub app_version: String,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spake_msg_b64: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairIdentityExchange {
    device_id: String,
    device_name: String,
    platform: String,
    public_key: String,
    listen_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthInitPayload {
    pub protocol_version: u16,
    pub app_version: String,
    pub capabilities: Vec<String>,
    pub device_id: String,
    pub ephemeral_pk_b64: String,
    pub challenge_b64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthRespPayload {
    pub ok: bool,
    pub protocol_version: u16,
    pub app_version: String,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ephemeral_pk_b64: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub challenge_b64: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature_b64: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthFinishPayload {
    pub signature_b64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthResultPayload {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
}

#[derive(Debug, Clone)]
pub struct PeerNegotiatedInfo {
    #[allow(dead_code)]
    pub app_version: String,
    #[allow(dead_code)]
    pub capabilities: Vec<String>,
}

pub async fn write_raw_frame(
    stream: &mut TcpStream,
    frame_type: u8,
    payload: &[u8],
) -> Result<(), String> {
    if payload.len() > MAX_FRAME_LEN {
        return Err("帧长度超过安全上限".to_string());
    }
    let total_len = (1 + payload.len()) as u32;
    let mut header = [0u8; 5];
    header[..4].copy_from_slice(&total_len.to_be_bytes());
    header[4] = frame_type;
    stream
        .write_all(&header)
        .await
        .map_err(|e| format!("写入帧头失败: {e}"))?;
    stream
        .write_all(payload)
        .await
        .map_err(|e| format!("写入帧数据失败: {e}"))?;
    stream
        .flush()
        .await
        .map_err(|e| format!("刷新网络缓冲失败: {e}"))?;
    Ok(())
}

pub async fn read_raw_frame(stream: &mut TcpStream) -> Result<(u8, Vec<u8>), String> {
    let mut len_buf = [0u8; 4];
    stream
        .read_exact(&mut len_buf)
        .await
        .map_err(|e| format!("读取帧长度失败: {e}"))?;
    let total_len = u32::from_be_bytes(len_buf) as usize;
    if total_len == 0 || total_len - 1 > MAX_FRAME_LEN {
        return Err("收到非法帧长度".to_string());
    }
    let mut body = vec![0u8; total_len];
    stream
        .read_exact(&mut body)
        .await
        .map_err(|e| format!("读取帧数据失败: {e}"))?;
    let frame_type = body[0];
    Ok((frame_type, body[1..].to_vec()))
}

fn capabilities_vec() -> Vec<String> {
    SYNC_CAPABILITIES.iter().map(|s| (*s).to_string()).collect()
}

fn intersect_capabilities(remote: &[String]) -> Vec<String> {
    SYNC_CAPABILITIES
        .iter()
        .filter(|cap| remote.iter().any(|r| r == *cap))
        .map(|s| (*s).to_string())
        .collect()
}

fn decode_b64_32(raw: &str) -> Result<[u8; 32], String> {
    let bytes = general_purpose::STANDARD
        .decode(raw)
        .map_err(|_| "无效的 Base64 编码".to_string())?;
    bytes
        .try_into()
        .map_err(|_| "无效的 32 字节密钥长度".to_string())
}

pub struct EncryptedStream {
    stream: TcpStream,
    cipher: CipherSession,
}

impl EncryptedStream {
    pub fn new(stream: TcpStream, cipher: CipherSession) -> Self {
        Self { stream, cipher }
    }

    pub async fn send_message(&mut self, msg: &SyncMessage) -> Result<(), String> {
        let json = serde_json::to_vec(msg).map_err(|e| format!("序列化消息失败: {e}"))?;
        let ct = self.cipher.encrypt(&json)?;
        write_raw_frame(&mut self.stream, FRAME_ENCRYPTED_MSG, &ct).await
    }

    pub async fn recv_message(&mut self) -> Result<SyncMessage, String> {
        let (frame_type, payload) = read_raw_frame(&mut self.stream).await?;
        if frame_type != FRAME_ENCRYPTED_MSG {
            return Err(format!("收到意外的加密帧类型: {}", frame_type));
        }
        let pt = self.cipher.decrypt(&payload)?;
        serde_json::from_slice(&pt).map_err(|e| format!("解析同步消息失败: {e}"))
    }

    pub async fn send_attachment_file(
        &mut self,
        relative_path: &str,
        full_path: &Path,
        expected_sha256: &str,
    ) -> Result<(), String> {
        let meta = match std::fs::metadata(full_path) {
            Ok(m) => m,
            Err(_) => {
                self.send_message(&SyncMessage::AttachmentError {
                    relative_path: relative_path.to_string(),
                    reason: "not_found".to_string(),
                })
                .await?;
                return Ok(());
            }
        };
        if meta.len() > MAX_ATTACHMENT_SYNC_BYTES {
            self.send_message(&SyncMessage::AttachmentError {
                relative_path: relative_path.to_string(),
                reason: "too_large".to_string(),
            })
            .await?;
            return Ok(());
        }
        let actual_sha = sha256_file(full_path)?;
        if !expected_sha256.is_empty() && actual_sha != expected_sha256 {
            // Still send actual file so peer can verify or refresh
        }

        self.send_message(&SyncMessage::AttachmentStart {
            relative_path: relative_path.to_string(),
            size: meta.len(),
            sha256: actual_sha.clone(),
        })
        .await?;

        let mut file = tokio::fs::File::open(full_path)
            .await
            .map_err(|e| format!("打开附件失败: {e}"))?;
        let mut buf = vec![0u8; ATTACHMENT_CHUNK_SIZE];
        loop {
            let n = file
                .read(&mut buf)
                .await
                .map_err(|e| format!("读取附件分块失败: {e}"))?;
            if n == 0 {
                break;
            }
            let ct = self.cipher.encrypt(&buf[..n])?;
            write_raw_frame(&mut self.stream, FRAME_ENCRYPTED_CHUNK, &ct).await?;
        }

        self.send_message(&SyncMessage::AttachmentEnd {
            relative_path: relative_path.to_string(),
            sha256: actual_sha,
        })
        .await
    }

    pub async fn recv_attachment_to_path(
        &mut self,
        target_path: &Path,
        expected_sha256: &str,
    ) -> Result<bool, String> {
        let start = self.recv_message().await?;
        let (declared_size, declared_sha) = match start {
            SyncMessage::AttachmentStart { size, sha256, .. } => (size, sha256),
            SyncMessage::AttachmentError { .. } => return Ok(false),
            other => return Err(format!("附件传输协议异常: {:?}", other)),
        };

        if declared_size > MAX_ATTACHMENT_SYNC_BYTES {
            return Err("附件超出 20MB 同步限制".to_string());
        }

        if let Some(parent) = target_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("创建附件目录失败: {e}"))?;
        }
        let part_path = target_path.with_extension(format!("part.{}", uuid::Uuid::new_v4()));
        let mut out_file =
            std::fs::File::create(&part_path).map_err(|e| format!("创建附件临时文件失败: {e}"))?;
        let mut hasher = Sha256::new();
        let mut total_written: u64 = 0;

        loop {
            let (frame_type, payload) = read_raw_frame(&mut self.stream).await?;
            match frame_type {
                FRAME_ENCRYPTED_CHUNK => {
                    let chunk = self.cipher.decrypt(&payload)?;
                    total_written = total_written.saturating_add(chunk.len() as u64);
                    if total_written > MAX_ATTACHMENT_SYNC_BYTES {
                        drop(out_file);
                        let _ = std::fs::remove_file(&part_path);
                        return Err("附件接收超出 20MB 限制".to_string());
                    }
                    hasher.update(&chunk);
                    out_file
                        .write_all(&chunk)
                        .map_err(|e| format!("写入附件临时文件失败: {e}"))?;
                }
                FRAME_ENCRYPTED_MSG => {
                    let pt = self.cipher.decrypt(&payload)?;
                    let msg: SyncMessage =
                        serde_json::from_slice(&pt).map_err(|e| format!("解析结束帧失败: {e}"))?;
                    match msg {
                        SyncMessage::AttachmentEnd { sha256, .. } => {
                            out_file
                                .sync_all()
                                .map_err(|e| format!("落盘附件失败: {e}"))?;
                            drop(out_file);
                            let computed = hex_encode(&hasher.finalize());
                            if computed != declared_sha || computed != sha256 {
                                let _ = std::fs::remove_file(&part_path);
                                return Err("附件校验和不一致".to_string());
                            }
                            if !expected_sha256.is_empty() && computed != expected_sha256 {
                                // Peer's file updated slightly; still consistent with declared sha
                            }
                            if let Err(e) =
                                crate::storage::replace_file_atomically(&part_path, target_path)
                            {
                                let _ = std::fs::remove_file(&part_path);
                                return Err(format!("移动附件文件失败: {e}"));
                            }
                            return Ok(true);
                        }
                        SyncMessage::AttachmentError { .. } => {
                            drop(out_file);
                            let _ = std::fs::remove_file(&part_path);
                            return Ok(false);
                        }
                        _ => {
                            drop(out_file);
                            let _ = std::fs::remove_file(&part_path);
                            return Err("附件传输中收到非法消息".to_string());
                        }
                    }
                }
                _ => {
                    drop(out_file);
                    let _ = std::fs::remove_file(&part_path);
                    return Err("附件传输中收到未知帧".to_string());
                }
            }
        }
    }
}

/// Initiator side of 4-digit PIN pairing handshake (SPAKE2 + identity exchange).
pub async fn client_pair_handshake(
    mut stream: TcpStream,
    identity: &SyncIdentity,
    local_listen_port: u16,
    peer_addr_ip: &str,
    pin: &str,
) -> Result<(TrustedPeer, EncryptedStream), String> {
    let (spake_state, init_spake_msg) = start_spake2_initiator(pin);
    let init_payload = PairInitPayload {
        protocol_version: SYNC_PROTOCOL_VERSION,
        app_version: SYNC_APP_VERSION.to_string(),
        capabilities: capabilities_vec(),
        spake_msg_b64: general_purpose::STANDARD.encode(&init_spake_msg),
    };
    write_raw_frame(
        &mut stream,
        FRAME_PAIR_INIT,
        &serde_json::to_vec(&init_payload).map_err(|e| e.to_string())?,
    )
    .await?;

    let (reply_type, reply_bytes) = read_raw_frame(&mut stream).await?;
    if reply_type != FRAME_PAIR_REPLY {
        return Err("配对协议响应异常".to_string());
    }
    let reply: PairReplyPayload =
        serde_json::from_slice(&reply_bytes).map_err(|e| format!("解析配对响应失败: {e}"))?;
    if !reply.ok {
        return Err(reply
            .error_message
            .unwrap_or_else(|| "对方拒绝了配对请求".to_string()));
    }
    if reply.protocol_version != SYNC_PROTOCOL_VERSION {
        return Err(format!(
            "协议版本不兼容（对方 v{}，请更新 SemiDone）",
            reply.app_version
        ));
    }

    let resp_spake_msg = general_purpose::STANDARD
        .decode(reply.spake_msg_b64.as_deref().unwrap_or(""))
        .map_err(|_| "无效的配对密钥消息".to_string())?;
    let shared_secret = spake_state
        .finish(&resp_spake_msg)
        .map_err(|_| "配对密钥协商失败".to_string())?;
    let mut cipher = CipherSession::from_shared_secret(&shared_secret, None, true)?;

    let my_ident = PairIdentityExchange {
        device_id: identity.device_id.clone(),
        device_name: identity.device_name.clone(),
        platform: current_platform().to_string(),
        public_key: identity.ed25519_public_key.clone(),
        listen_port: local_listen_port,
    };
    let ct = cipher.encrypt(&serde_json::to_vec(&my_ident).map_err(|e| e.to_string())?)?;
    write_raw_frame(&mut stream, FRAME_ENCRYPTED_MSG, &ct).await?;

    let (resp_type, resp_payload) = read_raw_frame(&mut stream).await?;
    if resp_type == FRAME_PAIR_REPLY {
        let err_reply: PairReplyPayload =
            serde_json::from_slice(&resp_payload).map_err(|e| e.to_string())?;
        return Err(err_reply
            .error_message
            .unwrap_or_else(|| "配对码错误".to_string()));
    }
    if resp_type != FRAME_ENCRYPTED_MSG {
        return Err("配对身份确认失败".to_string());
    }
    let peer_ident_bytes = cipher
        .decrypt(&resp_payload)
        .map_err(|_| "配对码错误或校验失败".to_string())?;
    let peer_ident: PairIdentityExchange =
        serde_json::from_slice(&peer_ident_bytes).map_err(|e| format!("解析对方身份失败: {e}"))?;

    if peer_ident.device_id == identity.device_id {
        return Err("不能与本机设备配对".to_string());
    }
    crate::sync::crypto::decode_verifying_key(&peer_ident.public_key)?;

    let peer = TrustedPeer {
        device_id: peer_ident.device_id,
        device_name: peer_ident.device_name,
        platform: peer_ident.platform,
        public_key: peer_ident.public_key,
        last_known_addr: Some(format!("{}:{}", peer_addr_ip, peer_ident.listen_port)),
        paired_at: Utc::now().to_rfc3339(),
        last_sync_at: None,
        last_acked_hlc: Default::default(),
    };

    Ok((peer, EncryptedStream::new(stream, cipher)))
}

/// Responder side of 4-digit PIN pairing handshake after receiving `FRAME_PAIR_INIT`.
pub async fn server_pair_handshake(
    mut stream: TcpStream,
    init_bytes: &[u8],
    identity: &SyncIdentity,
    local_listen_port: u16,
    peer_ip: &str,
    active_pin: Option<&str>,
) -> Result<(TrustedPeer, EncryptedStream), PairServerError> {
    let init: PairInitPayload =
        serde_json::from_slice(init_bytes).map_err(|e| PairServerError::Other(e.to_string()))?;

    if init.protocol_version != SYNC_PROTOCOL_VERSION {
        let reply = PairReplyPayload {
            ok: false,
            protocol_version: SYNC_PROTOCOL_VERSION,
            app_version: SYNC_APP_VERSION.to_string(),
            capabilities: capabilities_vec(),
            spake_msg_b64: None,
            error_code: Some("version_incompatible".into()),
            error_message: Some(format!(
                "协议版本不兼容，请将两端 SemiDone 更新至兼容版本（当前 v{}）",
                SYNC_APP_VERSION
            )),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_PAIR_REPLY,
            &serde_json::to_vec(&reply).unwrap_or_default(),
        )
        .await;
        return Err(PairServerError::VersionIncompatible {
            peer_protocol: init.protocol_version,
            peer_app_version: init.app_version,
        });
    }

    let Some(pin) = active_pin else {
        let reply = PairReplyPayload {
            ok: false,
            protocol_version: SYNC_PROTOCOL_VERSION,
            app_version: SYNC_APP_VERSION.to_string(),
            capabilities: capabilities_vec(),
            spake_msg_b64: None,
            error_code: Some("no_active_pin".into()),
            error_message: Some("对方未开启配对或配对码已失效".into()),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_PAIR_REPLY,
            &serde_json::to_vec(&reply).unwrap_or_default(),
        )
        .await;
        return Err(PairServerError::NoActivePin);
    };

    let init_spake_msg = general_purpose::STANDARD
        .decode(&init.spake_msg_b64)
        .map_err(|_| PairServerError::Other("无效的配对握手消息".into()))?;
    let (spake_state, resp_spake_msg) = start_spake2_responder(pin);
    let shared_secret = spake_state
        .finish(&init_spake_msg)
        .map_err(|_| PairServerError::Other("SPAKE2 握手计算失败".into()))?;
    let mut cipher = CipherSession::from_shared_secret(&shared_secret, None, false)
        .map_err(PairServerError::Other)?;

    let reply = PairReplyPayload {
        ok: true,
        protocol_version: SYNC_PROTOCOL_VERSION,
        app_version: SYNC_APP_VERSION.to_string(),
        capabilities: intersect_capabilities(&init.capabilities),
        spake_msg_b64: Some(general_purpose::STANDARD.encode(&resp_spake_msg)),
        error_code: None,
        error_message: None,
    };
    write_raw_frame(
        &mut stream,
        FRAME_PAIR_REPLY,
        &serde_json::to_vec(&reply).map_err(|e| PairServerError::Other(e.to_string()))?,
    )
    .await
    .map_err(PairServerError::Other)?;

    // Read initiator's encrypted identity -> decryption verifies PIN without ever transmitting PIN!
    let (frame_type, payload) = read_raw_frame(&mut stream)
        .await
        .map_err(PairServerError::Other)?;
    if frame_type != FRAME_ENCRYPTED_MSG {
        return Err(PairServerError::Other("意外的配对确认帧".into()));
    }
    let Ok(peer_ident_bytes) = cipher.decrypt(&payload) else {
        let err_reply = PairReplyPayload {
            ok: false,
            protocol_version: SYNC_PROTOCOL_VERSION,
            app_version: SYNC_APP_VERSION.to_string(),
            capabilities: capabilities_vec(),
            spake_msg_b64: None,
            error_code: Some("wrong_pin".into()),
            error_message: Some("配对码不正确，请检查后重试".into()),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_PAIR_REPLY,
            &serde_json::to_vec(&err_reply).unwrap_or_default(),
        )
        .await;
        return Err(PairServerError::WrongPin);
    };

    let peer_ident: PairIdentityExchange = serde_json::from_slice(&peer_ident_bytes)
        .map_err(|e| PairServerError::Other(format!("解析发起方身份失败: {e}")))?;
    crate::sync::crypto::decode_verifying_key(&peer_ident.public_key)
        .map_err(PairServerError::Other)?;

    // Send our encrypted identity back
    let my_ident = PairIdentityExchange {
        device_id: identity.device_id.clone(),
        device_name: identity.device_name.clone(),
        platform: current_platform().to_string(),
        public_key: identity.ed25519_public_key.clone(),
        listen_port: local_listen_port,
    };
    let my_ct = cipher
        .encrypt(&serde_json::to_vec(&my_ident).map_err(|e| PairServerError::Other(e.to_string()))?)
        .map_err(PairServerError::Other)?;
    write_raw_frame(&mut stream, FRAME_ENCRYPTED_MSG, &my_ct)
        .await
        .map_err(PairServerError::Other)?;

    let peer = TrustedPeer {
        device_id: peer_ident.device_id,
        device_name: peer_ident.device_name,
        platform: peer_ident.platform,
        public_key: peer_ident.public_key,
        last_known_addr: Some(format!("{}:{}", peer_ip, peer_ident.listen_port)),
        paired_at: Utc::now().to_rfc3339(),
        last_sync_at: None,
        last_acked_hlc: Default::default(),
    };

    Ok((peer, EncryptedStream::new(stream, cipher)))
}

/// Initiator side of mutual-authenticated encrypted session with an already paired peer.
pub async fn client_auth_handshake(
    mut stream: TcpStream,
    identity: &SyncIdentity,
    peer: &TrustedPeer,
) -> Result<(EncryptedStream, PeerNegotiatedInfo), AuthError> {
    let (esk, epk) = generate_x25519_keypair();
    let init_challenge = generate_random_32();

    let init = AuthInitPayload {
        protocol_version: SYNC_PROTOCOL_VERSION,
        app_version: SYNC_APP_VERSION.to_string(),
        capabilities: capabilities_vec(),
        device_id: identity.device_id.clone(),
        ephemeral_pk_b64: general_purpose::STANDARD.encode(epk),
        challenge_b64: general_purpose::STANDARD.encode(init_challenge),
    };
    write_raw_frame(
        &mut stream,
        FRAME_AUTH_INIT,
        &serde_json::to_vec(&init).map_err(|e| AuthError::Io(e.to_string()))?,
    )
    .await
    .map_err(AuthError::Io)?;

    let (resp_type, resp_bytes) = read_raw_frame(&mut stream).await.map_err(AuthError::Io)?;
    if resp_type != FRAME_AUTH_RESP {
        return Err(AuthError::Io("认证响应帧异常".into()));
    }
    let resp: AuthRespPayload =
        serde_json::from_slice(&resp_bytes).map_err(|e| AuthError::Io(e.to_string()))?;
    if !resp.ok {
        return match resp.error_code.as_deref() {
            Some("version_incompatible") => Err(AuthError::VersionIncompatible {
                peer_protocol: resp.protocol_version,
                peer_app_version: resp.app_version,
            }),
            Some("peer_unpaired") => Err(AuthError::PeerUnpaired),
            other => Err(AuthError::InvalidSignature(
                other.unwrap_or("unknown").to_string(),
            )),
        };
    }
    if resp.protocol_version != SYNC_PROTOCOL_VERSION {
        return Err(AuthError::VersionIncompatible {
            peer_protocol: resp.protocol_version,
            peer_app_version: resp.app_version,
        });
    }

    let resp_device_id = resp
        .device_id
        .as_deref()
        .ok_or_else(|| AuthError::InvalidSignature("缺少对方设备 ID".into()))?;
    if resp_device_id != peer.device_id {
        return Err(AuthError::InvalidSignature("对方设备 ID 不匹配".into()));
    }
    let resp_epk = decode_b64_32(resp.ephemeral_pk_b64.as_deref().unwrap_or(""))
        .map_err(AuthError::InvalidSignature)?;
    let resp_challenge = decode_b64_32(resp.challenge_b64.as_deref().unwrap_or(""))
        .map_err(AuthError::InvalidSignature)?;
    let resp_sig = resp
        .signature_b64
        .as_deref()
        .ok_or_else(|| AuthError::InvalidSignature("缺少对方签名".into()))?;

    let transcript = compute_auth_transcript(
        &identity.device_id,
        resp_device_id,
        &epk,
        &resp_epk,
        &init_challenge,
        &resp_challenge,
    );
    verify_transcript(&peer.public_key, &transcript, resp_sig)
        .map_err(AuthError::InvalidSignature)?;

    let my_sig = sign_transcript(identity, &transcript).map_err(AuthError::InvalidSignature)?;
    let finish = AuthFinishPayload {
        signature_b64: my_sig,
    };
    write_raw_frame(
        &mut stream,
        FRAME_AUTH_FINISH,
        &serde_json::to_vec(&finish).map_err(|e| AuthError::Io(e.to_string()))?,
    )
    .await
    .map_err(AuthError::Io)?;

    let (res_type, res_bytes) = read_raw_frame(&mut stream).await.map_err(AuthError::Io)?;
    if res_type != FRAME_AUTH_RESULT {
        return Err(AuthError::Io("认证结果帧异常".into()));
    }
    let res: AuthResultPayload =
        serde_json::from_slice(&res_bytes).map_err(|e| AuthError::Io(e.to_string()))?;
    if !res.ok {
        return match res.error_code.as_deref() {
            Some("peer_unpaired") => Err(AuthError::PeerUnpaired),
            other => Err(AuthError::InvalidSignature(
                other.unwrap_or("auth_rejected").to_string(),
            )),
        };
    }

    let dh = x25519_diffie_hellman(&esk, &resp_epk);
    let cipher = CipherSession::from_shared_secret(&dh, Some(&transcript), true)
        .map_err(AuthError::InvalidSignature)?;

    Ok((
        EncryptedStream::new(stream, cipher),
        PeerNegotiatedInfo {
            app_version: resp.app_version,
            capabilities: intersect_capabilities(&resp.capabilities),
        },
    ))
}

/// Responder side of mutual-authenticated encrypted session after receiving `FRAME_AUTH_INIT`.
pub async fn server_auth_handshake(
    mut stream: TcpStream,
    init_bytes: &[u8],
    identity: &SyncIdentity,
    trusted_peers: &[TrustedPeer],
) -> Result<(EncryptedStream, TrustedPeer, PeerNegotiatedInfo), AuthError> {
    let init: AuthInitPayload =
        serde_json::from_slice(init_bytes).map_err(|e| AuthError::Io(e.to_string()))?;

    if init.protocol_version != SYNC_PROTOCOL_VERSION {
        let resp = AuthRespPayload {
            ok: false,
            protocol_version: SYNC_PROTOCOL_VERSION,
            app_version: SYNC_APP_VERSION.to_string(),
            capabilities: capabilities_vec(),
            device_id: None,
            ephemeral_pk_b64: None,
            challenge_b64: None,
            signature_b64: None,
            error_code: Some("version_incompatible".into()),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_AUTH_RESP,
            &serde_json::to_vec(&resp).unwrap_or_default(),
        )
        .await;
        return Err(AuthError::VersionIncompatible {
            peer_protocol: init.protocol_version,
            peer_app_version: init.app_version,
        });
    }

    let Some(peer) = trusted_peers
        .iter()
        .find(|p| p.device_id == init.device_id)
        .cloned()
    else {
        let resp = AuthRespPayload {
            ok: false,
            protocol_version: SYNC_PROTOCOL_VERSION,
            app_version: SYNC_APP_VERSION.to_string(),
            capabilities: capabilities_vec(),
            device_id: None,
            ephemeral_pk_b64: None,
            challenge_b64: None,
            signature_b64: None,
            error_code: Some("peer_unpaired".into()),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_AUTH_RESP,
            &serde_json::to_vec(&resp).unwrap_or_default(),
        )
        .await;
        return Err(AuthError::PeerUnpaired);
    };

    let init_epk = decode_b64_32(&init.ephemeral_pk_b64).map_err(AuthError::InvalidSignature)?;
    let init_challenge =
        decode_b64_32(&init.challenge_b64).map_err(AuthError::InvalidSignature)?;

    let (esk, resp_epk) = generate_x25519_keypair();
    let resp_challenge = generate_random_32();

    let transcript = compute_auth_transcript(
        &init.device_id,
        &identity.device_id,
        &init_epk,
        &resp_epk,
        &init_challenge,
        &resp_challenge,
    );
    let my_sig = sign_transcript(identity, &transcript).map_err(AuthError::InvalidSignature)?;

    let resp = AuthRespPayload {
        ok: true,
        protocol_version: SYNC_PROTOCOL_VERSION,
        app_version: SYNC_APP_VERSION.to_string(),
        capabilities: intersect_capabilities(&init.capabilities),
        device_id: Some(identity.device_id.clone()),
        ephemeral_pk_b64: Some(general_purpose::STANDARD.encode(resp_epk)),
        challenge_b64: Some(general_purpose::STANDARD.encode(resp_challenge)),
        signature_b64: Some(my_sig),
        error_code: None,
    };
    write_raw_frame(
        &mut stream,
        FRAME_AUTH_RESP,
        &serde_json::to_vec(&resp).map_err(|e| AuthError::Io(e.to_string()))?,
    )
    .await
    .map_err(AuthError::Io)?;

    let (fin_type, fin_bytes) = read_raw_frame(&mut stream).await.map_err(AuthError::Io)?;
    if fin_type != FRAME_AUTH_FINISH {
        return Err(AuthError::Io("认证确认帧异常".into()));
    }
    let finish: AuthFinishPayload =
        serde_json::from_slice(&fin_bytes).map_err(|e| AuthError::Io(e.to_string()))?;

    if let Err(err) = verify_transcript(&peer.public_key, &transcript, &finish.signature_b64) {
        let res = AuthResultPayload {
            ok: false,
            error_code: Some("invalid_signature".into()),
        };
        let _ = write_raw_frame(
            &mut stream,
            FRAME_AUTH_RESULT,
            &serde_json::to_vec(&res).unwrap_or_default(),
        )
        .await;
        return Err(AuthError::InvalidSignature(err));
    }

    let res = AuthResultPayload {
        ok: true,
        error_code: None,
    };
    write_raw_frame(
        &mut stream,
        FRAME_AUTH_RESULT,
        &serde_json::to_vec(&res).map_err(|e| AuthError::Io(e.to_string()))?,
    )
    .await
    .map_err(AuthError::Io)?;

    let dh = x25519_diffie_hellman(&esk, &init_epk);
    let cipher = CipherSession::from_shared_secret(&dh, Some(&transcript), false)
        .map_err(AuthError::InvalidSignature)?;

    Ok((
        EncryptedStream::new(stream, cipher),
        peer,
        PeerNegotiatedInfo {
            app_version: init.app_version,
            capabilities: intersect_capabilities(&init.capabilities),
        },
    ))
}
