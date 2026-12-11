import type {
  AsmConfigValidationError,
  FerriteAsmConfig,
  FileCategory,
  GeneratedFileMeta,
} from '../types/ferriteStudio';
import { generateAsmBuildAndManifestFiles } from './asmGenerators/asmBuildAndManifestGenerator';
import { generateAsmRuntimeFiles } from './asmGenerators/asmRuntimeGenerator';
import { generateAsmUiFiles } from './asmGenerators/asmUiGenerator';

export function validateAsmProjectConfig(config: FerriteAsmConfig): AsmConfigValidationError[] {
  const errors: AsmConfigValidationError[] = [];

  const trimmedName = config.appName.trim();
  if (!trimmedName || trimmedName.length > 48) {
    errors.push({
      field: 'appName',
      message: 'App name must be between 1 and 48 characters.',
    });
  }

  const pkgPattern = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/;
  if (!pkgPattern.test(config.packageId.trim())) {
    errors.push({
      field: 'packageId',
      message:
        'Package ID must be reverse-DNS with at least 3 lowercase segments (e.g. dev.ferrite.asm).',
    });
  }

  const semverPattern = /^\d+\.\d+\.\d+([-.][0-9A-Za-z]+)?$/;
  if (!semverPattern.test(config.versionName.trim())) {
    errors.push({
      field: 'versionName',
      message: 'Version name must follow semantic versioning (e.g. 1.0.0).',
    });
  }

  if (!Number.isInteger(config.versionCode) || config.versionCode < 1 || config.versionCode > 999999) {
    errors.push({
      field: 'versionCode',
      message: 'Version code must be an integer >= 1.',
    });
  }

  if (!Number.isInteger(config.contextWindow) || config.contextWindow < 512 || config.contextWindow > 4096) {
    errors.push({
      field: 'contextWindow',
      message: 'Context window must be between 512 and 4096 tokens.',
    });
  }

  if (!Number.isInteger(config.ramCeilingMb) || config.ramCeilingMb < 512 || config.ramCeilingMb > 6144) {
    errors.push({
      field: 'ramCeilingMb',
      message: 'RAM ceiling must be between 512 and 6144 MB.',
    });
  }

  if (!Number.isInteger(config.threadCount) || config.threadCount < 1 || config.threadCount > 8) {
    errors.push({
      field: 'threadCount',
      message: 'Thread count must be between 1 and 8.',
    });
  }

  return errors;
}

export function generateAsmAndroidProjectFiles(config: FerriteAsmConfig): Record<string, string> {
  return {
    ...generateAsmBuildAndManifestFiles(config),
    ...generateAsmRuntimeFiles(config),
    ...generateAsmUiFiles(config),
  };
}

function inferCategory(path: string): Exclude<FileCategory, 'all'> {
  if (
    path.startsWith('.github/') ||
    path.endsWith('.gradle.kts') ||
    path.endsWith('.properties') ||
    path.endsWith('.pro')
  ) {
    return 'gradle';
  }
  if (path.endsWith('AndroidManifest.xml') || path.includes('/res/')) {
    return 'manifest';
  }
  if (path.includes('/cpp/')) {
    return 'native';
  }
  if (path.includes('/presentation/') || path.endsWith('/MainActivity.kt')) {
    return 'compose';
  }
  return 'engines';
}

function inferLanguage(path: string): GeneratedFileMeta['language'] {
  if (path.endsWith('.kt')) return 'kotlin';
  if (path.endsWith('.cpp') || path.endsWith('.h')) return 'cpp';
  if (path.endsWith('.S') || path.endsWith('.s')) return 'asm';
  if (path.endsWith('CMakeLists.txt')) return 'cmake';
  if (path.endsWith('.xml')) return 'xml';
  if (path.endsWith('.yml') || path.endsWith('.yaml')) return 'yaml';
  if (path.endsWith('.gradle.kts')) return 'gradle';
  if (path.endsWith('.properties')) return 'properties';
  return 'proguard';
}

export function getGeneratedAsmFilesMeta(config: FerriteAsmConfig): GeneratedFileMeta[] {
  const fileMap = generateAsmAndroidProjectFiles(config);
  const encoder = new TextEncoder();

  return Object.entries(fileMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, content]) => ({
      path,
      content,
      category: inferCategory(path),
      language: inferLanguage(path),
      bytes: encoder.encode(content).length,
      lines: content.split('\n').length,
    }));
}
