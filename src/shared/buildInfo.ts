// Both the Electron main process and preload run two levels below the app manifest.
const manifest: { version: string; homepage: string } = require('../../package.json');

export const appVersion = manifest.version;
export const releasesUrl = manifest.homepage + '/releases';
export const userAgent = `DragLauncher/${appVersion} (${manifest.homepage})`;
