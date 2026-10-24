import { expect, test } from 'bun:test';
import { renderImageSlideHtml, imageDesignForTemplate, templateRegistry, getBuiltInTemplateDefaults, resolveEditorialStyles, validateEditorialStyleOverrides, IMAGE_DESIGNS } from '../packages/template-engine/src';
import { mokulturImageInput } from './helpers/mokultur-brand';

const ID = 'tmpl_mokultur_single_image';
const render = (content: Record<string, any>, style: Record<string, any> = {}) => renderImageSlideHtml({
  design: 'single-image', slideType: 'cover', content, images: { primary: '/image.png' }, ...mokulturImageInput(),
  style: { ...(getBuiltInTemplateDefaults(ID).editorialStyle as any), ...style },
});

test('single image is a 4:5, single-only template with Mokultur dark defaults', () => {
  expect(imageDesignForTemplate(ID)).toBe('single-image');
  expect(templateRegistry.get(ID)?.dimensions).toEqual({ width: 1080, height: 1350 });
  expect(IMAGE_DESIGNS.find(d => d.id === ID)?.allowedModes).toEqual(['single']);
  const defaults = getBuiltInTemplateDefaults(ID);
  expect(defaults.imageMode).toBe('single');
  const style = resolveEditorialStyles(defaults.editorialStyle as any, 'single-image');
  expect(style.backgroundColor).toBe('#13151B');
  expect(style.category.backgroundColor).toBe('#F1FF32');
  expect(style.photoHeight).toBe(58);
});

test('renders logo, badges, headline and an escaped byline', () => {
  const html = render({ badge: 'Event, Anime', title: 'Dari **Mackenyu** ke DC', author: 'Zaki <b>', bylinePrefix: 'Oleh', source: '© DC' });
  expect(html).toContain('data-design="single-image"');
  expect(html).toContain('logo-mokultur.png');
  expect(html).toContain('>Event</span>');
  expect(html).toContain('>Anime</span>');
  expect(html).toContain('<strong>Mackenyu</strong>');
  expect(html).toContain('Oleh <strong>Zaki &lt;b&gt;</strong>');
  expect(html).toContain('© DC');
});

test('byline hides when switched off or empty, and prefix is optional', () => {
  expect(render({ title: 'T', author: 'Zaki', showByline: false })).not.toContain('class="byline"');
  expect(render({ title: 'T', author: '' })).not.toContain('class="byline"');
  expect(render({ title: 'T', author: 'Zaki', bylinePrefix: '' })).toContain('<p class="byline"><strong>Zaki</strong>');
});

test('photo height, gradient and byline style are customizable and validated', () => {
  const html = render({ title: 'T', author: 'Zaki' }, { photoHeight: 50, gradientStrength: 0, byline: { color: '#ff0000', fontSize: 30 } });
  expect(html).toContain('height:62.5cqw');
  expect(html).not.toContain('class="fade"');
  expect(html).toContain('#FF0000');
  expect(validateEditorialStyleOverrides({ photoHeight: 60, gradientStrength: 40, byline: { fontSize: 24 } })).toBeNull();
  for (const value of [{ photoHeight: 90 }, { gradientStrength: -1 }, { byline: { color: 'red' } }]) expect(validateEditorialStyleOverrides(value)).not.toBeNull();
});

test('Inter is embedded so preview and exports match without the network', () => {
  expect(render({ title: 'T' })).toContain("font-family:Inter;font-style:normal;font-weight:100 900");
});

test('source follows the headline and the byline follows the source, with adjustable gaps', () => {
  const html = render({ title: 'Judul', source: '© DC Comics', author: 'Zaki' }, { sourceGap: 32, bylineGap: 108, source: { textAlign: 'center' } });
  const h1 = html.indexOf('<h1>'), source = html.indexOf('class="source"'), byline = html.indexOf('class="byline"');
  expect(h1).toBeLessThan(source);
  expect(source).toBeLessThan(byline);
  expect(html).toContain(`.source{margin:${32 / 10.8}cqw 0 0`);
  expect(html).toContain(`.byline{margin:${108 / 10.8}cqw 0 0`);
  expect(html).toMatch(/\.source\{[^}]*text-align:center/);
});

