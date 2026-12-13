import fs from 'fs';
import path from 'path';
import type { ChildProcess } from 'child_process';
import type { BrowserWindow } from 'electron';
import { launch, LaunchOption, MinecraftFolder, ResolvedVersion, Version } from '@xmcl/core';
import { InstallJarTask } from '@xmcl/installer';
import { Instance, Account, LaunchProgress, loaderNames } from '../shared/types';
import { mojangService } from './mojang';
import { configManager } from './config';
import { javaDetector } from './javaDetector';
import { skinAgentManager } from './skinAgent';
import { instanceManager } from './instanceManager';
import { prepareProfile } from './loaderInstaller';
import { checkVersionId } from './loaderVersions';
import { appVersion } from '../shared/buildInfo';

export function launchOptions(
  instance: Instance, account: Account, profile: ResolvedVersion, javaPath: string
): LaunchOption {
  const settings = configManager.getSettings();
  const extra = (instance.jvmArgs || settings.defaultJvmArgs || '').trim().split(/\s+/).filter(Boolean);
  const agent = skinAgentManager.getJvmAgentArg(account);
  if (agent) extra.push(agent);
  return {
    version: profile,
    javaPath,
    resourcePath: profile.minecraftDirectory,
    gamePath: path.join(instance.path, '.minecraft'),
    nativeRoot: path.join(instance.path, 'natives'),
    gameProfile: { name: account.username, id: account.uuid.replace(/-/g, '') },
    accessToken: account.accessToken || '0',
    userType: account.type === 'microsoft' ? undefined : 'mojang',
    features: { auth: { clientid: '0', auth_xuid: '0' } },
    minMemory: instance.minMemory || settings.defaultMinMemory || 1024,
    maxMemory: instance.maxMemory || settings.defaultMaxMemory || 4096,
    extraJVMArgs: extra,
    launcherName: 'DragLauncher',
    launcherBrand: appVersion,
    extraExecOption: { shell: false },
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof AggregateError && error.errors.length) return errorMessage(error.errors[0]);
  return error instanceof Error ? error.message || error.name : String(error);
}

export class MinecraftLauncher {
  private activeProcesses: Map<string, ChildProcess> = new Map();
  private preparing?: string;

  public isBusy(id: string): boolean {
    return this.preparing === id || this.activeProcesses.has(id);
  }

  private sendProgress(win: BrowserWindow | null, progress: LaunchProgress): void {
    if (win && !win.isDestroyed()) {
      win.webContents.send('launch-progress', progress);
    }
  }

  private sendLog(win: BrowserWindow | null, instanceId: string, line: string): void {
    if (win && !win.isDestroyed()) {
      win.webContents.send('launch-log', { instanceId, line });
    }
  }

  public async launch(instance: Instance, account: Account, win: BrowserWindow | null): Promise<void> {
    if (this.isBusy(instance.id)) throw new Error('Этот инстанс уже запускается или запущен.');
    // Different instances share the same libraries and Forge processor outputs.
    if (this.preparing) throw new Error('Дождитесь окончания подготовки другого инстанса.');
    this.preparing = instance.id;
    try {
      await this.start(instance, account, win);
    } catch (error) {
      const message = `${loaderNames[instance.loaderType] || instance.loaderType} · Minecraft ${instance.minecraftVersion} — ${errorMessage(error)}`;
      this.sendLog(win, instance.id, `[DragLauncher] Ошибка запуска: ${message}`);
      this.sendProgress(win, { instanceId: instance.id, state: 'error', step: message, current: 0, total: 100 });
      throw new Error(message);
    } finally {
      this.preparing = undefined;
    }
  }

  private async start(instance: Instance, account: Account, win: BrowserWindow | null): Promise<void> {
    const commonDir = configManager.getCommonDir();
    const folder = new MinecraftFolder(commonDir);
    const assetsDir = folder.assets;
    const mc = instance.minecraftVersion;
    const progress = (step: string, current: number, state: LaunchProgress['state'] = 'downloading') =>
      this.sendProgress(win, { instanceId: instance.id, state, step, current, total: 100 });
    const log = (line: string) => this.sendLog(win, instance.id, `[DragLauncher] ${line}`);

    progress('Проверка версии Minecraft и Java…', 5, 'preparing');
    checkVersionId(mc);
    const versions = await mojangService.getVersions();
    const meta = versions.find(v => v.id === mc);
    if (!meta) throw new Error(`Версия ${mc} не найдена в манифесте Mojang`);
    await mojangService.getVersionPackage(meta.url, folder.getVersionJson(mc));
    const base = await Version.parse(folder, mc);
    const javaCheck = javaDetector.checkJavaCompatibility(mc,
      instance.javaPath || configManager.getSettings().defaultJavaPath, base.javaVersion.majorVersion);
    if (!javaCheck.valid || !javaCheck.foundJava) {
      throw new Error(`Требуется Java ${javaCheck.requiredMajor}. Проверьте путь к Java в настройках.`);
    }
    const javaExecutable = javaCheck.foundJava.path;
    log(`Java ${javaCheck.foundJava.versionString} · ${javaExecutable}`);

    progress(`Проверка клиента Minecraft ${mc}…`, 15);
    if (!base.downloads.client) throw new Error('В манифесте Mojang нет клиентского JAR.');
    await new InstallJarTask(base, folder, {}).startAndWait();

    progress(`Подготовка ${loaderNames[instance.loaderType]} и библиотек…`, 30);
    const { profile, loaderVersion } = await prepareProfile(instance, base, javaExecutable, log);
    if (loaderVersion && !instance.loaderVersion) {
      instanceManager.updateInstance(instance.id, { loaderVersion });
    }
    log(`Профиль ${profile.id} · ${profile.mainClass}`);

    // 4. Download Asset Index & Asset Objects
    this.sendProgress(win, {
      instanceId: instance.id,
      state: 'downloading',
      step: 'Проверка ресурсов (звуки, текстуры, интерфейс)...',
      current: 50,
      total: 100,
    });

    const assetIndexInfo = profile.assetIndex;
    if (assetIndexInfo) {
      const indexFilePath = path.join(assetsDir, 'indexes', `${assetIndexInfo.id}.json`);
      if (!fs.existsSync(indexFilePath)) {
        try {
          const resp = await fetch(assetIndexInfo.url);
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            fs.mkdirSync(path.dirname(indexFilePath), { recursive: true });
            fs.writeFileSync(indexFilePath, Buffer.from(buf));
          }
        } catch (e) {
          console.warn('Failed to download asset index', e);
        }
      }

      // Download missing asset objects in parallel
      if (fs.existsSync(indexFilePath)) {
        try {
          const indexJson = JSON.parse(fs.readFileSync(indexFilePath, 'utf8'));
          const objects = indexJson.objects || {};
          await this.downloadAssetObjects(objects, assetsDir, (done, total) => {
            const pct = total ? 50 + Math.round((done / total) * 35) : 85;
            this.sendProgress(win, {
              instanceId: instance.id,
              state: 'downloading',
              step: `Загрузка ресурсов: ${done}/${total}...`,
              current: pct,
              total: 100,
            });
          });
        } catch (err) {
          console.warn('Asset objects download error', err);
        }
      }
    }

