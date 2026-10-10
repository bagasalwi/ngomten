import { expect, test } from 'bun:test';
import { renderImageSlideHtml, slideEditorialCopy, imageDesignForTemplate, templateRegistry, getBuiltInTemplateDefaults, resolveEditorialStyles, validateEditorialStyleOverrides, formatEditorialText } from '../packages/template-engine/src';

test('slide-specific copy does not use stale title aliases or resurrect a cleared title', () => {
  expect(slideEditorialCopy('textImage', {heading:'New title', title:'Stale title', headline:'Stale headline', body:'Body'})).toEqual({headline:'New title',summary:'Body'});
  expect(slideEditorialCopy('cover', {title:'', headline:'Old title'}).headline).toBe('');
  expect(slideEditorialCopy('quote', {quote:'Quote', note:'Note'})).toEqual({headline:'Quote',summary:'Note'});
  expect(formatEditorialText('First\n**Second** <script>')).toBe('First<br><strong>Second</strong> &lt;script&gt;');
});

test('new carousel templates resolve in the registry, defaults, and renderer', () => {
  for (const design of ['cinema','notes','news-poster'] as const) {
    const id=`tmpl_mokultur_${design.replaceAll("-", "_")}_images`;
    expect(imageDesignForTemplate(id)).toBe(design);
    expect(templateRegistry.get(id)?.dimensions).toEqual({width:1080,height:1350});
    const defaults=getBuiltInTemplateDefaults(id);
    const html=renderImageSlideHtml({design,slideType:'textImage',content:{heading:'Edited heading',title:'STALE',body:'Review'},images:{primary:'/image.png'},style:defaults.editorialStyle as any});
    expect(html).toContain(`data-design="${design}"`);
    expect(html).toContain('Edited heading');
    expect(html).not.toContain('STALE');
  }
});

test('manual title styling is honored across image designs', () => {
  for(const design of ['classic','spotlight','news-new','fact-card','cinema','notes','news-poster','single-image'] as const) {
    const html=renderImageSlideHtml({design,slideType:'cover',content:{title:'Headline',facts:'A: One\nB: Two\nC: Three\nD: Four'},images:{primary:'/image.png'},style:{headline:{fontSize:84,fontWeight:400,lineHeight:1.6,color:'#a32332',textAlign:'right',autoFit:false},mediaFit:'contain'}});
    expect(html).toContain('font-size:7.777777777777778cqw');
    expect(html).toContain('font-weight:400');
    expect(html).toContain('line-height:1.6');
    expect(html).toContain('text-align:right');
    expect(html).toContain('#A32332');
    expect(html).toContain('object-fit:contain');
  }
});

test('media and summary styles are bounded and validated', () => {
  expect(validateEditorialStyleOverrides({summary:{fontSize:26,color:'#142d46'},backgroundColor:'#f2ede3',mediaFit:'contain',mediaRadius:0})).toBeNull();
  for(const value of [{summary:{fontSize:999}},{summary:{color:'red;display:none'}},{mediaFit:'bad'},{mediaRadius:101},{backgroundColor:'url(javascript:)'}]) expect(validateEditorialStyleOverrides(value)).not.toBeNull();
  expect(resolveEditorialStyles({summary:{fontSize:26},mediaRadius:0},'notes').summary.fontSize).toBe(26);
});
