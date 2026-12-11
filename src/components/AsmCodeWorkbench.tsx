import { useMemo, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import type {
  AsmConfigValidationError,
  FerriteAsmConfig,
  FileCategory,
  GeneratedFileMeta,
} from '../types/ferriteStudio';
import { copyTextSafely } from '../utils/clipboard';

interface AsmCodeWorkbenchProps {
  config: FerriteAsmConfig;
  validationErrors: AsmConfigValidationError[];
  files: GeneratedFileMeta[];
  onChangeConfig: (patch: Partial<FerriteAsmConfig>) => void;
}

const CATEGORY_TABS: Array<{ id: FileCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'gradle', label: 'Gradle & CI' },
  { id: 'manifest', label: 'Manifest & Res' },
  { id: 'native', label: 'ARM64 ASM / C++' },
  { id: 'engines', label: 'Engine & Room' },
  { id: 'compose', label: 'Compose UI' },
];

export function AsmCodeWorkbench({
  config,
  validationErrors,
  files,
  onChangeConfig,
}: AsmCodeWorkbenchProps) {
  const [category, setCategory] = useState<FileCategory>('all');
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>('app/src/main/cpp/llm_asm_arm64_neon.S');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((file) => {
      if (category !== 'all' && file.category !== category) return false;
      if (q && !file.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [files, category, query]);

  const activeFile = useMemo(() => {
    return (
      filteredFiles.find((f) => f.path === selectedPath) ??
      files.find((f) => f.path === selectedPath) ??
      filteredFiles[0] ??
      files[0]
    );
  }, [filteredFiles, files, selectedPath]);

  const totalKb = useMemo(() => {
    const sum = files.reduce((acc, f) => acc + f.bytes, 0);
    return (sum / 1024).toFixed(1);
  }, [files]);

  const errorFor = (field: keyof FerriteAsmConfig) =>
    validationErrors.find((e) => e.field === field)?.message;

  const handleCopyFile = async () => {
    if (!activeFile) return;
    await copyTextSafely(activeFile.content);
    setCopiedPath(activeFile.path);
    window.setTimeout(() => setCopiedPath(null), 1600);
  };

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-[300px_300px_1fr]">
      {/* Column 1: Ferrite ASM Configuration */}
      <aside className="flex flex-col gap-5 rounded-xl border border-[#1E1E2B] bg-[#0A0A0F] p-5">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#F4F4F8]">
            Ferrite ASM Configuration
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#9494A8]">
            Standalone ARM64 NEON assembly APK (~6 MB). Updates package paths, JNI symbols, and
            CMake targets live.
          </p>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="asm-wb-app-name"
              className="mb-1.5 block text-xs font-medium text-[#D4D4E4]"
            >
              App Name
            </label>
            <input
              id="asm-wb-app-name"
              type="text"
              value={config.appName}
              onChange={(e) => onChangeConfig({ appName: e.target.value })}
              className="w-full rounded-lg border border-[#1E1E2B] bg-black px-3 py-2 text-xs text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
            />
            {errorFor('appName') && (
              <p className="mt-1 text-[11px] text-[#EF4444]">{errorFor('appName')}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="asm-wb-pkg-id"
              className="mb-1.5 block text-xs font-medium text-[#D4D4E4]"
            >
              Package ID
            </label>
            <input
              id="asm-wb-pkg-id"
              type="text"
              value={config.packageId}
              onChange={(e) => onChangeConfig({ packageId: e.target.value.trim() })}
              className="w-full rounded-lg border border-[#1E1E2B] bg-black px-3 py-2 font-mono text-xs text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
            />
            {errorFor('packageId') && (
              <p className="mt-1 text-[11px] text-[#EF4444]">{errorFor('packageId')}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="asm-wb-ver-name"
                className="mb-1.5 block text-xs font-medium text-[#D4D4E4]"
              >
                Version Name
              </label>
              <input
                id="asm-wb-ver-name"
                type="text"
                value={config.versionName}
                onChange={(e) => onChangeConfig({ versionName: e.target.value.trim() })}
                className="w-full rounded-lg border border-[#1E1E2B] bg-black px-3 py-2 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
              />
              {errorFor('versionName') && (
                <p className="mt-1 text-[11px] text-[#EF4444]">{errorFor('versionName')}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="asm-wb-ver-code"
                className="mb-1.5 block text-xs font-medium text-[#D4D4E4]"
              >
                Version Code
              </label>
              <input
                id="asm-wb-ver-code"
                type="number"
                min={1}
                value={config.versionCode}
                onChange={(e) =>
                  onChangeConfig({ versionCode: Number.parseInt(e.target.value || '1', 10) })
                }
                className="w-full rounded-lg border border-[#1E1E2B] bg-black px-3 py-2 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
              />
              {errorFor('versionCode') && (
                <p className="mt-1 text-[11px] text-[#EF4444]">{errorFor('versionCode')}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="asm-wb-ctx"
                className="mb-1.5 block text-[11px] font-medium text-[#D4D4E4]"
              >
                n_ctx
              </label>
              <input
                id="asm-wb-ctx"
                type="number"
                min={512}
                max={4096}
                step={256}
                value={config.contextWindow}
                onChange={(e) =>
                  onChangeConfig({
                    contextWindow: Number.parseInt(e.target.value || '1536', 10),
                  })
                }
                className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-2 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="asm-wb-ram"
                className="mb-1.5 block text-[11px] font-medium text-[#D4D4E4]"
              >
                RAM MB
              </label>
              <input
                id="asm-wb-ram"
                type="number"
                min={512}
                max={6144}
                step={50}
                value={config.ramCeilingMb}
                onChange={(e) =>
                  onChangeConfig({
                    ramCeilingMb: Number.parseInt(e.target.value || '1200', 10),
                  })
                }
                className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-2 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="asm-wb-threads"
                className="mb-1.5 block text-[11px] font-medium text-[#D4D4E4]"
              >
                Threads
              </label>
              <input
                id="asm-wb-threads"
                type="number"
                min={1}
                max={8}
                value={config.threadCount}
                onChange={(e) =>
                  onChangeConfig({
                    threadCount: Number.parseInt(e.target.value || '4', 10),
                  })
                }
                className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-2 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
              />
            </div>
          </div>

          {(errorFor('contextWindow') || errorFor('ramCeilingMb') || errorFor('threadCount')) && (
            <p className="text-[11px] text-[#EF4444]">
              {errorFor('contextWindow') || errorFor('ramCeilingMb') || errorFor('threadCount')}
            </p>
          )}
        </div>

        <div className="mt-auto border-t border-[#1E1E2B] pt-4 font-mono text-[11px] tabular-nums text-[#9494A8]">
          {files.length} ultra-lean files · {totalKb} KB · Zero external AI SDKs
        </div>
      </aside>

      {/* Column 2: File Explorer */}
      <section className="flex h-[720px] flex-col overflow-hidden rounded-xl border border-[#1E1E2B] bg-[#0A0A0F]">
        <div className="space-y-2.5 border-b border-[#1E1E2B] p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#68687D]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter ASM project files..."
              className="w-full rounded-lg border border-[#1E1E2B] bg-black py-1.5 pr-3 pl-8 text-xs text-[#F4F4F8] placeholder-[#68687D] focus:border-[#818CF8] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1A1A2C] text-[#818CF8]'
                      : 'text-[#9494A8] hover:text-[#F4F4F8]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {filteredFiles.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#9494A8]">
              No generated files match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filteredFiles.map((file) => {
                const selected = activeFile?.path === file.path;
                const fileName = file.path.split('/').pop() ?? file.path;
                const dirPath = file.path.includes('/')
                  ? file.path.slice(0, file.path.lastIndexOf('/'))
                  : 'root';
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? 'bg-[#141424] text-[#F4F4F8]'
                          : 'text-[#B4B4C8] hover:bg-[#10101A]'
                      }`}
                    >
                      <div className="truncate font-mono text-xs font-medium">{fileName}</div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[#76768C]">
                        <span className="truncate">{dirPath}</span>
                        <span className="font-mono tabular-nums shrink-0">{file.lines}L</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Column 3: Live Source Code Viewer */}
      <section className="flex h-[720px] flex-col overflow-hidden rounded-xl border border-[#1E1E2B] bg-[#06060A]">
        {activeFile && (
          <>
            <div className="flex items-center justify-between gap-4 border-b border-[#1E1E2B] bg-[#0A0A0F] px-4 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-medium text-[#F4F4F8]">
                  {activeFile.path}
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#9494A8]">
                  {activeFile.language} · {activeFile.lines} lines ·{' '}
                  {(activeFile.bytes / 1024).toFixed(2)} KB
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyFile()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E1E2B] bg-black px-3 py-1.5 text-xs font-medium text-[#D4D4E4] hover:border-[#818CF8] hover:text-white whitespace-nowrap shrink-0"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Source</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4">
              <pre className="font-mono text-[12px] leading-[1.6] text-[#DCDCE8]">
                <code>
                  {activeFile.content.split('\n').map((line, index) => (
                    <div key={index} className="table-row">
                      <span className="table-cell select-none pr-4 text-right text-[11px] tabular-nums text-[#4E4E63]">
                        {index + 1}
                      </span>
                      <span className="table-cell whitespace-pre">{line}</span>
                    </div>
                  ))}
                </code>
              </pre>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
