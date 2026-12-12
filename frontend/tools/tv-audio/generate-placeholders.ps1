<#
  Generates PLACEHOLDER announcement clips for the waiting-area TV (apps/tv-display/public/audio).

  EN clips: Windows SAPI (System.Speech) reading the English words.
  BM clips: Windows SAPI reading PHONETIC spellings with an English voice. They are only there so
  the announcer can be demonstrated end to end; HSI must replace them with real recordings
  (see apps/tv-display/public/audio/README.md).

  Steps: SAPI writes 16 kHz mono 16-bit WAV into a temp folder, then postprocess.py trims the
  silence, normalises the level, adds 10 ms fades and writes the final files (and chime.wav).
  If ffmpeg is on PATH the final WAVs are converted to MP3 (smaller) and the manifest must be
  updated to point at .mp3; without ffmpeg the WAVs are kept.

  Usage (from frontend/):  powershell -ExecutionPolicy Bypass -File tools/tv-audio/generate-placeholders.ps1
#>
param(
  [string]$Out = (Join-Path $PSScriptRoot '..\..\apps\tv-display\public\audio'),
  [string]$EnVoice = 'Microsoft Zira Desktop',
  [string]$MsVoice = 'Microsoft Hazel Desktop'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$clips = Get-Content (Join-Path $PSScriptRoot 'clips.json') -Raw | ConvertFrom-Json
$raw = Join-Path ([System.IO.Path]::GetTempPath()) ('hqs-tv-audio-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force (Join-Path $raw 'en'), (Join-Path $raw 'ms') | Out-Null

$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)

function Say([string]$voice, [string]$text, [string]$file, [bool]$spell) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    $s.SelectVoice($voice)
    $s.Rate = -1
    $s.SetOutputToWaveFile($file, $format)
    $p = New-Object System.Speech.Synthesis.PromptBuilder
    if ($spell) { $p.AppendTextWithHint($text, [System.Speech.Synthesis.SayAs]::SpellOut) } else { $p.AppendText($text) }
    $s.Speak($p)
  } finally { $s.Dispose() }
}

foreach ($lang in 'en', 'ms') {
  $voice = if ($lang -eq 'en') { $EnVoice } else { $MsVoice }
  foreach ($prop in $clips.$lang.PSObject.Properties) {
    Say $voice $prop.Value.sapi (Join-Path $raw "$lang\$($prop.Name).wav") $false
  }
  foreach ($prop in $clips.letters.$lang.PSObject.Properties) {
    $name = 'letter-' + $prop.Name.ToLower()
    Say $voice $prop.Value (Join-Path $raw "$lang\$name.wav") ($lang -eq 'en')
  }
}

python (Join-Path $PSScriptRoot 'postprocess.py') $raw $Out
if ($LASTEXITCODE -ne 0) { throw 'postprocess.py failed' }
Remove-Item -Recurse -Force $raw

if (Get-Command ffmpeg -ErrorAction SilentlyContinue) {
  Get-ChildItem $Out -Recurse -Filter *.wav | ForEach-Object {
    $mp3 = [System.IO.Path]::ChangeExtension($_.FullName, '.mp3')
    ffmpeg -loglevel error -y -i $_.FullName -codec:a libmp3lame -b:a 48k $mp3
    Remove-Item $_.FullName
  }
  Write-Host 'Converted to MP3: update manifest.json file extensions (.wav -> .mp3).'
} else {
  Write-Host 'ffmpeg not found: keeping WAV files.'
}
