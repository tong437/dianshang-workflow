import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCandidateRows, mergeCandidates, filterCandidates, makeEditorialDraft, noteMarkdown } from '../dist/reference-intake.js';
import { referenceSnapshot, pilotScenes } from '../dist/pilot.js';
import { createWorkbenchServer } from '../server/index.js';

const headers = ['来源', '平台', '作品ID', '描述', '作者', '媒体类型', '发布时间', '点赞数', '平台评论数', '作品链接'];
const id = '1234500000000000003';
const dy = 'https://www.douyin.com/video/' + id;
const note = 'https://www.xiaohongshu.com/explore/66ee11111111111111111111';
const row = ['维达 悬挂抽纸', 'douyin', id, '同系列候选', '作者 A', 'video', new Date('2026-12-01T14:00:00Z'), 75, 0, dy];

test('workbook rows preserve source fields and reject missing, unsafe or inconsistent work IDs', () => {
  const parsed = parseCandidateRows([['说明'], headers, row, [...row.slice(0, 9), 'https://wrong.test/video/' + id],
    [row[0], row[1], '123', ...row.slice(3)], ['', 'xhs', '', '笔记', '', 'images', '', '', '', note + '?xsec_token=a%2Bb&track=123']]);
  assert.deepEqual([parsed.read, parsed.invalid], [4, 2]);
  assert.equal(parsed.items[0].workId, id);
  assert.deepEqual(parsed.items[0].counts, { likes: 75, comments: 0 });
  assert.equal(parsed.items[0].publishedAt, Date.parse('2026-12-01T14:00:00+08:00') / 1000);
  assert.equal(parsed.items[0].relation, undefined);
  assert.equal(parsed.items[1].url, note + '?xsec_token=a%2Bb');
  assert.deepEqual(parsed.items[1].counts, {});
  assert.throws(() => parseCandidateRows([['不相关']]), /两列/);
});

test('duplicate candidates retain multiple keywords and keep stable platform identity', () => {
  const [base, overlap] = parseCandidateRows([headers, row, ['单手取纸', ...row.slice(1)]]).items;
  const batch = mergeCandidates([], [base, overlap], 1);
  assert.deepEqual([batch.added, batch.merged, batch.overflow], [1, 1, 0]);
  assert.deepEqual(batch.items[0].keywords, ['维达 悬挂抽纸', '单手取纸']);
  const old = { ...base, workId: '2', publishedAt: 1 };
  const now = Date.parse('2026-12-08T23:00:00+08:00');
  assert.deepEqual(filterCandidates([...batch.items, old], { keyword: '维达 单手', period: 'month', type: 'video' }, now), batch.items);
});

test('briefs separate reference observations, scene sources and product facts', () => {
  const ref = referenceSnapshot([{ selected: true, purpose: 'demo', title: '案例', url: dy, notes: '连续演示抽取' }]);
  const video = makeEditorialDraft({ platform: '抖音', name: '挂抽' }, ref);
  assert.match(video.outline, /结构观察.*连续演示/);
  assert.doesNotMatch(video.facts, /连续演示/);
  assert.match(pilotScenes(video, 'A')[1].basis, /待拍/);
  assert.deepEqual(pilotScenes(video, 'A').slice(1), pilotScenes(video, 'B').slice(1));
  const draft = makeEditorialDraft({ platform: '小红书', name: 'Color Flora 白茸云领' }, ref);
  assert.match(draft.page3Text, /厚内搭/);
  assert.match(noteMarkdown(draft, ref), /第 5 页[\s\S]+结构参考[\s\S]+连续演示/);
});

test('intake endpoint validates requests without persisting workspace', async t => {
  let writes = 0;
  const server = createWorkbenchServer({ buyin: { close: async () => {}, saveWorkspace() { writes++; } } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/references/import';
  let response = await fetch(endpoint, { method: 'POST', body: 'fake' });
  assert.equal(response.status, 415);
  response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: 'fake' });
  assert.equal(response.status, 400);
  assert.equal(writes, 0);
});
