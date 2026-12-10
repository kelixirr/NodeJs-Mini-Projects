import fsp from "node:fs/promises";
import fs from "node:fs";
import * as readline from "node:readline/promises";
import { isNodeError } from "./utils.js";
import { once } from "node:events";

// This projects helps a user to analyse a log file. User needs to enter a file path for the log file, a output path for the results to go, and the query to analyse for example "ERROR" in the log file. It will scan the entire file and give yoru final output fiel with stats.

type logSearchOutput = Record<
  "totalLines" | "matchedLines" | "totalBytes" | "durationMs",
  number
>;

async function verifyPath(filePath: string) {
  try {
    const stats = await fsp.stat(filePath);

    if (!stats.isFile()) {
      throw new Error("Path is not a file");
    }

    return {
      size: stats.size,
    };
  } catch (error) {
    if (isNodeError(error)) {
      if (error.code === "ENOENT") {
        throw new Error("File path is missing");
      }
      if (error.code === "EACCES") {
        throw new Error("File access denied");
      }
    }

    throw error;
  }
}

async function logFilterEngine(
  inputPath: string,
  outputPath: string,
  query: string,
): Promise<logSearchOutput | undefined> {
  try {
    const { size: inputFileSize } = await verifyPath(inputPath);

    console.log("inputPath", inputPath);

    // if the input log file is empty
    if (inputFileSize === 0) {
      const handle = await fsp.open(outputPath, "w");
      await handle.close();

      return {
        totalLines: 0,
        matchedLines: 0,
        totalBytes: 0,
        durationMs: 0,
      };
    }

    // a readble stream to reading from input logs
    const readStream = fs.createReadStream(inputPath, {
      encoding: "utf-8",
      flags: "r",
    });

    // a write steam to write to
    const writeStream = fs.createWriteStream(outputPath, {
      encoding: "utf-8",
      flags: "a",
    });

    // listening for errors on write stream
    let writeError: Error | null = null;
    writeStream.on("error", (err) => {
      writeError = err;
    });

    const lines = readline.createInterface({
      input: readStream,
      crlfDelay: Infinity,
    });

    let totalLines = 0;
    let totalBytes = 0;
    let matchedLines = 0;
    let durationMs = 0;

    // start time
    const start = performance.now();

    // analysis
    for await (const line of lines) {
      if (writeError) throw writeError;

      totalLines++;
      totalBytes += Buffer.byteLength(line, "utf-8");

      if (line.toLowerCase().includes(query)) {
        matchedLines++;
        const canWrite = writeStream.write(line + "\n");
        // if stream is not ready for more data
        if (!canWrite) {
          await once(writeStream, "drain");
        }
      }
    }

    writeStream.end();
    await once(writeStream, "finish");
    if (writeError) throw writeError;

    // end time
    const end = performance.now();
    // time it took
    durationMs = Number((end - start).toFixed(2));

    return {
      totalLines,
      totalBytes,
      durationMs,
      matchedLines,
    };
  } catch (error) {
    console.log((error as Error).message);
  }
}

const inputs = process.argv.slice(2);

if (inputs.length < 3) {
  console.log(
    "Please input the log file path, output file path, and query to analyse",
  );
} else {
  if (inputs[0] && inputs[1] && inputs[2]) {
    const output = await logFilterEngine(
      inputs[0],
      inputs[1],
      inputs[2].toLowerCase(),
    );
    console.log(output);
  }
}
