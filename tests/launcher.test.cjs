const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Version, generateArguments } = require('@xmcl/core');

// Keep all game/config files inside the test directory, even when run from a real launcher checkout.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'DragLauncher test '));
const electron = require.resolve('electron');
require.cache[electron] = { exports: { app: { getPath: () => root } } };
after(() => fs.rmSync(root, { recursive: true, force: true }));

const mc = '1.20.1';
const vanilla = {
  id: mc, mainClass: 'net.minecraft.client.main.Main', type: 'release',
  arguments: { jvm: ['-cp', '${classpath}'], game: ['--gameDir', '${game_directory}', '--username', '${auth_player_name}'] },
  libraries: [], assets: '5',
};
function writeProfile(json) {
  const dir = path.join(root, 'versions', json.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, json.id + '.json'), JSON.stringify(json));
}
writeProfile(vanilla);

// Exercise real profile inheritance and JVM argument generation without a network or Java installation.
const installer = require.resolve('@xmcl/installer');
const installed = [];
const stub = {
  installLibraries: async profile => installed.push(profile.id),
  installForge: async ({ mcversion, version }, directory, opts) => {
    assert.equal(directory, root);
    assert.equal(opts.java, 'java-test');
    const id = mcversion + '-forge-' + version;
    writeProfile({
      id, inheritsFrom: mcversion, mainClass: 'cpw.mods.bootstraplauncher.BootstrapLauncher',
      arguments: {
        jvm: ['-DlibraryDirectory=${library_directory}', '-p', 'one${classpath_separator}two'],
        game: ['--launchTarget', 'forgeclient', '--fml.forgeVersion', version],
      },
      libraries: [{ name: 'net.minecraftforge:fmlloader:' + mcversion + '-' + version }],
    });
    if (version === 'broken') throw new Error('Processor failed');
    return id;
  },
};
require.cache[installer] = { exports: stub };
const { prepareProfile } = require('../dist/main/loaderInstaller');
const { getLoaderVersions } = require('../dist/main/loaderVersions');
const { launchOptions } = require('../dist/main/launcher');
const { javaDetector } = require('../dist/main/javaDetector');
const { modrinthService } = require('../dist/main/modrinth');
const { instanceManager } = require('../dist/main/instanceManager');

async function resolve(loaderType, loaderVersion) {
  const instance = { minecraftVersion: mc, loaderType, loaderVersion, path: path.join(root, 'my instance') };
  const base = await Version.parse(root, mc);
  const { profile } = await prepareProfile(instance, base, 'java-test', () => {});
  assert.equal(installed.at(-1), profile.id);
  const options = launchOptions(instance, { type: 'offline', username: 'Player', uuid: '1234' }, profile, 'java-test');
  const args = await generateArguments(options);
  assert.equal(args[args.indexOf('--gameDir') + 1], path.join(instance.path, '.minecraft'));
  assert.equal(args[args.indexOf('--username') + 1], 'Player');
  assert.ok(args[args.indexOf('-cp') + 1].includes(path.join('versions', mc, mc + '.jar')));
  assert.ok(!args.some(a => a.includes('${')));
  return args;
}

test('Vanilla launches the base profile and does not request loader metadata', async t => {
  const fetch = t.mock.method(global, 'fetch', () => assert.fail('Unexpected metadata request'));
  assert.ok((await resolve('vanilla')).includes(vanilla.mainClass));
  assert.equal(fetch.mock.callCount(), 0);
});

test('old Fabric instances resolve a stable version, then reuse the pinned profile offline', async t => {
  const fetch = t.mock.method(global, 'fetch', async url => {
    if (url.endsWith('/' + mc)) return Response.json([
      { loader: { version: 'beta', stable: false } }, { loader: { version: '0.16.0', stable: true } },
    ]);
    assert.ok(url.endsWith('/1.20.1/0.16.0/profile/json'));
    return Response.json({
      id: 'fabric-loader-0.16.0-1.20.1', inheritsFrom: mc, mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
      libraries: [{ name: 'net.fabricmc:fabric-loader:0.16.0', url: 'https://maven.fabricmc.net/' }],
      arguments: { game: [], jvm: ['-Dloader=test'] },
    });
  });
  const args = await resolve('fabric');
  assert.ok(args.includes('net.fabricmc.loader.impl.launch.knot.KnotClient'));
  assert.ok(args.includes('-Dloader=test'));
  assert.ok(args[args.indexOf('-cp') + 1].includes('fabric-loader-0.16.0.jar'));
  assert.ok(!args.includes(vanilla.mainClass));
  assert.deepEqual(await resolve('fabric', '0.16.0'), args);
  assert.equal(fetch.mock.callCount(), 2);
});

