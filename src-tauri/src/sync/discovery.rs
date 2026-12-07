use crate::sync::types::{DiscoveredPeer, MDNS_SERVICE_TYPE};
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use std::collections::BTreeMap;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::{Arc, Mutex};

fn is_virtual_interface(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    const VIRTUAL_KEYWORDS: &[&str] = &[
        "vethernet",
        "wsl",
        "hyper-v",
        "vmware",
        "vmnet",
        "virtualbox",
        "vbox",
        "docker",
        "loopback",
        "tailscale",
        "zerotier",
        "wireguard",
        "clash",
        "mihomo",
        "sing-box",
        "utun",
        "tun",
        "tap",
        "awdl",
        "llw",
        "bridge",
        "anpi",
    ];
    VIRTUAL_KEYWORDS.iter().any(|kw| lower.contains(kw))
}

fn is_fake_or_cgnat_ipv4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    // 198.18.0.0/15 (Clash / proxy fake-IP range) or 100.64.0.0/10 (CGNAT / Tailscale)
    (o[0] == 198 && (o[1] == 18 || o[1] == 19)) || (o[0] == 100 && (64..=127).contains(&o[1]))
}

fn ipv4_priority(ip: Ipv4Addr) -> u8 {
    let octets = ip.octets();
    if is_fake_or_cgnat_ipv4(ip) {
        5
    } else if octets[0] == 192 && octets[1] == 168 {
        0
    } else if octets[0] == 10 {
        1
    } else if octets[0] == 172 && (16..=31).contains(&octets[1]) {
        2
    } else {
        3
    }
}

fn rank_lan_ipv4s(ifaces: Vec<(String, IpAddr)>) -> Vec<Ipv4Addr> {
    let mut scored: Vec<(u8, u8, Ipv4Addr)> = ifaces
        .into_iter()
        .filter_map(|(name, ip)| match ip {
            IpAddr::V4(v4)
                if !v4.is_loopback() && !v4.is_link_local() && !v4.is_unspecified() =>
            {
                let virt = if is_virtual_interface(&name) { 1 } else { 0 };
                Some((virt, ipv4_priority(v4), v4))
            }
            _ => None,
        })
        .collect();

    scored.sort_by_key(|(virt, prio, ip)| (*virt, *prio, ip.octets()));
    // Prefer real physical LAN adapters when present; drop virtual/fake-IP entries if physical LAN IPs exist.
    let physical: Vec<Ipv4Addr> = scored
        .iter()
        .filter(|(virt, prio, _)| *virt == 0 && *prio < 5)
        .map(|(_, _, ip)| *ip)
        .collect();
    let mut ips = if !physical.is_empty() {
        physical
    } else {
        scored.into_iter().map(|(_, _, ip)| ip).collect()
    };
    ips.dedup();
    ips
}

pub fn list_local_lan_ipv4s() -> Vec<Ipv4Addr> {
    match local_ip_address::list_afinet_netifas() {
        Ok(ifaces) => rank_lan_ipv4s(ifaces),
        Err(_) => match local_ip_address::local_ip() {
            Ok(IpAddr::V4(v4)) if !v4.is_loopback() => vec![v4],
            _ => Vec::new(),
        },
    }
}

pub fn format_local_addrs(port: u16) -> Vec<String> {
    list_local_lan_ipv4s()
        .into_iter()
        .map(|ip| format!("{}:{}", ip, port))
        .collect()
}

pub struct MdnsRuntime {
    daemon: ServiceDaemon,
    service_fullname: Mutex<Option<String>>,
    discovered: Arc<Mutex<BTreeMap<String, DiscoveredPeer>>>,
    stop_browse: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
}

impl MdnsRuntime {
    pub fn start(
        device_id: &str,
        device_name: &str,
        platform: &str,
        app_version: &str,
        port: u16,
    ) -> Result<Self, String> {
        let daemon = ServiceDaemon::new().map_err(|e| format!("启动局域网发现服务失败: {e}"))?;
        let runtime = Self {
            daemon,
            service_fullname: Mutex::new(None),
            discovered: Arc::new(Mutex::new(BTreeMap::new())),
            stop_browse: Mutex::new(None),
        };
        runtime.register(device_id, device_name, platform, app_version, port)?;
        Ok(runtime)
    }

    pub fn register(
        &self,
        device_id: &str,
        device_name: &str,
        platform: &str,
        app_version: &str,
        port: u16,
    ) -> Result<(), String> {
        if let Ok(mut guard) = self.service_fullname.lock() {
            if let Some(prev) = guard.take() {
                let _ = self.daemon.unregister(&prev);
            }
        }

        let short_id: String = device_id.chars().filter(|c| c.is_ascii_alphanumeric()).take(12).collect();
        let instance_name = format!("semidone-{}", short_id);
        let host_name = format!("{}.local.", instance_name);

        let mut properties = std::collections::HashMap::new();
        properties.insert("device_id".to_string(), device_id.to_string());
        properties.insert("device_name".to_string(), device_name.to_string());
        properties.insert("platform".to_string(), platform.to_string());
        properties.insert("app_version".to_string(), app_version.to_string());

        let ips: Vec<IpAddr> = list_local_lan_ipv4s().into_iter().map(IpAddr::V4).collect();
        let ip_refs: Vec<&str> = Vec::new();
        let info = if ips.is_empty() {
            ServiceInfo::new(
                MDNS_SERVICE_TYPE,
                &instance_name,
                &host_name,
                ip_refs.as_slice(),
                port,
                Some(properties),
            )
            .map_err(|e| format!("创建 mDNS 服务信息失败: {e}"))?
            .enable_addr_auto()
        } else {
            ServiceInfo::new(
                MDNS_SERVICE_TYPE,
                &instance_name,
                &host_name,
                ips.as_slice(),
                port,
                Some(properties),
            )
            .map_err(|e| format!("创建 mDNS 服务信息失败: {e}"))?
        };

        let fullname = info.get_fullname().to_string();
        self.daemon
            .register(info)
            .map_err(|e| format!("注册局域网服务失败: {e}"))?;

        if let Ok(mut guard) = self.service_fullname.lock() {
            *guard = Some(fullname);
        }
        Ok(())
    }

