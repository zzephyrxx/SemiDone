use crate::storage::atomic_write_bytes;
use crate::sync::types::{SyncIdentity, DEFAULT_SYNC_PORT};
use base64::{engine::general_purpose, Engine as _};
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use hkdf::Hkdf;
use rand::rngs::OsRng;
use rand::Rng;
use sha2::{Digest, Sha256};
use spake2::{Ed25519Group, Identity, Password, Spake2};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use x25519_dalek::{PublicKey as X25519PublicKey, StaticSecret as X25519Secret};

const PAKE_ID_INITIATOR: &[u8] = b"semidone-pair-initiator-v1";
const PAKE_ID_RESPONDER: &[u8] = b"semidone-pair-responder-v1";

pub fn default_device_name() -> String {
    let raw = gethostname::gethostname().to_string_lossy().trim().to_string();
    let cleaned = raw.trim_end_matches(".local").trim().to_string();
    if cleaned.is_empty() {
        if cfg!(target_os = "macos") {
            "Mac".to_string()
        } else if cfg!(target_os = "windows") {
            "Windows PC".to_string()
        } else {
            "SemiDone Device".to_string()
        }
    } else {
        cleaned
    }
}

pub fn generate_pin() -> String {
    let n: u16 = OsRng.gen_range(0..10_000);
    format!("{:04}", n)
}

pub fn generate_random_32() -> [u8; 32] {
    let mut bytes = [0u8; 32];
    OsRng.fill(&mut bytes);
    bytes
}

pub fn generate_identity(device_name: Option<String>) -> SyncIdentity {
    let signing_key = SigningKey::generate(&mut OsRng);
    let verifying_key = signing_key.verifying_key();
    SyncIdentity {
        device_id: uuid::Uuid::new_v4().to_string(),
        device_name: device_name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(default_device_name),
        ed25519_private_key: general_purpose::STANDARD.encode(signing_key.to_bytes()),
        ed25519_public_key: general_purpose::STANDARD.encode(verifying_key.to_bytes()),
        preferred_port: DEFAULT_SYNC_PORT,
    }
}

pub fn load_or_create_identity(data_dir: &Path) -> Result<SyncIdentity, String> {
    let path = data_dir.join("sync_identity.json");
    if path.exists() {
        let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取同步身份失败: {e}"))?;
        let identity: SyncIdentity =
            serde_json::from_str(&raw).map_err(|e| format!("解析同步身份失败: {e}"))?;
        // Validate keys can decode
        let _ = decode_signing_key(&identity.ed25519_private_key)?;
        let _ = decode_verifying_key(&identity.ed25519_public_key)?;
        return Ok(identity);
    }

    let identity = generate_identity(None);
    save_identity(data_dir, &identity)?;
    Ok(identity)
}

pub fn save_identity(data_dir: &Path, identity: &SyncIdentity) -> Result<(), String> {
    let path = data_dir.join("sync_identity.json");
    let json = serde_json::to_string_pretty(identity)
        .map_err(|e| format!("序列化同步身份失败: {e}"))?;
    atomic_write_bytes(&path, json.as_bytes()).map_err(|e| format!("保存同步身份失败: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

pub fn decode_signing_key(b64: &str) -> Result<SigningKey, String> {
    let bytes = general_purpose::STANDARD
        .decode(b64)
        .map_err(|_| "无效的签名私钥编码".to_string())?;
    let arr: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "无效的签名私钥长度".to_string())?;
    Ok(SigningKey::from_bytes(&arr))
}

pub fn decode_verifying_key(b64: &str) -> Result<VerifyingKey, String> {
    let bytes = general_purpose::STANDARD
        .decode(b64)
        .map_err(|_| "无效的设备公钥编码".to_string())?;
    let arr: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "无效的设备公钥长度".to_string())?;
    VerifyingKey::from_bytes(&arr).map_err(|_| "无效的 Ed25519 公钥".to_string())
}

pub fn sign_transcript(identity: &SyncIdentity, transcript: &[u8; 32]) -> Result<String, String> {
    let sk = decode_signing_key(&identity.ed25519_private_key)?;
    let sig = sk.sign(transcript);
    Ok(general_purpose::STANDARD.encode(sig.to_bytes()))
}

pub fn verify_transcript(
    public_key_b64: &str,
    transcript: &[u8; 32],
    signature_b64: &str,
) -> Result<(), String> {
    let vk = decode_verifying_key(public_key_b64)?;
    let sig_bytes = general_purpose::STANDARD
        .decode(signature_b64)
        .map_err(|_| "无效的签名编码".to_string())?;
    let arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| "无效的签名长度".to_string())?;
    let sig = Signature::from_bytes(&arr);
    vk.verify(transcript, &sig)
        .map_err(|_| "设备身份签名验证失败".to_string())
}

