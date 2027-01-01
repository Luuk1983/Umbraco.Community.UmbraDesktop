// Draws ../redesign.html: the Compare pane as redesigned on 2026-12-31. Run `node redesign.cjs` here.
// Static on purpose, no script in the page: several previews do not run any. Icons and the font are
// Umbraco's own, read from the installed backoffice, so run `pnpm install` in the package folder first.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../../../../../src/Umbraco.Community.UmbraDesktop/node_modules');
const icons = path.join(root, '@umbraco-cms/backoffice/dist-cms/packages/core/icon-registry/icons');
const fonts = path.join(root, '.pnpm', fs.readdirSync(path.join(root, '.pnpm')).find((d) => d.startsWith('@umbraco-ui+uui@')), 'node_modules/@umbraco-ui/uui/dist/assets/fonts');
const icon = (n) => fs.readFileSync(path.join(icons, `icon-${n}.js`), 'utf8').match(/<svg[\s\S]*<\/svg>/)[0].replace(/ class="[^"]*"/, ' aria-hidden="true"');
const font = (f, w) => `@font-face{font-family:Lato;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fonts, f)).toString('base64')}) format("woff2")}`;

// ---- Pieces ---------------------------------------------------------------------------------------

const cross = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const button = (label, look = 'secondary', i = '', cls = '') => `<span class="btn ${look} ${cls}">${i ? icon(i) : ''}${label}</span>`;
const mark = (t) => `<mark>${t}</mark>`;
const media = (n, name) => `<span class="media"><i class="pic p${n}"></i><span>${name}</span></span>`;
const input = (t, cls = '') => `<span class="input ${cls}">${t}</span>`;
const toggle = '<span class="tog"><i></i></span>';
const block = (i, name, { cls = '', body = '' } = {}) => `<div class="blk ${cls}"><div>${icon(i)}<span>${name}</span></div>${body}</div>`;

/**
 * One field in Umbraco's own layout: name and description beside the editor when the box is wide enough,
 * above it when it is not. The buttons stand under the value, so they never compete with a long name.
 */
const row = (label, about, value, { theirs = false, shared = false, lit = false, state = '' } = {}) => `<div class="row ${state}"><div class="lay ${lit ? 'lit' : ''}"><div class="lb"><b>${label}</b>${about ? `<small>${about}</small>` : ''}${shared && theirs ? '<small class="shared">Shared across cultures</small>' : ''}</div><div>${value}${theirs ? `<div class="do">${state === 'same' ? '' : button('Restore', 'link', 'undo')}${button('Show in editor', 'link', 'target')}</div>` : ''}</div></div></div>`;
const group = (name, ...rows) => `<div class="box"><div class="bh"><b>${name}</b></div>${rows.join('')}</div>`;

const PUB = ['globe', 'Published version', 'Live since today, 9:12 AM'], OLD = ['history', 'Older version', 'Dec 12, 2:20 PM, Anna de Vries'];
/** The version, in a header exactly as high as the editor's own (70px in Umbraco). */
const head = ([i, name, sub], open = false) => `<div class="head"><div class="pick ${open ? 'open' : ''}"><span class="oi">${icon(i)}</span><div><b>${name}</b><small>${sub}</small></div>${icon(open ? 'navigation-up' : 'navigation-down')}</div></div>`;
/** The bar level with the editor's Save buttons. */
const foot = (n, only = true) => `<div class="foot"><span class="tog ${only ? 'on' : ''}"><i></i>Only changes (${n})</span><span class="sp"></span>${n ? button('Restore all', 'secondary', 'undo') : ''}</div>`;
const strip = (kind, i, text, act = '') => `<div class="strip ${kind}">${i ? icon(i) : ''}<div>${text}</div>${act}</div>`;
const bar = `<div class="pbar">${icon('columns-2')}<span>Compare: Summer deals</span><span class="sp"></span>${icon('refresh')}${icon('window-popout')}<span class="hide">${icon('panel-show')}</span></div>`;
const pane = (header, content, ...end) => `<div class="pane">${bar}${header}${content}${end.join('')}</div>`;
const body = (inner, up = 0) => `<div class="body"><div style="margin-top:-${up}px">${inner}</div></div>`;
const option = (i, name, sub) => `<div class="opt on"><span class="oi">${icon(i)}</span><div><b>${name}</b><small>${sub}</small></div>${icon('check')}</div>`;
const person = (ini, name, sub) => `<div class="opt"><span class="av">${ini}</span><div><b>${name}</b><small>${sub}</small></div></div>`;
const dialog = (under, title, inner, yes) => `<div class="dim">${under}<div class="dlg"><h3>${title}</h3>${inner}<div class="acts">${button('Cancel')}${button(yes, 'primary')}</div></div></div>`;

