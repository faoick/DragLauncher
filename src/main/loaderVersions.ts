import type { LoaderVersion, ModLoaderType } from '../shared/types';

export const metaUrls = {
  fabric: 'https://meta.fabricmc.net/v2/versions/loader',
  quilt: 'https://meta.quiltmc.org/v3/versions/loader',
};

export async function fetchMetadata(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} — HTTP ${response.status}`);
  return response;
}

export function neoForgePrefix(mc: string): string | undefined {
  if (mc === '1.20.1') return '1.20.1-';
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(mc)) return;
  const [major, minor, patch = 0] = mc.split('.').map(Number);
  if (major === 1 && minor >= 20) return `${minor}.${patch}.`;
  if (major >= 26) return `${major}.${minor}.${patch}.`;
}

export function checkVersionId(id: string): void {
  if (!/^[\w][\w.+ -]*$/.test(id) || id.endsWith('.') || id.endsWith(' ')) {
    throw new Error(`Недопустимый идентификатор версии «${id}»`);
  }
}

function releasesFirst(versions: string[]): LoaderVersion[] {
  return [...new Set(versions)]
    .map(version => ({ version, stable: !/-(?:alpha|beta|rc|pre|snapshot)/i.test(version) }))
    .sort((a, b) => Number(b.stable) - Number(a.stable) ||
      b.version.localeCompare(a.version, 'en', { numeric: true }));
}

export async function getLoaderVersions(type: ModLoaderType, mc: string): Promise<LoaderVersion[]> {
  checkVersionId(mc);
  switch (type) {
    case 'vanilla': return [];
    case 'fabric':
    case 'quilt': {
      const response = await fetchMetadata(`${metaUrls[type]}/${encodeURIComponent(mc)}`);
      const list = await response.json() as { loader: LoaderVersion }[];
      if (type === 'quilt') return releasesFirst(list.map(({ loader }) => loader.version));
      return list.map(({ loader }) => ({ version: loader.version, stable: loader.stable }))
        .sort((a, b) => Number(b.stable) - Number(a.stable));
    }
    case 'forge': {
      const response = await fetchMetadata('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json');
      const { promos } = await response.json() as { promos: Record<string, string> };
      const recommended = promos[`${mc}-recommended`];
      const latest = promos[`${mc}-latest`];
      const versions: LoaderVersion[] = [];
      if (recommended) versions.push({ version: recommended, stable: true });
      if (latest && latest !== recommended) versions.push({ version: latest, stable: false });
      return versions;
    }
    case 'neoforge': {
      const prefix = neoForgePrefix(mc);
      if (!prefix) return [];
      const project = mc === '1.20.1' ? 'forge' : 'neoforge';
      const response = await fetchMetadata(
        `https://maven.neoforged.net/releases/net/neoforged/${project}/maven-metadata.xml`
      );
      const versions = Array.from((await response.text()).matchAll(/<version>([^<]+)<\/version>/g), m => m[1])
        .filter(v => v.startsWith(prefix) && /^\d+(?:-(?:alpha|beta|rc)(?:\.\d+)?)?$/.test(v.slice(prefix.length)));
      return releasesFirst(versions);
    }
    default: throw new Error(`Неизвестный загрузчик «${type}»`);
  }
}
