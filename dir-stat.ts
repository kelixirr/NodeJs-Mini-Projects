import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { isNodeError } from "./utils.js";

// This project analysizes a given diectory path for total file sizes, types, and 
// counts recursively for all its children

type DirStatResult = {
  totalFiles: number;
  totalDirs: number;
  totalFileSizes: number;
  extCounts: Map<string, number>;
};

const IGNORED_DIRS = new Set(["node_modules", ".git"]); // dirs to ignore



class DirStat {
  private totalFiles = 0;
  private totalDirs = 0;
  private totalFileSizes = 0;
  private extCounts = new Map<string, number>();
  
  // check the path and analyses the directories
  public async dirStat(dirPath: string): Promise<DirStatResult | undefined> {
    this.totalFiles = 0;
    this.totalDirs = 0;
    this.totalFileSizes = 0;
    this.extCounts = new Map<string, number>();

    try {
      const folderPath = path.resolve(dirPath);

      const isDir = (await fs.stat(folderPath)).isDirectory();
      if (!isDir) {
        console.log("The provided value should be a directory");
        return;
      }

      await this.analyse(folderPath);

      return {
        totalFiles: this.totalFiles,
        totalDirs: this.totalDirs,
        totalFileSizes: this.totalFileSizes,
        extCounts: this.extCounts,
      };
    } catch (error: unknown) {
      if (isNodeError(error)) {
        if (error.code === "ENOENT") {
          console.log("File does not exist");
          return;
        }
        if (error.code === "EACCES") {
          console.log("Permission Denied");
          return;
        }
        if (error.code === "ENOTDIR") {
          console.log("Not a directory");
          return;
        }
      }
      console.log(error);
    }
  }
  
  // helper to analyse the folders recursively
  private async analyse(folderPath: string) {
    let details: Dirent[];
    try {
      details = await fs.readdir(folderPath, { withFileTypes: true });
    } catch (error: unknown) {
      if (isNodeError(error) && error.code === "EACCES") {
        console.log(`Permission Denied: ${folderPath}`);
        return;
      }
      throw error;
    }

    await Promise.all(
      details.map(async (d) => {
        if (d.isFile()) {
          try {
            await this.cal(d);
          } catch (error) {
            console.log((error as Error).message);
          }
        }

        if (d.isDirectory()) {
          this.totalDirs++;
          if (IGNORED_DIRS.has(d.name)) {
            return;
          }
          await this.analyse(path.resolve(d.parentPath, d.name));
        }
      }),
    );
  }
  
  // calculation for one file
  private async cal(d: Dirent) {
    const fileResult = await fs.stat(path.resolve(d.parentPath, d.name));

    this.totalFiles++;
    this.totalFileSizes += fileResult.size;

    const type = path.extname(d.name);
    const ext = type === "" ? "no-ext" : type;

    this.extCounts.set(ext, (this.extCounts.get(ext) ?? 0) + 1);
  }
  
  // report
  private printReport(result: DirStatResult) {
    console.log("Total Directories:", result.totalDirs);
    console.log("Total Files:", result.totalFiles);
    console.log("File Types:\n");

    const sortedMap = new Map(
      Array.from(result.extCounts).sort((a, b) => b[1] - a[1]),
    );
    console.log("Sorted File Types Counts:", sortedMap);

    let size = "";
    if (result.totalFileSizes >= 1024 && result.totalFileSizes < 1024 * 1024) {
      size = `${(result.totalFileSizes / 1024).toFixed(2)}KB`;
    } else if (result.totalFileSizes >= 1024 * 1024) {
      size = `${(result.totalFileSizes / (1024 * 1024)).toFixed(2)}MB`;
    } else {
      size = `${result.totalFileSizes}B`;
    }
    console.log("Total File Sizes:", size);
  }
  
  // final result using a public method
  public async getFinalResult(dirPath: string) {
    try {
      const result = await this.dirStat(dirPath);
      if (result) {
        this.printReport(result);
      }
    } catch (error) {
      console.log((error as Error).message);
    }
  }
}

const input = process.argv[2];

if (!input) {
  console.log("Folder or Path argument is missing");
  process.exit(1);
}

if (["node_modules", "./node_modules", "git", ".git"].includes(input)) {
  console.log("Secure files can't be read");
  process.exit(1);
}

const d = new DirStat();
d.getFinalResult(input);
