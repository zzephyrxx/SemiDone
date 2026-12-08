import { useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { isDesktopRuntime } from '../api/tauri';
import { isMacOS } from './runtime';

export interface RuntimePlatformInfo {
  os: string;
  arch: string;
  macosMajorVersion: number | null;
  useMacosLegacyGlass: boolean;
}

export function shouldUseMacosLegacyGlass(
  info?: Partial<RuntimePlatformInfo> | null,
): boolean {
  if (!info) return false;
  if (typeof info.useMacosLegacyGlass === 'boolean') {
    return info.useMacosLegacyGlass;
  }
  if (info.os !== 'macos') {
    return false;
  }
  if (info.arch && info.arch !== 'aarch64') {
    return true;
  }
  return typeof info.macosMajorVersion === 'number' && info.macosMajorVersion < 26;
}

let macosLegacyGlass = false;
let probePromise: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function setMacosLegacyGlass(next: boolean) {
  if (macosLegacyGlass === next) return;
  macosLegacyGlass = next;
  notifyListeners();
}

export function getMacosLegacyGlassSnapshot(): boolean {
  return macosLegacyGlass;
}

export function subscribeMacosLegacyGlass(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMacosLegacyGlass(): boolean {
  return useSyncExternalStore(
    subscribeMacosLegacyGlass,
    getMacosLegacyGlassSnapshot,
    () => false,
  );
}

export async function probeMacosLegacyGlass(): Promise<boolean> {
  if (!isDesktopRuntime || !isMacOS) {
    return false;
  }
  if (probePromise) {
    return probePromise;
  }
  probePromise = invoke<RuntimePlatformInfo>('get_runtime_platform_info')
    .then((info) => {
      const compat = shouldUseMacosLegacyGlass(info);
      setMacosLegacyGlass(compat);
      return compat;
    })
    .catch((error) => {
      console.warn('[GlassCompat] Failed to probe runtime platform info:', error);
      probePromise = null;
      return macosLegacyGlass;
    });
  return probePromise;
}

export function resetMacosLegacyGlassForTests(next = false): void {
  probePromise = null;
  setMacosLegacyGlass(next);
}
