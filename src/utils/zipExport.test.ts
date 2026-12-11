import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipBytes, crc32, inspectZipEntries } from './zipExport';
import { generateAsmAndroidProjectFiles } from '../data/asmProjectGenerator';
import { DEFAULT_FERRITE_ASM_CONFIG } from '../types/ferriteStudio';

test('crc32 matches standard IEEE 802.3 check vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('buildZipBytes exports all Ferrite ASM Android files at archive root with zero wrapper folder', () => {
  const files = generateAsmAndroidProjectFiles(DEFAULT_FERRITE_ASM_CONFIG);
  const zipBytes = buildZipBytes(files);
  const entries = inspectZipEntries(zipBytes);
  const paths = entries.map((e) => e.path);

  assert.equal(entries.length, Object.keys(files).length);
  assert.ok(paths.includes('settings.gradle.kts'), 'settings.gradle.kts must be at archive root');
  assert.ok(paths.includes('build.gradle.kts'), 'root build.gradle.kts must be at archive root');
  assert.ok(
    paths.includes('.github/workflows/build-apk.yml'),
    'GitHub workflow must be at archive root',
  );
  assert.ok(
    !paths.some((p) => p.includes('gradle-wrapper.jar')),
    'gradle-wrapper.jar must never be bundled',
  );
  assert.ok(
    !paths.some((p) => p.startsWith('ferrite-asm-project/')),
    'Archive must not have an outer wrapper directory',
  );
});
