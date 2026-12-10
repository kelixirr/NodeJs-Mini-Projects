import fs from "node:fs/promises";
import path from "node:path";
import { isNodeError } from "./utils.js";

// This project validates if the file extension is genuine or not by analyzing
// first few bytes of a file including that of empty files.

const HEX_SIGN: Record<string, string[]> = {
  "89504e470d0a1a0a": [".PNG"],
  ffd8ff: [".JPEG", ".JPG"],
  "25504446": [".PDF"],
  "504b0304": [".ZIP", ".DOCX", ".XLSX"],
  "47494638": [".GIF"],
  "4d5a": [".EXE"],
};

type finalOutput = {
  name: string;
  size: string;
  bytesRead: string;
  claimedExt: string;
  detectedExe: string;
  warning: string | undefined;
};

class Sniff {
  // checks if the path contains a file or not
  private async verifyFilePath(filePath: string) {
    try {
      const stat = await fs.stat(filePath);

      if (!stat.isFile()) {
        console.log(
          "Provided path does not contain a file. Please input a valid path",
        );
        return;
      }

      return {
        isFile: true,
        size: stat.size,
        name: path.basename(filePath),
      };
    } catch (error: unknown) {
      if (isNodeError(error)) {
        if (error.code === "EACCES") {
          console.log("Access Denied");
          return;
        }
        if (error.code === "ENOENT") {
          console.log("Missing file path");
          return;
        }
      }
      console.log(error);
    }
  }

  public async checkFileType(
    filePath: string,
  ): Promise<finalOutput | undefined> {
    const result = await this.verifyFilePath(filePath);

    if (!result) return;

    const { isFile, size, name } = result;

    if (isFile) {
      if (size === 0) {
        return {
          name,
          size: "0B",
          bytesRead: "Empty",
          claimedExt: path.extname(filePath).toUpperCase() || "no-ext",
          detectedExe: "empty",
          warning: undefined,
        };
      }

      let handle;

      try {
        handle = await fs.open(filePath, "r"); // file handle
        const buffer = Buffer.alloc(16); // allocating a small buffer in ram

        // reading the file content using buffer length
        const result = await handle.read(buffer, 0, buffer.byteLength - 0, 0);

        // converting the read bytes to hex to match with our codes
        const hex: string = result.buffer
          .subarray(0, result.bytesRead)
          .toString("hex");

        // file extension provided
        const currentExe = path.extname(filePath).toUpperCase();

        let actualExe: string = "unknown";
        let validExes: string[] = [];

        for (const [key, values] of Object.entries(HEX_SIGN)) {
          if (hex.startsWith(key)) {
            actualExe = values[0] ?? "unknown";
            validExes = values;
            break;
          }
        }

        let warning: string | undefined;

        if (actualExe === "unknown") {
          warning = "Unknown file signature";
        } else if (!validExes.includes(currentExe)) {
          warning = `Mismatch: file claims ${currentExe} but is actually ${actualExe}`;
        }

        return {
          name,
          size: `${size}B`,
          bytesRead: hex || "Empty",
          claimedExt: currentExe || "no-ext",
          detectedExe: actualExe,
          warning,
        };
      } catch (error) {
        console.log((error as Error).message);
      } finally {
        if (handle) {
          console.log("Closing handle");
          await handle.close();
        }
      }
    }
  }
}

async function main() {
  const input = process.argv[2];

  if (!input) {
    console.log("Missing file path");
  } else {
    const s = new Sniff();
    try {
      const output = await s.checkFileType(input);
      if (output) {
        console.log("Final Output", output);
      }
    } catch (error) {
      console.log(error);
    }
  }
}

main();
