import { Show, createSignal } from "solid-js";
import { ClipboardPaste, FileText, Link, Upload } from "lucide-solid";
import { useKb } from "../context/kb";

type KbUploadZoneProps = {
  onUploaded?: () => void;
};

const ACCEPTED_MIME = [
  "application/pdf",
  "text/markdown",
  "text/plain",
  "text/x-markdown",
];

const ACCEPTED_EXT = [".pdf", ".md", ".txt"];

function isAccepted(file: File) {
  const name = file.name.toLowerCase();
  return (
    ACCEPTED_MIME.includes(file.type) ||
    ACCEPTED_EXT.some((ext) => name.endsWith(ext))
  );
}

export default function KbUploadZone(props: KbUploadZoneProps) {
  const kb = useKb();
  const [isDragOver, setIsDragOver] = createSignal(false);
  const [pasteOpen, setPasteOpen] = createSignal(false);
  const [urlOpen, setUrlOpen] = createSignal(false);

  // Paste state
  const [pasteTitle, setPasteTitle] = createSignal("");
  const [pasteContent, setPasteContent] = createSignal("");
  const [pasteError, setPasteError] = createSignal<string | null>(null);
  const [pasteBusy, setPasteBusy] = createSignal(false);

  // URL state
  const [fetchUrl, setFetchUrl] = createSignal("");
  const [fetchTitle, setFetchTitle] = createSignal("");
  const [fetchError, setFetchError] = createSignal<string | null>(null);
  const [fetchBusy, setFetchBusy] = createSignal(false);

  let fileInputRef: HTMLInputElement | undefined;

  const uploadFiles = async (files: File[]) => {
    const accepted = files.filter(isAccepted);
    if (accepted.length === 0) return;
    await Promise.all(accepted.map((f) => kb.uploadFile(f)));
    props.onUploaded?.();
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = async (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    await uploadFiles(files);
  };

  const handleFilePickerChange = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    await uploadFiles(files);
  };

  const handlePasteSubmit = async () => {
    const title = pasteTitle().trim();
    const content = pasteContent().trim();
    if (!title) { setPasteError("Title is required"); return; }
    if (!content) { setPasteError("Content is required"); return; }
    setPasteError(null);
    setPasteBusy(true);
    try {
      await kb.uploadText(title, content);
      setPasteTitle("");
      setPasteContent("");
      setPasteOpen(false);
      props.onUploaded?.();
    } catch (err) {
      setPasteError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setPasteBusy(false);
    }
  };

  const handleFetchSubmit = async () => {
    const url = fetchUrl().trim();
    if (!url) { setFetchError("URL is required"); return; }
    setFetchError(null);
    setFetchBusy(true);
    try {
      await kb.uploadUrl(url, fetchTitle().trim() || undefined);
      setFetchUrl("");
      setFetchTitle("");
      setUrlOpen(false);
      props.onUploaded?.();
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Fetch failed");
    } finally {
      setFetchBusy(false);
    }
  };

  return (
    <div class="space-y-3">
      {/* Drag-and-drop zone */}
      <div
        class={`relative rounded-xl border-2 border-dashed transition-colors cursor-pointer ${isDragOver() ? "border-blue-8 bg-blue-2" : "border-gray-6 hover:border-gray-8 bg-gray-1"}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInputRef?.click(); }}
        aria-label="Upload files"
      >
        <div class="flex flex-col items-center gap-2 py-6 px-4 text-center select-none">
          <Upload size={22} class={isDragOver() ? "text-blue-9" : "text-gray-9"} />
          <p class="text-sm font-medium text-gray-12">
            Drag & drop files here, or <span class="text-blue-9 underline-offset-2 hover:underline">browse</span>
          </p>
          <p class="text-xs text-gray-9">PDF, Markdown, or plain text</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.md,.txt,application/pdf,text/markdown,text/plain"
          class="sr-only"
          onChange={handleFilePickerChange}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        />
      </div>

      {/* Action buttons row */}
      <div class="flex gap-2 flex-wrap">
        <button
          type="button"
          class="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-gray-6 bg-gray-2 hover:bg-gray-3 text-gray-12 transition-colors"
          onClick={() => { setPasteOpen((v) => !v); setUrlOpen(false); }}
        >
          <ClipboardPaste size={13} />
          Paste Text
        </button>
        <button
          type="button"
          class="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-gray-6 bg-gray-2 hover:bg-gray-3 text-gray-12 transition-colors"
          onClick={() => { setUrlOpen((v) => !v); setPasteOpen(false); }}
        >
          <Link size={13} />
          Fetch from URL
        </button>
      </div>

      {/* Paste text panel */}
      <Show when={pasteOpen()}>
        <div class="rounded-xl border border-gray-6 bg-gray-1 p-4 space-y-3">
          <div class="flex items-center gap-2 text-sm font-medium text-gray-12">
            <FileText size={14} />
            Paste Text
          </div>
          <div class="space-y-2">
            <input
              type="text"
              placeholder="Document title"
              value={pasteTitle()}
              onInput={(e) => setPasteTitle(e.currentTarget.value)}
              class="w-full h-9 px-3 text-sm rounded-lg border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-blue-8"
            />
            <textarea
              placeholder="Paste your content here..."
              value={pasteContent()}
              onInput={(e) => setPasteContent(e.currentTarget.value)}
              rows={5}
              class="w-full px-3 py-2 text-sm rounded-lg border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 resize-y focus:outline-none focus:ring-2 focus:ring-blue-8"
            />
            <Show when={pasteError()}>
              <p class="text-xs text-red-9">{pasteError()}</p>
            </Show>
            <div class="flex gap-2 justify-end">
              <button
                type="button"
                class="px-3 py-1.5 text-xs rounded-lg border border-gray-6 hover:bg-gray-3 text-gray-11 transition-colors"
                onClick={() => { setPasteOpen(false); setPasteError(null); }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pasteBusy()}
                class="px-3 py-1.5 text-xs rounded-lg bg-blue-9 text-white hover:bg-blue-10 disabled:opacity-50 transition-colors"
                onClick={handlePasteSubmit}
              >
                {pasteBusy() ? "Uploading..." : "Upload"}
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* URL fetch panel */}
      <Show when={urlOpen()}>
        <div class="rounded-xl border border-gray-6 bg-gray-1 p-4 space-y-3">
          <div class="flex items-center gap-2 text-sm font-medium text-gray-12">
            <Link size={14} />
            Fetch from URL
          </div>
          <div class="space-y-2">
            <input
              type="url"
              placeholder="https://example.com/document.pdf"
              value={fetchUrl()}
              onInput={(e) => setFetchUrl(e.currentTarget.value)}
              class="w-full h-9 px-3 text-sm rounded-lg border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-blue-8"
            />
            <input
              type="text"
              placeholder="Document title (optional)"
              value={fetchTitle()}
              onInput={(e) => setFetchTitle(e.currentTarget.value)}
              class="w-full h-9 px-3 text-sm rounded-lg border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-blue-8"
            />
            <Show when={fetchError()}>
              <p class="text-xs text-red-9">{fetchError()}</p>
            </Show>
            <div class="flex gap-2 justify-end">
              <button
                type="button"
                class="px-3 py-1.5 text-xs rounded-lg border border-gray-6 hover:bg-gray-3 text-gray-11 transition-colors"
                onClick={() => { setUrlOpen(false); setFetchError(null); }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={fetchBusy()}
                class="px-3 py-1.5 text-xs rounded-lg bg-blue-9 text-white hover:bg-blue-10 disabled:opacity-50 transition-colors"
                onClick={handleFetchSubmit}
              >
                {fetchBusy() ? "Fetching..." : "Fetch"}
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
