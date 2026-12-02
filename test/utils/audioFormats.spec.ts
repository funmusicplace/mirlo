import assert from "node:assert";

import { describe, it } from "mocha";

import {
  chooseTrackOutput,
  FormatOptions,
  SourceAudio,
} from "../../src/utils/audioFormats";

const cases: {
  name: string;
  source: SourceAudio;
  format: FormatOptions;
  expected: ReturnType<typeof chooseTrackOutput>;
}[] = [
  {
    name: "copies a flac original into flac",
    source: { codec: "flac", bitsPerSample: 24, fileExtension: "flac" },
    format: "flac",
    expected: { muxer: "flac", audioCodec: "copy", extension: "flac" },
  },
  {
    name: "encodes a 24-bit wav original to flac",
    source: { codec: "pcm_s24le", bitsPerSample: 24, fileExtension: "wav" },
    format: "flac",
    expected: { muxer: "flac", audioCodec: "flac", extension: "flac" },
  },
  {
    name: "encodes a big-endian aiff original to flac",
    source: { codec: "pcm_s16be", bitsPerSample: 16, fileExtension: "aiff" },
    format: "flac",
    expected: { muxer: "flac", audioCodec: "flac", extension: "flac" },
  },
  {
    name: "keeps a 32-bit float wav original as is for flac",
    source: { codec: "pcm_f32le", bitsPerSample: 32, fileExtension: "wav" },
    format: "flac",
    expected: { muxer: "wav", audioCodec: "copy", extension: "wav" },
  },
  {
    name: "keeps a 32-bit integer aiff original as is for alac",
    source: { codec: "pcm_s32be", bitsPerSample: 32, fileExtension: "aif" },
    format: "alac",
    expected: { muxer: "aiff", audioCodec: "copy", extension: "aiff" },
  },
  {
    name: "keeps an mp3 original as is for flac",
    source: { codec: "mp3", fileExtension: "mp3" },
    format: "flac",
    expected: { muxer: "mp3", audioCodec: "copy", extension: "mp3" },
  },
  {
    name: "puts a raw aac original in an m4a for wav",
    source: { codec: "aac", fileExtension: "aac" },
    format: "wav",
    expected: { muxer: "ipod", audioCodec: "copy", extension: "m4a" },
  },
  {
    name: "copies an alac original into alac",
    source: { codec: "alac", bitsPerSample: 24, fileExtension: "m4a" },
    format: "alac",
    expected: { muxer: "ipod", audioCodec: "copy", extension: "m4a" },
  },
  {
    name: "encodes a flac original to alac",
    source: { codec: "flac", bitsPerSample: 16, fileExtension: "flac" },
    format: "alac",
    expected: { muxer: "ipod", audioCodec: "alac", extension: "m4a" },
  },
  {
    name: "copies a little-endian wav original into wav",
    source: { codec: "pcm_s24le", bitsPerSample: 24, fileExtension: "wav" },
    format: "wav",
    expected: { muxer: "wav", audioCodec: "copy", extension: "wav" },
  },
  {
    name: "keeps the 24 bits of a flac original in wav",
    source: { codec: "flac", bitsPerSample: 24, fileExtension: "flac" },
    format: "wav",
    expected: { muxer: "wav", audioCodec: "pcm_s24le", extension: "wav" },
  },
  {
    name: "turns a big-endian float aiff original into little-endian wav",
    source: { codec: "pcm_f64be", bitsPerSample: 64, fileExtension: "aiff" },
    format: "wav",
    expected: { muxer: "wav", audioCodec: "pcm_f64le", extension: "wav" },
  },
  {
    name: "encodes mp3 downloads with their bitrate",
    source: { codec: "flac", bitsPerSample: 16, fileExtension: "flac" },
    format: "320.mp3",
    expected: {
      muxer: "mp3",
      audioCodec: "libmp3lame",
      extension: "mp3",
      audioBitrate: "320",
    },
  },
  {
    name: "encodes opus downloads",
    source: { codec: "mp3", fileExtension: "mp3" },
    format: "128.opus",
    expected: {
      muxer: "opus",
      audioCodec: "opus",
      extension: "opus",
      audioBitrate: "128",
    },
  },
];

describe("utils/audioFormats.chooseTrackOutput", () => {
  for (const { name, source, format, expected } of cases) {
    it(name, () => {
      assert.deepEqual(chooseTrackOutput(source, format), expected);
    });
  }

  it("refuses an unknown codec with no known extension", () => {
    assert.throws(() =>
      chooseTrackOutput({ codec: "adpcm_ms", fileExtension: null }, "flac")
    );
  });
});
