"""
faster-whisperで動画の音声を文字起こし → SRT + JSON出力

使い方:
  python transcribe.py --input "動画ファイル.mp4"
  python transcribe.py --input "動画ファイル.mp4" --model large-v3
"""
import argparse
import json
import os
from faster_whisper import WhisperModel


def format_srt_time(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds % 1) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main():
    parser = argparse.ArgumentParser(description="Whisper文字起こし → SRT/JSON出力")
    parser.add_argument("--input", required=True, help="入力動画ファイルパス")
    parser.add_argument("--model", default="medium", help="Whisperモデル (tiny/base/small/medium/large-v3)")
    parser.add_argument("--language", default="ja", help="言語コード (default: ja)")
    parser.add_argument("--output-dir", default=None, help="出力先ディレクトリ (default: 入力ファイルと同じ)")
    args = parser.parse_args()

    input_path = args.input
    output_dir = args.output_dir or os.path.dirname(os.path.abspath(input_path))
    basename = os.path.splitext(os.path.basename(input_path))[0]

    output_srt = os.path.join(output_dir, f"{basename}_subtitles.srt")
    output_json = os.path.join(output_dir, f"{basename}_segments.json")

    print(f"モデル '{args.model}' をロード中...")
    print("(初回はモデルダウンロードに数分かかります)")
    model = WhisperModel(args.model, device="cpu", compute_type="int8")

    print(f"\n文字起こし開始: {input_path}")
    print("(CPU処理のため時間がかかります。しばらくお待ちください...)\n")

    segments_list, info = model.transcribe(
        input_path,
        language=args.language,
        beam_size=5,
        vad_filter=True,
        vad_parameters=dict(
            min_silence_duration_ms=500,
            speech_pad_ms=200,
        ),
    )

    print(f"検出言語: {info.language} (確率: {info.language_probability:.2%})")
    print(f"音声の長さ: {info.duration:.1f}秒\n")

    srt_lines = []
    json_segments = []
    idx = 1

    for segment in segments_list:
        text = segment.text.strip()
        print(f"  [{format_srt_time(segment.start)} --> {format_srt_time(segment.end)}] {text}")

        srt_lines.append(str(idx))
        srt_lines.append(f"{format_srt_time(segment.start)} --> {format_srt_time(segment.end)}")
        srt_lines.append(text)
        srt_lines.append("")

        json_segments.append({
            "id": idx,
            "start": round(segment.start, 3),
            "end": round(segment.end, 3),
            "text": text,
        })
        idx += 1

    with open(output_srt, "w", encoding="utf-8") as f:
        f.write("\ufeff" + "\n".join(srt_lines))
    print(f"\nSRT保存: {output_srt} ({idx - 1}セグメント)")

    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(json_segments, f, ensure_ascii=False, indent=2)
    print(f"JSON保存: {output_json}")


if __name__ == "__main__":
    main()
