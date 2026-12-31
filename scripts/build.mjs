// Makes index.html, the website's page, from page/index.html, the page used in Claude.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL(`../${p}`, import.meta.url);
let s = readFileSync(at('page/index.html'), 'utf8');
const swap = (from, to) => { if (s.split(from).length !== 2) throw new Error(`Expected once in page/index.html: ${from}`); s = s.replace(from, () => to); };

swap('/_blob/e1aa7da9037a59e0cd00cd003bf3d9c5', '/fonts/CrimsonPro-Variable.woff2');
swap('/_blob/c5c58cd7ac16100b1738e6e3a3d72bef', '/fonts/Inter-Variable.woff2');
swap('/_blob/176f08afb690410234a0abb51ba3cf08', '/ortiz-and-co-logo.svg');
swap('/_blob/d7246ddc2be3ffdc73d3dd664ade63d8', '/ortiz-and-co-logo-reversed.svg');
swap('<meta name="dash-one-writer">\n', '');
swap('<meta name="dash-form" content="dashboard">\n', '');
swap('<meta name="robots" content="noindex, nofollow">\n', '');
swap('#dash-root{--dash-gutter:0}\n', 'body{margin:0}\n');
// The website adds who is signed in, a way to sign out and when the numbers were read
swap('</style>', `.rd-account{display:flex;align-items:center;gap:14px;margin-left:auto;font-size:13px;line-height:18px}
.rd-account a{color:inherit;padding:8px 0;text-underline-offset:2px;white-space:nowrap}
.rd-account .rd-theme{margin-left:0}
.rd-lead .rd-updated{margin-top:4px;font-size:13px;line-height:18px;color:var(--ink-muted)}
@media (max-width:960px){.rd-person{display:none}}
@media (max-width:700px){.rd-account{gap:8px}}
@media (max-width:430px){.rd-brand{gap:9px}.rd-brand img{height:5.2vw}.rd-app{font-size:4.7vw}.rd-rule{height:6.4vw}.rd-account{gap:2px}}
@media print{.rd-account a{display:none}}
</style>`);
swap('<button type="button" class="rd-theme"', '<div class="rd-account"><span class="rd-person" data-draw="person"></span><a href="/api/auth/logout">Sign out</a><button type="button" class="rd-theme"');
swap('</svg></button></header>', '</svg></button></div></header>');
swap('were delivered.</p>\n', 'were delivered.</p>\n<p class="rd-updated" role="status" data-draw="updated"></p>\n');
swap('<div class="rd">', '</head>\n<body>\n<div class="rd">');
swap('<script>\n', '<script src="/d3.min.js"></script>\n<script src="/dash.js"></script>\n<script>{\n');
s = s.replace(/<\/script>\s*$/, '}</script>\n</body>\n</html>\n');
writeFileSync(at('index.html'), `<!DOCTYPE html>
<!-- Made from page/index.html by scripts/build.mjs. Change that file, then run: npm run build:page -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<link rel="icon" type="image/png" href="/favicon.png">
<title>Campaigns | Ortiz&amp;Co.</title>
${s}`);
