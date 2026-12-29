// Takes the shared look of the GaiaLabs sites into theme/: npm run theme
// The copy is committed, so the page never depends on another site, and a new look arrives only when someone looks at it here.
// The source is theme/ of GaiaLabsDev.github.io, next to this folder. Another place: GAIA_THEME=../elsewhere/theme npm run theme
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '..'), out = join(root, 'theme'), source = resolve(root, process.env.GAIA_THEME ?? '../GaiaLabsDev.github.io/theme');
const FILES = ['theme.css', 'theme.js', 'early.js', 'logo.svg', 'icons/favicon.ico', 'icons/favicon-32x32.png', 'icons/apple-touch-icon.png'];

const git = (...args: string[]) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf-8' }).trim();
const built = mkdtempSync(join(tmpdir(), 'gaia-theme-'));
try {
    execFileSync(process.execPath, [join(source, 'build.mjs'), built], { stdio: 'inherit' });
    rmSync(out, { recursive: true, force: true });
    mkdirSync(join(out, 'fonts'), { recursive: true });
    for (const file of FILES) cpSync(join(built, file), join(out, file.replace('icons/', '')));
    for (const font of readdirSync(join(built, 'fonts'))) cpSync(join(built, 'fonts', font), join(out, 'fonts', font));
    cpSync(join(source, '../LICENSE'), join(out, 'LICENSE.txt'));
    const state = git('status', '--porcelain', '--', '.') ? ', with changes that are not committed' : '';
    writeFileSync(join(out, 'README.md'), `# GaiaLabs theme, a copy

Made by \`npm run theme\` from \`theme/\` of [GaiaLabsDev.github.io](https://github.com/GaiaLabsDev/GaiaLabsDev.github.io), commit ${git('rev-parse', '--short=10', 'HEAD')}${state}. Do not edit it here: change it there, then run the command again.

The code is MIT (\`LICENSE.txt\`). The fonts are under the SIL Open Font License 1.1 (\`fonts/OFL*.txt\`).
`);
    console.log(`Theme taken over from ${source}`);
} finally { rmSync(built, { recursive: true, force: true }); }
