import assert from 'node:assert/strict';
import { getCachedPublicAsset, isPrivatePhotoAssetUrl } from '../server/segaClient.js';
import { withImageRetryParam } from '../src/components/ResilientImage.js';

// 1. Private photo vs public static art classification
assert.equal(
  isPrivatePhotoAssetUrl('https://maimaidx-eng.com/maimai-mobile/playerData/photo/abc123.jpg'),
  true,
  'playerData photo must be classified as private'
);
assert.equal(
  isPrivatePhotoAssetUrl('https://maimaidx-eng.com/maimai-mobile/record/photo/xyz.jpg'),
  true,
  'record photo must be classified as private'
);
assert.equal(
  isPrivatePhotoAssetUrl('https://maimaidx.jp/maimai-mobile/img/Icon/12345.png'),
  false,
  'Icon static art must be public'
);
assert.equal(
  isPrivatePhotoAssetUrl('https://maimaidx-eng.com/maimai-mobile/img/Chara/67890.png'),
  false,
  'Tour Member static art must be public'
);
assert.equal(
  isPrivatePhotoAssetUrl('https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover-m/abc.png'),
  false,
  'CloudFront cover art must be public'
);
assert.equal(
  isPrivatePhotoAssetUrl('not-a-valid-url'),
  true,
  'Unparseable URL must fail-safe as private'
);

// 2. Public cache safety gate rejects private / non-allowlisted / non-https URLs
assert.equal(
  getCachedPublicAsset('https://maimaidx-eng.com/maimai-mobile/playerData/photo/abc.jpg'),
  null
);
assert.equal(getCachedPublicAsset('https://evil.example.com/maimai-mobile/img/a.png'), null);
assert.equal(getCachedPublicAsset('http://maimaidx-eng.com/maimai-mobile/img/a.png'), null);

// 3. Image retry URL formatting
assert.equal(
  withImageRetryParam('/api/asset?url=https%3A%2F%2Fmaimaidx-eng.com%2Fmaimai-mobile%2Fimg%2Fa.png', 0),
  '/api/asset?url=https%3A%2F%2Fmaimaidx-eng.com%2Fmaimai-mobile%2Fimg%2Fa.png',
  'Attempt 0 must preserve exact URL for browser cache hit'
);
assert.equal(
  withImageRetryParam('/api/asset?url=abc', 1),
  '/api/asset?url=abc&_r=1'
);
assert.equal(
  withImageRetryParam('https://maimaidx-eng.com/maimai-mobile/img/a.png', 2),
  'https://maimaidx-eng.com/maimai-mobile/img/a.png?_r=2'
);
assert.equal(
  withImageRetryParam('data:image/png;base64,iVBORw0KGgo=', 1),
  'data:image/png;base64,iVBORw0KGgo='
);
assert.equal(
  withImageRetryParam('blob:http://localhost:5173/abc', 2),
  'blob:http://localhost:5173/abc'
);

console.log('All asset proxy & image retry assertions passed!');
