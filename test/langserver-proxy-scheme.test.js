import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { proxyUrl } from '../src/langserver.js';

// The language_server (Go binary) dials the Windsurf upstream using the
// HTTPS_PROXY / HTTP_PROXY env vars we hand it. proxyUrl() builds that string
// from the account's proxy object. Go's http.ProxyFromEnvironment understands
// socks5:// and socks5h:// schemes (since Go 1.16), so a SOCKS5 account proxy
// MUST be emitted with its real scheme — not coerced to http:// (which made Go
// treat a SOCKS5 listener as an HTTP proxy and fail to connect).

describe('proxyUrl — scheme reflects proxy.type', () => {
  it('http proxy → http://', () => {
    assert.equal(proxyUrl({ type: 'http', host: '127.0.0.1', port: 8080 }), 'http://127.0.0.1:8080');
  });

  it('no type defaults to http://', () => {
    assert.equal(proxyUrl({ host: '127.0.0.1', port: 8080 }), 'http://127.0.0.1:8080');
  });

  it('socks5 → socks5://', () => {
    assert.equal(proxyUrl({ type: 'socks5', host: '127.0.0.1', port: 11080 }), 'socks5://127.0.0.1:11080');
  });

  it('socks → socks5://', () => {
    assert.equal(proxyUrl({ type: 'socks', host: '127.0.0.1', port: 1080 }), 'socks5://127.0.0.1:1080');
  });

  it('socks5h preserved (remote DNS)', () => {
    assert.equal(proxyUrl({ type: 'socks5h', host: '127.0.0.1', port: 1080 }), 'socks5h://127.0.0.1:1080');
  });

  it('https proxy → https://', () => {
    assert.equal(proxyUrl({ type: 'https', host: 'p.example', port: 443 }), 'https://p.example:443');
  });

  it('carries credentials, scheme-agnostic', () => {
    assert.equal(
      proxyUrl({ type: 'socks5', host: 'h', port: 1080, username: 'u', password: 'p@s' }),
      'socks5://u:p%40s@h:1080'
    );
  });

  it('null/empty proxy → null', () => {
    assert.equal(proxyUrl(null), null);
    assert.equal(proxyUrl({}), null);
  });

  it('default port still applied for http', () => {
    assert.equal(proxyUrl({ type: 'http', host: 'h' }), 'http://h:8080');
  });

  it('socks5 default port is 1080, not 8080', () => {
    assert.equal(proxyUrl({ type: 'socks5', host: 'h' }), 'socks5://h:1080');
  });
});
