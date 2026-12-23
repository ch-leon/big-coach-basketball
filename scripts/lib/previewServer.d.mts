import type { ChildProcess } from 'node:child_process';
export const HOST: string;
export function requireFreePort(port: number): Promise<void>;
export function startPreview(options: { dist: string; port: number }): { server: ChildProcess; ready: Promise<void> };
