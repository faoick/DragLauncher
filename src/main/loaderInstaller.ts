import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MinecraftFolder, ResolvedVersion, Version } from '@xmcl/core';
import { installForge, installLibraries, installNeoForged, LibraryOptions } from '@xmcl/installer';
import { Instance, loaderNames } from '../shared/types';
import { checkVersionId, fetchMetadata, getLoaderVersions, metaUrls, neoForgePrefix } from './loaderVersions';

// The installer's legacy Forge mirror uses HTTP. Use the official HTTPS repository,
// including for artifacts without an explicit download URL.
const options: LibraryOptions = {
  libraryHost: ({ download }) => {
    const url = download.url.replace(/^https?:\/\/files\.minecraftforge\.net\/maven\//, 'https://maven.minecraftforge.net/');
    if (!url.startsWith('https://')) throw new Error(`Недопустимый адрес библиотеки ${download.path}`);
    return url;
  },
};

interface Installation {
  id: string;
  // Forge creates patched jars which may not be listed on the regular classpath.
  outputs: string[];
}

async function cachedInstallation(file: string, root: string): Promise<ResolvedVersion | undefined> {
  try {
    const { id, outputs } = JSON.parse(await fs.readFile(file, 'utf8')) as Installation;
    checkVersionId(id);
    for (const output of outputs) {
      if (!(await fs.stat(path.join(root, output))).size) return;
    }
    return await Version.parse(root, id);
  } catch {
    // No completed installation, or its profile/output was removed.
    return;
  }
}

async function installProfile(
  type: Exclude<Instance['loaderType'], 'vanilla'>, mc: string, version: string,
  root: string, java: string, log: (message: string) => void
): Promise<Installation> {
  const outputs: string[] = [];
  if (type === 'fabric' || type === 'quilt') {
    const response = await fetchMetadata(
      `${metaUrls[type]}/${encodeURIComponent(mc)}/${encodeURIComponent(version)}/profile/json`
    );
    const profile = await response.json() as Version;
    const loaderLibrary = type === 'fabric' ? 'net.fabricmc:fabric-loader' : 'org.quiltmc:quilt-loader';
    if (profile.inheritsFrom !== mc || !profile.mainClass ||
        !profile.libraries?.some(lib => lib.name === `${loaderLibrary}:${version}`)) {
      throw new Error(`Профиль ${loaderNames[type]} ${version} не подходит для Minecraft ${mc}`);
    }
    checkVersionId(profile.id);
    if (profile.id === mc) throw new Error('Профиль загрузчика совпадает с базовой версией');
    const file = new MinecraftFolder(root).getVersionJson(profile.id);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(profile));
    return { id: profile.id, outputs };
  }

  const installerOptions = {
    ...options, java,
    spawn: (command: string, args?: readonly string[]) =>
      spawn(command, args ?? [], { cwd: root, windowsHide: true, shell: false }),
    onPostProcessSuccess(proc: { jar: string; outputs?: Record<string, string> }) {
      log(`Выполнено — ${proc.jar}`);
      for (const output of Object.keys(proc.outputs ?? {})) {
        outputs.push(path.relative(root, output));
      }
    },
  };
  if (type === 'forge') {
    const id = await installForge({ mcversion: mc, version }, root, installerOptions);
    return { id, outputs };
  }
  if (type === 'neoforge' && neoForgePrefix(mc) && version.startsWith(neoForgePrefix(mc)!)) {
    const id = await installNeoForged(mc === '1.20.1' ? 'forge' : 'neoforge', version, root, installerOptions);
    return { id, outputs };
  }
  throw new Error(`Загрузчик ${type} ${version} не поддерживает Minecraft ${mc}`);
}

export async function prepareProfile(
  instance: Pick<Instance, 'minecraftVersion' | 'loaderType' | 'loaderVersion'>,
  base: ResolvedVersion, java: string, log: (message: string) => void
): Promise<{ profile: ResolvedVersion; loaderVersion?: string }> {
  const { minecraftVersion: mc, loaderType: type } = instance;
  if (type === 'vanilla') {
    await installLibraries(base, options);
    return { profile: base };
  }
  checkVersionId(mc);
  const version = instance.loaderVersion || (await getLoaderVersions(type, mc))[0]?.version;
  if (!version) throw new Error(`Нет версии ${loaderNames[type]} для Minecraft ${mc}`);
  checkVersionId(version);
  const root = base.minecraftDirectory;
  const marker = path.join(root, 'loader-cache', `${type}-${mc}-${version}.json`);
  log(`${loaderNames[type]} ${version} · Minecraft ${mc}`);
  let profile = await cachedInstallation(marker, root);
  let installed: Installation | undefined;
  if (!profile) {
    installed = await installProfile(type, mc, version, root, java, log);
    profile = await Version.parse(root, installed.id);
  }
  if (profile.minecraftVersion !== base.minecraftVersion || !profile.inheritances.includes(mc) ||
      profile.id === mc || profile.mainClass === base.mainClass) {
    throw new Error(`Некорректный профиль ${loaderNames[type]} ${version} для Minecraft ${mc}`);
  }
  await installLibraries(profile, options);
  // A Forge version JSON exists before processors finish. Only reuse completed installs.
  if (installed) {
    await fs.mkdir(path.dirname(marker), { recursive: true });
    await fs.writeFile(marker, JSON.stringify(installed));
  }
  return { profile, loaderVersion: version };
}
