#!/usr/bin/env node
// Runs tests/tests.js against index.html in headless Chrome. Needs only Node and Chrome:
//   node tests/run.js
// Set CHROME to use a particular browser, or GAME to test another copy of index.html.
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const {spawn, spawnSync} = require('child_process');

const LIMIT = 90000;
const gameFile = process.env.GAME || path.join(__dirname, '..', 'index.html');
const chrome = process.env.CHROME || ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(c => !spawnSync(c, ['--version']).error);
if (!chrome) { console.error('Chrome not found. Set CHROME to its path.'); process.exit(2); }

// The real counter is always taken out, so test runs never show up as visits.
const COUNTER = /<script data-goatcounter=[^>]*><\/script>/;
const source = fs.readFileSync(gameFile, 'utf8');
if (!COUNTER.test(source) || !source.includes('<head>')) { console.error('index.html is not laid out as expected.'); process.exit(2); }
const game = source.replace(COUNTER, '').replace('<head>', '<head><script>parent.prepare(window)</script>');
if (/gc\.zgo\.at|goatcounter\.com\/count/.test(game)) { console.error('Could not take out GoatCounter.'); process.exit(2); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'buzzers-test-'));
let browser, finished = false;
function end(code) {
  if (finished) return;
  finished = true;
  const quit = () => {
    try { (fs.rmSync || fs.rmdirSync)(profile, {recursive: true, force: true}); } catch (e) { /* left in the temp folder */ }
    process.exit(code);
  };
  if (!browser || browser.exitCode !== null) return quit();
  browser.once('exit', quit);
  browser.kill();
  setTimeout(quit, 3000);
}
const server = http.createServer((req, res) => {
  const send = (type, body) => { res.writeHead(200, {'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(body); };
  if (req.url === '/') return send('text/html', '<!DOCTYPE html><title>Tests</title><body><script src="/tests.js"></script>');
  if (req.url === '/tests.js') return send('text/javascript', fs.readFileSync(path.join(__dirname, 'tests.js')));
  if (req.url === '/game') return send('text/html', game);
  if (req.url === '/results' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    return req.on('end', () => {
      send('text/plain', 'ok');
      const results = JSON.parse(body), failed = results.filter(r => r.error);
      for (const r of results) console.log((r.error ? 'FAIL  ' : 'ok    ') + r.name + (r.error ? '\n      ' + r.error : ''));
      console.log(`\n${results.length - failed.length} of ${results.length} passed`);
      end(failed.length || !results.length ? 1 : 0);
    });
  }
  res.writeHead(404); res.end();
});
server.listen(0, '127.0.0.1', () => {
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio', '--window-size=1000,900',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', `http://127.0.0.1:${server.address().port}/`], {stdio: 'ignore'});
  browser.on('error', e => { console.error('Could not start Chrome: ' + e.message); end(2); });
  browser.on('exit', () => { if (!finished) { console.error('Chrome closed before the tests finished.'); end(2); } });
});
setTimeout(() => { console.error('Timed out.'); end(2); }, LIMIT);