test('logo can be Mokultur, Ngobrolin or both, beside the category or over the photo', () => {
  const dual = render({ title: 'T', badge: 'Event' }, { logoVariant: 'dual' });
  expect(dual).toContain('logo-mokultur.png');
  expect(dual).toContain('logo-ngobrolin.png');
  expect(dual.indexOf('class="logos"')).toBeGreaterThan(dual.indexOf('<section class="panel">'));
  const top = render({ title: 'T', badge: 'Event' }, { logoVariant: 'ngobrolin', logoPlacement: 'top', logoPosition: 'center' });
  expect(top).not.toContain('logo-mokultur.png');
  expect(top.indexOf('class="top-logos"')).toBeLessThan(top.indexOf('<section class="panel">'));
  expect(top).toMatch(/\.top-logos\{[^}]*justify-content:center/);
  for (const value of [{ sourceGap: 200 }, { bylineGap: -1 }, { logoPlacement: 'side' }, { logoVariant: 'other' }]) expect(validateEditorialStyleOverrides(value)).not.toBeNull();
});

test('logo position never moves the category', () => {
  const html = render({ title: 'T', badge: 'Event' }, { logoPosition: 'center' });
  expect(html).toContain('.brand-row>.logos{flex-basis:100%;justify-content:center}');
  expect(html).toContain('.brand-row .editorial-category-row{width:auto;flex:1 1 0;min-width:0}');
  expect(html).not.toMatch(/\.brand-row\{[^}]*justify-content/);
  expect(render({ title: 'T', badge: 'Event' }, { logoPosition: 'right' })).toContain('.brand-row>.logos{order:1}');
});

test('easy mode starts only from single-capable image templates, with an empty cover', async () => {
  const { EASY_IMAGE_TEMPLATES, easyImageTemplate, easyCoverContent } = await import('../packages/template-engine/src');
  expect(EASY_IMAGE_TEMPLATES.every((t) => t.allowedModes.includes('single'))).toBe(true);
  expect(easyImageTemplate('tmpl_mokultur_single_image')?.design).toBe('single-image');
  expect(easyImageTemplate('tmpl_carousel_mokultur_v1')).toBeUndefined();
  expect(easyImageTemplate('nope')).toBeUndefined();
  expect(easyCoverContent('single-image', 'Zaki')).toMatchObject({ title: '', image: '', author: 'Zaki', bylinePrefix: 'Oleh' });
  expect(easyCoverContent('news-poster', 'Zaki')).not.toHaveProperty('author');
});

test('template defaults keep page styles under editorialStyle, validated like slide styles', async () => {
  const { pickTemplateDefaultConfig, validateTemplateDefaultConfig, resolveTemplateConfig, resolveEditorialStyles, mergeSlideStyle } = await import('../packages/template-engine/src');
  const saved = pickTemplateDefaultConfig({ logoPosition: 'left', editorialStyle: { backgroundColor: '#FFFFFF', headline: { color: '#151515' }, byline: { color: '#000000' }, photoHeight: 50 }, headline: { color: '#ff0000' } });
  expect(saved).not.toHaveProperty('headline');
  expect(saved.editorialStyle).toMatchObject({ backgroundColor: '#FFFFFF', photoHeight: 50 });
  const config = resolveTemplateConfig('tmpl_mokultur_single_image', saved);
  const style = resolveEditorialStyles(mergeSlideStyle(config, {}), 'single-image');
  expect(style.backgroundColor).toBe('#FFFFFF');
  expect(style.headline.color).toBe('#151515');
  expect(style.photoHeight).toBe(50);
  expect(validateTemplateDefaultConfig({ editorialStyle: { headline: { color: 'red;x' } } })).not.toBeNull();
  expect(validateTemplateDefaultConfig({ editorialStyle: { backgroundColor: '#FFFFFF' } })).toBeNull();
});

test('single image takes more pages from the gallery, in its own dark palette', () => {
  const types = Object.keys(templateRegistry.get(ID)?.slideTypes || {});
  expect(types).toEqual(expect.arrayContaining(['cover', 'textImage', 'fullImage', 'twoImage', 'grid4', 'imageCaption', 'quote', 'textOnly', 'closing']));
  const page = (slideType: string, content: Record<string, any>) => renderImageSlideHtml({
    design: 'single-image', slideType, content, images: { primary: '/image.png', secondary: '/two.png' }, ...mokulturImageInput(),
    style: { ...(getBuiltInTemplateDefaults(ID).editorialStyle as any), imageMode: 'single' },
  });
  const two = page('twoImage', { heading: 'Dua **foto**', image: 'a', secondaryImage: 'b' });
  expect(two).toContain('data-design="single-image" data-page="twoImage"');
  expect(two).toContain('background:#13151B');
  expect(two).not.toContain('<svg class="carousel-icon"');
  const full = page('fullImage', { image: 'a', overlay: 'none' });
  expect(full).toContain('/image.png');
  expect(full).not.toContain('data-page="twoImage"');
  // The cover and "Teks + foto" keep the Single Image layout.
  expect(page('textImage', { heading: 'Judul', image: 'a' })).not.toContain('data-page=');
});
