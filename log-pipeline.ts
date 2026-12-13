// a CLI tool that streams a log file, redacts sensitive data (emails and IPv4 addresses) using a custom Transform stream, and compresses the result into a .gz file

import { Transform, type TransformCallback } from "node:stream";
import { pipeline } from "node:stream/promises";
import fs from "node:fs";
import { createGzip } from "node:zlib";
import { StringDecoder } from "node:string_decoder";

const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const ipRegex =
  /\b(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])(?:\.(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])){3}\b/g;

class RedactTransform extends Transform {
  lineProcessed: number;
  redactionCount: number;
  data: string;
  originalBytes: number;

  private decoder = new StringDecoder("utf-8");

  constructor() {
    super();
    this.lineProcessed = 0;
    this.redactionCount = 0;
    this.originalBytes = 0;
    this.data = "";
  }

  _transform(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: TransformCallback,
  ): void {
    try {
      this.data += this.decoder.write(chunk);
      this.originalBytes += chunk.length;

      const lines = this.data.split("\n");
      this.data = lines.pop() ?? ""; // saves rest of the chunk after \n

      for (const line of lines) {
        this.lineProcessed++;
        this.push(this.redactLine(line) + "\n");
      }

      callback();
    } catch (error) {
      callback(error as Error);
    }
  }

  _flush(callback: TransformCallback): void {
    try {
      this.data += this.decoder.end();
      if (this.data.length > 0) {
        this.push(this.redactLine(this.data));
        this.lineProcessed++;
      }
      callback();
    } catch (error) {
      callback(error as Error);
    }
  }

  private redactLine(line: string) {
    return line
      .replace(emailRegex, () => {
        this.redactionCount++;
        return "[REDACTED_EMAIL]";
      })
      .replace(ipRegex, () => {
        this.redactionCount++;
        return "[REDACTED_IP]";
      });
  }
}

// this is for counting chunks after the compression
class CompressionBytesCounter extends Transform {
  compressedBytes: number = 0;

  _transform(
    chunk: Buffer,
    encoding: BufferEncoding,
    callback: TransformCallback,
  ): void {
    this.compressedBytes += chunk.length;
    this.push(chunk);
    callback();
  }
}

const redactTransform = new RedactTransform();
const compressionBytesCounter = new CompressionBytesCounter();

const input = process.argv[2];

if (!input) {
  console.log("Please provide an input path");
  process.exitCode = 1;
} else {
  try {
    await pipeline(
      fs.createReadStream(input),
      redactTransform,
      createGzip(),
      compressionBytesCounter,
      fs.createWriteStream("out.log.gz"),
    );

    console.log("Log Processed:\n");

    const result =
      redactTransform.originalBytes > 0
        ? (
            ((redactTransform.originalBytes -
              compressionBytesCounter.compressedBytes) /
              redactTransform.originalBytes) *
            100
          ).toFixed(2)
        : "0.00";

    console.log(
      "Total Lines",
      redactTransform.lineProcessed,
      "Total Redactions:",
      redactTransform.redactionCount,
      "Total Bytes",
      redactTransform.originalBytes,
      "Total Compressed Bytes:",
      compressionBytesCounter.compressedBytes,
      "Compression Ratio",
      ` ${result}% data reduced`,
    );
  } catch (error) {
    console.log(error);
    process.exitCode = 1;
  }
}