test('Forge runs the installer for the selected game, passes module path and launch target', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({
    promos: { '1.20.1-latest': '47.3.2', '1.20.1-recommended': '47.3.1', '1.21-latest': '51.0.0' },
  }));
  const args = await resolve('forge');
  assert.ok(args.includes('cpw.mods.bootstraplauncher.BootstrapLauncher'));
  assert.ok(args.includes('-DlibraryDirectory=' + path.join(root, 'libraries')));
  assert.equal(args[args.indexOf('-p') + 1], 'one' + path.delimiter + 'two');
  assert.equal(args[args.indexOf('--launchTarget') + 1], 'forgeclient');
  assert.equal(args[args.indexOf('--fml.forgeVersion') + 1], '47.3.1');
  assert.ok(!args.includes(vanilla.mainClass));
});

test('an unfinished Forge installation is retried even if the installer wrote its JSON', async () => {
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(resolve('forge', 'broken'), /Processor failed/);
  }
});

test('missing or mismatched profiles never fall back to Vanilla', async t => {
  t.mock.method(global, 'fetch', async () => Response.json([]));
  await assert.rejects(resolve('fabric'), /Нет версии/);
  await assert.rejects(resolve('fabric', '0.15.0'), /не подходит/);
  await assert.rejects(resolve('forge', '../unsafe'), /Недопустимый/);
});

test('NeoForge separates Minecraft patch versions and prefers stable versions', async t => {
  t.mock.method(global, 'fetch', async () => new Response(
    ['21.1.9', '21.1.10', '21.11.3', '21.1.11-beta', '26.1.0.3'].map(v => '<version>' + v + '</version>').join('')
  ));
  const versions = await getLoaderVersions('neoforge', '1.21.1');
  assert.deepEqual(versions.map(v => v.version), ['21.1.10', '21.1.9', '21.1.11-beta']);
  assert.equal((await getLoaderVersions('neoforge', '26.1'))[0].version, '26.1.0.3');
});

test('Modrinth cannot install an unrelated release or a mod on Vanilla', async t => {
  const fetch = t.mock.method(global, 'fetch', async () => Response.json([
    { game_versions: [mc], loaders: ['forge'], files: [{}] },
    { game_versions: ['1.21'], loaders: ['fabric'], files: [{}] },
  ]));
  for (const loaderType of ['fabric', 'vanilla']) {
    const inst = instanceManager.createInstance({ name: 'Test', minecraftVersion: mc, loaderType });
    await assert.rejects(modrinthService.installContent(inst.id, 'project', 'mod'), /нет файла|загрузчиком/);
    assert.deepEqual(instanceManager.listInstanceMods(inst.id), []);
  }
  assert.equal(fetch.mock.callCount(), 1);
});

test('Modrinth writes the matching primary file into the launched instance and checks its hash', async t => {
  const inst = instanceManager.createInstance({ name: 'Test', minecraftVersion: mc, loaderType: 'forge' });
  const file = { primary: true, filename: 'test.jar', url: 'https://example.com/test.jar',
    hashes: { sha512: createHash('sha512').update('test').digest('hex') } };
  t.mock.method(global, 'fetch', async url => url === file.url ? new Response('test') :
    Response.json([{ game_versions: [mc], loaders: ['forge'], files: [{ primary: false }, file] }]));
  await modrinthService.installContent(inst.id, 'project');
  assert.equal(fs.readFileSync(path.join(inst.path, '.minecraft', 'mods', 'test.jar'), 'utf8'), 'test');
  file.hashes.sha512 = 'bad';
  await assert.rejects(modrinthService.installContent(inst.id, 'project'), /повреждён/);
});

test('Java version selection accounts for modern and older releases', () => {
  assert.deepEqual(['1.16.5', mc, '1.20.5', '26.4'].map(id => javaDetector.getRequiredJavaVersion(id)), [8, 17, 21, 25]);
});