    if (account.type === 'tlauncher' || account.type === 'elyby') {
      await skinAgentManager.ensureAgent();
    }
    for (const dir of ['java', 'jna', 'lwjgl', 'netty']) {
      fs.mkdirSync(path.join(instance.path, 'natives', dir), { recursive: true });
    }
    progress(`Запуск ${profile.id}…`, 95, 'launching');
    const startTime = Date.now();
    const proc = await launch(launchOptions(instance, account, profile, javaExecutable));
    this.activeProcesses.set(instance.id, proc);
    proc.once('spawn', () => progress(`Запущено · ${profile.id}`, 100, 'running'));
    proc.stdout?.on('data', data => this.sendLog(win, instance.id, data.toString()));
    proc.stderr?.on('data', data => this.sendLog(win, instance.id, data.toString()));

    proc.once('error', err => {
      this.activeProcesses.delete(instance.id);
      log(`Ошибка процесса: ${err.message}`);
      progress(`Ошибка запуска: ${err.message}`, 0, 'error');
    });
    proc.once('close', code => {
      if (this.activeProcesses.get(instance.id) !== proc) return;
      this.activeProcesses.delete(instance.id);
      const elapsedSec = Math.round((Date.now() - startTime) / 1000);
      log(`Игра закрыта с кодом ${code}. Время сессии: ${elapsedSec} сек.`);
      try {
        instanceManager.updateInstance(instance.id, {
          lastPlayed: Date.now(),
          totalPlayTime: (instance.totalPlayTime || 0) + elapsedSec,
        });
      } catch (error) {
        log(`Не удалось сохранить время игры: ${errorMessage(error)}`);
      }
      if (code !== 0 && !proc.killed) {
        progress(`Игра завершилась с кодом ${code}. Откройте лог консоли.`, 0, 'error');
      } else {
        progress('Остановлено', 0, 'stopped');
      }
    });
  }

  public killInstance(instanceId: string): void {
    this.activeProcesses.get(instanceId)?.kill();
  }

  /**
   * Fast concurrent downloader for Mojang asset objects
   */
  private async downloadAssetObjects(
    objects: Record<string, { hash: string; size: number }>,
    assetsDir: string,
    onProgress: (done: number, total: number) => void
  ): Promise<void> {
    const entries = Object.entries(objects);
    const missing: { hash: string; destPath: string }[] = [];

    for (const [_name, item] of entries) {
      const hash = item.hash;
      const sub = hash.substring(0, 2);
      const dest = path.join(assetsDir, 'objects', sub, hash);
      if (!fs.existsSync(dest)) {
        missing.push({ hash, destPath: dest });
      }
    }

    if (missing.length === 0) {
      onProgress(entries.length, entries.length);
      return;
    }

    let completed = entries.length - missing.length;
    const total = entries.length;
    onProgress(completed, total);

    // Concurrency pool: 30 parallel downloads
    const concurrency = 30;
    let index = 0;

    const worker = async () => {
      while (index < missing.length) {
        const current = missing[index++];
        const sub = current.hash.substring(0, 2);
        const url = `https://resources.download.minecraft.net/${sub}/${current.hash}`;

        try {
          const resp = await fetch(url);
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            fs.mkdirSync(path.dirname(current.destPath), { recursive: true });
            fs.writeFileSync(current.destPath, Buffer.from(buf));
          }
        } catch (e) {
          // ignore individual asset download failure
        }

        completed++;
        if (completed % 25 === 0 || completed === total) {
          onProgress(completed, total);
        }
      }
    };

    const pool = Array.from({ length: concurrency }, () => worker());
    await Promise.all(pool);
  }
}

export const minecraftLauncher = new MinecraftLauncher();
