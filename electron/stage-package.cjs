// Connected desktop needs only the native shell. Never copy the repository,
// server bundles, .env files, or credentials into the packaged application.
const fs = require('node:fs');
const path = require('node:path');
const nativeFiles = ['main.cjs', 'preload.cjs', 'update-policy.cjs', 'icon.ico'];
function stageDesktop(root, destination) {
  const source = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (source.main !== 'electron/main.cjs' || typeof source.name !== 'string' || !source.name) {
    throw new Error('Manifesto desktop inválido');
  }
  // Preserve package identity so the Electron user-data location stays the same.
  const manifest = { name: source.name, version: source.version || '0.0.0', main: source.main };
  if (source.productName) manifest.productName = source.productName;
  fs.mkdirSync(destination); // refuse to reuse an existing staging directory
  fs.mkdirSync(path.join(destination, 'electron'));
  for (const file of nativeFiles) fs.copyFileSync(path.join(root, 'electron', file), path.join(destination, 'electron', file));
  fs.writeFileSync(path.join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
}
module.exports = { stageDesktop, nativeFiles };
if (require.main === module) {
  if (!process.argv[2]) throw new Error('Informe o diretório de empacotamento');
  stageDesktop(path.resolve(__dirname, '..'), path.resolve(process.argv[2]));
}
