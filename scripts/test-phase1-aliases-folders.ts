import assert from 'node:assert/strict';
import {
  addCustomSongAlias,
  buildSongAliasSearchText,
  getCustomAliasesForSong,
  kanaToRomaji,
  removeCustomSongAlias,
  replaceAllCustomSongAliases,
} from '../src/utils/songAliases.js';
import {
  createSongFolder,
  DEFAULT_GRIND_FOLDER_ID,
  deleteSongFolder,
  getAllSongFolders,
  isChartInFolder,
  isChartInGrindQueue,
  renameSongFolder,
  replaceAllSongFolders,
  toggleChartInFolder,
  toggleGrindQueueChart,
} from '../src/utils/grindQueue.js';
import {
  applyLocalBackup,
  buildLocalBackup,
  parseLocalBackupText,
} from '../src/utils/localBackup.js';

// 1. Kana -> Romaji conversion
assert.equal(kanaToRomaji('おしゃま'), 'oshama');
assert.equal(kanaToRomaji('キャット'), 'kyatto');
assert.equal(kanaToRomaji('しゃしん'), 'shashin');
assert.equal(kanaToRomaji('ゴーストルール'), 'gosutoruru');
assert.equal(kanaToRomaji('ティアラ'), 'tiara');
assert.equal(kanaToRomaji('Latent Kingdom'), '', 'Pure ASCII should not produce redundant romaji');

// 2. Curated + Kana + Custom alias search text
const ghostHay = buildSongAliasSearchText('ゴーストルール', 'DECO*27');
assert.ok(ghostHay.includes('ghost rule'), 'Curated English alias missing for Ghost Rule');
assert.ok(ghostHay.includes('gosutoruru'), 'Kana romaji missing for Ghost Rule');

const senbonHay = buildSongAliasSearchText('千本桜');
assert.ok(senbonHay.includes('senbonzakura'), 'Curated Kanji alias missing for Senbonzakura');

const mahouHay = buildSongAliasSearchText('魔法仕掛けのファンタジア');
assert.ok(mahouHay.includes('mahoujikake') && mahouHay.includes('fantasia'));

replaceAllCustomSongAliases({});
addCustomSongAlias('Latent Kingdom', 'laur boss');
assert.deepEqual(getCustomAliasesForSong('Latent Kingdom'), ['laur boss']);
assert.ok(buildSongAliasSearchText('Latent Kingdom').includes('laur boss'));
removeCustomSongAlias('Latent Kingdom', 'laur boss');
assert.deepEqual(getCustomAliasesForSong('Latent Kingdom'), []);

// 3. Custom Song Folders & Grind Queue compatibility
replaceAllSongFolders([]);
const chartA = { title: 'Latent Kingdom', difficulty: 'Master' as const, chartType: 'DX' as const };
const chartB = { title: 'ZEUS', difficulty: 'Expert' as const, chartType: 'DX' as const };

assert.equal(toggleGrindQueueChart(chartA), true);
assert.equal(isChartInGrindQueue(chartA), true);
assert.equal(isChartInFolder(DEFAULT_GRIND_FOLDER_ID, chartA), true);
assert.equal(deleteSongFolder(DEFAULT_GRIND_FOLDER_ID), false, 'Default Grind folder cannot be deleted');

const warmup = createSongFolder('Warmup');
assert.ok(warmup && warmup.name === 'Warmup');
assert.equal(toggleChartInFolder(warmup!.id, chartB), true);
assert.equal(isChartInFolder(warmup!.id, chartB), true);
assert.equal(renameSongFolder(warmup!.id, 'Warmup Set'), true);
assert.equal(getAllSongFolders().find((f) => f.id === warmup!.id)?.name, 'Warmup Set');

// 4. Local Backup round-trip (folders + aliases + legacy v1 compatibility)
addCustomSongAlias('魔法仕掛けのファンタジア', 'fantasia boss');
const backupJson = JSON.stringify(buildLocalBackup({ mode: 'dark', seedId: 'sky' }));
const parsed = parseLocalBackupText(backupJson);
assert.ok(parsed.backup.songFolders && parsed.backup.songFolders.length === 2);
assert.deepEqual(parsed.backup.songAliases?.['魔法仕掛けのファンタジア'], ['fantasia boss']);

replaceAllSongFolders([]);
replaceAllCustomSongAliases({});
applyLocalBackup(parsed.backup, 'replace');
assert.equal(isChartInGrindQueue(chartA), true);
assert.equal(getAllSongFolders().some((f) => f.name === 'Warmup Set' && f.charts.length === 1), true);
assert.deepEqual(getCustomAliasesForSong('魔法仕掛けのファンタジア'), ['fantasia boss']);

// Delete custom folder cleanly
const restoredWarmup = getAllSongFolders().find((f) => f.name === 'Warmup Set');
assert.ok(restoredWarmup);
assert.equal(deleteSongFolder(restoredWarmup!.id), true);

console.log('All Phase 1 Romaji/Alias search, Song Folders & Backup assertions passed!');
