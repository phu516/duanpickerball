import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';

async function component(file) {
  const source = (await readFile(new URL(file, import.meta.url), 'utf8'))
    .replace("from 'lucide-react'", `from '${import.meta.resolve('lucide-react')}'`);
  const result = await transformWithEsbuild(source, file, { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}

test('waiting UI keeps time visible without exposing matchmaking ranges', async () => {
  const Status = await component('./MatchSearchStatus.jsx');
  for (const [searchRange, waitedSeconds, label] of [[100, 0, 'tối đa 100 Elo'], [200, 30, 'tối đa 200 Elo'], [300, 60, 'tối đa 300 Elo'], [null, 120, 'Không giới hạn chênh lệch Elo']]) {
    const html = renderToStaticMarkup(React.createElement(Status, { ticket: { mode: 'SINGLES', searchRange, waitedSeconds } }));
    assert.ok(!html.includes(label));
    assert.ok(!html.includes('phạm vi'));
    assert.ok(html.includes('Đang tìm người chơi phù hợp với bạn.'));
    assert.ok(html.includes(`Đã chờ ${Math.floor(waitedSeconds / 60)} phút ${waitedSeconds % 60} giây`));
  }
});

test('doubles waiting state and old API responses remain readable', async () => {
  const Status = await component('./MatchSearchStatus.jsx');
  const html = renderToStaticMarkup(React.createElement(Status, { ticket: { mode: 'DOUBLES' } }));
  assert.ok(html.includes('Cần đủ 4 người'));
  assert.ok(html.includes('Đã chờ 0 phút 0 giây'));
});

test('proposal shows the actual singles rating gap before accepting', async () => {
  const Teams = await component('./MatchTeams.jsx');
  const members = [{ playerId: 1, fullName: 'Phú', rating: 924, team: 'A' }, { playerId: 2, fullName: 'Vũ', rating: 1026, team: 'B' }];
  const html = renderToStaticMarkup(React.createElement(Teams, { members, playerId: 1, showAcceptance: true }));
  assert.ok(html.includes('Chênh lệch giữa hai người: 102 Elo'));
  assert.ok(html.includes('Chờ xác nhận'));
});

test('doubles proposal distinguishes group spread from average team gap', async () => {
  const Teams = await component('./MatchTeams.jsx');
  const members = [{ playerId: 1, fullName: 'A1', rating: 800, team: 'A' }, { playerId: 2, fullName: 'A2', rating: 1400, team: 'A' }, { playerId: 3, fullName: 'B1', rating: 1000, team: 'B' }, { playerId: 4, fullName: 'B2', rating: 1200, team: 'B' }];
  const html = renderToStaticMarkup(React.createElement(Teams, { members, playerId: 1, showAcceptance: true }));
  assert.ok(html.includes('Nhóm chênh 600 Elo · Hai đội chênh 0 Elo trung bình'));
});