pub fn compute_auth_transcript(
    init_device_id: &str,
    resp_device_id: &str,
    init_epk: &[u8; 32],
    resp_epk: &[u8; 32],
    init_challenge: &[u8; 32],
    resp_challenge: &[u8; 32],
) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(b"semidone-auth-v1");
    hasher.update((init_device_id.len() as u32).to_be_bytes());
    hasher.update(init_device_id.as_bytes());
    hasher.update((resp_device_id.len() as u32).to_be_bytes());
    hasher.update(resp_device_id.as_bytes());
    hasher.update(init_epk);
    hasher.update(resp_epk);
    hasher.update(init_challenge);
    hasher.update(resp_challenge);
    hasher.finalize().into()
}

pub fn generate_x25519_keypair() -> (X25519Secret, [u8; 32]) {
    let secret = X25519Secret::random_from_rng(OsRng);
    let public = X25519PublicKey::from(&secret);
    (secret, public.to_bytes())
}

pub fn x25519_diffie_hellman(secret: &X25519Secret, peer_public: &[u8; 32]) -> [u8; 32] {
    let peer = X25519PublicKey::from(*peer_public);
    secret.diffie_hellman(&peer).to_bytes()
}

pub fn start_spake2_initiator(pin: &str) -> (Spake2<Ed25519Group>, Vec<u8>) {
    Spake2::<Ed25519Group>::start_a(
        &Password::new(pin.as_bytes()),
        &Identity::new(PAKE_ID_INITIATOR),
        &Identity::new(PAKE_ID_RESPONDER),
    )
}

pub fn start_spake2_responder(pin: &str) -> (Spake2<Ed25519Group>, Vec<u8>) {
    Spake2::<Ed25519Group>::start_b(
        &Password::new(pin.as_bytes()),
        &Identity::new(PAKE_ID_INITIATOR),
        &Identity::new(PAKE_ID_RESPONDER),
    )
}

pub struct CipherSession {
    tx_cipher: ChaCha20Poly1305,
    rx_cipher: ChaCha20Poly1305,
    tx_prefix: [u8; 4],
    rx_prefix: [u8; 4],
    tx_counter: u64,
    rx_counter: u64,
}

impl CipherSession {
    pub fn from_shared_secret(
        shared_secret: &[u8],
        salt: Option<&[u8]>,
        is_initiator: bool,
    ) -> Result<Self, String> {
        let hk = Hkdf::<Sha256>::new(salt, shared_secret);
        let mut i2r_key = [0u8; 32];
        let mut r2i_key = [0u8; 32];
        hk.expand(b"semidone-sync-i2r-v1", &mut i2r_key)
            .map_err(|_| "派生会话密钥失败".to_string())?;
        hk.expand(b"semidone-sync-r2i-v1", &mut r2i_key)
            .map_err(|_| "派生会话密钥失败".to_string())?;

        let (tx_bytes, rx_bytes, tx_prefix, rx_prefix) = if is_initiator {
            (i2r_key, r2i_key, *b"I2R1", *b"R2I1")
        } else {
            (r2i_key, i2r_key, *b"R2I1", *b"I2R1")
        };

        Ok(Self {
            tx_cipher: ChaCha20Poly1305::new(Key::from_slice(&tx_bytes)),
            rx_cipher: ChaCha20Poly1305::new(Key::from_slice(&rx_bytes)),
            tx_prefix,
            rx_prefix,
            tx_counter: 0,
            rx_counter: 0,
        })
    }

    fn make_nonce(prefix: [u8; 4], counter: u64) -> [u8; 12] {
        let mut nonce = [0u8; 12];
        nonce[..4].copy_from_slice(&prefix);
        nonce[4..].copy_from_slice(&counter.to_be_bytes());
        nonce
    }