    pub fn start_browsing<F>(&self, self_device_id: String, on_change: F) -> Result<(), String>
    where
        F: Fn(Vec<DiscoveredPeer>) + Send + Sync + 'static,
    {
        self.stop_browsing();

        let receiver = self
            .daemon
            .browse(MDNS_SERVICE_TYPE)
            .map_err(|e| format!("启动局域网扫描失败: {e}"))?;

        let discovered = Arc::clone(&self.discovered);
        let (stop_tx, mut stop_rx) = tokio::sync::oneshot::channel();
        if let Ok(mut guard) = self.stop_browse.lock() {
            *guard = Some(stop_tx);
        }

        let on_change = Arc::new(on_change);
        std::thread::Builder::new()
            .name("semidone-mdns-browse".into())
            .spawn(move || {
                let mut fullname_to_id: BTreeMap<String, String> = BTreeMap::new();
                loop {
                    if stop_rx.try_recv().is_ok() {
                        break;
                    }
                    match receiver.recv_timeout(std::time::Duration::from_millis(250)) {
                        Ok(ServiceEvent::ServiceResolved(info)) => {
                            let props = info.get_properties();
                            let Some(device_id) = props.get_property_val_str("device_id") else {
                                continue;
                            };
                            if device_id == self_device_id {
                                continue;
                            }
                            let device_name = props
                                .get_property_val_str("device_name")
                                .unwrap_or("SemiDone")
                                .to_string();
                            let platform = props
                                .get_property_val_str("platform")
                                .unwrap_or("unknown")
                                .to_string();
                            let app_version = props
                                .get_property_val_str("app_version")
                                .unwrap_or("0.0.0")
                                .to_string();

                            let mut addrs: Vec<Ipv4Addr> = info
                                .get_addresses_v4()
                                .into_iter()
                                .copied()
                                .filter(|ip| !ip.is_loopback() && !ip.is_link_local())
                                .collect();
                            addrs.sort_by_key(|ip| (ipv4_priority(*ip), ip.octets()));
                            let Some(best_ip) = addrs.first() else {
                                continue;
                            };

                            let peer = DiscoveredPeer {
                                device_id: device_id.to_string(),
                                device_name,
                                platform,
                                app_version,
                                addr: best_ip.to_string(),
                                port: info.get_port(),
                            };
                            fullname_to_id.insert(
                                info.get_fullname().to_string(),
                                device_id.to_string(),
                            );
                            let snapshot = {
                                let mut map = discovered.lock().unwrap_or_else(|e| e.into_inner());
                                map.insert(device_id.to_string(), peer);
                                map.values().cloned().collect::<Vec<_>>()
                            };
                            on_change(snapshot);
                        }
                        Ok(ServiceEvent::ServiceRemoved(_, fullname)) => {
                            if let Some(dev_id) = fullname_to_id.remove(&fullname) {
                                let snapshot = {
                                    let mut map =
                                        discovered.lock().unwrap_or_else(|e| e.into_inner());
                                    map.remove(&dev_id);
                                    map.values().cloned().collect::<Vec<_>>()
                                };
                                on_change(snapshot);
                            }
                        }
                        Ok(_) => {}
                        Err(err) if format!("{:?}", err) == "Timeout" => {}
                        Err(_) => break,
                    }
                }
            })
            .map_err(|e| format!("创建发现监听线程失败: {e}"))?;

        Ok(())
    }

    pub fn stop_browsing(&self) {
        if let Ok(mut guard) = self.stop_browse.lock() {
            if let Some(tx) = guard.take() {
                let _ = tx.send(());
            }
        }
        let _ = self.daemon.stop_browse(MDNS_SERVICE_TYPE);
    }

    pub fn discovered_peers(&self) -> Vec<DiscoveredPeer> {
        self.discovered
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .values()
            .cloned()
            .collect()
    }

    pub fn lookup_peer_addr(&self, device_id: &str) -> Option<String> {
        self.discovered
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(device_id)
            .map(|p| format!("{}:{}", p.addr, p.port))
    }

    pub fn shutdown(self) {
        self.stop_browsing();
        if let Ok(mut guard) = self.service_fullname.lock() {
            if let Some(fullname) = guard.take() {
                let _ = self.daemon.unregister(&fullname);
            }
        }
        let _ = self.daemon.shutdown();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefers_physical_lan_over_windows_virtual_and_proxy_adapters() {
        let ifaces = vec![
            ("vEthernet (WSL)".into(), IpAddr::V4(Ipv4Addr::new(172, 24, 16, 1))),
            ("VMware Network Adapter VMnet8".into(), IpAddr::V4(Ipv4Addr::new(192, 168, 56, 1))),
            ("Clash".into(), IpAddr::V4(Ipv4Addr::new(198, 18, 0, 1))),
            ("Tailscale".into(), IpAddr::V4(Ipv4Addr::new(100, 100, 10, 5))),
            ("WLAN".into(), IpAddr::V4(Ipv4Addr::new(192, 168, 1, 25))),
            ("Loopback Pseudo-Interface 1".into(), IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))),
        ];
        let ranked = rank_lan_ipv4s(ifaces);
        assert_eq!(ranked, vec![Ipv4Addr::new(192, 168, 1, 25)]);
    }
}
