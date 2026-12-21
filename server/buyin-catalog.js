import { catalogScore } from './buyin-ranking.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buyinSources } from './buyin-sources.js';
import { DiscoveryError } from './request-error.js';

const platformKeys = { 抖音: 'douyin', 小红书: 'xiaohongshu', 视频号: 'wechat-channels' };
const catalogPlatforms = Object.keys(platformKeys);

function readCard(payload) {
  return { platform: '抖音', ...JSON.parse(payload) };
}

function identity(card, runId) {
  const platform = platformKeys[card.platform];
  if (card.productId) return platform + ':' + card.productId;
  // Existing Buyin records without an ID keep their original history keys.
  const prefix = platform === 'douyin' ? '' : platform + ':';
  if (card.url) return prefix + 'url:' + card.url;
  if (card.shop) return prefix + 'listing:' + card.title + '|' + card.shop;
  return prefix + 'observation:' + runId + '|' + card.title;
}

export function createBuyinCatalog(directory) {
  let db;
  function database() {
    if (db) return db;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    db = new DatabaseSync(join(directory, 'workbench.sqlite'));
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS capture (
        run TEXT PRIMARY KEY, scope TEXT NOT NULL, query TEXT NOT NULL,
        captured_at TEXT NOT NULL, coverage TEXT NOT NULL, searches TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS capture_query ON capture(query, captured_at DESC);
      CREATE TABLE IF NOT EXISTS observation (
        run TEXT NOT NULL REFERENCES capture(run), product TEXT NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY(run, product)
      );
      CREATE INDEX IF NOT EXISTS observations_by_product ON observation(product);
      CREATE TABLE IF NOT EXISTS strategy (name TEXT PRIMARY KEY, input TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL, state TEXT NOT NULL);
    `);
    if (!db.prepare('PRAGMA table_info(observation)').all().some(col => col.name === 'score')) {
      db.function('initial_score', payload => catalogScore(readCard(payload)));
      db.exec('BEGIN; ALTER TABLE observation ADD COLUMN score INTEGER; UPDATE observation SET score = initial_score(payload); COMMIT;');
    }
    return db;
  }

  return {
    rescore(run, cards, plan) {
      const store = database();
      const update = store.prepare('UPDATE observation SET score = ? WHERE run = ? AND product = ?');
      store.exec('BEGIN');
      try {
        for (const card of cards) update.run(catalogScore(card, plan), run, identity({ platform: '抖音', ...card }, run));
        store.exec('COMMIT');
      } catch (error) {
        store.exec('ROLLBACK');
        throw error;
      }
    },
    capture(result) {
      if (!result?.id || !Array.isArray(result.observations)) return;
      const store = database();
      const query = result.sourceQuery ? JSON.stringify(result.sourceQuery) : '';
      const coverage = result.searches.some(item => item.state === 'failed' || item.hasMore === true || item.hasMore == null && item.scope)
        ? '已读取部分结果' : '本次页面结果';
      store.exec('BEGIN');
      try {
        store.prepare('INSERT INTO capture VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(run) DO NOTHING')
          .run(result.id, result.scope, query, result.finishedAt, coverage, JSON.stringify(result.searches));
        const insert = store.prepare(`INSERT INTO observation (run, product, payload, score) VALUES (?, ?, ?, ?)
          ON CONFLICT(run, product) DO UPDATE SET payload = excluded.payload`);
        const known = new Set();
        for (const observation of result.observations) {
          const platform = catalogPlatforms.includes(observation.platform) ? observation.platform : '抖音';
          const card = { ...observation, platform };
          const key = identity(card, result.id);
          if (known.has(key)) continue;
          known.add(key);
          insert.run(result.id, key, JSON.stringify(card), catalogScore(card, result.strategyPlan));
        }
        store.exec('COMMIT');
      } catch (error) {
        store.exec('ROLLBACK');
        throw error;
      }
    },
    view({ query, product, platform = '', search = '', category = '', day = '', offset = 0 } = {}) {
      const store = database();
      const start = Math.max(0, Math.min(100000, Number.parseInt(offset, 10) || 0));
      if (product) return { history: store.prepare(`SELECT payload, captured_at, scope, coverage
        FROM observation JOIN capture USING (run) WHERE product = ? ORDER BY captured_at DESC, capture.rowid DESC LIMIT 50`)
        .all(product).map(({ payload, ...row }) => ({ ...row, card: readCard(payload) })) };
      const capture = query && store.prepare('SELECT * FROM capture WHERE query = ? ORDER BY captured_at DESC, capture.rowid DESC LIMIT 1').get(query);
      const platformFilter = "(? = '' OR COALESCE(json_extract(payload, '$.platform'), '抖音') = ?)";
      const filters = `${platformFilter}
        AND instr(lower(json_extract(payload, '$.title') || ' ' || COALESCE(json_extract(payload, '$.shop'), '') ||
          ' ' || COALESCE(json_extract(payload, '$.keyword'), '') || ' ' || product), lower(?)) > 0
        AND (? = '' OR json_extract(payload, '$.category') = ? OR json_extract(NULLIF(query, ''), '$.category') = ?)
        AND (? = '' OR date(captured_at, '+8 hours') = ?)`;
      const params = [platform, platform, search.trim(), category, category, category, day, day, start];
      const rows = capture
        ? store.prepare(`SELECT product, payload, score, captured_at, scope FROM observation JOIN capture USING (run)
          WHERE run = ? AND ${filters} ORDER BY score DESC, product LIMIT 61 OFFSET ?`)
          .all(capture.run, ...params)
        : query ? [] : store.prepare(`SELECT product, payload, score, captured_at, scope FROM (
          SELECT product, payload, score, captured_at, scope, row_number() OVER (PARTITION BY product ORDER BY captured_at DESC, capture.rowid DESC) AS newest
          FROM observation JOIN capture USING (run)
          WHERE ${filters}
        ) WHERE newest = 1 ORDER BY score DESC, captured_at DESC, product LIMIT 61 OFFSET ?`).all(...params);
      const maxAge = capture && buyinSources[JSON.parse(capture.query).kind]?.maxAge;
      return {
        platforms: catalogPlatforms,
        items: rows.slice(0, 60).map(({ payload, ...row }) => ({ ...row, card: readCard(payload) })),
        hasMore: rows.length > 60,
        sources: store.prepare(`SELECT query, scope, MAX(captured_at) AS captured_at FROM capture
          WHERE query != '' GROUP BY query ORDER BY captured_at DESC LIMIT 100`).all(),
        capture: capture ? { ...capture, stale: Date.now() - Date.parse(capture.captured_at) > maxAge, searches: JSON.parse(capture.searches) } : null,
        strategies: store.prepare('SELECT * FROM strategy ORDER BY name').all()
          .map(row => ({ name: row.name, input: JSON.parse(row.input) }))
      };
    },
    latest(query) {
      const store = database();
      const row = store.prepare('SELECT * FROM capture WHERE query = ? ORDER BY captured_at DESC, rowid DESC LIMIT 1').get(query);
      if (!row) return null;
      return { ...row, searches: JSON.parse(row.searches),
        cards: store.prepare('SELECT payload FROM observation WHERE run = ? ORDER BY rowid').all(row.run)
          .map(item => JSON.parse(item.payload)) };
    },
    changeStrategy(previous, name) {
      const store = database();
      const result = name ? store.prepare('UPDATE OR IGNORE strategy SET name = ? WHERE name = ?').run(name, previous)
        : store.prepare('DELETE FROM strategy WHERE name = ?').run(previous);
      if (!result.changes) throw new DiscoveryError(409, '策略不存在或名称已使用。');
      return { changed: true };
    },
    saveStrategy(name, input) {
      const result = database().prepare('INSERT OR IGNORE INTO strategy VALUES (?, ?)').run(name, JSON.stringify(input));
      if (!result.changes) throw new DiscoveryError(409, '已有同名策略，请换一个名称。');
    },
    workspace() {
      const row = database().prepare('SELECT revision, state FROM workspace WHERE id = 1').get();
      return row ? { revision: row.revision, state: JSON.parse(row.state) } : { revision: 0, state: null };
    },
    saveWorkspace({ revision, state } = {}) {
      if (!Number.isSafeInteger(revision) || !state ||
          !['products', 'tasks', 'references'].every(key => Array.isArray(state[key]))) {
        throw new DiscoveryError(400, '选品工作区数据格式不正确。');
      }
      const store = database();
      const data = JSON.stringify(state);
      const result = revision === 0 ? store.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 1, ?)').run(data) :
        store.prepare('UPDATE workspace SET revision = revision + 1, state = ? WHERE id = 1 AND revision = ?').run(data, revision);
      if (!result.changes) throw new DiscoveryError(409, '另一个页面已更新工作区，请重新打开工作台。');
      return { revision: revision + 1 };
    },
    close() { db?.close(); db = undefined; }
  };
}
