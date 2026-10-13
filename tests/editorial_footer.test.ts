import { expect, test } from 'bun:test';
import { renderImageSlideHtml, resolveEditorialStyles, validateEditorialStyleOverrides } from '../packages/template-engine/src';
import { mokulturImageInput } from './helpers/mokultur-brand';

const designs = ['classic', 'news-new', 'fact-card', 'news-poster', 'cinema', 'notes', 'single-image'] as const;
const render = (design: (typeof designs)[number], style: Record<string, any> = {}) => renderImageSlideHtml({
  design, slideType: 'cover', content: { title: 'Judul', badge: 'Event', source: '© Sumber' }, images: { primary: '/image.png' }, style, ...mokulturImageInput(),
});

test('defaults keep today\'s look: social footer only where it always was', () => {
  for (const design of ['classic', 'news-new', 'fact-card', 'news-poster'] as const) expect(render(design)).toContain('footer-mokultur.png');
  for (const design of ['cinema', 'notes', 'single-image'] as const) expect(render(design)).not.toContain('class="mk-footer"');
});

test('every image design honors each footer type', () => {
  for (const design of designs) {
    expect(render(design, { footerType: 'official-socials' })).toContain('footer-mokultur.png');
    expect(render(design, { footerType: 'logo-single' })).toMatch(/class="mk-footer"[^>]*><img src="\/logos\/logo-mokultur.png"/);
    expect(render(design, { footerType: 'text', footerText: '@mokultur <b>' })).toContain('@mokultur &lt;b&gt;');
    expect(render(design, { footerType: 'custom', customFooterUrl: '/api/storage/branding/footer_1.png' })).toContain('/api/storage/branding/footer_1.png');
    expect(render(design, { footerType: 'none' })).not.toContain('class="mk-footer"');
  }
});

test('footer scale and alignment are applied', () => {
  const html = render('single-image', { footerType: 'official-socials', footerScale: 1.5, footerAlign: 'right' });
  expect(html).toContain('justify-content:flex-end;height:4.5cqw');
});

test('custom footer must be an uploaded branding file', () => {
  expect(validateEditorialStyleOverrides({ footerType: 'custom', customFooterUrl: '/api/storage/branding/footer_1.png', footerScale: 1.2, footerAlign: 'left' })).toBeNull();
  for (const value of [{ customFooterUrl: 'https://evil.example/x.png' }, { customFooterUrl: '/api/storage/branding/../x.png' }, { footerType: 'banner' }, { footerScale: 3 }, { footerText: 'x'.repeat(61) }]) {
    expect(validateEditorialStyleOverrides(value)).not.toBeNull();
  }
  expect(resolveEditorialStyles({ footerType: 'custom', customFooterUrl: 'javascript:alert(1)' }, 'single-image').customFooterUrl).toBe('');
});