// ---- The page --------------------------------------------------------------------------------------

const about = { title: 'Shown at the top of the page and in the menu.', intro: 'One or two sentences. Also used on the overview page.', image: 'At least 1600 pixels wide.' };
const mine = (lit) => group('Content',
  row('Title', about.title, input('Summer deals for everyone')),
  row('Introduction', about.intro, input('Our biggest sale of the year starts on Monday. Everything for the beach is half price until the end of July.', 'tall')),
  row('Image', about.image, media(2, 'Sea at noon')),
  row('Hide in navigation', '', toggle),
  row('Content', '', `<div class="blks">${block('document', 'Get ready for the holidays')}${block('quote', 'I love this shop')}${block('list', 'Beach')}</div>`, { lit })) + group('Settings', row('Button text', '', input('See all deals')), row('Tags', '', input('summer, beach, sale')));
const oldTitle = row('Title', about.title, input(`Summer ${mark('sale')}`, 'ro'), { theirs: true });
const oldIntro = row('Introduction', about.intro, input(`Our biggest sale of the year starts on ${mark('Friday')}. Everything for the beach is half price.`, 'ro tall'), { theirs: true });
const oldImage = row('Image', about.image, media(1, 'Beach in the morning'), { theirs: true, shared: true });
const oldBlocks = row('Content', '', `<div class="blks">${block('document', 'Get ready for the holidays')}${block('quote', 'We love this shop', { cls: 'diff', body: `<div class="in"><b>Text</b>${input(`${mark('We')} love this shop`, 'ro')}</div>` })}<div class="blk ghost"><div>“Beach” is only in your editor</div></div></div>`, { theirs: true, shared: true });
const all = group('Content', oldTitle, oldIntro, oldImage, oldBlocks);
const same = { theirs: true, state: 'same' }, yellow = (html) => html.replace('class="row "', 'class="row yes"');
const whole = group('Content', yellow(oldTitle), yellow(oldIntro), yellow(oldImage), row('Hide in navigation', '', toggle, { ...same, shared: true }), yellow(oldBlocks)) + group('Settings', row('Button text', '', input('See all deals', 'ro'), same), row('Tags', '', input('summer, beach, sale', 'ro'), same));

// ---- Scenes ---------------------------------------------------------------------------------------

const scene = (name, why, html, wide = '') => `<div class="scene ${wide}"><h2>${name}</h2><p>${why}</p>${html}</div>`;
const tree = ['Home', 'Summer deals', 'Products', 'About us', 'Recycle Bin'].map((n, i) => `<span class="${i === 1 ? 'on' : ''}">${icon(['home', 'megaphone', 'box', 'document', 'trash'][i])}${n}</span>`).join('');
const caption = (i, name) => `<div class="cap">${icon(i)}<span>${name}</span>${name === 'Content editor' ? '<i class="dot"></i>' : ''}<span class="sp"></span>${icon('refresh')}${cross}</div>`;
const win = (right, { up = 0, lit = false, notice = '' } = {}) => `<div class="win">${caption('documents', 'Content editor')}${notice}<div class="cols">
  <div class="side"><div class="pbar">${icon('home')}<span>/ &nbsp;Summer deals</span></div><div class="tree"><b>Content</b>${tree}</div></div>
  <div class="ed"><div class="pbar"><span class="sp"></span>${icon('eye')}<span>Preview</span></div><div class="head">${icon('megaphone')}${input('Summer deals')}</div>${body(mine(lit), up)}<div class="foot"><span class="sp"></span><span class="btn plain">Save and preview</span>${button('Save')}${button('Save and publish', 'positive')}</div></div>
  ${right}</div></div>`;

