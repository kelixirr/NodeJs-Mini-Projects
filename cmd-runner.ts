import { spawn } from "node:child_process";
import { createWriteStream, type WriteStream } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import { parseArgs } from "node:util";

interface CommandOptions {
  cwd?: string | undefined;
  timeoutMs?: number | undefined;
  logFile?: string | undefined;
}

interface CommandResult {
  command: string;
  args: string[];
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

function runCommand(
  command: string,
  args: string[],
  options?: CommandOptions,
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const startTime = performance.now();
    let timedOut = false;
    let controller: AbortController | undefined;
    let timer: NodeJS.Timeout | undefined;

    if (options?.timeoutMs) {
      controller = new AbortController();
      timer = setTimeout(() => {
        timedOut = true;
        controller?.abort();
      }, options.timeoutMs);
    }

    const stdoutDecoder = new StringDecoder("utf8");
    const stderrDecoder = new StringDecoder("utf8");

    let stdout = "";
    let stderr = "";

    const logStream: WriteStream | undefined = options?.logFile
      ? createWriteStream(options.logFile)
      : undefined;

    const child = spawn(command, args, {
      cwd: options?.cwd,
      signal: controller?.signal,
    });

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += stdoutDecoder.write(chunk);
      logStream?.write(chunk);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += stderrDecoder.write(chunk);
      logStream?.write(chunk);
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (timedOut) return;
      if (timer) clearTimeout(timer);
      logStream?.end();
      reject(err);
    });

    child.on("close", (exitCode, signal) => {
      if (timer) clearTimeout(timer);
      stdout += stdoutDecoder.end();
      stderr += stderrDecoder.end();
      logStream?.end();

      resolve({
        command,
        args,
        exitCode,
        signal,
        stdout,
        stderr,
        durationMs: Number((performance.now() - startTime).toFixed(2)),
        timedOut,
      });
    });
  });
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    timeout: { type: "string", short: "t", default: "5000" },
    log: { type: "string", short: "l" },
    cwd: { type: "string", short: "c" },
  },
  allowPositionals: true,
});

const timeoutMs = Number(values.timeout);
const [command, ...args] = positionals;

if (!command || Number.isNaN(timeoutMs) || timeoutMs <= 0) {
  console.error(
    "Usage: node cmd-runner.ts [--timeout <ms>] [--log <file>] [--cwd <dir>] -- <command> [...args]",
  );
  process.exitCode = 1;
} else {
  try {
    const result = await runCommand(command, args, {
      timeoutMs,
      logFile: values.log,
      cwd: values.cwd,
    });
    console.log(result);

    if (result.timedOut || result.exitCode !== 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("Failed to start command:", (error as Error).message);
    process.exitCode = 1;
  }
}
