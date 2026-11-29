import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vite-plus/test';

const cutover = readFileSync(
  new URL('../../migrations/20261129073115_video_multipart/migration.sql', import.meta.url),
  'utf8',
);

it('requires immutable references before retiring the old video queue', () => {
  const db = new DatabaseSync(':memory:');
  const legacy = 'videos/account/set-0.mp4';
  const immutable = 'videos/account/set/0/generation/0000000000001-attempt.mp4';
  try {
    db.exec(`
      create table videos (key text not null);
      create table video_backups (user_id text not null);
      create table video_removals (key text not null);
    `);
    db.prepare('insert into videos values (?)').run(legacy);

    expect(() => db.exec('begin; ' + cutover + 'commit;')).toThrow('video_sweep_singleton');
    db.exec('rollback;');
    expect(db.prepare('select key from videos').get()?.key).toBe(legacy);
    expect(
      db.prepare("select name from sqlite_schema where name = 'video_removals'").get(),
    ).toMatchObject({ name: 'video_removals' });

    db.prepare('update videos set key = ?').run(immutable);
    db.exec('begin; ' + cutover + 'commit;');
    expect(db.prepare('select key from videos').get()?.key).toBe(immutable);
    expect(
      db.prepare("select name from sqlite_schema where name = 'video_removals'").get(),
    ).toBeUndefined();
  } finally {
    db.close();
  }
});
