import test from 'node:test';
import assert from 'node:assert/strict';
import { isPaperPilot, paperDraft, paperReferences, pilotScenes, pilotMarkdown, isSameProductVideoSample, parseReferenceCounts, referenceSnapshot } from '../dist/pilot.js';

test('paper pilot references are attributed, distinct and do not claim verified metrics or SKU', () => {
  assert.ok(isPaperPilot({ platform: '抖音', name: '维达线条小狗超韧plus悬挂抽纸' }));
  assert.equal(isPaperPilot({ platform: '小红书', name: '维达线条小狗悬挂抽纸' }), false);
  assert.equal(isPaperPilot({ platform: '抖音', name: '其他品牌抽纸' }), false);
  assert.equal(new Set(paperReferences.map(r => r.url)).size, 3);
  assert.ok(paperReferences.every(r => r.relation !== 'same' && !r.counts && !r.selected));
});

test('the opening variant changes only the first beat and exports an attributed editable brief', () => {
  const a = pilotScenes(paperDraft);
  const b = pilotScenes(paperDraft, 'B');
  assert.deepEqual(a.map(({ start, end }) => [start, end]), [[0, 3], [3, 9], [9, 15]]);
  assert.notEqual(a[0].text, b[0].text);
  assert.deepEqual(a.slice(1), b.slice(1));
  const refs = paperReferences.map((r, i) => ({ ...r, selected: i === 0, id: String(i) }));
  const snapshot = referenceSnapshot(refs);
  refs[0].notes = 'later edit';
  const markdown = pilotMarkdown(paperDraft, 'B', snapshot);
  assert.ok(markdown.includes(paperReferences[0].url));
  assert.ok(!markdown.includes(paperReferences[1].url));
  assert.ok(!markdown.includes('later edit'));
  assert.ok(markdown.includes('当前开头 B'));
});

test('only same-SKU Douyin video metrics with a source qualify for ranking', () => {
  const task = { id: 'paper' };
  const counts = parseReferenceCounts(new URLSearchParams({ views: '120', likes: '0', shares: '' }));
  assert.deepEqual(counts, { views: 120, likes: 0 });
  const sample = { platform: '抖音', counts, taskId: task.id, relation: 'same', metricsSource: '作品页，12-08' };
  assert.ok(isSameProductVideoSample(sample, task));
  for (const override of [{ relation: 'category' }, { contentType: 'image' }, { platform: '小红书' }, { metricsSource: '' }, { taskId: 'another' }, { counts: { likes: 52 } }]) {
    assert.ok(!isSameProductVideoSample({ ...sample, ...override }, task));
  }
  assert.throws(() => parseReferenceCounts(new URLSearchParams({ views: '1.2' })));
});