const scenes = [
  ['Choosing the version', 'The list opens under the header.',
    pane(head(PUB, true), `<div class="under"><div class="menu">${option('globe', 'Published version', 'Live since today, 9:12 AM')}<div class="grp">${icon('history')}<b>Version history</b><small>Earlier published versions</small></div>${person('AV', 'Dec 12, 2:20 PM', 'Anna de Vries')}${person('TB', 'Dec 3, 9:05 AM', 'Tom Bakker')}${person('AV', 'Nov 21, 4:48 PM', 'Anna de Vries')}<div class="more">Show more versions</div></div></div>`, foot(4))],
  ['No differences', 'It names the language on a page that has more than one, so it never promises something about Dutch. Switch your editor to Dutch and the pane follows.',
    pane(head(PUB), `<div class="none"><span class="ok">${icon('check')}</span><h3>No differences in English</h3><p>Your editor is exactly what English visitors see now.</p></div>`, foot(0))],
  ['Long names and descriptions', 'The name and the description have the full width. The buttons are under the value.',
    pane(head(PUB), body(group('Search engines', row('Description for search engines and social media', 'Shown under the title in search results. Keep it under 160 characters, and do not repeat the title of the page.', input(`Everything for ${mark('your holiday')}, from towels to surfboards.`, 'ro tall'), { theirs: true }), row('Hide this page from search engines and from the sitemap', 'Only for pages that visitors reach by a link.', toggle, { theirs: true, shared: true }))), foot(2))],
  ['Restoring a field you did not save', 'Only then it asks. A field without unsaved changes is restored at once.',
    dialog(pane(head(PUB), body(all), foot(4)), 'Replace your unsaved change?', '<p>You changed <b>Title</b> and did not save it yet. Restoring puts the published value in its place, and yours is lost.</p>', 'Replace it')],
  ['After restoring', 'The field is the same now, so it leaves the list. The bar says what to do next.',
    pane(head(PUB), body(group('Content', oldIntro, oldImage)), strip('good', 'check', '<b>Title is restored in your editor.</b> Save the page to keep it.', cross), foot(3))],
  ['Restoring everything', 'It names the fields, and which of them you did not save.',
    dialog(pane(head(PUB), body(all), foot(4)), 'Restore 4 fields?', `<p>Title, Introduction, Image and Content get the value of the published version in your editor.</p>${strip('warn', 'alert', 'Your unsaved changes in <b>Title</b> and <b>Introduction</b> are lost.')}<p>Image and Content change in all languages.</p>`, 'Restore 4 fields')],
  ['Someone else publishes', 'The pane always moves to the new published version at once, also when you have unsaved changes.',
    pane(head(['globe', 'Published version', 'Live since just now, Tom Bakker']), body(group('Content', oldTitle, oldIntro)), strip('info', 'globe', '<b>Tom Bakker just published this page.</b> You now see that version.', cross), foot(2))],
  ['An older version', 'The same view with another version in the header.',
    pane(head(OLD), body(group('Content', oldTitle, oldIntro)), foot(2))],
  ['The whole older version', 'With the switch off, scrolled down.',
    pane(head(OLD), body(whole, 330), foot(4, false))],
];

