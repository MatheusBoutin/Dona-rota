// Repairs UTF-8 text previously decoded as Windows-1252, including repeated decoding.
const fs = require('node:fs');
const path = require('node:path');
const roots = ['frontend/src', 'frontend/index.html', 'backend/src', 'backend/app.js', 'backend/server.js'];
const cp1252 = new Map([[0x20ac,0x80],[0x201a,0x82],[0x0192,0x83],[0x201e,0x84],[0x2026,0x85],[0x2020,0x86],[0x2021,0x87],[0x02c6,0x88],[0x2030,0x89],[0x0160,0x8a],[0x2039,0x8b],[0x0152,0x8c],[0x017d,0x8e],[0x2018,0x91],[0x2019,0x92],[0x201c,0x93],[0x201d,0x94],[0x2022,0x95],[0x2013,0x96],[0x2014,0x97],[0x02dc,0x98],[0x2122,0x99],[0x0161,0x9a],[0x203a,0x9b],[0x0153,0x9c],[0x017e,0x9e],[0x0178,0x9f]]);
function decode(value) {
  const bytes = [];
  for (const char of value) {
    const code = char.codePointAt(0);
    if (code <= 255) bytes.push(code);
    else if (cp1252.has(code)) bytes.push(cp1252.get(code));
    else return value;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes));
}
const suspicious = value => (value.match(/[ÃÂâïð]/g) || []).length;
function fix(value) {
  for (let i = 0; i < 3; i++) {
    let candidate;
    try { candidate = decode(value); } catch { break; }
    if (suspicious(candidate) >= suspicious(value)) break;
    value = candidate;
  }
  return value;
}
function visit(file) {
  if (fs.statSync(file).isDirectory()) {
    for (const child of fs.readdirSync(file)) visit(path.join(file, child));
    return;
  }
  if (!/\.(vue|js|ts|json|html)$/.test(file)) return;
  const original = fs.readFileSync(file, 'utf8');
  const updated = original.replace(/(?:[ÃÂâïð][\u0080-\uFFFF]*)+/g, fix);
  if (updated !== original) { fs.writeFileSync(file, updated, 'utf8'); console.log(file); }
}
for (const root of roots) visit(root);