    pub fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, String> {
        let nonce_bytes = Self::make_nonce(self.tx_prefix, self.tx_counter);
        self.tx_counter = self
            .tx_counter
            .checked_add(1)
            .ok_or_else(|| "会话加密计数器溢出".to_string())?;
        self.tx_cipher
            .encrypt(Nonce::from_slice(&nonce_bytes), plaintext)
            .map_err(|_| "数据加密失败".to_string())
    }

    pub fn decrypt(&mut self, ciphertext: &[u8]) -> Result<Vec<u8>, String> {
        let nonce_bytes = Self::make_nonce(self.rx_prefix, self.rx_counter);
        let plaintext = self
            .rx_cipher
            .decrypt(Nonce::from_slice(&nonce_bytes), ciphertext)
            .map_err(|_| "数据解密或认证失败".to_string())?;
        self.rx_counter = self
            .rx_counter
            .checked_add(1)
            .ok_or_else(|| "会话解密计数器溢出".to_string())?;
        Ok(plaintext)
    }
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("读取附件失败: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("计算附件哈希失败: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex_encode(&hasher.finalize()))
}

pub fn hex_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{:02x}", b);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spake2_matching_pin_establishes_encrypted_channel_and_wrong_pin_fails_aead() {
        let (init_state, init_msg) = start_spake2_initiator("4829");
        let (resp_state, resp_msg) = start_spake2_responder("4829");

        let init_key = init_state.finish(&resp_msg).expect("init finish");
        let resp_key = resp_state.finish(&init_msg).expect("resp finish");
        assert_eq!(init_key, resp_key);

        let mut init_cipher = CipherSession::from_shared_secret(&init_key, None, true).unwrap();
        let mut resp_cipher = CipherSession::from_shared_secret(&resp_key, None, false).unwrap();

        let ct = init_cipher.encrypt(b"hello semidone").unwrap();
        let pt = resp_cipher.decrypt(&ct).unwrap();
        assert_eq!(pt, b"hello semidone");

        // Wrong PIN derives mismatched secret -> AEAD decryption fails
        let (bad_init, bad_msg) = start_spake2_initiator("0000");
        let (good_resp, good_msg) = start_spake2_responder("4829");
        let k1 = bad_init.finish(&good_msg).unwrap();
        let k2 = good_resp.finish(&bad_msg).unwrap();
        let mut c1 = CipherSession::from_shared_secret(&k1, None, true).unwrap();
        let mut c2 = CipherSession::from_shared_secret(&k2, None, false).unwrap();
        let ct_bad = c1.encrypt(b"secret").unwrap();
        assert!(c2.decrypt(&ct_bad).is_err());
    }

    #[test]
    fn ed25519_and_x25519_mutual_auth_roundtrip() {
        let id_a = generate_identity(Some("Mac".into()));
        let id_b = generate_identity(Some("Win".into()));

        let (esk_a, epk_a) = generate_x25519_keypair();
        let (esk_b, epk_b) = generate_x25519_keypair();
        let chal_a = generate_random_32();
        let chal_b = generate_random_32();

        let transcript = compute_auth_transcript(
            &id_a.device_id,
            &id_b.device_id,
            &epk_a,
            &epk_b,
            &chal_a,
            &chal_b,
        );

        let sig_a = sign_transcript(&id_a, &transcript).unwrap();
        let sig_b = sign_transcript(&id_b, &transcript).unwrap();
        verify_transcript(&id_a.ed25519_public_key, &transcript, &sig_a).unwrap();
        verify_transcript(&id_b.ed25519_public_key, &transcript, &sig_b).unwrap();

        let dh_a = x25519_diffie_hellman(&esk_a, &epk_b);
        let dh_b = x25519_diffie_hellman(&esk_b, &epk_a);
        assert_eq!(dh_a, dh_b);

        let mut sess_a = CipherSession::from_shared_secret(&dh_a, Some(&transcript), true).unwrap();
        let mut sess_b = CipherSession::from_shared_secret(&dh_b, Some(&transcript), false).unwrap();
        let ct = sess_b.encrypt(b"sync payload").unwrap();
        assert_eq!(sess_a.decrypt(&ct).unwrap(), b"sync payload");
    }
}
