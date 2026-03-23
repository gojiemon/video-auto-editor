# video-auto-editor

Claude Code + ffmpeg + Whisper で動画を自動編集するツール。

**人間の編集ゼロ。** 素材を渡すだけで、字幕付き動画が完成します。

## できること

| 機能 | ツール |
|------|--------|
| 音声の文字起こし | faster-whisper (CPU対応) |
| 日本語字幕の焼き込み | ffmpeg (SRT → drawtext) |
| 英語字幕版の同時生成 | 翻訳テキスト → SRT |
| タイトルカード | ffmpeg (drawtext + fade) |
| エンドカード | ffmpeg (drawtext + fade) |

## セットアップ

### 必要なもの
- Node.js (v18+)
- Python 3.11+
- ffmpeg

### インストール

```bash
# ffmpeg (Windows)
winget install --id Gyan.FFmpeg

# Python (Windows)
winget install Python.Python.3.11

# faster-whisper
pip install faster-whisper
```

## 使い方

### Step 1: 文字起こし

```bash
python transcribe.py --input "動画ファイル.mp4" --model medium
```

`whisper_segments.json` と `whisper_subtitles.srt` が生成されます。

### Step 2: 動画編集

```bash
node editor.js --input "動画ファイル.mp4"
```

デスクトップに日本語字幕版と英語字幕版が出力されます。

## ファイル構成

```
├── transcribe.py    # Whisper文字起こしスクリプト
├── editor.js        # ffmpeg動画編集スクリプト
└── README.md
```

## 注意点

- 無音カット（silencedetect → concat）は結合部でノイズが入りやすいため、現在は無効化しています
- 音声は `-c:a copy` で再エンコードせず、元音声をそのまま保持するのがベストです
- CPU環境では `medium` モデル推奨（`large-v3` は高精度だが非常に遅い）

## ライセンス

MIT
