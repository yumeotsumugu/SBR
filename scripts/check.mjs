// 構文・リンク切れ・秘密情報・SBR 固有のルールの検査。使い方: node scripts/check.mjs [ファイル...]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const APP = 'SBR.html';
const MANUAL = 'manual/SBR_使い方マニュアル.html';

const args = process.argv.slice(2).map((f) => f.replaceAll('\\', '/'));
// 追跡済み＋未追跡（.gitignore 対象は除く）
const all = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && existsSync(f));
const files = args.length ? all.filter((f) => args.includes(f)) : all;
const errors = [];

const SECRET =
  /AKIA[0-9A-Z]{16}|AIza[\w-]{35}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50,}|sk-[\w-]{24,}|xox[baprs]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const INLINE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;

function checkSyntax(code, file, lineOffset = 0) {
  try {
    new vm.Script(code, { filename: file, lineOffset });
  } catch (e) {
    const line = e.stack?.match(/:(\d+)\n/)?.[1];
    errors.push(`構文エラー: ${file}${line ? `:${line}` : ''}: ${e.message}`);
  }
}

function checkLinks(file, refs) {
  for (const ref of refs) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue; // 外部 URL や data: は対象外
    let target = ref;
    try {
      target = decodeURI(ref);
    } catch {
      // デコードできない場合は、そのままの文字で調べる
    }
    if (!existsSync(path.join(path.dirname(file), target))) errors.push(`リンク切れ: ${file} → ${ref}`);
  }
}

const matches = (text, re) => [...text.matchAll(re)].map((m) => m[1]);

for (const file of files) {
  const name = path.posix.basename(file);
  if (/^\.env(\.|$)/.test(name) && name !== '.env.example') errors.push(`秘密情報ファイル: ${file}`);
  if (!/\.(html|css|js|mjs|json|md|ya?ml|txt|svg)$/.test(file)) continue;

  const text = readFileSync(file, 'utf8');
  if (SECRET.test(text)) errors.push(`秘密情報らしき文字列: ${file}`);
  if (file.endsWith('.js')) checkSyntax(text, file);
  if (file.endsWith('.mjs')) {
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (r.status !== 0) errors.push(`構文エラー: ${file}\n${r.stderr.trim()}`);
  }
  if (file.endsWith('.json')) {
    try {
      JSON.parse(text);
    } catch (e) {
      errors.push(`JSON エラー: ${file}: ${e.message}`);
    }
  }
  if (file.endsWith('.md')) {
    const body = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
    checkLinks(file, matches(body, /\]\(([^)#?\s]+)/g));
  }
  if (!file.endsWith('.html')) continue;

  for (const m of text.matchAll(INLINE)) {
    const start = m.index + m[0].indexOf('>') + 1;
    checkSyntax(m[1], file, text.slice(0, start).split('\n').length - 1);
  }
  const markup = text.replace(INLINE, '');
  checkLinks(file, [
    ...matches(markup, /\b(?:src|href)="([^"#?]+)/g),
    ...matches(text, /\bwindow\.open\('([^'#?]+)'/g),
  ]);
  for (const tag of markup.match(/<script\b[^>]*\bsrc="https?:[^>]*>/g) ?? []) {
    if (!/\bintegrity="sha\d+-/.test(tag) || !/\bcrossorigin=/.test(tag))
      errors.push(`integrity か crossorigin がない外部 script: ${file}: ${tag.match(/src="([^"]+)/)[1]}`);
  }
}

// SBR.html の安全対策が外れていないか
if (files.includes(APP)) {
  const app = readFileSync(APP, 'utf8');
  const pdf = new Set(matches(app, /\/pdf\.js\/([\d.]+)\//g));
  if (pdf.size !== 1) errors.push(`pdf.js 本体と worker の版が不一致: ${[...pdf].join(' / ')}`);
  for (const m of app.matchAll(/\bgetDocument\(([^;]*)/g))
    if (!/isEvalSupported:\s*false/.test(m[1])) errors.push(`getDocument に isEvalSupported:false がない: ${APP}`);
  for (const m of app.matchAll(/(.{0,19})\bmarked\.parse\(/g))
    if (!m[1].endsWith('DOMPurify.sanitize(')) errors.push(`marked.parse の結果を DOMPurify に通していない: ${APP}`);
  // onclick などに文字列を埋め込むと、esc() を通しても安全にならない（stat・ctx・cid はコード内の固定値なので許可）
  app.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/\bon[a-z]+="[^"]*?(?:'\$\{(?!(?:stat|ctx|cid)\})|\\'' *\+)/g))
      errors.push(`イベント属性への文字列の埋め込み（data-* 属性を使う）: ${APP}:${i + 1}: ${m[0].slice(0, 60)}`);
  });
}

// 本体とマニュアルのバージョン・日付がそろっているか
if ([APP, MANUAL].some((f) => files.includes(f)) && [APP, MANUAL].every((f) => existsSync(f))) {
  const app = matches(readFileSync(APP, 'utf8'), /class="versionInfo">([^<]+)</g).join(' ');
  const manual = readFileSync(MANUAL, 'utf8');
  const cover = manual
    .match(/対応バージョン：v([\d.]+)（([\d/]+)）/)
    ?.slice(1)
    .join(' ');
  const history = manual
    .match(/<h3>v([\d.]+) <small[^>]*>([\d/]+)</)
    ?.slice(1)
    .join(' ');
  if (!app || app !== cover || app !== history)
    errors.push(`バージョン・日付が不一致: 本体「${app}」 マニュアル表紙「${cover}」 更新履歴の先頭「${history}」`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${files.length} ファイル`);
