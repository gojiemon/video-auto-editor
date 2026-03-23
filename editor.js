/**
 * Claude Code 自動動画編集スクリプト
 *
 * Whisperの文字起こし結果(JSON)を使い、ffmpegで:
 * - タイトルカード生成
 * - 字幕焼き込み
 * - エンドカード生成
 * - 全素材を結合して最終動画出力
 *
 * 使い方:
 *   node editor.js --input "動画.mp4"
 *   node editor.js --input "動画.mp4" --segments "segments.json" --title "タイトル"
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ============================================================
// 引数パース
// ============================================================
const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i].replace(/^--/, '');
  args[key] = process.argv[i + 1];
}

if (!args.input) {
  console.log('使い方: node editor.js --input "動画.mp4" [--segments "segments.json"] [--title "タイトル"]');
  process.exit(1);
}

// ============================================================
// 設定
// ============================================================
const INPUT = path.resolve(args.input);
const BASENAME = path.basename(INPUT, path.extname(INPUT));
const WORK_DIR = path.join(path.dirname(INPUT), `${BASENAME}_work`);
const OUTPUT = args.output || path.join(path.dirname(INPUT), `edited_${BASENAME}.mp4`);

// ffmpegの場所（環境変数PATHにあればそちらを使用）
function findFfmpeg() {
  // PATHから探す
  try {
    execFileSync('ffmpeg', ['-version'], { encoding: 'utf-8', stdio: 'pipe' });
    return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
  } catch (e) {}

  // Windows wingetインストール先
  const wingetBase = path.join(
    process.env.LOCALAPPDATA || '',
    'Microsoft/WinGet/Packages'
  );
  if (fs.existsSync(wingetBase)) {
    const dirs = fs.readdirSync(wingetBase).filter(d => d.startsWith('Gyan.FFmpeg'));
    for (const d of dirs) {
      const bin = path.join(wingetBase, d);
      const subdirs = fs.readdirSync(bin).filter(s => s.startsWith('ffmpeg'));
      for (const s of subdirs) {
        const ffmpeg = path.join(bin, s, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(ffmpeg)) {
          return { ffmpeg, ffprobe: ffmpeg.replace('ffmpeg.exe', 'ffprobe.exe') };
        }
      }
    }
  }
  console.error('ffmpegが見つかりません。PATHに追加するかwingetでインストールしてください。');
  process.exit(1);
}

const { ffmpeg: FFMPEG, ffprobe: FFPROBE } = findFfmpeg();

// セグメントJSONのパス（デフォルト: 同じディレクトリの *_segments.json）
const SEGMENTS_JSON = args.segments ||
  path.join(path.dirname(INPUT), `${BASENAME}_segments.json`);

const TITLE_TEXT = args.title || BASENAME;
const TITLE_DURATION = parseInt(args['title-duration'] || '4');
const ENDCARD_TEXT = args['endcard-text'] || 'ご視聴ありがとうございました';
const ENDCARD_DURATION = parseInt(args['endcard-duration'] || '5');

// 日本語フォント
const FONT_JP = process.platform === 'win32'
  ? 'C\\:/Windows/Fonts/meiryo.ttc'
  : '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc';

// ============================================================
// ユーティリティ
// ============================================================
function run(cmd, cmdArgs) {
  console.log(`  > ${path.basename(cmd)} ${cmdArgs.slice(0, 3).join(' ')}...`);
  try {
    return execFileSync(cmd, cmdArgs, { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
  } catch (e) {
    if (e.stderr) return e.stderr;
    throw e;
  }
}

function getVideoInfo() {
  const result = run(FFPROBE, [
    '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams',
    '-select_streams', 'v:0', INPUT
  ]);
  const info = JSON.parse(result);
  return {
    duration: parseFloat(info.format.duration),
    width: info.streams[0].width,
    height: info.streams[0].height,
  };
}

function fmtSrt(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

// ============================================================
// タイトルカード
// ============================================================
function createTitleCard(w, h) {
  console.log('\n📍 タイトルカード生成...');
  const out = path.join(WORK_DIR, 'title.mp4');
  run(FFMPEG, [
    '-y',
    '-f', 'lavfi', '-i', `color=c=0x1a1a2e:s=${w}x${h}:d=${TITLE_DURATION}:r=24`,
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    '-t', String(TITLE_DURATION),
    '-vf', [
      `drawtext=fontfile='${FONT_JP}':text='${TITLE_TEXT}':fontcolor=white:fontsize=60:x=(w-text_w)/2:y=(h-text_h)/2-40:shadowcolor=0x000000AA:shadowx=3:shadowy=3`,
      `drawtext=fontfile='${FONT_JP}':text='Auto-Edited by Claude Code':fontcolor=0xAAAAAA:fontsize=22:x=(w-text_w)/2:y=(h-text_h)/2+40`,
      `fade=t=in:st=0:d=0.8,fade=t=out:st=${TITLE_DURATION - 0.8}:d=0.8`
    ].join(','),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
    '-c:a', 'aac', '-b:a', '128k', '-shortest', out
  ]);
  return out;
}

// ============================================================
// エンドカード
// ============================================================
function createEndCard(w, h) {
  console.log('\n📍 エンドカード生成...');
  const out = path.join(WORK_DIR, 'endcard.mp4');
  run(FFMPEG, [
    '-y',
    '-f', 'lavfi', '-i', `color=c=0x0f0f23:s=${w}x${h}:d=${ENDCARD_DURATION}:r=24`,
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    '-t', String(ENDCARD_DURATION),
    '-vf', [
      `drawtext=fontfile='${FONT_JP}':text='${ENDCARD_TEXT}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2-50:shadowcolor=0x000000AA:shadowx=2:shadowy=2`,
      `drawtext=fontfile='${FONT_JP}':text='Edited by Claude Code + ffmpeg + Whisper':fontcolor=0x888888:fontsize=18:x=(w-text_w)/2:y=(h-text_h)/2+20`,
      `fade=t=in:st=0:d=1.0,fade=t=out:st=${ENDCARD_DURATION - 1.0}:d=1.0`
    ].join(','),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
    '-c:a', 'aac', '-b:a', '128k', '-shortest', out
  ]);
  return out;
}

// ============================================================
// SRT生成（タイトルカード分オフセット）
// ============================================================
function generateSrt() {
  console.log('\n📍 字幕SRT生成...');
  if (!fs.existsSync(SEGMENTS_JSON)) {
    console.log(`  ⚠️ セグメントファイルが見つかりません: ${SEGMENTS_JSON}`);
    console.log('  先に transcribe.py で文字起こしを実行してください');
    return null;
  }

  const segs = JSON.parse(fs.readFileSync(SEGMENTS_JSON, 'utf-8'));
  const lines = [];
  segs.forEach((seg, i) => {
    lines.push(String(i + 1));
    lines.push(`${fmtSrt(seg.start + TITLE_DURATION)} --> ${fmtSrt(seg.end + TITLE_DURATION)}`);
    lines.push(seg.text);
    lines.push('');
  });
  const p = path.join(WORK_DIR, 'subtitles.srt');
  fs.writeFileSync(p, '\ufeff' + lines.join('\n'), 'utf-8');
  console.log(`  ✅ ${segs.length}セグメント`);
  return p;
}

// ============================================================
// 合成
// ============================================================
function buildVideo(titleCard, endCard, srtPath) {
  console.log('\n📍 全素材を合成中...');

  // Step 1: concat（タイトル + 元動画 + エンドカード）
  const concatList = path.join(WORK_DIR, 'concat.txt');
  fs.writeFileSync(concatList, [
    `file '${titleCard.replace(/\\/g, '/')}'`,
    `file '${INPUT.replace(/\\/g, '/')}'`,
    `file '${endCard.replace(/\\/g, '/')}'`
  ].join('\n'), 'utf-8');

  if (srtPath) {
    // concatしてから字幕焼き込み（音声は再エンコード必須）
    const concatOut = path.join(WORK_DIR, 'concat_temp.mp4');
    run(FFMPEG, [
      '-y', '-f', 'concat', '-safe', '0', '-i', concatList,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
      '-c:a', 'aac', '-b:a', '128k',
      concatOut
    ]);

    // 字幕焼き込み（音声はcopy）
    const subFilter = `subtitles='${srtPath.replace(/\\/g, '/').replace(/:/g, '\\:')}':force_style='FontName=Meiryo,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1,MarginV=30'`;
    run(FFMPEG, [
      '-y', '-i', concatOut,
      '-vf', subFilter,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
      '-c:a', 'copy',
      OUTPUT
    ]);
    try { fs.unlinkSync(concatOut); } catch (e) {}
  } else {
    // 字幕なしで結合のみ
    run(FFMPEG, [
      '-y', '-f', 'concat', '-safe', '0', '-i', concatList,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
      '-c:a', 'aac', '-b:a', '128k',
      OUTPUT
    ]);
  }

  // クリーンアップ
  try { fs.unlinkSync(concatList); } catch (e) {}
}

// ============================================================
// メイン
// ============================================================
function main() {
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║  Claude Code 自動動画編集                    ║');
  console.log('╚══════════════════════════════════════════════╝');

  // 作業ディレクトリ
  if (!fs.existsSync(WORK_DIR)) fs.mkdirSync(WORK_DIR, { recursive: true });

  const startTime = Date.now();
  const { duration, width, height } = getVideoInfo();
  console.log(`\n入力: ${path.basename(INPUT)} (${width}x${height}, ${duration.toFixed(1)}s)`);
  console.log(`出力: ${OUTPUT}`);

  const titleCard = createTitleCard(width, height);
  const endCard = createEndCard(width, height);
  const srtPath = generateSrt();
  buildVideo(titleCard, endCard, srtPath);

  // 結果
  const r = run(FFPROBE, ['-v', 'quiet', '-print_format', 'json', '-show_format', OUTPUT]);
  const info = JSON.parse(r);
  const finalDuration = parseFloat(info.format.duration);
  const finalSize = (parseInt(info.format.size) / 1024 / 1024).toFixed(1);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`\n╔══════════════════════════════════════════════╗`);
  console.log(`║  ✅ 完了!                                    ║`);
  console.log(`║  長さ: ${finalDuration.toFixed(1)}s  サイズ: ${finalSize} MB`);
  console.log(`║  処理時間: ${elapsed}秒`);
  console.log(`║  出力: ${path.basename(OUTPUT)}`);
  console.log(`╚══════════════════════════════════════════════╝`);
}

main();
