// Bundle the same modules and styles as index.html for offline phone testing.
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const webpack = createRequire(import.meta.url)('webpack');
const dir = fileURLToPath(new URL('.', import.meta.url));
const read = file => readFile(join(dir, file), 'utf8');
const temp = await mkdtemp(join(tmpdir(), 'wi-mobile-'));
try {
    await new Promise((resolve, reject) => webpack({
        context: dir, entry: './study.js', mode: 'production', devtool: false,
        optimization: { minimize: false },
        output: { path: temp, filename: 'study.js' },
    }, (error, stats) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(new Error(stats.toString('errors-only')));
        else resolve();
    }));
    const script = await readFile(join(temp, 'study.js'), 'utf8');
    const css = await read('../../src/ui/app.css') + '\n' + await read('study.css');
    const html = (await read('index.html'))
        .replace(/<link rel="stylesheet".*\n<link rel="stylesheet".*/, () => `<style>${css}</style>`)
        .replace('<script type="module" src="study.js"></script>', () =>
            `<script>${script.replace(/<\/script/gi, '<\\/script')}</script>`);
    await writeFile(join(dir, 'WI-Hero-Links.html'), html);
} finally {
    await rm(temp, { recursive: true, force: true });
}
