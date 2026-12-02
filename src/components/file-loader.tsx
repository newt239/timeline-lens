import { useId, useRef, useState } from "react";

import { Alert, Button, Card, Disclosure, Label, ProgressBar } from "@heroui/react";
import { FlaskIcon, LockSimpleIcon, UploadSimpleIcon } from "@phosphor-icons/react";

import { loadTimelineFiles } from "#/lib/timeline/load-files";
import { parseTimeline } from "#/lib/timeline/parse";
import { createSampleTimeline } from "#/lib/timeline/sample";

import type { LoadProgress } from "#/lib/timeline/load-messages";
import type { TimelineEntry } from "#/lib/timeline/types";

type Props = {
  onLoad: (entries: TimelineEntry[]) => void;
};

const NO_FILE_MESSAGE =
  "ファイルを受け取れませんでした。クラウド上のファイルは、いったん端末に保存してから選び直してください。";

const progressLabel = (progress: LoadProgress) => {
  const suffix = progress.fileCount > 1 ? ` (${progress.fileIndex + 1}/${progress.fileCount})` : "";
  return progress.phase === "read" ? `読み込み中${suffix}` : `集計中${suffix}`;
};

export const FileLoader = ({ onLoad }: Props) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [progress, setProgress] = useState<LoadProgress>();
  const [isDragging, setIsDragging] = useState(false);

  const loadFiles = async (files: File[]) => {
    if (progress) {
      return;
    }
    if (files.length === 0) {
      setError(NO_FILE_MESSAGE);
      return;
    }
    setError(undefined);
    setProgress({
      fileCount: files.length,
      fileIndex: 0,
      fileName: files[0]?.name ?? "",
      loadedBytes: 0,
      phase: "read",
      totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    });
    try {
      const { entries } = await loadTimelineFiles(files, setProgress);
      if (entries.length === 0) {
        setError("滞在・移動の記録が見つかりませんでした。");
        setProgress(undefined);
        return;
      }
      onLoad(entries);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : String(error_));
      setProgress(undefined);
    }
  };

  const percent =
    progress && progress.totalBytes > 0
      ? Math.round((progress.loadedBytes / progress.totalBytes) * 100)
      : 0;

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-6 pt-6 sm:pt-16">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl leading-tight font-bold sm:text-5xl">
          タイムラインを、
          <br />
          必要な分だけ。
        </h1>
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <LockSimpleIcon aria-hidden className="text-success" weight="bold" />
          解析はこの端末の中だけ。どこにも送信しません
        </p>
      </div>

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
        <Card.Content className="flex flex-col items-center gap-5 py-10">
          {progress ? (
            <ProgressBar
              aria-label={progressLabel(progress)}
              className="w-full"
              isIndeterminate={progress.phase === "parse"}
              value={percent}
            >
              <Label className="font-bold">{progressLabel(progress)}</Label>
              {progress.phase === "read" && <ProgressBar.Output />}
              <ProgressBar.Track>
                <ProgressBar.Fill />
              </ProgressBar.Track>
            </ProgressBar>
          ) : (
            <>
              <UploadSimpleIcon aria-hidden className="size-12 text-accent" weight="bold" />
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
            id={inputId}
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Disclosure>
          <Disclosure.Heading>
            <Button slot="trigger" variant="ghost" size="sm">
              対応しているファイル
              <Disclosure.Indicator />
            </Button>
          </Disclosure.Heading>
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
        <Button
          variant="ghost"
          isDisabled={progress !== undefined}
          onPress={() => {
            onLoad(parseTimeline(createSampleTimeline()).entries);
          }}
        >
          <FlaskIcon aria-hidden weight="bold" />
          サンプルで試す
        </Button>
      </div>
    </section>
  );
};
