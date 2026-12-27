import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectVideoPlatform,
  extractInstagramShortcode,
  extractTikTokVideoId,
  extractYouTubeVideoId,
  getProductVideoSource,
  getVideoEmbedInfo,
  hasProductVideo,
  isCloudinaryVideoEnabled,
  validateProductVideoLink,
  VIDEO_LINK_ERROR,
} from '../src/lib/productVideos';

describe('PRODUCT VIDEOS (REELS) UTILITIES', () => {
  it('auto-detects YouTube, TikTok, Facebook, and Instagram video links', () => {
    assert.equal(detectVideoPlatform('https://www.youtube.com/shorts/abc123XYZ00'), 'youtube');
    assert.equal(detectVideoPlatform('https://youtu.be/abc123XYZ00'), 'youtube');
    assert.equal(detectVideoPlatform('https://www.youtube.com/watch?v=abc123XYZ00'), 'youtube');
    assert.equal(
      detectVideoPlatform('https://www.tiktok.com/@shop/video/7234567890123456789'),
      'tiktok',
    );
    assert.equal(detectVideoPlatform('https://vm.tiktok.com/ZM2abc/'), 'tiktok');
    assert.equal(
      detectVideoPlatform('https://www.facebook.com/watch/?v=1234567890'),
      'facebook',
    );
    assert.equal(detectVideoPlatform('https://fb.watch/abcXYZ123/'), 'facebook');
    assert.equal(detectVideoPlatform('https://www.instagram.com/reel/Cxyz123_ab/'), 'instagram');
  });

  it('rejects unsupported domains and unsafe schemes with the exact error message', () => {
    for (const bad of [
      'https://vimeo.com/123456',
      'https://example.com/video.mp4',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'not-a-url',
    ]) {
      const res = validateProductVideoLink(bad, true);
      assert.equal(res.valid, false);
      assert.equal(res.error, VIDEO_LINK_ERROR);
    }

    const emptyRequired = validateProductVideoLink('', true);
    assert.equal(emptyRequired.valid, false);
    assert.equal(emptyRequired.error, VIDEO_LINK_ERROR);

    const emptyOptional = validateProductVideoLink('', false);
    assert.equal(emptyOptional.valid, true);
    assert.equal(emptyOptional.normalizedUrl, '');
  });

  it('extracts video IDs and builds embed URLs properly', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(
      extractTikTokVideoId('https://www.tiktok.com/@store/video/7234567890123456789'),
      '7234567890123456789',
    );
    assert.equal(
      extractInstagramShortcode('https://www.instagram.com/reel/Cxyz123_ab/'),
      'Cxyz123_ab',
    );

    const yt = getVideoEmbedInfo('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    assert.equal(yt?.canEmbed, true);
    assert.ok(yt?.embedUrl?.includes('autoplay=1'));
    assert.ok(yt?.embedUrl?.includes('mute=1'));
    assert.ok(yt?.embedUrl?.includes('loop=1'));
    assert.ok(yt?.embedUrl?.includes('controls=0'));
    assert.ok(yt?.embedUrl?.includes('enablejsapi=1'));

    const ttShort = getVideoEmbedInfo('https://vm.tiktok.com/ZM2abc/');
    assert.equal(ttShort?.canEmbed, false);
  });

  it('prioritizes uploaded MP4 video over external videoLink and handles legacy products', () => {
    const legacy = { videoLink: undefined, uploadedVideoUrl: undefined };
    assert.equal(hasProductVideo(legacy), false);
    assert.equal(getProductVideoSource(legacy), null);

    const both = {
      uploadedVideoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/item.mp4',
      videoLink: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      videoPlatform: 'youtube' as const,
    };
    assert.equal(hasProductVideo(both), true);
    assert.equal(getProductVideoSource(both)?.kind, 'uploaded');

    const linkOnly = {
      uploadedVideoUrl: '',
      videoLink: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      videoPlatform: 'youtube' as const,
    };
    assert.equal(hasProductVideo(linkOnly), true);
    assert.equal(getProductVideoSource(linkOnly)?.kind, 'link');
    assert.equal(getProductVideoSource(linkOnly)?.platform, 'youtube');
  });

  it('detects whether Cloudinary video upload is enabled', () => {
    assert.equal(isCloudinaryVideoEnabled({ cloudName: '', uploadPreset: '' }), false);
    assert.equal(isCloudinaryVideoEnabled({ cloudName: 'demo', uploadPreset: '' }), false);
    assert.equal(isCloudinaryVideoEnabled({ cloudName: 'demo', uploadPreset: 'unsigned_vid' }), true);
  });
});
