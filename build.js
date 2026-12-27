/* 把 src/ 合并成单文件 index.html（样式与脚本全部内联，微信里打开更快）
   用法：BASE_URL=https://xxx.github.io/nye-2027 node build.js */
const fs = require('fs');
const path = require('path');

const root = __dirname;
const src = path.join(root, 'src');
const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');

const base = (process.env.BASE_URL || '').replace(/\/+$/, '');
const css = read('style.css');
const js = ['blessings.js', 'fireworks.js', 'audio.js', 'app.js'].map(read).join('\n;\n');

if (js.indexOf('</script') >= 0) throw new Error('脚本里出现了 </script，会截断页面');

let html = read('index.html');
html = html
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js)
  .replace('__OG_IMAGE__', () => (base ? base + '/og.png' : 'og.png'))
  .replace('__OG_URL__', () => (base || ''));

fs.writeFileSync(path.join(root, 'index.html'), html);

console.log('index.html  ' + (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB' + (base ? '  base=' + base : ''));