const css = `${font('LatoLatin-Regular.woff2', 400)}${font('LatoLatin-Bold.woff2', 700)}
:root{color-scheme:light;--ink:#060606;--soft:#4b4a52;--link:#1b264f;--act:#283a97;--line:#e9e9eb;--edge:#d8d7d9;--bg:#f3f3f5;--now:#0a7349}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#dfe1ea;color:var(--ink);font:14px/1.5 Lato,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:1600px;margin:0 auto;padding:36px 24px 72px}
h1{font-size:30px;line-height:1.15;margin:0 0 8px}h2{font-size:18px;line-height:1.3;margin:0 0 4px}h3{font-size:18px;line-height:1.3;margin:0}
.lede,.scene>p{color:#363a4d;margin:0 0 14px;max-width:760px}.lede{font-size:16px;margin-bottom:28px}.later{margin-top:60px}.lede2{margin:0 0 16px;max-width:760px;color:#363a4d}
svg{width:16px;height:16px;flex:none;display:block}.sp{flex:1}small{font-size:12px;line-height:1.4;color:var(--soft)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(440px,100%),1fr));gap:48px 20px;margin-top:52px}
.scene{display:grid;grid-template-rows:subgrid;grid-row:span 3;gap:0}
.scene>.pane,.dim{border-radius:4px;overflow:hidden;box-shadow:0 8px 26px rgba(20,26,60,.18)}.scene .pane{height:640px}
.win{border-radius:8px;overflow:hidden;box-shadow:0 18px 48px rgba(20,26,60,.32);background:#fff;margin-bottom:52px}
.cap{height:42px;padding:0 16px;display:flex;align-items:center;gap:10px;background:#1b264f;color:#fff}.cap .dot{width:8px;height:8px;border-radius:50%;background:#fff}
.cols{display:grid;grid-template-columns:190px minmax(0,1fr) 460px;height:760px}.cols .pane{border-left:4px solid #dcdce3}.side{border-right:1px solid var(--line)}
.pbar{height:30px;flex:none;padding:0 14px;display:flex;align-items:center;gap:8px;background:#f7f7f8;border-bottom:1px solid var(--line);font-size:13px;color:var(--link)}.pane .pbar .sp~svg,.hide{margin-left:6px}.hide svg{rotate:90deg}
.tree{padding:18px 0}.tree>b{display:block;padding:0 20px 14px}.tree span{display:flex;gap:8px;align-items:center;height:36px;padding:0 20px;color:var(--link)}.tree .on{background:#f5c1bc}
.wide{grid-column:1/-1}.wide .pane{height:auto!important}.notice{display:flex;align-items:center;gap:10px;background:#ffd621;color:#1b264f;padding:9px 16px}.notice .btn{background:rgba(255,255,255,.65);height:30px}.notice div{flex:1}
.ed,.pane{display:flex;flex-direction:column;background:#fff;position:relative;overflow:hidden}
.head{height:70px;flex:none;display:flex;align-items:center;gap:12px;padding:0 18px;border-bottom:1px solid var(--edge)}
.foot{flex:none;display:flex;align-items:center;gap:8px;height:54px;padding:0 18px;border-top:1px solid var(--edge)}
.body{flex:1;overflow:hidden;background:var(--bg);padding:18px}
.box{background:#fff;border:1px solid var(--line);border-radius:3px}.box+.box{margin-top:18px}.bh{padding:11px 18px;border-bottom:1px solid var(--line)}
.row{padding:18px;container-type:inline-size}.row+.row{border-top:1px solid var(--line)}.lay{display:grid;gap:10px}.lb b{display:block;line-height:1.4}.lb small{display:block;font-size:13px;line-height:1.45}.lb .shared{margin-top:3px;font-weight:700}
@container(width>700px){.lay{grid-template-columns:200px minmax(0,1fr);gap:30px}}
.do{display:flex;gap:18px;margin-top:9px}.btn.link{height:24px;padding:0;font-size:13px;color:var(--act)}.btn.link svg{width:14px;height:14px}

.input{display:block;width:100%;border:1px solid var(--edge);border-radius:3px;padding:6px 10px;background:#fff}.input.tall{min-height:76px}.input.ro{background:#f7f7f8;color:#2e2b29}
mark{background:#ffdf6b;color:inherit;border-radius:2px;padding:1px 2px;margin:0 -2px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:33px;padding:0 16px;border:1px solid transparent;border-radius:3px;font-weight:700;color:var(--link);white-space:nowrap;flex:none}
.btn.secondary{background:#f3f3f5}.btn.primary{background:var(--act);color:#fff}.btn.positive{background:#0b8152;color:#fff}
.btn.small{height:28px;padding:0 10px;font-size:13px}.btn.small svg{width:14px;height:14px}
.pick{position:relative;display:flex;align-items:center;gap:11px;width:100%;height:50px;border:1px solid #a1a1a1;border-radius:3px;padding:0 12px 0 9px;color:var(--link)}.pick>div{flex:1}.pick b{display:block;font-size:16px;line-height:1.3;color:var(--ink)}.pick small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pick.open{outline:2px solid #3879ff;outline-offset:1px}.pick .oi{background:var(--act);color:#fff}
.media{display:block;width:150px;border:1px solid var(--edge);border-radius:3px;overflow:hidden;background:#fff}.media>span{display:block;padding:5px 9px;font-size:13px}
.pic{display:block;height:80px}.p1{background:radial-gradient(circle at 74% 34%,#fff3c4 0 9px,transparent 10px),linear-gradient(#ffc98f 0 38%,#f7a98a 48%,#4f93b5 48% 66%,#ecd8a6 66%)}.p2{background:radial-gradient(circle at 26% 24%,#fffbe6 0 8px,transparent 9px),linear-gradient(#6fc0ee 0 46%,#1f78a8 46%,#2c93bd 100%)}
.foot .tog{color:var(--link)}.tog{display:flex;align-items:center;gap:8px}.tog em{font-style:normal;font-size:12px;font-weight:700;line-height:20px;min-width:20px;text-align:center;border-radius:10px;background:var(--act);color:#fff}.tog.on i{background:var(--act);border-color:var(--act)}.tog.on i::after{left:18px;background:#fff}.tog i{width:34px;height:18px;border-radius:9px;background:#fff;border:1px solid #a1a1a1;position:relative}.tog i::after{content:"";position:absolute;width:12px;height:12px;border-radius:50%;background:#8d8d8d;left:2px;top:2px}
.blks{display:grid;gap:4px}.blk{border:1px solid var(--edge);border-radius:3px;background:#fff}.blk>div:first-child{display:flex;align-items:center;gap:9px;height:42px;padding:0 10px;color:var(--link)}.blk .in{border-top:1px solid var(--line);padding:10px 12px 14px 35px}.blk .in b{display:block;margin-bottom:5px}.ghost{background:none;border-style:dashed;border-color:#b9b8bf}.ghost>div:first-child{color:var(--soft)}
.strip{flex:none;display:flex;align-items:center;gap:10px;min-height:52px;padding:8px 18px;border-top:1px solid var(--line)}.strip>div{flex:1}.strip.good{background:#dff2e8;color:#07502f}.strip.info{background:#e3e9fb;color:#1b264f}.strip.info .btn{background:#fff}.strip.warn{background:#fff3bf;border:1px solid #f3dc80;border-radius:3px;padding:10px 12px;color:#3d2e00}
.none{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:0 40px 40px;background:var(--bg)}.none p{margin:0;max-width:280px;font-size:15px}.ok{width:68px;height:68px;border-radius:50%;background:#0b8152;color:#fff;display:grid;place-items:center;margin-bottom:10px}.ok svg{width:34px;height:34px;stroke-width:2.4}
.under{flex:1;background:var(--bg);padding:0 18px}.menu{margin-top:-8px;background:#fff;border:1px solid var(--edge);border-radius:3px;box-shadow:0 9px 20px rgba(0,0,0,.2);padding:6px 0;position:relative}
.opt{display:flex;align-items:center;gap:12px;padding:8px 14px}.opt>div{flex:1}.opt b,.opt small{display:block}.opt b{line-height:1.35}.opt.on{background:#eaeefb;color:var(--act)}.oi,.av{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;flex:none}.oi{background:#ececf4;color:var(--act)}.opt.on .oi{background:var(--act);color:#fff}.av{background:#1b264f;color:#fff;font-size:12px;font-weight:700}
.grp{display:flex;align-items:center;gap:8px;margin-top:6px;padding:13px 14px 8px;border-top:1px solid var(--line);color:var(--link)}.grp small{margin-left:auto}.more{margin:6px 14px;text-align:center;border:1px dashed #a1a1a1;border-radius:3px;padding:6px;color:var(--link)}
.dim{position:relative}.dim::after{content:"";position:absolute;inset:0;background:rgba(27,38,79,.45)}.dlg{position:absolute;z-index:1;left:50%;translate:-50% 0;width:420px;max-width:94%;top:90px;background:#fff;border-radius:6px;padding:20px 22px;box-shadow:0 12px 24px rgba(0,0,0,.3)}.dlg p{margin:8px 0}.dlg ul{margin:0 0 14px;padding-left:20px}.dlg li{padding:2px 0}.acts{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
.off{display:flex;align-items:center;gap:8px;color:#9b9b9b;margin-right:8px}.tip{position:absolute;right:66px;top:38px;width:260px;background:#1b264f;color:#fff;font-size:13px;line-height:1.45;border-radius:3px;padding:9px 12px}
.lay.lit{outline:3px solid #3879ff;outline-offset:11px;border-radius:2px}
.row.yes{background:#fffaeb}.diff{background:#fff6d6;border-color:#ecd27a}.win .pick{height:50px}
@media(max-width:1000px){.cols{grid-template-columns:minmax(0,1fr)}.side,.cols .ed{display:none}}`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Compare redesign</title><style>${css}</style></head><body><main>
<h1>Compare, the whole version or only the changes</h1><p class="lede">It opens on the whole version, as Umbraco’s Rollback does: every field, in the order of the page. The ones that differ are yellow and are the only ones with Restore. Header and footer are level with those of the editor. The content is made up.</p>
${win(pane(head(PUB), body(whole), foot(4, false)))}
<h2>Only changes</h2><p class="lede2">The switch at the bottom leaves only the fields that differ. It stays as you left it, also the next time.</p>
${win(pane(head(PUB), body(all), foot(4)))}
<h2>Show in editor</h2><p class="lede2">It scrolls your editor to the field, opens the right tab first, and lights the field up for a moment.</p>
${win(pane(head(PUB), body(all, 420), foot(4)), { up: 390, lit: true })}
<div class="grid">${scenes.map((s) => scene(...s)).join('')}${scene('As a window of its own', 'With more room Umbraco’s layout puts the name and the description beside the field, as in the editor. Nothing of ours decides that.', `<div class="win">${caption('columns-2', 'Compare: Summer deals')}<div class="pane">${head(PUB)}${body(group('Content', oldTitle, oldIntro, oldImage))}${foot(4)}</div></div>`, 'wide')}</div>
<h2 class="later">Later, with #38: a colleague changes the page while you edit it</h2><p class="lede2">The notice we already have gets a button that opens this same pane, with what your colleague just saved. Not part of this build.</p>
${win(pane(head(['user', 'Just saved by Tom Bakker', 'Today, 3:05 PM']), body(group('Content', oldTitle, oldImage)), foot(2)).replaceAll('Restore all', 'Use all of theirs').replaceAll('Restore', 'Use theirs'), { notice: `<div class="notice">${icon('alert')}<div><b>Tom Bakker changed this page while you were editing it.</b> Saving now replaces their version with yours.</div>${button('Show changes')}${button('Keep my changes')}</div>` })}</main></body></html>`;
fs.writeFileSync(path.join(__dirname, '../redesign.html'), html);
