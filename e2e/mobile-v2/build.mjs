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
        context: dir, entry: { study: './study.js', notes: './notes.js' }, mode: 'production', devtool: false,
        optimization: { minimize: false },
        output: { path: temp, filename: '[name].js' },
    }, (error, stats) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(new Error(stats.toString('errors-only')));
        else resolve();
    }));
    for (const [name, source, output] of [
        ['study', 'index.html', 'WI-Hero-Links.html'],
        ['notes', 'notes.html', 'WI-Hero-Trackers.html'],
    ]) {
        const script = await readFile(join(temp, name + '.js'), 'utf8');
        let html = await read(source);
        for (const [link, path] of html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)) {
            const css = await read(path);
            html = html.replace(link, () => `<style>${css}</style>`);
        }
        html = html.replace(`<script type="module" src="${name}.js"></script>`, () =>
            `<script>${script.replace(/<\/script/gi, '<\\/script')}</script>`);
        await writeFile(join(dir, output), html);
    }
} finally {
    await rm(temp, { recursive: true, force: true });
}
