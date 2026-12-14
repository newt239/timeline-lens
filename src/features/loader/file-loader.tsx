import { useEffect, useRef, useState } from "react";

import { Alert, Button, Card, Disclosure, Label, ProgressBar } from "@heroui/react";
import { FlaskIcon, UploadSimpleIcon } from "@phosphor-icons/react";

import { loadTimelineFiles } from "#/features/loader/load-files";
import { createSampleTimeline } from "#/features/loader/sample";
import { prepareDataset } from "#/lib/timeline/dataset";
import { createTimelineExtractor } from "#/lib/timeline/parse";

import type { LoadProgress } from "#/features/loader/read-files";
import type { PreparedDataset } from "#/lib/timeline/dataset";

type LoadedDataset = { kind: "stored" } | { kind: "unsaved" | "sample"; dataset: PreparedDataset };

type Props = {
  onLoad: (loaded: LoadedDataset) => void;
};

const PHASE_LABELS: Record<LoadProgress["phase"], string> = {
  parse: "集計中",
  read: "読み込み中",
  save: "端末に保存中",
};

const preventUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

export const FileLoader = ({ onLoad }: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [progress, setProgress] = useState<LoadProgress>();
  const [isDragging, setIsDragging] = useState(false);

  const isLoading = progress !== undefined;
  useEffect(() => {
    if (!isLoading) {
      return;
    }
    window.addEventListener("beforeunload", preventUnload);
    return () => {
      window.removeEventListener("beforeunload", preventUnload);
    };
  }, [isLoading]);

  const loadFiles = async (files: File[]) => {
    if (progress) {
      return;
    }
    if (files.length === 0) {
      setError(
        "ファイルを受け取れませんでした。クラウド上のファイルは、いったん端末に保存してから選び直してください。",
      );
      return;
    }
    setError(undefined);
    setProgress({
      fileCount: files.length,
      fileIndex: 0,
      loadedBytes: 0,
      phase: "read",
      totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    });
    try {
      const result = await loadTimelineFiles(files, setProgress);
      if (result.entryCount === 0) {
        setError("滞在・移動の記録が見つかりませんでした。");
        setProgress(undefined);
        return;
      }
      onLoad(result.unsaved ? { dataset: result.unsaved, kind: "unsaved" } : { kind: "stored" });
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : String(error_));
      setProgress(undefined);
    }
  };

  const progressLabel =
    progress &&
    `${PHASE_LABELS[progress.phase]}${progress.fileCount > 1 ? ` (${progress.fileIndex + 1}/${progress.fileCount})` : ""}`;

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 py-12 sm:py-20">
      <h1 className="sr-only">ファイルを読み込む</h1>

      <Card
        className={`border-2 border-dashed transition-colors ${isDragging ? "border-accent bg-accent-soft" : "border-default"}`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => {
          setIsDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          void loadFiles([...event.dataTransfer.files]);
        }}
      >
        <Card.Content className="flex min-h-[40dvh] flex-col items-center justify-center gap-6 py-16 sm:py-24">
          {progress ? (
            <ProgressBar
              aria-label={progressLabel}
              className="w-full"
              isIndeterminate={progress.phase === "parse"}
              value={
                progress.totalBytes > 0
                  ? Math.round((progress.loadedBytes / progress.totalBytes) * 100)
                  : 0
              }
            >
              <Label className="font-bold">{progressLabel}</Label>
              {progress.phase === "read" && <ProgressBar.Output />}
              <ProgressBar.Track>
                <ProgressBar.Fill />
              </ProgressBar.Track>
            </ProgressBar>
          ) : (
            <>
              <UploadSimpleIcon aria-hidden className="size-16 text-accent" weight="bold" />
              <Button
                size="lg"
                onPress={() => {
                  inputRef.current?.click();
                }}
              >
                JSON ファイルを選ぶ
              </Button>
            </>
          )}
          <input
            ref={inputRef}
            aria-label="タイムラインの JSON ファイル"
            className="hidden"
            type="file"
            multiple
            onChange={(event) => {
              const input = event.currentTarget;
              void loadFiles([...(input.files ?? [])]).finally(() => {
                input.value = "";
              });
            }}
          />
        </Card.Content>
      </Card>

      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error}</Alert.Title>
          </Alert.Content>
        </Alert>
      )}

      <Disclosure className="flex w-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Disclosure.Heading>
            <Button slot="trigger" variant="ghost" size="sm">
              対応しているファイル
              <Disclosure.Indicator />
            </Button>
          </Disclosure.Heading>
          <Button
            variant="ghost"
            isDisabled={progress !== undefined}
            onPress={() => {
              const extractor = createTimelineExtractor();
              extractor.write(JSON.stringify(createSampleTimeline()));
              onLoad({ dataset: prepareDataset(extractor.end()), kind: "sample" });
            }}
          >
            <FlaskIcon aria-hidden weight="bold" />
            サンプルで試す
          </Button>
        </div>
        <Disclosure.Content>
          <Disclosure.Body>
            <ul className="list-disc space-y-1 pt-2 pl-5 text-sm">
              <li>Android のタイムライン設定から書き出した Timeline.json</li>
              <li>iOS の Google マップから書き出した JSON</li>
              <li>Google Takeout の Semantic Location History (複数選択可)</li>
            </ul>
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </section>
  );
};
